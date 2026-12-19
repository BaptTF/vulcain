import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Postgres } from '../db/connection.js'
import { reportedStatus } from '../http-logging.js'
import { annotate } from '../logging.js'
import type { Action } from './contract.js'
import { registerMcp } from './mcp.js'
import { studioService } from './service.js'
import { CourseStore, StudioError } from './store.js'

export function registerStudio(app: FastifyInstance, db?: Postgres) {
  const store = new CourseStore(db)
  const service = (req: FastifyRequest) => studioService(req.account ? store.scoped(req.account) : store)
  app.addHook('onClose', async () => store.close())
  app.post<{ Params: { action: Action } }>('/api/studio/:action', { bodyLimit: 1024 * 1024 }, async (req, reply) => {
    const controller = new AbortController()
    reply.raw.once('close', () => controller.abort())
    reply.header('cache-control', 'no-store')
    annotate({ action: req.params.action })
    try {
      return await service(req)(req.params.action, req.body, controller.signal)
    } catch (e) {
      reportedStatus(req, e instanceof StudioError ? e.statusCode : 500)
      if (e instanceof StudioError) return reply.code(e.statusCode).send({ error: e.message })
      return reply.code(500).send({ error: 'Impossible de traiter cette demande. Vérifiez la disponibilité de l’espace de travail.' })
    }
  })
  registerMcp(app, service)
}
