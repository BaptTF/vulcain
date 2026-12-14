import { createApp } from './app.js'
import { loadConfig } from './config.js'
import { log } from './logging.js'

let stage: 'setup' | 'listen' = 'setup'
try {
  const app = await createApp()
  const { server } = loadConfig()
  const host = process.env.VULCAIN_HOST || server.host
  const port = Number(process.env.VULCAIN_PORT || server.port)
  stage = 'listen'
  await app.listen({ host, port })

  let stopping = false
  function stop(signal: 'SIGTERM' | 'SIGINT') {
    if (stopping) return
    stopping = true
    log('info', 'server.stopping', { signal })
    const deadline = setTimeout(() => {
      log('error', 'server.close_failed', { signal, reason: 'timeout' })
      process.exit(1)
    }, 25_000)
    deadline.unref()
    void app.close().catch(error => {
      log('error', 'server.close_failed', { signal }, error)
      process.exitCode = 1
    })
  }
  process.once('SIGTERM', () => stop('SIGTERM'))
  process.once('SIGINT', () => stop('SIGINT'))
} catch (error) {
  log('error', 'server.start_failed', { stage }, error)
  process.exitCode = 1
}
