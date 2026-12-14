import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import Fastify from 'fastify'
import { createApp } from '../server/dist/app.js'
import { registerChat } from '../server/dist/chat.js'
import { observeTurn } from '../server/dist/chat-logging.js'
import { registerRequestLogs } from '../server/dist/http-logging.js'
import { createLog, requestId, scoped } from '../server/dist/logging.js'

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'vulcain-logs-test-'))
const canary = 'PRIVATE_DO_NOT_LOG'
const workspace = `Notes ${canary}`
const root = path.join(home, canary)
Object.assign(process.env, {
  VULCAIN_HOME: home, PI_CODING_AGENT_DIR: path.join(home, 'pi'), VULCAIN_CHAT_BACKEND: 'fake',
  VULCAIN_HOST: '127.0.0.1', VULCAIN_AUTH: 'local'
})
for (const key of ['VULCAIN_PUBLIC_URL', 'VULCAIN_OIDC_ISSUER', 'VULCAIN_OIDC_CLIENT_SECRET', 'VULCAIN_OIDC_CLIENT_ID']) delete process.env[key]
fs.mkdirSync(root)
fs.mkdirSync(path.join(home, 'config'))
fs.writeFileSync(path.join(home, 'config/config.json'), JSON.stringify({ workspaces: [{ name: workspace, path: root }] }))

