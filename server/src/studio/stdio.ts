import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { createMcp, observeRpc } from './mcp.js'
import { studioService } from './service.js'
import { CourseStore } from './store.js'
import { Accounts } from '../accounts.js'
import { authConfig } from '../auth.js'
import { loadConfig } from '../config.js'
import { openDatabase } from '../db/connection.js'
import { annotate, log, reference } from '../logging.js'

async function start() {
  const config = authConfig('127.0.0.1')
  const browser = loadConfig().tools?.camofox
  const db = await openDatabase()
  const store = new CourseStore(db)
  const accounts = config && new Accounts(config.issuer, config.client, db)
  const key = process.env.VULCAIN_AGENT_KEY
  const close = async () => { accounts?.close(); store.close(); await db?.$client.end() }
  if (accounts && !await accounts.byKey(key)) {
    await close()
    log('error', 'mcp.start_failed', { transport: 'mcp_stdio', reason: 'key_invalid' })
    process.exitCode = 1
    return
  }
  const server = createMcp(async (action, args, signal) => {
    const agent = await accounts?.byKey(key)
    if (accounts && !agent) {
      log('warn', 'studio.action', { action, outcome: 'rejected', reason: 'key_invalid' })
      throw new Error('Clé révoquée ou expirée.')
    }
    if (agent) annotate({ actor_ref: reference(agent.account.user.id), key_ref: reference(agent.keyId) })
    return studioService(agent ? store.scoped(agent.account) : store, { browser })(action, args, signal)
  })
  server.server.onclose = close
  await server.connect(observeRpc(new StdioServerTransport(), 'mcp_stdio'))
  log('info', 'mcp.ready', { transport: 'mcp_stdio', auth: accounts ? 'oidc' : 'local' })
}

try {
  await start()
} catch (error) {
  log('error', 'mcp.start_failed', { transport: 'mcp_stdio', stage: 'setup' }, error)
  process.exitCode = 1
}
