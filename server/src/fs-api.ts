import fs from 'node:fs'
import os from 'node:os'
import fsp from 'node:fs/promises'
import path from 'node:path'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { workspaceConfig } from './accounts.js'
import { annotate, dimension, reference } from './logging.js'
import { docxMime } from './studio/documents.js'
import {
  allWorkspaces,
  expandHome,
  findWorkspace,
  loadConfig,
  resolveInWorkspace,
  saveConfig,
  tildePath
} from './config.js'

const BINARY_EXT = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'ico', 'bmp', 'avif',
  'pdf', 'docx', 'zip', 'gz', 'tar', '7z', 'woff', 'woff2', 'ttf', 'otf',
  'mp3', 'mp4', 'wav', 'ogg', 'mov', 'webm'
])

const SKIP_DIRS = new Set(['node_modules', '.git', '__pycache__', '.venv', 'target'])
const MAX_ACCOUNT_FILE_BYTES = 25 * 1024 * 1024

function accountQuotaBytes() {
  const configured = Number(process.env.VULCAIN_ACCOUNT_QUOTA_BYTES)
  return Number.isFinite(configured) && configured > 0 ? configured : 250 * 1024 * 1024
}

async function dirSize(dir: string, limit: number, depth = 0): Promise<number> {
  if (depth > 16) return 0
  let entries: fs.Dirent[]
  try {
    entries = await fsp.readdir(dir, { withFileTypes: true })
  } catch {
    return 0
  }
  let total = 0
  for (const e of entries) {
    const child = path.join(dir, e.name)
    if (e.isDirectory()) total += await dirSize(child, limit - total, depth + 1)
    else if (e.isFile()) {
      const st = await fsp.stat(child).catch(() => null)
      if (st) total += st.size
    }
    if (total > limit) return total
  }
  return total
}

function httpError(statusCode: number, message: string): Error {
  const err = new Error(message) as Error & { statusCode: number }
  err.statusCode = statusCode
  return err
}

function workspace(req: FastifyRequest, name: string | undefined) {
  const cfg = workspaceConfig(req)
  const ws = findWorkspace(cfg, name ?? '')
  if (!ws) {
    annotate({ reason: 'unknown_workspace' })
    throw httpError(404, `unknown workspace: ${name}`)
  }
  annotate({ workspace_ref: reference(path.resolve(ws.root)) })
  return ws
}

function filePath(ws: ReturnType<typeof workspace>, rel: string) {
  let abs: string
  try {
    abs = resolveInWorkspace(ws, rel)
  } catch (e) {
    annotate({ reason: 'invalid_input' })
    throw httpError(400, e instanceof Error ? e.message : 'Chemin invalide.')
  }
  const ext = path.extname(abs).slice(1).toLowerCase()
  annotate({ file_ref: reference(abs), format: ext === 'md' ? 'markdown' : dimension('format', ext) })
  return abs
}

function nameConflict(type: 'file' | 'directory') {
  annotate({ reason: 'name_conflict' })
  return httpError(409, type === 'file' ? 'Un fichier porte déjà ce nom.' : 'Un dossier porte déjà ce nom.')
}

async function statInWorkspace(ws: ReturnType<typeof workspace>, rel: string) {
  const abs = filePath(ws, rel)
  try {
    const st = await fsp.stat(abs)
    annotate({ bytes: st.size })
    return { abs, st }
  } catch (e: any) {
    if (e?.code === 'ENOENT') {
      annotate({ reason: 'file_missing' })
      throw httpError(404, 'file not found')
    }
    throw e
  }
}

function isSandboxed(): boolean {
  return Boolean(process.env.VULCAIN_WORKSPACES)
}

function browseRoot(): string {
  const raw = process.env.VULCAIN_WORKSPACES || os.homedir()
  return path.resolve(expandHome(raw))
}

function resolveBrowse(rel: string): { root: string; abs: string } {
  const root = browseRoot()
  const abs = path.resolve(root, rel ?? '')
  if (isSandboxed() && !abs.startsWith(root + path.sep) && abs !== root) {
    throw httpError(403, 'path escapes browse root')
  }
  return { root, abs }
}