const entries = []
const sink = { write: line => entries.push(JSON.parse(line)) }
const write = createLog(sink, 'debug')
const byEvent = name => entries.filter(e => e.event === name)
const byId = (id, name) => byEvent(name).filter(e => e.request_id === id)
const until = async condition => {
  for (let i = 0; i < 350; i++) {
    if (condition()) return
    await wait(20)
  }
  assert.fail('Expected log was not emitted')
}
const app = await createApp(write)
const fake = Fastify({ genReqId: requestId })
try {
  const levels = createLog(sink, 'warn')
  levels('info', 'server.ready')
  createLog(sink, 'silent')('error', 'server.start_failed')
  assert.equal(entries.length, 0)
  const err = Object.assign(new Error(canary), { code: 'ENOSPC', details: canary })
  levels('error', 'server.start_failed', { url: canary, headers: { cookie: canary }, reason: canary, status: canary }, err)
  assert.equal(entries[0].error_code, 'ENOSPC')
  assert.equal(entries[0].reason, undefined)
  assert.equal(entries[0].status, undefined)
  const brokenSink = createLog({ write() { throw new Error(canary) } })
  assert.doesNotThrow(() => brokenSink('error', 'server.start_failed', {}, err))
  const nested = new Error(canary, { cause: new Error(canary, { cause: err }) })
  nested.stack = `Error: ${canary}\n    at load (${new URL('../server/dist/chat.js', import.meta.url)}:124:8)`
  levels('error', 'server.start_failed', {}, nested)
  assert.equal(entries.at(-1).error_code, 'ENOSPC')
  assert.equal(entries.at(-1).error_site, 'chat:124:8')
  console.log('PASS levels and allowlisted diagnostics')

  const stalled = requestId()
  await scoped({ request_id: stalled, turn_id: stalled }, async () => {
    const observer = observeTurn(performance.now(), 5)
    const toolCall = { toolName: 'read', toolCallId: canary }
    observer.event({ type: 'tool_call', toolCall })
    await wait(25)
    observer.event({ type: 'tool_result', toolCall })
    await wait(25)
    observer.end()
  }, write)
  assert.equal(byId(stalled, 'chat.waiting').length, 1)
  assert.equal(byId(stalled, 'chat.waiting')[0].call_ref, byId(stalled, 'chat.tool')[0].call_ref)
  assert.equal(byId(stalled, 'chat.waiting')[0].stage, 'tool')
  console.log('PASS a stalled tool produces a single correlated checkpoint')

  app.get('/api/test/:value', async () => { throw err })
  const base = await app.listen({ host: '127.0.0.1', port: 0 })
  const headers = { 'x-request-id': canary, authorization: `Bearer ${canary}`, cookie: `user=${canary}` }
  const request = async (url, payload) => {
    const r = await app.inject({ url, method: payload ? 'POST' : 'GET', payload, headers })
    const id = r.headers['x-request-id']
    assert.match(id, /^[a-f0-9]{16}$/)
    return { id, status: r.statusCode, body: r.json() }
  }
  const health = await request('/healthz')
  assert.equal(byId(health.id, 'http.request').length, 0)
  const failed = await request(`/api/test/${canary}?token=${canary}`)
  assert.equal(failed.status, 500)
  assert.doesNotMatch(failed.body.error, new RegExp(canary))
  assert.equal(byId(failed.id, 'http.request').length, 1)
  const [record] = byId(failed.id, 'http.request')
  assert.equal(record.route, '/api/test/:value')
  assert.equal(record.level, 'error')
  assert.equal(record.error_code, 'ENOSPC')
  const unknown = await request(`/api/studio/${canary}`, {})
  assert.equal(unknown.status, 404)
  assert.equal(byId(unknown.id, 'studio.action')[0].reason, 'invalid_action')
  const created = await request('/api/studio/create_course', { workspace, brief: canary })
  const ref = { workspace, id: created.body.id, revision: created.body.revision }
  const planned = await request('/api/studio/plan_course', { ...ref, engine: 'guided' })
  const [plan] = byId(planned.id, 'studio.action')
  assert.equal(plan.outcome, 'success')
  assert.equal(plan.engine, 'guided')
  assert.equal(plan.requested, 'guided')
  assert.equal(plan.course_ref, byId(created.id, 'studio.action')[0].course_ref)
  const conflict = await request('/api/studio/plan_course', ref)
  assert.equal(byId(conflict.id, 'studio.action')[0].reason, 'revision_conflict')
  assert.equal(byId(conflict.id, 'studio.action')[0].revision, planned.body.revision)
  assert.equal(byId(conflict.id, 'http.request')[0].level, 'debug')
  assert.equal(entries.filter(e => e.request_id === conflict.id && e.level === 'warn').length, 1)
  const search = await request('/api/studio/search_supports', { web: true, query: canary })
  assert.equal(byId(search.id, 'studio.action')[0].outcome, 'fallback')
  assert.equal(byId(search.id, 'studio.action')[0].reason, 'no_provider')
  console.log('PASS server-issued references, HTTP errors, studio revisions, quiet probes and guided fallback')

  const chat = async (url, sessionId, content, signal) => {
    const response = await fetch(`${url}/api/chat`, {
      method: 'POST', headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({ workspace, sessionId, messages: [{ role: 'user', content }] }), signal
    })
    assert.equal(response.status, 200)
    const id = response.headers.get('x-request-id')
    assert.match(id, /^[a-f0-9]{16}$/)
    return { id, response }
  }
  const thread = canary + '-thread'
  const first = await chat(base, thread, `slow ${canary}`)
  const [second, other] = await Promise.all([chat(base, thread, canary), chat(base, canary + '-other', canary)])
  await Promise.all([first, second, other].map(r => r.response.text()))
  await until(() => byId(first.id, 'chat.turn').length && byId(other.id, 'chat.turn').length)
  const [turn] = byId(first.id, 'chat.turn')
  assert.equal(turn.outcome, 'success')
  assert.equal(turn.persisted, true)
  assert.equal(turn.tool_count, 1)
  assert.ok(turn.first_text_ms <= turn.duration_ms)
  assert.equal(turn.session_output_tokens, 7)
  assert.equal(byId(first.id, 'chat.tool')[0].tool, 'read')
  assert.equal(byId(second.id, 'chat.resumed')[0].turn_id, turn.turn_id)
  assert.equal(byId(second.id, 'chat.turn').length, 0)
  assert.notEqual(byId(other.id, 'chat.turn')[0].thread_ref, turn.thread_ref)
  assert.equal(byId(first.id, 'http.request').length, 1)
  const aborted = await chat(base, thread, 'slow stop')
  const parallel = await chat(base, 'second-thread', 'slow keep')
  await request('/api/chat/abort', { workspace, sessionId: thread })
  const retry = await chat(base, thread, 'immediate retry')
  const [out, replay] = await Promise.all([aborted.response.text(), retry.response.text(), parallel.response.text()])
  assert.doesNotMatch(out, /immediate retry/)
  assert.match(replay, /immediate retry/)
  await until(() => byId(aborted.id, 'chat.turn').length && byId(retry.id, 'chat.turn').length && byId(parallel.id, 'chat.turn').length)
  assert.equal(byId(aborted.id, 'chat.turn')[0].outcome, 'cancelled')
  assert.equal(byId(retry.id, 'chat.turn')[0].persisted, true)
  assert.equal(byId(parallel.id, 'chat.turn')[0].outcome, 'success')
  const history = await request(`/api/chat/sessions/${thread}/messages?workspace=${encodeURIComponent(workspace)}`)
  assert.doesNotMatch(JSON.stringify(history.body.messages), /slow stop/)
  assert.match(JSON.stringify(history.body.messages), /immediate retry/)
  assert.equal(byEvent('chat.abort').at(-1).turn_id, aborted.id)
  console.log('PASS parallel chat, reconnect without duplicated turns, immediate retry after cancellation')

  const disconnect = new AbortController()
  const background = await chat(base, 'disconnected', 'slow background', disconnect.signal)
  disconnect.abort()
  await until(() => byId(background.id, 'chat.turn').length)
  assert.equal(byId(background.id, 'http.request').length, 1)
  assert.equal(byId(background.id, 'http.request')[0].outcome, 'disconnected')
  assert.equal(byId(background.id, 'chat.turn')[0].persisted, true)
  console.log('PASS disconnected SSE client is distinct from a cancelled or failed producer')

  registerRequestLogs(fake, write)
  registerChat(fake, {
    async createSession() {
      let listener
      return {
        isStreaming: false,
        subscribe(fn) { listener = fn; return () => {} },
        async prompt() {
          listener({ type: 'tool_result', toolCall: { toolName: canary, toolCallId: canary, isError: true, result: canary } })
          throw new Error('PRIVATE_PROVIDER_FAILURE')
        },
        dispose() {}
      }
    }
  })
  const broken = await chat(await fake.listen({ host: '127.0.0.1', port: 0 }), undefined, canary)
  const streamError = await broken.response.text()
  assert.match(streamError, new RegExp(`Réf. ${broken.id}`))
  assert.doesNotMatch(streamError, /PRIVATE_PROVIDER_FAILURE/)
  const [failedTurn] = byId(broken.id, 'chat.turn')
  assert.equal(failedTurn.outcome, 'error')
  assert.equal(failedTurn.reason, 'prompt_failed')
  assert.equal(failedTurn.tool_errors, 1)
  assert.equal(byId(broken.id, 'chat.tool')[0].tool, 'other')
  for (const entry of entries) {
    assert.equal(entry.service, 'vulcain')
    assert.ok(Number.isFinite(Date.parse(entry.time)))
  }
  const serialized = JSON.stringify(entries)
  for (const value of [canary, home, ref.id, 'PRIVATE_PROVIDER_FAILURE', 'file contents here', 'authorization', 'cookie', 'stack']) {
    assert.ok(!serialized.includes(value), 'sensitive value in a log')
  }
  console.log('PASS stream failure after HTTP 200, no free text, credentials, paths or document IDs in debug')
} finally {
  await Promise.all([app.close(), fake.close()])
  fs.rmSync(home, { recursive: true, force: true })
}
