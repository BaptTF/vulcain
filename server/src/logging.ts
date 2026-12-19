import { AsyncLocalStorage } from 'node:async_hooks'
import { createHmac, randomBytes } from 'node:crypto'
import { pino, type DestinationStream } from 'pino'
import { inputs } from './studio/contract.js'

const levels = ['debug', 'info', 'warn', 'error'] as const
type Level = typeof levels[number]
type Event =
  | 'server.ready' | 'server.stopping' | 'server.closed' | 'server.start_failed' | 'server.close_failed' | 'server.api_only'
  | 'bootstrap.ready' | 'bootstrap.failed' | 'bootstrap.extension_missing'
  | 'database.error' | 'database.migration_failed'
  | 'config.fallback' | 'config.restored' | 'config.backup_failed' | 'config.models_synced'
  | 'http.request' | 'socket.closed' | 'watch.error'
  | 'auth.redirect' | 'auth.login' | 'auth.logout' | 'auth.key_created' | 'auth.key_revoked'
  | 'studio.started' | 'studio.action'
  | 'chat.started' | 'chat.turn' | 'chat.tool_started' | 'chat.tool' | 'chat.resumed' | 'chat.abort' | 'chat.stream_error'
  | 'chat.waiting' | 'chat.model_fallback' | 'chat.persist_error' | 'chat.notify_error'
  | 'mcp.ready' | 'mcp.start_failed' | 'mcp.transport_error' | 'mcp.request'
  | 'mcp.connecting' | 'mcp.connected' | 'mcp.unavailable' | 'mcp.retry' | 'mcp.call'

// Accept only technical dimensions and measurements. Never serialize a request,
// an exception, model output or even an arbitrary "message" at any log level.
const dimensions = {
  transport: ['http', 'mcp_http', 'mcp_stdio', 'websocket'],
  method: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  rpc: ['initialize', 'ping', 'tools/list', 'tools/call', 'resources/list', 'resources/read', 'resources/templates/list', 'other'],
  outcome: ['success', 'rejected', 'error', 'fallback', 'cancelled', 'disconnected'],
  auth: ['local', 'oidc'],
  signal: ['SIGTERM', 'SIGINT'],
  backend: ['fake', 'pi'],
  engine: ['guided', 'model'],
  requested: ['auto', 'guided', 'model'],
  format: ['docx', 'markdown', 'pdf', 'zip'],
  document: ['student', 'teacher', 'assessment'],
  provider: ['bifrost', 'other', 'searxng', 'tavily'],
  tool: ['read', 'write', 'edit', 'bash', 'grep', 'find', 'ls', 'web_search', 'web_research', 'web_read',
    'browser_screenshot', 'brave-brave_web_search', 'other'],
  source: ['memory', 'backup', 'defaults'],
  stage: ['setup', 'listen', 'discovery', 'authorize', 'exchange', 'userinfo', 'session', 'model', 'tool', 'search', 'validation', 'storage'],
  reason: [
    'missing_config', 'invalid_config', 'origin_denied', 'session_missing', 'session_changed', 'flow_expired',
    'missing_subject', 'oidc_failed', 'mcp_disabled', 'key_invalid', 'invalid_action', 'invalid_input',
    'revision_conflict', 'not_found', 'precondition', 'no_provider', 'model_unavailable', 'provider_error',
    'timeout', 'empty_response', 'unexpected_url', 'invalid_json', 'invalid_schema', 'lesson_count',
    'unknown_support', 'length_limit', 'unexpected_stop', 'search_unavailable', 'client_closed',
    'agent_error', 'prompt_failed', 'tool_failed', 'abort_requested', 'session_replaced', 'persist_failed',
    'invalid_session', 'assistant_unavailable', 'access_denied', 'method_not_allowed', 'rate_limit',
    'unknown_workspace', 'file_missing', 'name_conflict', 'conflict', 'transport_failed', 'storage_unavailable'
  ],
  field: ['angles', 'axis', 'focus', 'question', 'finalTask', 'vocabulary', 'grammar', 'pronunciation',
    'lessons', 'title', 'goal', 'skills', 'activity', 'supportId', 'additionalSupportIds', 'input', 'items', 'printed', 'page', 'criteria', 'starter', 'steps',
    'instructions', 'answer', 'help', 'challenge', 'takeaway']
} as const
const counts = [
  'duration_ms', 'model_ms', 'first_text_ms', 'search_ms', 'status', 'provider_status', 'close_code', 'port', 'bytes',
  'revision', 'expected_revision', 'lessons', 'supports', 'results', 'tool_count', 'tool_errors',
  'input_tokens', 'output_tokens', 'cached_tokens', 'session_input_tokens', 'session_output_tokens',
  'session_cached_tokens', 'context_percent', 'attempt', 'index'
] as const
const references = [
  'request_id', 'login_id', 'turn_id', 'actor_ref', 'key_ref', 'workspace_ref', 'course_ref', 'file_ref',
  'model_ref', 'peer_ref', 'tool_ref', 'call_ref', 'thread_ref'
] as const
const flags = ['slow', 'persisted', 'web', 'models_synced', 'prompt_synced', 'config_created', 'prompt_created'] as const
export type Fields = {
  -readonly [K in keyof typeof dimensions]?: typeof dimensions[K][number]
} & Partial<Record<typeof counts[number], number>>
  & Partial<Record<typeof references[number], string>>
  & Partial<Record<typeof flags[number], boolean>>
  & { action?: keyof typeof inputs; route?: string }