function topOf(abs: string): string {
  return isSandboxed() ? browseRoot() : path.parse(abs).root
}

async function listDirs(abs: string): Promise<{ name: string; type: 'dir' }[]> {
  let entries: fs.Dirent[]
  try {
    entries = await fsp.readdir(abs, { withFileTypes: true })
  } catch {
    return []
  }
  return entries
    .filter(e => e.isDirectory() && e.name !== '.' && e.name !== '..')
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(e => ({ name: e.name, type: 'dir' as const }))
}

interface TreeEntry {
  name: string
  path: string
  type: 'file' | 'dir'
}

async function walk(dir: string, rel: string, out: TreeEntry[], depth: number): Promise<void> {
  if (depth > 12) return
  let entries: fs.Dirent[]
  try {
    entries = await fsp.readdir(dir, { withFileTypes: true })
  } catch {
    return
  }
  entries.sort((a, b) => {
    if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1
    return a.name.localeCompare(b.name)
  })
  for (const e of entries) {
    if (e.name.startsWith('.') && e.name !== '.agents' && e.name !== '.pi') continue
    if (SKIP_DIRS.has(e.name)) continue
    const childRel = rel ? `${rel}/${e.name}` : e.name
    if (e.isDirectory()) {
      out.push({ name: e.name, path: childRel, type: 'dir' })
      await walk(path.join(dir, e.name), childRel, out, depth + 1)
    } else if (e.isFile()) {
      out.push({ name: e.name, path: childRel, type: 'file' })
    }
  }
}

