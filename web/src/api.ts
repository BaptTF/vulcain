import { connect, sessionFetch, withReference } from './identity'

export interface Meta {
  theme: 'dark' | 'light'
  workspaces: { name: string; root?: string }[]
  defaultWorkspace: string
}

export interface TreeEntry {
  name: string
  path: string
  type: 'file' | 'dir'
}

export async function request(url: string, init?: RequestInit) {
  const headers = new Headers(init?.headers)
  if (init?.body && !headers.has('content-type')) {
    headers.set('content-type', 'application/json')
  }
  const res = await sessionFetch(url, { ...init, headers })
  const id = res.headers.get('x-request-id')
  if (!res.ok) {
    let msg = `${res.status}`
    try {
      const body = await res.json()
      if (body?.error) msg = body.error
    } catch {}
    throw new Error(withReference(msg, id))
  }
  return res
}

export async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await request(url, init)
  const id = res.headers.get('x-request-id')
  const ct = res.headers.get('content-type') ?? ''
  if (ct.includes('application/json')) {
    const body = await res.json()
    if (url.startsWith('/api/studio/') && typeof body?.warning === 'string') body.warning = withReference(body.warning, id)
    return body as T
  }
  return undefined as T
}

export function getMeta(): Promise<Meta> {
  return req('/api/meta')
}

export function setTheme(theme: 'dark' | 'light'): Promise<void> {
  return req('/api/meta/theme', { method: 'POST', body: JSON.stringify({ theme }) })
}

export function getTree(ws: string): Promise<{ entries: TreeEntry[] }> {
  return req(`/api/fs/tree?ws=${encodeURIComponent(ws)}`)
}

export function fileUrl(ws: string, path: string): string {
  return `/api/fs/file?ws=${encodeURIComponent(ws)}&path=${encodeURIComponent(path)}`
}

export function downloadUrl(ws: string, path: string): string {
  return `/api/fs/download?ws=${encodeURIComponent(ws)}&path=${encodeURIComponent(path)}`
}

export async function readFile(ws: string, path: string): Promise<string> {
  const r = await sessionFetch(fileUrl(ws, path))
  if (!r.ok) throw new Error(withReference(`read failed ${r.status}`, r.headers.get('x-request-id')))
  const ct = r.headers.get('content-type') ?? ''
  if (ct.startsWith('application/json')) {
    const body = await r.json()
    return body.content ?? ''
  }
  return await r.text()
}

export async function readFileBytes(ws: string, path: string): Promise<Uint8Array | null> {
  const r = await sessionFetch(fileUrl(ws, path))
  if (!r.ok) return null
  return new Uint8Array(await r.arrayBuffer())
}

export function writeFile(ws: string, path: string, content: string, create?: boolean): Promise<void> {
  return req('/api/fs/file', { method: 'PUT', body: JSON.stringify({ ws, path, content, create }) })
}

export function writeFileBase64(ws: string, path: string, contentBase64: string, create?: boolean): Promise<void> {
  return req('/api/fs/file', { method: 'PUT', body: JSON.stringify({ ws, path, contentBase64, create }) })
}

export function mkdir(ws: string, path: string): Promise<void> {
  return req('/api/fs/mkdir', { method: 'POST', body: JSON.stringify({ ws, path }) })
}

export function touch(ws: string, path: string): Promise<void> {
  return req('/api/fs/touch', { method: 'POST', body: JSON.stringify({ ws, path }) })
}

export function rename(ws: string, from: string, to: string): Promise<void> {
  return req('/api/fs/rename', { method: 'POST', body: JSON.stringify({ ws, from, to }) })
}

export function remove(ws: string, path: string): Promise<void> {
  return req('/api/fs/delete', { method: 'DELETE', body: JSON.stringify({ ws, path }) })
}

export interface BrowseEntry {
  name: string
  type: 'dir'
}

export interface BrowseResult {
  root: string
  abs: string
  path: string
  entries: BrowseEntry[]
  isAtRoot: boolean
  sandboxed: boolean
}

export function browse(path: string): Promise<BrowseResult> {
  return req(`/api/fs/browse?path=${encodeURIComponent(path)}`)
}

