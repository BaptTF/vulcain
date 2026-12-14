import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { createMcp } from './mcp.js'
import { studioService } from './service.js'
import { CourseStore } from './store.js'
import { Accounts } from '../accounts.js'
import { authConfig } from '../auth.js'

const config = authConfig('127.0.0.1')
const store = new CourseStore()
const accounts = config && new Accounts(config.issuer, config.client)
const key = process.env.VULCAIN_AGENT_KEY
if (accounts && !accounts.byKey(key)) throw new Error('Clé personnelle Vulcain requise pour stdio.')
const server = createMcp(async (action, args, signal) => {
  const account = accounts?.byKey(key)
  if (accounts && !account) throw new Error('Clé révoquée ou expirée.')
  return studioService(account ? store.scoped(account) : store)(action, args, signal)
})
server.server.onclose = () => { accounts?.close(); store.close() }
await server.connect(new StdioServerTransport())