export function dimension<K extends keyof typeof dimensions>(key: K, value: unknown) {
  return dimensions[key].find(item => item === value) as Fields[K]
}

function project(fields: Fields) {
  const values: Record<string, string | number | boolean> = {}
  for (const [key, value] of Object.entries(fields)) {
    if (typeof value === 'number' && Number.isFinite(value) && (counts as readonly string[]).includes(key)) values[key] = value
    if (typeof value === 'boolean' && (flags as readonly string[]).includes(key)) values[key] = value
    if (typeof value !== 'string') continue
    if (Object.hasOwn(dimensions, key) && dimension(key as keyof typeof dimensions, value)) values[key] = value
    if ((references as readonly string[]).includes(key) && /^[a-f0-9]{16}$/.test(value)) values[key] = value
    if (key === 'action' && Object.hasOwn(inputs, value)) values.action = value
    if (key === 'route' && /^[/a-z:*_-]{1,90}$/.test(value)) values.route = value
  }
  return values
}

const codes = new Set([
  'EACCES', 'EPERM', 'ENOENT', 'EEXIST', 'ENOSPC', 'ENOTDIR', 'EISDIR', 'EROFS', 'EMFILE', 'ENOSYS',
  'EADDRINUSE', 'EADDRNOTAVAIL', 'ETIMEDOUT', 'EPIPE', 'ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'EAI_AGAIN',
  'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT', 'ERR_SQLITE_ERROR', 'ERR_INVALID_URL', 'OIDC_INVALID_CONFIG',
  'FST_ERR_CTP_BODY_TOO_LARGE', 'FST_ERR_CTP_INVALID_JSON_BODY', 'FST_ERR_CTP_INVALID_MEDIA_TYPE',
  'OAUTH_JWT_CLAIM_COMPARISON_FAILED', 'OAUTH_JWT_TIMESTAMP_CHECK_FAILED', 'OAUTH_INVALID_RESPONSE',
  'OAUTH_RESPONSE_IS_NOT_JSON', 'OAUTH_AUTHORIZATION_RESPONSE_ERROR', 'OAUTH_RESPONSE_BODY_ERROR',
  'OAUTH_CALLBACK_ERROR', 'OAUTH_OPERATION_PROCESSING_FAILED', 'OAUTH_TIMEOUT', 'ERR_JWT_CLAIM_VALIDATION_FAILED'
])

