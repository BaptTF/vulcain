import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { WebSocket } from 'ws'
import { dimension, elapsed, isSlow, traces, type Fields, type Sink, type Trace } from './logging.js'

type RequestLog = Trace & { reportedStatus?: number }
const contexts = new WeakMap<FastifyRequest, RequestLog>()

export function reportedStatus(req: FastifyRequest, status: number) {
  const context = contexts.get(req)
  if (context) context.reportedStatus = status
}

const reasons: Record<number, Fields['reason']> = {
  400: 'invalid_input', 401: 'access_denied', 403: 'access_denied', 404: 'not_found', 405: 'method_not_allowed',
  408: 'timeout', 409: 'conflict', 413: 'invalid_input', 415: 'invalid_input', 429: 'rate_limit', 504: 'timeout'
}

function report(context: RequestLog, status: number, interrupted = false) {
  const { fields, write, error } = context
  const duration_ms = elapsed(context.start)
  const slow = isSlow(duration_ms)
  const route = fields.route ?? ''
  const outcome = interrupted ? 'disconnected' : status >= 500 ? 'error' : status >= 400 ? 'rejected' : 'success'
  const success = outcome === 'success'
  if (success && !slow && (route === '/healthz' || route === '/api/health/ready' || route === '/*')) return
  // Studio, chat and identity have their own business outcomes, including failures
  // after HTTP 200/302. Keep routine reads, autosaves and transport details in debug.
  const quiet = (fields.method === 'GET' && route !== '/api/fs/download') || fields.method === 'HEAD' || route === '/mcp' ||
    route.startsWith('/api/chat') || route.startsWith('/api/studio/') || route.startsWith('/auth/') ||
    route.startsWith('/api/agent-keys') || (fields.method === 'PUT' && route === '/api/fs/file')
  const level = interrupted ? 'info' : context.reportedStatus === status ? 'debug' :
    status >= 500 ? 'error' : status === 404 ? 'info' : status >= 400 ? 'warn' : slow || !quiet ? 'info' : 'debug'
  const reason = interrupted ? 'client_closed' : fields.reason ?? reasons[status]
  write(level, 'http.request', { ...fields, outcome, reason, status, duration_ms, slow }, error)
}

export function registerRequestLogs(app: FastifyInstance, write: Sink) {
  app.addHook('onSend', async (req, reply, payload) => {
    if (req.account && req.routeOptions.url?.startsWith('/api/') && reply.statusCode < 400) {
      reply.header('server-timing', `app;dur=${reply.elapsedTime.toFixed(2)}`)
    }
    return payload
  })
  app.addHook('onRequest', (req, reply, done) => {
    const route = req.routeOptions.url ?? 'unmatched'
    const fields: Fields = {
      request_id: req.id, method: dimension('method', req.method), route,
      transport: req.ws ? 'websocket' : route === '/mcp' ? 'mcp_http' : 'http'
    }
    const context = { write, fields, start: performance.now() }
    contexts.set(req, context)
    // Both SSE and MCP take ownership of the raw response via reply.hijack().
    reply.raw.setHeader('x-request-id', req.id)
    const finish = () => {
      reply.raw.off('close', close)
      report(context, reply.raw.statusCode)
    }
    const close = () => {
      reply.raw.off('finish', finish)
      if (!req.ws) report(context, reply.raw.headersSent ? reply.raw.statusCode : 499, true)
    }
    reply.raw.once('finish', finish)
    reply.raw.once('close', close)
    traces.run(context, done)
  })
  // A body parser can resume on a different async resource than onRequest.
  app.addHook('preHandler', (req, _reply, done) => traces.run(contexts.get(req)!, done))
  app.addHook('onError', (req, _reply, error, done) => {
    const context = contexts.get(req)
    if (context) context.error = error
    done()
  })
}

export function observeSocket(req: FastifyRequest, socket: WebSocket) {
  const context = contexts.get(req)
  if (!context) return
  socket.once('close', close_code => {
    const interrupted = ![1000, 1001, 1005, 4001].includes(close_code)
    context.write(interrupted ? 'warn' : 'debug', 'socket.closed', {
      ...context.fields, close_code, duration_ms: elapsed(context.start),
      outcome: interrupted ? 'disconnected' : 'success'
    })
  })
}
