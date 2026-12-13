import type { FastifyInstance } from 'fastify'
import type { Action } from './contract.js'
import { registerMcp } from './mcp.js'
import { studioService } from './service.js'
import { CourseStore, StudioError } from './store.js'

export function registerStudio(app: FastifyInstance) {
  const store = new CourseStore()
  const service = studioService(store)
  app.addHook('onClose', async () => store.close())
  app.post<{ Params: { action: Action } }>('/api/studio/:action', { bodyLimit: 1024 * 1024 }, async (req, reply) => {
    const controller = new AbortController()
    reply.raw.once('close', () => controller.abort())
    reply.header('cache-control', 'no-store')
    try {
      return await service(req.params.action, req.body, controller.signal)
    } catch (e) {
      if (e instanceof StudioError) return reply.code(e.statusCode).send({ error: e.message })
      return reply.code(500).send({ error: 'Impossible de traiter cette demande. Vérifiez la disponibilité de l’espace de travail.' })
    }
  })
  registerMcp(app, service)
}
