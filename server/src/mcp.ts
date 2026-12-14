import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { ToolDefinition } from '@earendil-works/pi-coding-agent'
import type { McpServerConfig } from './config.js'
import { callRef, elapsed, isSlow, log, reference, toolFields, type Fields } from './logging.js'

const ENV_REF_RE = /\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g

/** Expand `${VAR}` references against `env`, replacing unset variables with an empty string. */
export function expandEnvVars(value: string, env: NodeJS.ProcessEnv = process.env): string {
  return value.replace(ENV_REF_RE, (_m, name: string) => env[name] ?? '')
}

function buildHeaders(cfg: McpServerConfig, env: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const headers: Record<string, string> = {}
  if (cfg.headers) {
    for (const [k, v] of Object.entries(cfg.headers)) {
      headers[k] = expandEnvVars(v, env)
    }
  }
  if (cfg.apiKey && !Object.keys(headers).some(k => k.toLowerCase() === 'authorization')) {
    const token = expandEnvVars(cfg.apiKey, env).trim()
    if (token) headers.Authorization = token.startsWith('Bearer ') ? token : `Bearer ${token}`
  }
  return headers
}

function normalizeSchema(schema: unknown): any {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) {
    return { type: 'object', properties: {} }
  }
  const obj = { ...(schema as Record<string, unknown>) }
  if (!obj.type) obj.type = 'object'
  if (obj.type === 'object' && !obj.properties) obj.properties = {}
  return obj
}

function formatMcpContent(raw: unknown): Array<{ type: 'text'; text: string }> {
  if (!Array.isArray(raw) || raw.length === 0) return [{ type: 'text', text: '' }]
  const blocks: Array<{ type: 'text'; text: string }> = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const block = item as Record<string, unknown>
    if (block.type === 'text' && typeof block.text === 'string') {
      blocks.push({ type: 'text', text: block.text })
    } else if (block.type === 'resource' && block.resource && typeof block.resource === 'object') {
      const res = block.resource as Record<string, unknown>
      const text = typeof res.text === 'string' ? res.text : JSON.stringify(res)
      blocks.push({ type: 'text', text })
    } else {
      blocks.push({ type: 'text', text: JSON.stringify(block) })
    }
  }
  return blocks.length > 0 ? blocks : [{ type: 'text', text: '' }]
}

interface ConnectedServer {
  name: string
  cfg: McpServerConfig
  client: Client
  tools: ToolDefinition[]
}

function peerFields(name: string): Fields {
  return { provider: name === 'bifrost' ? 'bifrost' : 'other', peer_ref: reference(name) }
}

export class McpRegistry {
  private fingerprint = ''
  private entries = new Map<string, ConnectedServer>()
  private loading: Promise<ToolDefinition[]> | null = null

  invalidate(): void {
    this.fingerprint = ''
    this.loading = null
    const prev = Array.from(this.entries.values())
    this.entries.clear()
    for (const entry of prev) {
      entry.client.close().catch(() => {})
    }
  }

  async close(): Promise<void> {
    this.fingerprint = ''
    this.loading = null
    const prev = Array.from(this.entries.values())
    this.entries.clear()
    await Promise.allSettled(prev.map(e => e.client.close()))
  }

  async getTools(
    servers: Record<string, McpServerConfig> | undefined,
    env: NodeJS.ProcessEnv = process.env
  ): Promise<ToolDefinition[]> {
    const validEntries = Object.entries(servers ?? {}).filter(
      ([, cfg]) => Boolean(cfg && typeof cfg.url === 'string' && cfg.url.trim())
    )
    if (validEntries.length === 0) {
      if (this.entries.size > 0) this.invalidate()
      return []
    }

    const fp = JSON.stringify(
      validEntries.map(([name, cfg]) => [name, expandEnvVars(cfg.url, env), buildHeaders(cfg, env)])
    )
    if (fp === this.fingerprint && this.entries.size > 0) {
      return this.collectTools()
    }
    if (fp === this.fingerprint && this.loading) {
      return this.loading
    }

    this.invalidate()
    this.fingerprint = fp
    const loadPromise = this.connectAll(validEntries, env)
    this.loading = loadPromise
    try {
      return await loadPromise
    } finally {
      if (this.loading === loadPromise) this.loading = null
    }
  }