// Only return a module and coordinates from Vulcain itself. The rest of a
// stack, including the exception message, may contain provider or user data.
const codeRoot = new URL('.', import.meta.url).href
const modules = new Set([
  'accounts', 'app', 'auth', 'chat', 'config', 'fs-api', 'index', 'mcp', 'pi-models', 'pisync', 'runtime', 'sessions', 'watch',
  'db/connection', 'db/migrate',
  'studio/assistant', 'studio/documents', 'studio/docx', 'studio/http', 'studio/mcp', 'studio/service', 'studio/store', 'studio/supports'
])
function errorSite(error: Error) {
  if (typeof error.stack !== 'string') return
  for (const frame of error.stack.split('\n    at ').slice(1, 12)) {
    const pos = frame.lastIndexOf(codeRoot)
    if (pos < 0) continue
    const location = frame.slice(pos + codeRoot.length).match(/^([a-z/-]{1,40})\.[jt]s:(\d{1,6}):(\d{1,6})\)?$/)
    if (location && modules.has(location[1])) return location.slice(1).join(':')
  }
}

function failure(error: unknown, internal: boolean) {
  if (!(error instanceof Error)) return {}
  const details = {
    error_kind: error instanceof SyntaxError ? 'syntax' : error instanceof TypeError ? 'type' :
      error instanceof RangeError ? 'range' : error.name === 'TimeoutError' ? 'timeout' : undefined,
    error_site: internal ? errorSite(error) : undefined,
    error_code: undefined as string | undefined,
    upstream_status: undefined as number | undefined
  }
  let cause: unknown = error
  for (let i = 0; i < 4 && cause instanceof Error; i++) {
    const { code, status } = cause as Error & { code?: unknown; status?: unknown }
    if (typeof code === 'string' && codes.has(code)) details.error_code ??= code
    const http = typeof code === 'number' ? code : status
    if (typeof http === 'number' && Number.isInteger(http) && http >= 400 && http < 600) details.upstream_status ??= http
    cause = cause.cause
  }
  if (cause instanceof Response) details.upstream_status ??= cause.status
  return details
}

export function createLog(destination: DestinationStream, level = process.env.VULCAIN_LOG_LEVEL ?? 'info') {
  const build = process.env.VULCAIN_REVISION
  const logger = pino({
    level: [...levels, 'silent'].includes(level) ? level : 'info',
    base: { service: 'vulcain', build: build && /^[0-9a-f]{40}$/.test(build) ? build.slice(0, 12) : undefined },
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: { level: label => ({ level: label }) }
  }, destination)
  return (severity: Level, event: Event, fields: Fields = {}, error?: unknown) => {
    if (!logger.isLevelEnabled(severity)) return
    try {
      logger[severity]({ event, ...project(fields), ...failure(error, severity === 'error') })
    } catch {
      // A broken sink must not turn a committed edit into a failed operation.
    }
  }
}

// A standalone MCP process must leave stdout exclusively to JSON-RPC.
export const defaultLog = createLog(process.stderr)
export type Sink = ReturnType<typeof createLog>
export type Trace = { write: Sink; fields: Fields; start: number; error?: unknown }
export const traces = new AsyncLocalStorage<Trace>()
export const requestId = () => randomBytes(8).toString('hex')
export const elapsed = (start: number) => Math.round(performance.now() - start)
const slowMs = Number(process.env.VULCAIN_LOG_SLOW_MS)
export const isSlow = (ms: number) => ms >= (Number.isFinite(slowMs) && slowMs > 0 ? slowMs : 2000)
const salt = randomBytes(32)
export const reference = (value: string) => createHmac('sha256', salt).update(value).digest('hex').slice(0, 16)
export const toolFields = (name: string): Fields => ({ tool: dimension('tool', name) ?? 'other', tool_ref: reference(name) })
export function callRef(id: string) {
  return reference(`${traces.getStore()?.fields.turn_id ?? ''}\0${id}`)
}

export function scoped<T>(fields: Fields, fn: () => T, write?: Sink) {
  const parent = traces.getStore()
  return traces.run({ write: write ?? parent?.write ?? defaultLog, start: performance.now(), fields: { ...parent?.fields, ...fields } }, fn)
}

export function annotate(fields: Fields, error?: unknown) {
  const scope = traces.getStore()
  if (!scope) return
  Object.assign(scope.fields, fields)
  if (error !== undefined) scope.error = error
}

export function log(level: Level, event: Event, fields: Fields = {}, error?: unknown) {
  const scope = traces.getStore()
  const write = scope?.write ?? defaultLog
  write(level, event, { ...scope?.fields, ...fields }, error ?? scope?.error)
}
