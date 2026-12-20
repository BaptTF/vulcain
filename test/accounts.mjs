import assert from 'node:assert/strict'
import { createHash, generateKeyPairSync, randomUUID, sign } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import Fastify from 'fastify'
import WebSocket from 'ws'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { createApp } from '../server/dist/app.js'
import { authConfig } from '../server/dist/auth.js'
import { PiChatBackend } from '../server/dist/chat.js'
import { loadConfig } from '../server/dist/config.js'
import { createLog } from '../server/dist/logging.js'
import { syncPiModels } from '../server/dist/pisync.js'
import { withPublicFiles } from './links.mjs'

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'vulcain-identities-'))
process.env.VULCAIN_HOME = home
process.env.PI_CODING_AGENT_DIR = path.join(home, 'pi')
process.env.VULCAIN_CHAT_BACKEND = 'fake'
fs.mkdirSync(path.join(home, 'config'))
fs.writeFileSync(path.join(home, 'config/config.json'), JSON.stringify({ workspaces: [{ name: 'Shared', path: home }], tools: {} }))
const issuer = Fastify()
const signing = generateKeyPairSync('rsa', { modulusLength: 2048 })
const clientSecret = randomUUID().replaceAll('-', '')
let subject = 'teacher-a'
const codes = new Map()
const profiles = new Map()
const prompts = []
let base
let provider
const encode = obj => Buffer.from(JSON.stringify(obj)).toString('base64url')
issuer.get('/.well-known/openid-configuration', () => ({
  issuer: provider, authorization_endpoint: `${provider}/authorize`, token_endpoint: `${provider}/token`,
  jwks_uri: `${provider}/keys`, userinfo_endpoint: `${provider}/profile`, response_types_supported: ['code'],
  subject_types_supported: ['public'], id_token_signing_alg_values_supported: ['RS256'], code_challenge_methods_supported: ['S256']
}))
issuer.get('/keys', () => ({ keys: [{ ...signing.publicKey.export({ format: 'jwk' }), kid: 'test', alg: 'RS256', use: 'sig' }] }))
issuer.get('/authorize', ({ query }, reply) => {
  assert.equal(query.client_id, 'vulcain')
  assert.equal(query.redirect_uri, `${base}/auth/callback`)
  assert.equal(query.response_type, 'code')
  assert.equal(query.code_challenge_method, 'S256')
  assert.ok(query.state && query.nonce)
  const code = randomUUID()
  codes.set(code, { ...query, sub: subject })
  return reply.redirect(`${query.redirect_uri}?${new URLSearchParams({ code, state: query.state })}`)
})
issuer.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_req, text, done) => done(null, Object.fromEntries(new URLSearchParams(text))))
issuer.post('/token', ({ body, headers }) => {
  const data = codes.get(body.code)
  codes.delete(body.code)
  assert.ok(headers.authorization === `Basic ${Buffer.from(`vulcain:${clientSecret}`).toString('base64')}`)
  assert.equal(body.redirect_uri, data.redirect_uri)
  assert.equal(createHash('sha256').update(body.code_verifier).digest('base64url'), data.code_challenge)
  const now = Math.floor(Date.now() / 1000)
  const claims = { iss: provider, aud: 'vulcain', sub: data.sub, nonce: data.sub === 'invalid-nonce' ? randomUUID() : data.nonce, exp: now + 300, iat: now }
  const payload = `${encode({ alg: 'RS256', kid: 'test' })}.${encode(claims)}`
  const access = randomUUID()
  profiles.set(`Bearer ${access}`, { sub: data.sub, name: data.sub === 'teacher-a' ? 'Alice Martin' : 'Bob Richard', email: 'same@example.org' })
  return { token_type: 'Bearer', access_token: access, id_token: `${payload}.${sign('RSA-SHA256', Buffer.from(payload), signing.privateKey).toString('base64url')}` }
})
issuer.get('/profile', req => profiles.get(req.headers.authorization))
issuer.post('/v1/chat/completions', ({ body }, reply) => {
  prompts.push(body)
  const chunk = (delta, reason = null) => `data: ${JSON.stringify({
    id: 'notes', object: 'chat.completion.chunk', created: 1711551234, model: body.model,
    choices: [{ index: 0, delta, finish_reason: reason }]
  })}\n\n`
  return reply.type('text/event-stream').send(chunk({ role: 'assistant', content: 'A local lesson' }) + chunk({}, 'stop') + 'data: [DONE]\n\n')
})

