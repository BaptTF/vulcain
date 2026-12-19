import { toUSVString } from 'node:util'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Postgres } from '../db/connection.js'
import { reportedStatus } from '../http-logging.js'
import { annotate } from '../logging.js'
import type { Action } from './contract.js'
import { registerMcp } from './mcp.js'
import type { Browser } from './render-page.js'
import { studioService } from './service.js'
import { CourseStore, StudioError } from './store.js'

export function registerStudio(app: FastifyInstance, db?: Postgres, browser?: Browser) {
  const store = new CourseStore(db)
  const service = (req: FastifyRequest, receivePdf?: (pdf: Buffer) => void) =>
    studioService(req.account ? store.scoped(req.account) : store, { browser, receivePdf })
  app.addHook('onClose', async () => store.close())
  app.post<{ Params: { action: Action } }>('/api/studio/:action', { bodyLimit: 1024 * 1024 }, async (req, reply) => {
    const controller = new AbortController()
    reply.raw.once('close', () => controller.abort())
    reply.header('cache-control', 'no-store')
    annotate({ action: req.params.action })
    try {
      let file: Buffer | undefined
      const wantsPdf = req.params.action === 'read_page' && req.headers.accept?.split(',').some(type => type.trim() === 'application/pdf')
      const run = service(req, wantsPdf ? pdf => { file = pdf } : undefined)
      const result = await run(req.params.action, req.body, controller.signal)
      if (!file || !('format' in result) || result.format !== 'pdf') return result
      if (result.url) reply.header('x-vulcain-source', encodeURIComponent(result.url))
      return reply.type('application/pdf').header('content-disposition', 'attachment; filename="document.pdf"')
        .header('x-content-type-options', 'nosniff').header('x-vulcain-title', encodeURIComponent(toUSVString(result.title)))
        .send(file)
    } catch (e) {
      reportedStatus(req, e instanceof StudioError ? e.statusCode : 500)
      if (e instanceof StudioError) return reply.code(e.statusCode).send({ error: e.message })
      return reply.code(500).send({ error: 'Impossible de traiter cette demande. Vérifiez la disponibilité de l’espace de travail.' })
    }
  })
  registerMcp(app, service)
}