export function registerFsApi(app: FastifyInstance): void {
  app.get('/api/meta', async req => {
    const cfg = workspaceConfig(req)
    return {
      theme: cfg.theme,
      workspaces: allWorkspaces(cfg).map(w => w.private ? { name: w.name } : { name: w.name, root: tildePath(w.root) }),
      defaultWorkspace: cfg.workspaces[0]?.name ?? '__config__'
    }
  })

  app.post('/api/meta/theme', async (req) => {
    const { theme } = req.body as { theme?: string }
    if (theme !== 'dark' && theme !== 'light') throw httpError(400, 'invalid theme')
    if (req.account) {
      await req.accounts!.theme(req.account.user.id, theme)
      return { ok: true, theme }
    }
    const cfg = loadConfig()
    cfg.theme = theme
    saveConfig(cfg)
    return { ok: true, theme }
  })

  app.get('/api/fs/tree', async (req) => {
    const q = req.query as { ws?: string }
    const ws = workspace(req, q.ws)
    const out: TreeEntry[] = []
    await walk(ws.root, '', out, 0)
    return { root: ws.name, entries: out }
  })

  app.get('/api/fs/file', async (req, reply) => {
    const q = req.query as { ws?: string; path?: string }
    const ws = workspace(req, q.ws)
    const { abs, st } = await statInWorkspace(ws, q.path ?? '')
    if (!st.isFile()) throw httpError(404, 'not a file')
    const ext = path.extname(abs).slice(1).toLowerCase()
    if (BINARY_EXT.has(ext)) {
      reply.header('content-type', mimeOf(ext))
      reply.header('content-length', st.size)
      reply.header('cache-control', 'private, no-store')
      reply.header('content-security-policy', "default-src 'none'; sandbox")
      reply.header('content-disposition', contentDisposition('inline', path.basename(abs)))
      return reply.send(fs.createReadStream(abs))
    }
    return { content: await fsp.readFile(abs, 'utf8') }
  })

  app.get('/api/fs/download', async (req, reply) => {
    const q = req.query as { ws?: string; path?: string }
    const ws = workspace(req, q.ws)
    const { abs, st } = await statInWorkspace(ws, q.path ?? '')
    if (!st.isFile()) throw httpError(404, 'not a file')
    const name = path.basename(abs)
    const ext = path.extname(abs).slice(1).toLowerCase()
    reply.header('content-type', mimeOf(ext))
    reply.header('content-length', st.size)
    reply.header('content-disposition', contentDisposition('attachment', name))
    return reply.send(fs.createReadStream(abs))
  })

  app.get('/api/fs/browse', async (req) => {
    if (req.account) throw httpError(403, 'Navigation serveur désactivée.')
    const q = req.query as { path?: string }
    const { root, abs } = resolveBrowse(q.path ?? '')
    if (isSandboxed()) await fsp.mkdir(root, { recursive: true })
    const entries = await listDirs(abs)
    const top = topOf(abs)
    return {
      root,
      path: path.relative(root, abs).split(path.sep).join('/'),
      abs,
      entries,
      isAtRoot: abs === top,
      sandboxed: isSandboxed()
    }
  })

  app.post('/api/fs/browse/mkdir', async (req) => {
    if (req.account) throw httpError(403, 'Navigation serveur désactivée.')
    const body = req.body as { path?: string }
    const rawPath = (body.path ?? '').trim()
    if (!rawPath) throw httpError(400, 'chemin requis')
    const { abs } = resolveBrowse(rawPath)
    await fsp.mkdir(abs, { recursive: true })
    return { ok: true }
  })

  app.post('/api/workspaces', async (req) => {
    const body = req.body as { name?: string; path?: string; create?: boolean }
    const name = (body.name ?? '').trim()
    if (/[\\/:*?"<>|]/.test(name) || name === '__config__' || name.startsWith('.') || name.length > 80) throw httpError(400, 'Nom d’espace invalide.')
    if (req.account) {
      if (body.create !== true || body.path !== undefined || !name) throw httpError(400, 'Un nom est requis.')
      if (!await req.accounts!.createSpace(req.account.user.id, name)) throw httpError(409, 'Cet espace existe déjà.')
      return { ok: true, name }
    }

    let candidate: string
    if (body.create) {
      if (!name) throw httpError(400, 'nom requis')
      candidate = path.resolve(browseRoot(), name)
      if (isSandboxed() && !candidate.startsWith(browseRoot() + path.sep) && candidate !== browseRoot()) {
        throw httpError(403, 'path escapes browse root')
      }
      const cfg = loadConfig()
      if (cfg.workspaces.some(w => w.name === name)) throw httpError(409, `workspace déjà existant : ${name}`)
      const norm = (p: string) => path.resolve(expandHome(p))
      if (cfg.workspaces.some(w => norm(w.path) === candidate)) {
        throw httpError(409, 'un workspace pointe déjà vers ce dossier')
      }
      await fsp.mkdir(candidate, { recursive: true })
      cfg.workspaces.push({ name, path: tildePath(candidate) })
      saveConfig(cfg)
      return { ok: true, name }
    }

    const rawPath = (body.path ?? '').trim()
    if (!rawPath) throw httpError(400, 'chemin requis')
    candidate = expandHome(rawPath)
    if (!path.isAbsolute(candidate)) candidate = path.resolve(browseRoot(), candidate)
    candidate = path.resolve(candidate)
    if (isSandboxed() && !candidate.startsWith(browseRoot() + path.sep) && candidate !== browseRoot()) {
      throw httpError(403, 'path escapes browse root')
    }
    const st = await fsp.stat(candidate).catch(() => null)
    if (!st?.isDirectory()) throw httpError(404, 'dossier introuvable')
    let wsName = name
    if (!wsName) {
      const base = path.basename(candidate)
      if (!base || /[\\/:*?"<>|]/.test(base)) throw httpError(400, 'impossible de dériver un nom du dossier')
      wsName = base
    }
    const cfg = loadConfig()
    if (cfg.workspaces.some(w => w.name === wsName)) throw httpError(409, `workspace déjà existant : ${wsName}`)
    const norm = (p: string) => path.resolve(expandHome(p))
    if (cfg.workspaces.some(w => norm(w.path) === candidate)) {
      throw httpError(409, 'un workspace pointe déjà vers ce dossier')
    }
    cfg.workspaces.push({ name: wsName, path: tildePath(candidate) })
    saveConfig(cfg)
    return { ok: true, name }
  })

  app.delete('/api/workspaces/:name', async (req) => {
    if (req.account) throw httpError(403, 'Espace personnel.')
    const { name } = req.params as { name: string }
    const cfg = loadConfig()
    const before = cfg.workspaces.length
    cfg.workspaces = cfg.workspaces.filter(w => w.name !== name)
    if (cfg.workspaces.length === before) throw httpError(404, `workspace inconnu : ${name}`)
    saveConfig(cfg)
    return { ok: true }
  })

  app.put('/api/fs/file', async (req) => {
    const body = req.body as { ws?: string; path?: string; content?: string; contentBase64?: string; create?: boolean }
    const ws = workspace(req, body.ws)
    const abs = filePath(ws, body.path ?? '')
    const st = await fsp.stat(abs).catch(() => null)
    if (st?.isDirectory()) throw nameConflict('directory')
    const content = body.contentBase64 === undefined ? body.content ?? '' : Buffer.from(body.contentBase64, 'base64')
    const bytes = Buffer.byteLength(content)
    annotate({ bytes })
    if (req.account) {
      if (bytes > MAX_ACCOUNT_FILE_BYTES) throw httpError(413, 'Ce fichier dépasse la limite de 25 Mo.')
      const delta = bytes - (st?.size ?? 0)
      if (delta > 0) {
        const quota = accountQuotaBytes()
        let used = 0
        for (const space of req.account.workspaces) {
          used += await dirSize(path.resolve(space.path), quota - used)
          if (used + delta > quota) throw httpError(413, 'Quota de stockage personnel atteint. Supprimez d’anciens fichiers avant de réessayer.')
        }
      }
    }
    await fsp.mkdir(path.dirname(abs), { recursive: true })
    try {
      await fsp.writeFile(abs, content, { flag: body.create ? 'wx' : 'w' })
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw httpError(409, 'Une note porte déjà ce nom.')
      throw error
    }
    return { ok: true }
  })

  app.post('/api/fs/mkdir', async (req) => {
    const body = req.body as { ws?: string; path?: string }
    const ws = workspace(req, body.ws)
    const abs = filePath(ws, body.path ?? '')
    const st = await fsp.stat(abs).catch(() => null)
    if (st?.isFile()) throw nameConflict('file')
    await fsp.mkdir(abs, { recursive: true })
    return { ok: true }
  })

  app.post('/api/fs/touch', async (req) => {
    const body = req.body as { ws?: string; path?: string }
    const ws = workspace(req, body.ws)
    const abs = filePath(ws, body.path ?? '')
    await fsp.mkdir(path.dirname(abs), { recursive: true })
    const st = await fsp.stat(abs).catch(() => null)
    if (st?.isDirectory()) throw nameConflict('directory')
    if (!st?.isFile()) await fsp.writeFile(abs, '', 'utf8')
    return { ok: true }
  })

  app.post('/api/fs/rename', async (req) => {
    const body = req.body as { ws?: string; from?: string; to?: string }
    const ws = workspace(req, body.ws)
    const from = filePath(ws, body.from ?? '')
    const to = resolveInWorkspace(ws, body.to ?? '')
    await fsp.mkdir(path.dirname(to), { recursive: true })
    await fsp.rename(from, to)
    return { ok: true }
  })

  app.delete('/api/fs/delete', async (req) => {
    const body = req.body as { ws?: string; path?: string }
    const ws = workspace(req, body.ws)
    const abs = filePath(ws, body.path ?? '')
    if (abs === path.resolve(ws.root)) throw httpError(400, 'Impossible de supprimer la racine de l’espace.')
    await fsp.rm(abs, { recursive: true })
    return { ok: true }
  })
}

function contentDisposition(kind: 'inline' | 'attachment', name: string): string {
  const asciiName = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')
  return `${kind}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(name)}`
}

function mimeOf(ext: string): string {
  const m: Record<string, string> = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    svg: 'image/svg+xml',
    pdf: 'application/pdf',
    docx: docxMime,
    woff2: 'font/woff2',
    ttf: 'font/ttf'
  }
  return m[ext] ?? 'application/octet-stream'
}
