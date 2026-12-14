import { createApp } from './app.js'
import { loadConfig } from './config.js'

const app = await createApp()
const { server } = loadConfig()
const host = process.env.VULCAIN_HOST || server.host
const port = Number(process.env.VULCAIN_PORT || server.port)
await app.listen({ host, port })
console.log(`[vulcain] listening on http://${host}:${port}`)