const redirect = async (url, cookie) => {
  const res = await fetch(url, { redirect: 'manual', headers: cookie ? { cookie } : {} })
  assert.ok([302, 303].includes(res.status))
  return { url: new URL(res.headers.get('location'), base), cookie: res.headers.getSetCookie().map(h => h.split(';')[0]).join('; ') }
}
async function login(id) {
  subject = id
  const start = await redirect(`${base}/auth/login?returnTo=%2Fnotes`)
  const auth = await redirect(start.url)
  const end = await redirect(auth.url, start.cookie)
  assert.equal(end.url.href, `${base}/notes`)
  const headers = { cookie: end.cookie, origin: base }
  const session = await fetch(`${base}/api/session`, { headers }).then(r => r.json())
  assert.ok(session.user && session.marker)
  headers['x-vulcain-session'] = session.marker
  const request = async (route, body, method = body ? 'POST' : 'GET', expected = 200) => {
    const r = await fetch(base + route, { method, headers: body ? { ...headers, 'content-type': 'application/json' } : headers, body: JSON.stringify(body) })
    assert.equal(r.status, expected, `${method} ${route}`)
    if (route === '/api/meta' && r.ok) assert.match(r.headers.get('server-timing'), /^app;dur=\d+\.\d\d$/)
    return r.headers.get('content-type')?.includes('json') ? r.json() : r.text()
  }
  const socket = route => new Promise((resolve, reject) => {
    const ws = new WebSocket(base.replace(/^http/, 'ws') + route, { headers })
    ws.once('open', () => resolve(ws))
    ws.once('error', reject)
  })
  return { request, socket, session }
}

