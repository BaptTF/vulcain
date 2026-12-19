import path from 'node:path'
import { fileURLToPath } from 'node:url'
import Fastify from 'fastify'
import fastifyStatic from '@fastify/static'
import fastifyWebsocket from '@fastify/websocket'
import { registerAuth } from './auth.js'
import { loadConfig } from './config.js'
import { openDatabase } from './db/connection.js'
import { registerFsApi } from './fs-api.js'
import { registerRequestLogs } from './http-logging.js'
import { defaultLog, elapsed, requestId, type Sink } from './logging.js'
import { registerWatchApi } from './watch.js'
import { registerChat } from './chat.js'
import { registerStudio } from './studio/http.js'
import { syncPiModels, syncSystemPrompt } from './pisync.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const webDist = path.resolve(here, '../../web/dist')

export async function createApp(write: Sink = defaultLog) {
  const start = performance.now()
  const cfg = loadConfig()
  const models = syncPiModels(cfg)
  const systemPromptFile = syncSystemPrompt(cfg)

  // Never let a framework serializer include the raw URL, headers or error.
  const app = Fastify({ logger: false, genReqId: requestId, requestIdHeader: false, bodyLimit: 64 * 1024 * 1024 })

  await app.register(fastifyWebsocket, { options: { maxPayload: 64 * 1024 * 1024 } })
  registerRequestLogs(app, write)
  const db = await openDatabase()
  if (db) app.addHook('onClose', () => db.$client.end())
  await registerAuth(app, process.env.VULCAIN_HOST || cfg.server.host, db)
  app.addHook('onListen', async () => {
    const address = app.server.address()
    write('info', 'server.ready', {
      port: address && typeof address !== 'string' ? address.port : undefined, duration_ms: elapsed(start),
      auth: process.env.VULCAIN_AUTH === 'oidc' ? 'oidc' : 'local',
      backend: process.env.VULCAIN_CHAT_BACKEND === 'fake' ? 'fake' : 'pi',
      models_synced: !!models?.changed, prompt_synced: !!systemPromptFile
    })
  })
  app.addHook('onClose', async () => write('info', 'server.closed'))
  registerFsApi(app)
  registerWatchApi(app)
  registerChat(app)
  registerStudio(app, db, cfg.tools?.camofox)

  app.setErrorHandler((err, _req, reply) => {
    const code = (err as { statusCode?: number })?.statusCode
    const status = code && Number.isInteger(code) && code >= 400 && code < 600 ? code : 500
    const message = status < 500 && err instanceof Error ? err.message : 'Impossible de traiter cette demande.'
    if (!reply.sent) reply.code(status).send({ error: message })
  })

  try {
    await app.register(fastifyStatic, { root: webDist })
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api') || req.url.startsWith('/auth')) {
        reply.code(404).send({ error: 'not found' })
      } else {
        reply.sendFile('index.html')
      }
    })
  } catch (error) {
    write('warn', 'server.api_only', {}, error)
  }

  return app
}