export function browseMkdir(path: string): Promise<void> {
  return req('/api/fs/browse/mkdir', { method: 'POST', body: JSON.stringify({ path }) })
}

export function addWorkspace(name: string, path: string): Promise<void> {
  return req('/api/workspaces', { method: 'POST', body: JSON.stringify({ name, path }) })
}

export function createWorkspace(name: string): Promise<void> {
  return req('/api/workspaces', { method: 'POST', body: JSON.stringify({ name, create: true }) })
}

export function removeWorkspace(name: string): Promise<void> {
  return req(`/api/workspaces/${encodeURIComponent(name)}`, { method: 'DELETE' })
}

export interface ChatSessionInfo {
  id: string
  title?: string
  modified: string
  messageCount: number
}

export interface ChatSessionsList {
  sessions: ChatSessionInfo[]
  activeId?: string | null
}

export interface ChatMessageEntry {
  id: string
  parent_id: string | null
  format: string
  content: Record<string, unknown>
}

export interface ChatMessageRepo {
  headId?: string | null
  messages: ChatMessageEntry[]
}

export function listChatSessions(ws: string): Promise<ChatSessionsList> {
  return req(`/api/chat/sessions?workspace=${encodeURIComponent(ws)}`)
}

export function upsertChatSession(
  ws: string,
  id: string,
  patch?: { title?: string; status?: 'regular' | 'archived' }
): Promise<{ session: ChatSessionInfo }> {
  return req(`/api/chat/sessions/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify({ workspace: ws, ...patch })
  })
}

export function deleteChatSession(ws: string, id: string): Promise<void> {
  return req(`/api/chat/sessions/${encodeURIComponent(id)}?workspace=${encodeURIComponent(ws)}`, {
    method: 'DELETE'
  })
}

export function getChatMessages(ws: string, id: string): Promise<ChatMessageRepo> {
  return req(`/api/chat/sessions/${encodeURIComponent(id)}/messages?workspace=${encodeURIComponent(ws)}`)
}

export function putChatMessages(ws: string, id: string, repo: ChatMessageRepo): Promise<void> {
  return req(`/api/chat/sessions/${encodeURIComponent(id)}/messages`, {
    method: 'PUT',
    body: JSON.stringify({ workspace: ws, headId: repo.headId ?? null, messages: repo.messages })
  })
}

export function setActiveChatSession(ws: string, sessionId: string | null): Promise<void> {
  return req('/api/chat/active', {
    method: 'PUT',
    body: JSON.stringify({ workspace: ws, sessionId })
  })
}

export function abortChat(ws: string, sessionId?: string): Promise<void> {
  return req('/api/chat/abort', {
    method: 'POST',
    body: JSON.stringify({ workspace: ws, sessionId })
  })
}

export type ChatDoneEvent = {
  type: 'session-done'
  workspace: string
  sessionId: string
  title?: string
}

const chatEventListeners = new Set<(event: ChatDoneEvent) => void>()
let chatEventsSocket: WebSocket | undefined
let chatEventsRetry: number | undefined

function ensureChatEvents(): void {
  if (chatEventsSocket) return
  const socket = connect('/api/chat/events')
  chatEventsSocket = socket
  socket.addEventListener('message', ev => {
    let msg: ChatDoneEvent
    try {
      msg = JSON.parse(String(ev.data)) as ChatDoneEvent
    } catch {
      return
    }
    if (msg.type !== 'session-done' || !msg.workspace || !msg.sessionId) return
    for (const listener of chatEventListeners) listener(msg)
  })
  socket.addEventListener('close', () => {
    if (chatEventsSocket === socket) chatEventsSocket = undefined
    if (chatEventsRetry !== undefined) return
    chatEventsRetry = window.setTimeout(() => {
      chatEventsRetry = undefined
      if (chatEventListeners.size > 0) ensureChatEvents()
    }, 2000)
  })
}

export function subscribeChatEvents(listener: (event: ChatDoneEvent) => void): () => void {
  chatEventListeners.add(listener)
  ensureChatEvents()
  return () => {
    chatEventListeners.delete(listener)
  }
}