const server = Fastify()
await server.listen({ host: '127.0.0.1', port: 0 })
base = `http://127.0.0.1:${server.server.address().port}`
await server.close()
provider = await issuer.listen({ host: '127.0.0.1', port: 0 })
process.env.VULCAIN_AUTH = 'oidc'
delete process.env.VULCAIN_OIDC_CLIENT_SECRET
assert.throws(() => authConfig('0.0.0.0'), /incomplète/)
Object.assign(process.env, {
  VULCAIN_AUTH: 'oidc', VULCAIN_PUBLIC_URL: base, VULCAIN_OIDC_ISSUER: provider,
  VULCAIN_OIDC_CLIENT_ID: 'vulcain', VULCAIN_OIDC_CLIENT_SECRET: clientSecret
})
const eventsLog = []
const app = await createApp(createLog({ write: line => eventsLog.push(JSON.parse(line)) }, 'debug'))
const mcp = new Client({ name: 'accounts-test', version: '1' })
try {
  await app.listen({ host: '127.0.0.1', port: Number(new URL(base).port) })
  assert.equal((await fetch(`${base}/api/health/ready`)).status, 200)
  const unauthorized = await fetch(`${base}/api/meta`)
  assert.equal(unauthorized.status, 401)
  assert.equal(unauthorized.headers.get('server-timing'), null)
  assert.equal((await fetch(`${base}/api/session`).then(r => r.json())).user, null)
  for (const route of ['/api/chat', '/api/fs/file', '/api/studio/list_courses', '/api/workspaces', '/api/agent-keys', '/auth/logout', '/mcp']) {
    assert.equal((await fetch(base + route, { method: route === '/api/fs/file' ? 'PUT' : 'POST' })).status, 401, route)
  }
  assert.equal((await redirect(`${base}/auth/callback`)).url.search, '?auth=expired')
  for (const scenario of ['invalid-state', 'invalid-nonce']) {
    subject = scenario
    const start = await redirect(`${base}/auth/login`)
    const flow = await redirect(start.url)
    if (scenario === 'invalid-state') flow.url.searchParams.set('state', randomUUID())
    const result = await redirect(flow.url, start.cookie)
    assert.equal(result.url.search, '?auth=failed')
    const failure = eventsLog.findLast(e => e.event === 'auth.login')
    assert.equal(result.url.hash, `#ref=${failure.request_id}`)
    assert.equal(failure.stage, 'exchange')
    assert.ok(eventsLog.some(e => e.event === 'auth.redirect' && e.request_id === failure.login_id))
  }
  console.log('PASS closed by default, unauthenticated APIs, state, nonce and missing flow')
  const a = await login('teacher-a')
  const b = await login('teacher-b')
  assert.equal(a.session.user.name, 'Alice Martin')
  assert.notEqual(a.session.user.id, b.session.user.id)
  assert.deepEqual((await a.request('/api/meta')).workspaces, [{ name: 'Notes' }])
  await a.request('/api/workspaces', { create: true, name: 'Lycée' })
  assert.equal((await b.request('/api/meta')).workspaces.length, 1)
  await a.request('/api/meta/theme', { theme: 'dark' })
  assert.equal((await b.request('/api/meta')).theme, 'light')
  await b.request('/api/fs/browse', undefined, 'GET', 403)
  await a.request('/api/fs/tree?ws=__config__', undefined, 'GET', 404)
  console.log('PASS OIDC discovery, PKCE, signed identity, separate accounts and preferences')

  const workspace = 'Notes'
  await withPublicFiles(async () => {
    const args = { workspace, url: 'https://example.org/lesson', confirmed: true }
    await a.request('/api/studio/save_pdf', { ...args, workspace: 'Shared' }, 'POST', 404)
    const copy = await a.request('/api/studio/save_pdf', args)
    const download = `/api/fs/file?ws=Notes&path=${encodeURIComponent(copy.path)}`
    assert.match(await a.request(download), /^%PDF-/)
    await b.request(download, undefined, 'GET', 404)
  })
  const file = '/api/fs/file?ws=Notes&path=lesson.md'
  const get = '/api/studio/get_course'
  const chat = { workspace, sessionId: 'shared-name', messages: [{ role: 'user', content: 'A lesson on London' }] }
  const events = await b.socket('/api/chat/events')
  const watch = await b.socket('/api/watch?ws=Notes')
  const received = []
  events.on('message', msg => received.push(String(msg)))
  watch.on('message', msg => received.push(String(msg)))
  const note = { ws: workspace, path: 'lesson.md', content: 'Private notes' }
  await a.request('/api/fs/file', note, 'PUT')
  await b.request(file, undefined, 'GET', 404)
  const course = await a.request('/api/studio/create_course', { workspace, brief: 'Terminale LVA sur Londres', supports: [{
    id: 'london', kind: 'Document', title: 'London', publisher: 'Walks', note: 'Test PDF', url: 'https://example.org/lesson', sourceText: 'Private context from PDF'
  }] })
  await b.request(get, { workspace, id: course.id }, 'POST', 404)
  const ref = { workspace, id: course.id, revision: course.revision }
  await b.request('/api/studio/update_course', { ...ref, title: 'Other account' }, 'POST', 404)
  const plan = await a.request('/api/studio/plan_course', ref)
  await b.request('/api/studio/preview_plan', { ...ref, revision: plan.revision }, 'POST', 404)
  const built = await a.request('/api/studio/build_course', { ...ref, revision: plan.revision, confirmed: true })
  assert.doesNotMatch(built.documents.student, /Private context from PDF/)
  const exportArgs = { ...ref, revision: built.revision, confirmed: true }
  await b.request('/api/studio/export_documents', exportArgs, 'POST', 404)
  const copies = await a.request('/api/studio/export_documents', exportArgs)
  assert.ok(copies.files.student)
  await b.request(`/api/fs/file?ws=Notes&path=${encodeURIComponent(copies.files.student)}`, undefined, 'GET', 404)
  const wordArgs = { ...exportArgs, format: 'docx' }
  await b.request('/api/studio/export_documents', wordArgs, 'POST', 404)
  const word = await a.request('/api/studio/export_documents', wordArgs)
  for (const resource of ['file', 'download']) {
    const route = `/api/fs/${resource}?ws=Notes&path=${encodeURIComponent(word.files.student)}`
    await b.request(route, undefined, 'GET', 404)
    assert.equal((await a.request(route)).slice(0, 2), 'PK')
  }
  assert.deepEqual((await b.request('/api/studio/list_courses', { workspace })).courses, [])
  await a.request('/api/chat', chat)
  assert.deepEqual((await b.request('/api/chat/sessions?workspace=Notes')).sessions, [])
  await new Promise(resolve => setTimeout(resolve, 180))
  assert.deepEqual(received, [])
  await b.request('/api/fs/file', { ...note, content: 'Second account' }, 'PUT')
  await b.request('/api/chat', { ...chat, messages: [{ role: 'user', content: 'Other lesson' }] })
  await new Promise(resolve => setTimeout(resolve, 250))
  assert.ok(received.some(s => s.includes('lesson.md')))
  assert.ok(received.some(s => s.includes('session-done')))
  const history = '/api/chat/sessions/shared-name/messages?workspace=Notes'
  assert.ok(JSON.stringify(await a.request(history)).includes('A lesson on London'))
  assert.ok(!JSON.stringify(await b.request(history)).includes('A lesson on London'))
  assert.equal((await a.request(file)).content, note.content)
  await a.request('/api/fs/delete', { ws: workspace, path: '' }, 'DELETE', 400)
  process.env.VULCAIN_ACCOUNT_QUOTA_BYTES = '1024'
  try {
    await a.request('/api/fs/file', { ws: workspace, path: 'too-big.md', content: 'x'.repeat(2048) }, 'PUT', 413)
  } finally {
    delete process.env.VULCAIN_ACCOUNT_QUOTA_BYTES
  }
  console.log('PASS same workspace, file, course, thread, quota, root-delete guard and WebSocket separation')

  const key = await a.request('/api/agent-keys', { name: 'Preparation' })
  assert.deepEqual((await b.request('/api/agent-keys')).keys, [])
  await mcp.connect(new StreamableHTTPClientTransport(new URL('/mcp', base), { requestInit: { headers: { authorization: `Bearer ${key.token}` } } }))
  const listed = await mcp.callTool({ name: 'list_courses', arguments: { workspace } })
  assert.equal(listed.structuredContent.courses[0].id, course.id)
  await a.request(`/api/agent-keys/${key.id}`, undefined, 'DELETE')
  await assert.rejects(mcp.listTools())
  await b.request('/auth/logout', {})
  await b.request('/api/meta', undefined, 'GET', 401)
  await new Promise(resolve => setTimeout(resolve, 100))
  assert.equal(events.readyState, WebSocket.CLOSED)
  assert.equal(watch.readyState, WebSocket.CLOSED)
  const again = await login('teacher-a')
  assert.equal((await again.request(file)).content, note.content)
  assert.equal((await again.request(get, { workspace, id: course.id })).id, course.id)
  const actors = eventsLog.filter(e => e.event === 'auth.login' && e.outcome === 'success').map(e => e.actor_ref)
  assert.match(actors[0], /^[0-9a-f]{16}$/)
  assert.notEqual(actors[0], actors[1])
  assert.equal(actors[0], actors[2])
  const personal = eventsLog.find(e => e.event === 'studio.action' && e.transport === 'mcp_http')
  assert.equal(personal.actor_ref, actors[0])
  const download = eventsLog.find(e => e.route === '/api/fs/download' && e.actor_ref === actors[0])
  assert.equal(download.format, 'docx')
  assert.ok(download.bytes > 0)
  assert.equal(download.level, 'info')
  assert.ok(eventsLog.some(e => e.route === '/api/fs/file' && e.file_ref === download.file_ref && e.actor_ref === actors[0]))
  assert.ok(!eventsLog.some(e => e.actor_ref === actors[1] && e.workspace_ref === download.workspace_ref))
  assert.ok(eventsLog.some(e => e.event === 'http.request' && e.request_id === personal.request_id && e.route === '/mcp'))
  assert.match(personal.key_ref, /^[a-f0-9]{16}$/)
  for (const event of ['auth.key_created', 'auth.key_revoked']) {
    assert.ok(eventsLog.some(e => e.event === event && e.actor_ref === actors[0] && e.key_ref === personal.key_ref))
  }
  assert.ok(eventsLog.some(e => e.event === 'socket.closed' && e.actor_ref === actors[1] && e.close_code === 4001))
  assert.ok(!eventsLog.some(e => e.route === '/api/health/ready'))
  const logged = JSON.stringify(eventsLog)
  for (const value of [clientSecret, key.token, key.id, a.session.marker, a.session.user.id, a.session.user.name,
    course.id, note.path, note.content, chat.messages[0].content, 'teacher-a', 'teacher-b', 'shared-name']) {
    assert.ok(!logged.includes(value), 'private account data in logs')
  }
  console.log('PASS correlated OIDC and personal MCP diagnostics without identity, tokens or content')
  console.log('PASS personal MCP keys, logout, socket closure and returning account')
  if (process.env.VULCAIN_TEST_BROWSER === '1') {
    const { testAccounts } = await import('./ui/accounts.spec.mjs')
    await testAccounts(base, id => { subject = id })
  }
  fs.writeFileSync(path.join(home, 'config/config.json'), JSON.stringify({
    tools: {}, llm: { provider: {
      name: 'test-notes', api: 'openai-completions', apiKey: '-', baseUrl: `${provider}/v1`,
      models: [{ id: 'teacher', name: 'teacher', maxTokens: 4000 }]
    } }
  }))
  syncPiModels(loadConfig())
  const pi = new PiChatBackend()
  for (const id of ['one', 'two']) {
    const dir = path.join(home, id)
    fs.mkdirSync(dir)
    const chat = await pi.createSession(dir, 'shared-label', 'Notes', true)
    try {
      await chat.prompt(`Lesson ${id}`)
      assert.equal(prompts.length, id === 'one' ? 1 : 2)
      assert.equal(prompts.at(-1).tools?.length ?? 0, 0)
      if (id === 'two') assert.ok(!JSON.stringify(prompts.at(-1).messages).includes('Lesson one'))
    } finally {
      chat.dispose()
    }
  }
  console.log('PASS isolated Pi sessions with simulated model and no system tools')
} finally {
  await mcp.close()
  await app.close()
  await issuer.close()
}
