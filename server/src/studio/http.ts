import { toUSVString } from 'node:util'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { Postgres } from '../db/connection.js'
import { reportedStatus } from '../http-logging.js'
import { annotate } from '../logging.js'
import type { Action, StudioStreamEvent } from './contract.js'
import { registerMcp } from './mcp.js'
import type { Browser } from './render-page.js'
import { studioService, type ServiceOptions } from './service.js'
import { CourseStore, StudioError } from './store.js'

const fallbackError = 'Impossible de traiter cette demande. Vérifiez la disponibilité de l’espace de travail.'
const heartbeatMs = () => Number(process.env.VULCAIN_SSE_HEARTBEAT_MS) || 15000

export function registerStudio(app: FastifyInstance, db?: Postgres, browser?: Browser) {
  const store = new CourseStore(db)
  const service = (req: FastifyRequest, extra: ServiceOptions = {}) =>
    studioService(req.account ? store.scoped(req.account) : store, { browser, ...extra })
  app.addHook('onClose', async () => store.close())
  const handle = async (action: Action, req: FastifyRequest, reply: FastifyReply) => {
    const controller = new AbortController()
    reply.raw.once('close', () => controller.abort())
    reply.header('cache-control', 'no-store')
    annotate({ action })
    const accepts = (mime: string) => req.headers.accept?.split(',').some(type => type.split(';')[0].trim() === mime)
    if (accepts('text/event-stream')) {
      reply.hijack()
      const send = (chunk: string) => {
        if (!reply.raw.destroyed && !reply.raw.writableEnded) reply.raw.write(chunk)
      }
      const write = (event: StudioStreamEvent) => send(`data: ${JSON.stringify(event)}\n\n`)
      reply.raw.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-store',
        'x-accel-buffering': 'no'
      })
      // Proxies close silent responses (Cloudflare after about 100 s) while the model writes JSON.
      const heartbeat = setInterval(() => send(': ping\n\n'), heartbeatMs())
      try {
        const result = await service(req, { onEvent: write })(action, req.body, controller.signal)
        write({ type: 'result', data: result })
      } catch (e) {
        const status = e instanceof StudioError ? e.statusCode : 500
        reportedStatus(req, status)
        write({ type: 'error', status, error: e instanceof StudioError ? e.message : fallbackError })
      } finally {
        clearInterval(heartbeat)
        if (!reply.raw.destroyed && !reply.raw.writableEnded) reply.raw.end()
      }
      return
    }
    try {
      let file: Buffer | undefined
      const wantsPdf = action === 'read_page' && accepts('application/pdf')
      const run = service(req, wantsPdf ? { receivePdf: pdf => { file = pdf } } : {})
      const result = await run(action, req.body, controller.signal)
      if (!file || !('format' in result) || result.format !== 'pdf') return result
      if (result.url) reply.header('x-vulcain-source', encodeURIComponent(result.url))
      return reply.type('application/pdf').header('content-disposition', 'attachment; filename="document.pdf"')
        .header('x-content-type-options', 'nosniff').header('x-vulcain-title', encodeURIComponent(toUSVString(result.title)))
        .send(file)
    } catch (e) {
      reportedStatus(req, e instanceof StudioError ? e.statusCode : 500)
      if (e instanceof StudioError) return reply.code(e.statusCode).send({ error: e.message })
      return reply.code(500).send({ error: fallbackError })
    }
  }
  // Page images for the vision inventory exceed the default body limit.
  app.post('/api/studio/index_document', { bodyLimit: 24 * 1024 * 1024 }, (req, reply) => handle('index_document', req, reply))
  app.post<{ Params: { action: Action } }>('/api/studio/:action', { bodyLimit: 1024 * 1024 }, (req, reply) => handle(req.params.action, req, reply))
  registerMcp(app, service)
}
