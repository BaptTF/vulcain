#!/usr/bin/env node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const repoRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const parent = process.env.VULCAIN_HOME || os.tmpdir()
fs.mkdirSync(parent, { recursive: true })
const home = fs.mkdtempSync(path.join(parent, 'vulcain-ui-'))
const port = process.env.VULCAIN_PORT || '7399'
const baseUrl = process.env.BASE_URL || `http://127.0.0.1:${port}`

const env = {
  ...process.env,
  HOME: home,
  PI_CODING_AGENT_DIR: path.join(home, 'pi'),
  VULCAIN_HOME: home,
  VULCAIN_WORKSPACES: path.join(home, 'workspaces'),
  VULCAIN_PORT: port,
  VULCAIN_CHAT_BACKEND: 'fake',
  BASE_URL: baseUrl,
  PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH || undefined
}

async function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { env, stdio: 'inherit' })
    child.on('error', reject)
    child.on('exit', code => resolve(code))
  })
}

function waitForServer(timeoutMs) {
  const deadline = Date.now() + timeoutMs
  return new Promise((resolve, reject) => {
    const tick = async () => {
      try {
        const res = await fetch(`${baseUrl}/api/meta`)
        if (res.ok) return resolve()
      } catch {}
      if (Date.now() > deadline) return reject(new Error(`server not ready on ${baseUrl}`))
      setTimeout(tick, 300)
    }
    tick()
  })
}

// fresh home so bootstrap writes the config
const bootstrapCode = await run('node', [path.join(repoRoot, 'scripts', 'bootstrap.mjs')])
if (bootstrapCode !== 0) process.exit(bootstrapCode ?? 1)

// build the UI test fixture in a fresh workspace each run
const notesWs = path.join(home, 'workspaces', 'notes')
fs.rmSync(notesWs, { recursive: true, force: true })
fs.mkdirSync(notesWs, { recursive: true })
fs.writeFileSync(
  path.join(notesWs, 'welcome.md'),
  `# Bienvenue dans Vulcain\n\n- Créez des notes en **markdown**, la preview est dans la barre d'onglets.\n- Créez un fichier \`.typ\` pour écrire du Typst et exporter des PDF propres.\n- Le chat à droite parle à votre agent pi (configuré via bifrost).\n`
)

const server = spawn('node', [path.join(repoRoot, 'server', 'dist', 'index.js')], { env, stdio: 'inherit' })
let exitCode = 1
try {
  await waitForServer(20000)
  const spec = process.env.UI_SPEC
    ? path.resolve(repoRoot, process.env.UI_SPEC)
    : path.join(repoRoot, 'test', 'ui', 'ui.spec.mjs')
  exitCode = process.env.UI_SPEC ? 0 : await run('node', [path.join(repoRoot, 'test', 'ui', 'studio.spec.mjs')])
  if (exitCode === 0) exitCode = await run('node', [spec])
} catch (e) {
  console.error('[test-ui]', e.message)
} finally {
  server.kill('SIGTERM')
}
process.exit(exitCode ?? 1)