  private collectTools(): ToolDefinition[] {
    const out: ToolDefinition[] = []
    for (const entry of this.entries.values()) {
      out.push(...entry.tools)
    }
    return out
  }

  private async connectClient(name: string, cfg: McpServerConfig, env: NodeJS.ProcessEnv): Promise<Client> {
    const url = new URL(expandEnvVars(cfg.url, env))
    const headers = buildHeaders(cfg, env)
    const transport = new StreamableHTTPClientTransport(url, {
      requestInit: Object.keys(headers).length > 0 ? { headers } : undefined
    })
    const client = new Client({ name: 'vulcain', version: '0.1.0' })
    await client.connect(transport)
    return client
  }

  private async callWithReconnect(
    entry: ConnectedServer,
    toolName: string,
    toolCallId: string,
    args: Record<string, unknown>,
    env: NodeJS.ProcessEnv
  ): Promise<Awaited<ReturnType<Client['callTool']>>> {
    const start = performance.now()
    const fields = { ...peerFields(entry.name), ...toolFields(toolName), call_ref: callRef(toolCallId) }
    let attempt = 1
    try {
      let result
      try {
        result = await entry.client.callTool({ name: toolName, arguments: args })
      } catch (err) {
        // One reconnect attempt handles Bifrost restarts or expired MCP sessions.
        log('warn', 'mcp.retry', { ...fields, attempt, duration_ms: elapsed(start) }, err)
        attempt++
        await entry.client.close().catch(() => {})
        entry.client = await this.connectClient(entry.name, entry.cfg, env)
        result = await entry.client.callTool({ name: toolName, arguments: args })
      }
      const duration_ms = elapsed(start)
      const slow = isSlow(duration_ms)
      log(result.isError ? 'warn' : slow || attempt > 1 ? 'info' : 'debug', 'mcp.call', {
        ...fields, duration_ms, slow, attempt, outcome: result.isError ? 'error' : 'success',
        reason: result.isError ? 'tool_failed' : undefined
      })
      return result
    } catch (err) {
      log('error', 'mcp.call', { ...fields, duration_ms: elapsed(start), attempt, outcome: 'error' }, err)
      throw err
    }
  }

  private async connectAll(
    entries: Array<[string, McpServerConfig]>,
    env: NodeJS.ProcessEnv
  ): Promise<ToolDefinition[]> {
    await Promise.all(
      entries.map(async ([name, cfg]) => {
        const start = performance.now()
        log('debug', 'mcp.connecting', peerFields(name))
        try {
          const client = await this.connectClient(name, cfg, env)
          const { tools: remoteTools } = await client.listTools()
          const entry: ConnectedServer = { name, cfg, client, tools: [] }
          entry.tools = remoteTools.map(tool => {
            const description = tool.description || `MCP tool ${tool.name} (${name})`
            const snippet = description.split('\n')[0].slice(0, 140)
            return {
              name: tool.name,
              label: tool.title || tool.name,
              description,
              promptSnippet: snippet,
              parameters: normalizeSchema(tool.inputSchema),
              execute: async (toolCallId, params) => {
                const args = params && typeof params === 'object' ? (params as Record<string, unknown>) : {}
                const result = await this.callWithReconnect(entry, tool.name, toolCallId, args, env)
                const content = formatMcpContent(result.content)
                if (result.isError) {
                  const msg = content.map(b => b.text).join('\n').trim() || `MCP tool ${tool.name} failed`
                  throw new Error(msg)
                }
                return { content, details: { server: name } }
              }
            } satisfies ToolDefinition
          })
          this.entries.set(name, entry)
          log('info', 'mcp.connected', { ...peerFields(name), tool_count: entry.tools.length, duration_ms: elapsed(start) })
        } catch (err) {
          log('warn', 'mcp.unavailable', { ...peerFields(name), duration_ms: elapsed(start) }, err)
        }
      })
    )
    if (this.entries.size === 0) {
      // Allow the next session to retry if all servers were temporarily unreachable.
      this.fingerprint = ''
    }
    return this.collectTools()
  }
}
