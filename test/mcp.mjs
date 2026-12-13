import assert from 'node:assert/strict'
import http from 'node:http'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { z } from 'zod'
import { expandEnvVars, McpRegistry } from '../server/src/mcp.ts'

async function startTestMcpServer(expectedAuth) {
  let seenAuth = ''
  const server = http.createServer(async (req, res) => {
    if (req.url !== '/mcp') {
      res.writeHead(404).end()
      return
    }
    seenAuth = String(req.headers.authorization ?? '')
    if (expectedAuth && seenAuth !== expectedAuth) {
      res.writeHead(401).end('unauthorized')
      return
    }
    const mcp = new McpServer({ name: 'test-mcp', version: '1.0.0' })
    mcp.registerTool(
      'echo_text',
      {
        title: 'Echo Text',
        description: 'Echo back a message',
        inputSchema: { message: z.string() }
      },
      async ({ message }) => ({
        content: [{ type: 'text', text: `echo:${message}` }]
      })
    )
    mcp.registerTool(
      'fail_tool',
      {
        description: 'Always returns an MCP tool error',
        inputSchema: {}
      },
      async () => ({
        isError: true,
        content: [{ type: 'text', text: 'boom' }]
      })
    )

    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined })
    await mcp.connect(transport)
    await transport.handleRequest(req, res)
    res.on('close', () => {
      transport.close().catch(() => {})
      mcp.close().catch(() => {})
    })
  })

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  return {
    url: `http://127.0.0.1:${port}/mcp`,
    getSeenAuth: () => seenAuth,
    close: () => new Promise(resolve => server.close(resolve))
  }
}

// 1. Env var expansion
assert.equal(expandEnvVars('Bearer ${TOK}', { TOK: 'abc123' }), 'Bearer abc123')
assert.equal(expandEnvVars('${MISSING}', {}), '')

// 2. Empty config returns no tools
const reg = new McpRegistry()
assert.deepEqual(await reg.getTools(undefined), [])
assert.deepEqual(await reg.getTools({}), [])

// 3. Connect to real Streamable HTTP MCP server with ${ENV_VAR} auth, list tools, execute success & error
const srv = await startTestMcpServer('Bearer secret-key-42')
try {
  const env = { TEST_MCP_KEY: 'secret-key-42' }
  const tools = await reg.getTools(
    {
      bifrost: { url: srv.url, apiKey: '${TEST_MCP_KEY}' },
      broken: { url: 'http://127.0.0.1:1/mcp' }
    },
    env
  )
  assert.equal(srv.getSeenAuth(), 'Bearer secret-key-42')
  assert.equal(tools.length, 2)
  const echo = tools.find(t => t.name === 'echo_text')
  const fail = tools.find(t => t.name === 'fail_tool')
  assert.ok(echo && fail)
  assert.equal(echo.label, 'Echo Text')

  const okRes = await echo.execute('call-1', { message: 'bonjour' })
  assert.equal(okRes.content[0].text, 'echo:bonjour')
  assert.deepEqual(okRes.details, { server: 'bifrost' })

  await assert.rejects(() => fail.execute('call-2', {}), /boom/)

  // Cached return on identical config
  const cached = await reg.getTools(
    {
      bifrost: { url: srv.url, apiKey: '${TEST_MCP_KEY}' },
      broken: { url: 'http://127.0.0.1:1/mcp' }
    },
    env
  )
  assert.equal(cached.length, 2)

  // Auth failure degrades gracefully to 0 tools without throwing
  const unauth = await reg.getTools({ bifrost: { url: srv.url, apiKey: 'wrong' } }, env)
  assert.deepEqual(unauth, [])
} finally {
  await reg.close()
  await srv.close()
}

console.log('test/mcp.mjs: all assertions passed')
