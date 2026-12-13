import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { createMcp } from './mcp.js'
import { studioService } from './service.js'
import { CourseStore } from './store.js'

const store = new CourseStore()
const server = createMcp(studioService(store))
server.server.onclose = () => store.close()
await server.connect(new StdioServerTransport())
