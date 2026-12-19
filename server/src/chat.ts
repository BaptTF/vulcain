import { createAgentSession, createExtensionRuntime, ModelRuntime, SessionManager, SettingsManager } from '@earendil-works/pi-coding-agent'
import type { AgentSession, AgentSessionEvent, ResourceLoader } from '@earendil-works/pi-coding-agent'
import { createUIMessageStream, pipeUIMessageStreamToResponse } from 'ai'
import fs from 'node:fs'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { WebSocket } from 'ws'
import { workspaceConfig } from './accounts.js'
import { bindSocket } from './auth.js'
import { observeTurn } from './chat-logging.js'
import { findWorkspace, loadConfig, type ResolvedWorkspace, type VulcainConfig } from './config.js'
import { annotate, log, reference, type Fields } from './logging.js'
import { McpRegistry } from './mcp.js'
import { syncPiModels } from './pisync.js'
import { openModelRuntime } from './runtime.js'
import {
  SessionIdError,
  persistCompletedTurn,
  readActive,
  readMeta,
  readUi,
  rebuildTranscript,
  sessionPiDir,
  upsertSession,
  writeActive,
  writeUi,
  withSessionLock,
  listSessions as listStoredSessions,
  deleteSession as deleteStoredSession,
  type AssistantPart,
  type StoredRepo,
  type TurnRecord
} from './sessions.js'

export interface ToolCallInfo {
  toolCallId: string
  toolName: string
  title?: string
  kind?: string
  status?: 'pending' | 'in_progress' | 'completed' | 'failed'
  args?: unknown
  result?: unknown
  isError?: boolean
}

export type ChatSessionEvent =
  | { type: 'text_delta'; contentIndex: number; delta: string }
  | { type: 'reasoning_delta'; delta: string }
  | { type: 'tool_call'; toolCall: ToolCallInfo }
  | { type: 'tool_call_update'; toolCall: ToolCallInfo }
  | { type: 'tool_result'; toolCall: ToolCallInfo }
  | { type: 'done' }
  | { type: 'error'; message: string }

export interface ChatUsage {
  inputTokens: number
  outputTokens: number
  cachedInputTokens?: number
  totalTokens: number
}

export interface ChatContextUsage {
  tokens: number | null
  contextWindow: number
  percent: number | null
}

export interface ChatSessionInfo {
  id: string
  title?: string
  modified: string
  messageCount: number
}

export interface ChatSession {
  readonly sessionId: string
  readonly isStreaming: boolean
  readonly modelFields?: Pick<Fields, 'provider' | 'model_ref'>
  prompt(text: string): Promise<void>
  abort(): Promise<void>
  subscribe(listener: (event: ChatSessionEvent) => void): () => void
  commands(): Promise<{ name: string; description?: string }[]>
  getUsage(): { usage: ChatUsage; contextUsage: ChatContextUsage }
  dispose(): void
}

export interface ChatBackend {
  createSession(cwd: string, threadId?: string, wsName?: string, personal?: boolean): Promise<ChatSession>
  listSessions?(wsName: string, cwd: string): Promise<ChatSessionInfo[]>
  /** Drop the cached model catalog so the next session reads models.json again. */
  refreshModels?(): void
  close?(): Promise<void>
}

const KIND_BY_TOOL: Record<string, string> = {
  read: 'read',
  write: 'edit',
  edit: 'edit',
  bash: 'bash',
  grep: 'search',
  find: 'search',
  ls: 'search',
  web_search: 'search',
  web_research: 'fetch',
  web_read: 'fetch',
  browser_screenshot: 'other'
}

function titleFor(toolName: string, args: unknown): string | undefined {
  if (!args || typeof args !== 'object') return undefined
  const argPath = (args as Record<string, unknown>).path
  if (typeof argPath === 'string') return `${toolName} ${argPath}`
  const cmd = (args as Record<string, unknown>).command
  if (typeof cmd === 'string') return `${toolName} ${cmd.slice(0, 60)}`
  const query = (args as Record<string, unknown>).query
  if (typeof query === 'string') return `${toolName} "${query.slice(0, 60)}"`
  return undefined
}

function textFromResult(result: unknown): string {
  if (result === null || result === undefined) return ''
  if (typeof result === 'string') return result
  if (typeof result !== 'object') return JSON.stringify(result)
  const content = (result as Record<string, unknown>).content
  if (Array.isArray(content)) {
    return content
      .map(block =>
        block && typeof block === 'object' && (block as { type?: string }).type === 'text'
          ? String((block as { text?: string }).text ?? '')
          : ''
      )
      .join('')
  }
  return JSON.stringify(result).slice(0, 50000)
}

const MAX_OUTPUT_CHARS = 50000

class PiChatSession implements ChatSession {
  constructor(private readonly session: AgentSession) {}

  get modelFields(): ChatSession['modelFields'] {
    const model = this.session.model
    if (model) return { provider: model.provider === 'bifrost' ? 'bifrost' : 'other', model_ref: reference(model.id) }
  }

  get sessionId(): string {
    return this.session.sessionId
  }

  get isStreaming(): boolean {
    return this.session.isStreaming
  }

  async prompt(text: string): Promise<void> {
    await this.session.prompt(text)
  }

  async abort(): Promise<void> {
    await this.session.abort()
  }

  subscribe(listener: (event: ChatSessionEvent) => void): () => void {
    return this.session.subscribe((event: AgentSessionEvent) => {
      switch (event.type) {
        case 'message_update': {
          const ev = event.assistantMessageEvent
          if (ev.type === 'text_delta') {
            listener({ type: 'text_delta', contentIndex: ev.contentIndex, delta: ev.delta })
          } else if (ev.type === 'thinking_delta') {
            listener({ type: 'reasoning_delta', delta: ev.delta })
          } else if (ev.type === 'toolcall_end') {
            const args = ev.toolCall.arguments
            listener({
              type: 'tool_call',
              toolCall: {
                toolCallId: ev.toolCall.id,
                toolName: ev.toolCall.name,
                title: titleFor(ev.toolCall.name, args),
                kind: KIND_BY_TOOL[ev.toolCall.name] ?? 'other',
                status: 'pending',
                args
              }
            })
          } else if (ev.type === 'error') {
            listener({ type: 'error', message: 'agent_error' })
          }
          break
        }
        case 'tool_execution_start': {
          listener({
            type: 'tool_call_update',
            toolCall: {
              toolCallId: event.toolCallId,
              toolName: event.toolName,
              args: event.args,
              status: 'in_progress'
            }
          })
          break
        }
        case 'tool_execution_end': {
          const text = textFromResult(event.result).slice(0, MAX_OUTPUT_CHARS)
          listener({
            type: 'tool_result',
            toolCall: {
              toolCallId: event.toolCallId,
              toolName: event.toolName,
              status: event.isError ? 'failed' : 'completed',
              isError: event.isError,
              result: text
            }
          })
          break
        }
        case 'agent_settled': {
          listener({ type: 'done' })
          break
        }
      }
    })
  }

  async commands(): Promise<{ name: string; description?: string }[]> {
    const out: { name: string; description?: string }[] = []
    for (const command of this.session.extensionRunner.getRegisteredCommands()) {
      out.push({ name: command.invocationName, description: command.description })
    }
    for (const template of this.session.promptTemplates) {
      out.push({ name: template.name, description: template.description })
    }
    for (const skill of this.session.resourceLoader.getSkills().skills) {
      out.push({ name: `skill:${skill.name}`, description: skill.description })
    }
    return out
  }

  getUsage(): { usage: ChatUsage; contextUsage: ChatContextUsage } {
    const stats = this.session.getSessionStats()
    const context = this.session.getContextUsage()
    return {
      usage: {
        inputTokens: stats.tokens.input,
        outputTokens: stats.tokens.output,
        cachedInputTokens: stats.tokens.cacheRead,
        totalTokens: stats.tokens.total
      },
      contextUsage: context
        ? { tokens: context.tokens, contextWindow: context.contextWindow, percent: context.percent }
        : { tokens: null, contextWindow: 0, percent: null }
    }
  }

  dispose(): void {
    this.session.dispose()
  }
}

function personalResources(): ResourceLoader {
  const runtime = createExtensionRuntime()
  return {
    getExtensions: () => ({ extensions: [], errors: [], runtime }),
    getSkills: () => ({ skills: [], diagnostics: [] }),
    getPrompts: () => ({ prompts: [], diagnostics: [] }),
    getThemes: () => ({ themes: [], diagnostics: [] }),
    getAgentsFiles: () => ({ agentsFiles: [] }),
    getSystemPrompt: () => 'Tu aides un professeur d’anglais à préparer et améliorer ses notes. Réponds dans la langue de la demande. Propose un texte prêt à copier. Tu ne peux ni ouvrir ni modifier les fichiers. Ne demande pas de données personnelles sur les élèves. Cite les sources de tes recherches.',
    getSystemPromptSource: () => undefined,
    getAppendSystemPrompt: () => [],
    getAppendSystemPromptSources: () => [],
    extendResources: () => {},
    reload: async () => {}
  }
}

export class PiChatBackend implements ChatBackend {
  private modelRuntime: ModelRuntime | null = null
  private modelRuntimePromise: Promise<ModelRuntime> | null = null
  private runtimeEpoch = 0
  private cachedEpoch = -1
  private readonly mcpRegistry = new McpRegistry()

  close() {
    return this.mcpRegistry.close()
  }

  refreshModels(): void {
    this.runtimeEpoch += 1
    this.modelRuntime = null
    this.modelRuntimePromise = null
    this.mcpRegistry.invalidate()
  }

  private async getModelRuntime(): Promise<ModelRuntime> {
    const epoch = this.runtimeEpoch
    if (this.modelRuntime && this.cachedEpoch === epoch) return this.modelRuntime
    if (this.modelRuntimePromise && this.cachedEpoch === epoch) return this.modelRuntimePromise
    this.cachedEpoch = epoch
    this.modelRuntimePromise = openModelRuntime().then(runtime => {
      if (this.runtimeEpoch === epoch) this.modelRuntime = runtime
      if (this.cachedEpoch === epoch) this.modelRuntimePromise = null
      return runtime
    })
    return this.modelRuntimePromise
  }

  async createSession(cwd: string, threadId?: string, _wsName?: string, personal = false): Promise<ChatSession> {
    const modelRuntime = await this.getModelRuntime()
    let sessionManager: SessionManager | undefined
    if (threadId) {
      const dir = sessionPiDir(cwd, threadId)
      fs.mkdirSync(dir, { recursive: true })
      const infos = await SessionManager.list(cwd, dir)
      if (infos.length > 0) {
        sessionManager = SessionManager.open(infos[0].path, dir, cwd)
      } else {
        sessionManager = SessionManager.create(cwd, dir)
      }
    }
    const config = loadConfig()
    const provider = config.llm?.provider
    const modelId = Array.isArray(provider?.models) && provider.models[0]?.id
    const model = personal && modelId ? modelRuntime.getModel(String(provider?.name ?? 'custom'), modelId) : undefined
    if (personal && !model) throw new Error('Aucun modèle configuré.')
    const mcpTools = await this.mcpRegistry.getTools(config.tools?.mcpServers)
    const customTools = personal ? mcpTools.filter(t => t.name === 'brave-brave_web_search') : mcpTools
    const { session, modelFallbackMessage } = await createAgentSession({
      cwd,
      modelRuntime,
      ...(personal ? {
        model, settingsManager: SettingsManager.inMemory(), resourceLoader: personalResources(),
        tools: customTools.map(t => t.name), sessionManager: sessionManager ?? SessionManager.inMemory(cwd)
      } : {}),
      ...(customTools.length > 0 ? { customTools } : {}),
      ...(sessionManager ? { sessionManager } : {})
    })
    if (modelFallbackMessage) log('warn', 'chat.model_fallback', { outcome: 'fallback', reason: 'model_unavailable' })
    return new PiChatSession(session)
  }
}

interface FakeState {
  created: number
  promptCount: number
  title?: string
}

class FakeChatSession implements ChatSession {
  private listeners = new Set<(event: ChatSessionEvent) => void>()
  private disposed = false
  private aborted = false
  private streaming = false

  constructor(private readonly cwd: string, private readonly state: FakeState) {}

  get sessionId(): string {
    return `fake-${this.state.created}`
  }

  get isStreaming(): boolean {
    return this.streaming
  }

  private emit(event: ChatSessionEvent): void {
    for (const listener of this.listeners) listener(event)
  }

  private async pause(slow: boolean): Promise<void> {
    if (!slow) return
    for (let i = 0; i < 8; i += 1) {
      if (this.aborted) return
      await new Promise(resolve => setTimeout(resolve, 80))
    }
  }

  async prompt(text: string): Promise<void> {
    this.aborted = false
    this.streaming = true
    this.state.promptCount += 1
    if (!this.state.title) {
      this.state.title = `echo: ${text.slice(0, 40)}`
    }
    const slow = /^\s*slow\b/i.test(text)
    try {
      await this.pause(slow)
      if (this.aborted) return
      const prefix = `echo: ${text}`
      const chunks = [prefix.slice(0, 6), prefix.slice(6)]
      for (const delta of chunks) {
        this.emit({ type: 'text_delta', contentIndex: 0, delta })
        await this.pause(slow)
        if (this.aborted) return
      }
      const filePath = `${this.cwd}/welcome.md`
      this.emit({
        type: 'tool_call',
        toolCall: {
          toolCallId: 't1',
          toolName: 'read',
          title: `Read ${filePath}`,
          kind: 'read',
          status: 'pending',
          args: { path: filePath }
        }
      })
      await this.pause(slow)
      if (this.aborted) return
      this.emit({
        type: 'tool_result',
        toolCall: { toolCallId: 't1', toolName: 'read', status: 'completed', result: 'file contents here' }
      })
      await this.pause(slow)
      if (this.aborted) return
      this.emit({ type: 'text_delta', contentIndex: 1, delta: 'après lecture' })
      this.emit({ type: 'done' })
    } finally {
      this.streaming = false
    }
  }

  async abort(): Promise<void> {
    this.aborted = true
    this.streaming = false
  }

  subscribe(listener: (event: ChatSessionEvent) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  async commands(): Promise<{ name: string; description?: string }[]> {
    return [
      { name: 'model', description: 'Changer de modèle' },
      { name: 'compact', description: 'Compacter la session' }
    ]
  }

  getUsage(): { usage: ChatUsage; contextUsage: ChatContextUsage } {
    return {
      usage: { inputTokens: 42, outputTokens: 7, cachedInputTokens: 10, totalTokens: 49 },
      contextUsage: { tokens: 12000, contextWindow: 200000, percent: 6.129 }
    }
  }

  dispose(): void {
    this.disposed = true
  }
}

class FakeChatBackend implements ChatBackend {
  private readonly sessions = new Map<string, FakeChatSession>()
  private readonly threads = new Map<string, FakeState>()

  private threadKey(cwd: string, threadId?: string): string {
    return threadId ? `${cwd}::${threadId}` : cwd
  }

  async createSession(cwd: string, threadId?: string): Promise<ChatSession> {
    let state: FakeState
    const key = this.threadKey(cwd, threadId)
    if (threadId) {
      state = this.threads.get(key) ?? { created: this.threads.size + 1, promptCount: 0 }
      this.threads.set(key, state)
    } else {
      state = { created: this.sessions.size + 1, promptCount: 0 }
    }
    const existing = this.sessions.get(key)
    if (existing) {
      existing.dispose()
      this.sessions.delete(key)
    }
    const session = new FakeChatSession(cwd, state)
    this.sessions.set(key, session)
    return session
  }

  async listSessions(_wsName: string): Promise<ChatSessionInfo[]> {
    const now = new Date().toISOString()
    return [...this.threads.entries()].map(([id, state]) => ({
      id,
      title: state.title || undefined,
      modified: now,
      messageCount: state.promptCount
    }))
  }
}

interface ChatRequestBody {
  workspace?: string
  sessionId?: string
  reset?: boolean
  messages?: {
    role?: string
    content?: string | Array<{ type?: string; text?: string }>
    parts?: Array<{ type?: string; text?: string }>
  }[]
}

class TurnBuilder {
  userText = ''
  private readonly parts: AssistantPart[] = []
  private textPart: AssistantPart | null = null
  private reasoningPart: AssistantPart | null = null
  private readonly tools = new Map<string, AssistantPart>()

  apply(event: ChatSessionEvent): void {
    switch (event.type) {
      case 'text_delta':
        this.reasoningPart = null
        if (!this.textPart) {
          this.textPart = { type: 'text', text: '' }
          this.parts.push(this.textPart)
        }
        this.textPart.text = `${this.textPart.text ?? ''}${event.delta}`
        break
      case 'reasoning_delta':
        this.textPart = null
        if (!this.reasoningPart) {
          this.reasoningPart = { type: 'reasoning', text: '' }
          this.parts.push(this.reasoningPart)
        }
        this.reasoningPart.text = `${this.reasoningPart.text ?? ''}${event.delta}`
        break
      case 'tool_call': {
        this.textPart = null
        this.reasoningPart = null
        const part: AssistantPart = {
          type: `tool-${event.toolCall.toolName}`,
          toolCallId: event.toolCall.toolCallId,
          toolName: event.toolCall.toolName,
          state: 'input-available',
          input: event.toolCall.args
        }
        this.tools.set(event.toolCall.toolCallId, part)
        this.parts.push(part)
        break
      }
      case 'tool_result': {
        const part = this.tools.get(event.toolCall.toolCallId)
        if (!part) break
        part.state = event.toolCall.isError ? 'output-error' : 'output-available'
        if (event.toolCall.isError) part.errorText = String(event.toolCall.result ?? '')
        else part.output = event.toolCall.result
        break
      }
      default:
        break
    }
  }

  toTurn(): TurnRecord {
    return { userText: this.userText, assistantParts: this.parts }
  }
}

function lastUserText(body: ChatRequestBody): string | undefined {
  const messages = body.messages ?? []
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i]
    if (message?.role !== 'user') continue
    if (Array.isArray(message.parts)) {
      const text = message.parts
        .filter(part => part?.type === 'text')
        .map(part => part.text ?? '')
        .join('')
      if (text.trim()) return text
    }
    const content = message.content
    if (typeof content === 'string' && content.trim()) return content
    if (Array.isArray(content)) {
      const text = content
        .filter(part => part?.type === 'text')
        .map(part => part.text ?? '')
        .join('')
      if (text.trim()) return text
    }
    return undefined
  }
  return undefined
}

const SESSION_TTL_MS = 20 * 60 * 1000
const SESSION_SWEEP_MS = 5 * 60 * 1000
const HEARTBEAT_MS = 15_000

interface LiveTurn {
  id: string
  aborted: boolean
  stats?: ReturnType<ChatSession['getUsage']>
  session: ChatSession
  turn: TurnBuilder
  events: ChatSessionEvent[]
  listeners: Set<(event: ChatSessionEvent) => void>
  promptPromise: Promise<void>
}

async function streamLiveToReply(reply: FastifyReply, live: LiveTurn): Promise<void> {
  const session = live.session
  const errorText = `L’assistant n’a pas pu répondre. Réf. ${live.id}`
  const stream = createUIMessageStream({
    async execute({ writer }) {
      const write = (part: Parameters<typeof writer.write>[0]): void => {
        if (reply.raw.destroyed) return
        try {
          writer.write(part)
        } catch {
          // client gone; generation continues in the background
        }
      }
      write({ type: 'start' })
      const beat = setInterval(() => {
        write({ type: 'message-metadata', messageMetadata: { custom: { keepalive: true } } })
      }, HEARTBEAT_MS)
      beat.unref()
      let textId: string | undefined
      let textContentIndex: number | undefined
      let textSeq = 0
      let reasoningId: string | undefined
      let reasoningSeq = 0
      let finished = false
      const closeText = () => {
        if (!textId) return
        write({ type: 'text-end', id: textId })
        textId = undefined
        textContentIndex = undefined
      }
      const closeReasoning = () => {
        if (!reasoningId) return
        write({ type: 'reasoning-end', id: reasoningId })
        reasoningId = undefined
      }
      const closeParts = () => {
        closeReasoning()
        closeText()
      }
      const ensureText = (contentIndex: number) => {
        closeReasoning()
        if (textId && textContentIndex !== contentIndex) closeText()
        if (textId) return
        textId = `text-${textSeq}`
        textSeq += 1
        textContentIndex = contentIndex
        write({ type: 'text-start', id: textId })
      }
      const ensureReasoning = () => {
        closeText()
        if (reasoningId) return
        reasoningId = `reasoning-${reasoningSeq}`
        reasoningSeq += 1
        write({ type: 'reasoning-start', id: reasoningId })
      }
      const finish = (outcome: 'completed' | 'failed' | 'aborted', error?: string) => {
        if (finished) return
        finished = true
        closeParts()
        if (outcome === 'completed') {
          const { usage, contextUsage } = live.stats ??= session.getUsage()
          write({ type: 'message-metadata', messageMetadata: { custom: { usage, contextUsage } } })
        }
        try {
          writer.setOutcome(
            outcome === 'completed'
              ? { status: 'completed' }
              : outcome === 'aborted'
                ? { status: 'aborted' }
                : { status: 'failed', error }
          )
        } catch {}
        if (outcome !== 'aborted') write({ type: 'finish', finishReason: outcome === 'failed' ? 'error' : 'stop' })
      }
      const handle = (event: ChatSessionEvent) => {
        switch (event.type) {
          case 'text_delta':
            ensureText(event.contentIndex)
            write({ type: 'text-delta', id: textId!, delta: event.delta })
            break
          case 'reasoning_delta':
            ensureReasoning()
            write({ type: 'reasoning-delta', id: reasoningId!, delta: event.delta })
            break
          case 'tool_call':
            closeParts()
            write({
              type: 'tool-input-available',
              toolCallId: event.toolCall.toolCallId,
              toolName: event.toolCall.toolName,
              input: event.toolCall.args,
              toolMetadata: { title: event.toolCall.title, kind: event.toolCall.kind }
            })
            break
          case 'tool_result':
            if (event.toolCall.isError) {
              write({
                type: 'tool-output-error',
                toolCallId: event.toolCall.toolCallId,
                errorText: String(event.toolCall.result ?? 'tool error')
              })
            } else {
              write({
                type: 'tool-output-available',
                toolCallId: event.toolCall.toolCallId,
                output: event.toolCall.result
              })
            }
            break
          case 'error':
            if (!live.aborted && !finished) write({ type: 'error', errorText })
            finish(live.aborted ? 'aborted' : 'failed', errorText)
            break
          case 'done':
            finish(live.aborted ? 'aborted' : 'completed')
            break
        }
      }
      const snapshot = live.events.slice()
      for (const event of snapshot) handle(event)
      live.listeners.add(handle)
      for (let i = snapshot.length; i < live.events.length; i += 1) handle(live.events[i]!)
      try {
        await live.promptPromise
        if (!finished) finish(live.aborted ? 'aborted' : 'completed')
      } catch {
        if (finished) return
        if (live.aborted) {
          finish('aborted')
        } else {
          write({ type: 'error', errorText })
          finish('failed', errorText)
        }
      } finally {
        clearInterval(beat)
        live.listeners.delete(handle)
      }
    },
    onError: (err: unknown) => {
      log('error', 'chat.stream_error', { outcome: 'error' }, err)
      return `Réponse interrompue. Réf. ${live.id}`
    }
  })

  reply.hijack()
  void pipeUIMessageStreamToResponse({ response: reply.raw, stream }).catch(error => {
    if (!reply.raw.destroyed) log('error', 'chat.stream_error', { outcome: 'error' }, error)
  })
  try {
    await live.promptPromise
  } catch {}
}

interface ChatDoneEvent {
  type: 'session-done'
  workspace: string
  sessionId: string
  title?: string
}

export function registerChat(app: FastifyInstance, backend?: ChatBackend): void {
  const active: ChatBackend = backend ?? (process.env.VULCAIN_CHAT_BACKEND === 'fake' ? new FakeChatBackend() : new PiChatBackend())
  const sessions = new Map<string, { chat: ChatSession; lastUsed: number; generation: number }>()
  let appliedProvider = JSON.stringify(loadConfig().llm?.provider ?? null)
  let modelsGeneration = 0

  const applyModelConfig = (cfg: VulcainConfig): void => {
    const next = JSON.stringify(cfg.llm?.provider ?? null)
    if (next === appliedProvider) return
    appliedProvider = next
    const synced = syncPiModels(cfg)
    if (!synced) return
    modelsGeneration += 1
    active.refreshModels?.()
    log('info', 'config.models_synced', { models_synced: synced.changed })
  }
  const liveTurns = new Map<string, LiveTurn>()
  const eventClients = new Map<WebSocket, FastifyRequest>()

  const sessionKey = (ws: ResolvedWorkspace, threadId?: string): string => `${ws.root}\0${threadId ?? ''}`

  const dropSession = (key: string): void => {
    liveTurns.delete(key)
    const entry = sessions.get(key)
    if (!entry) return
    entry.chat.dispose()
    sessions.delete(key)
  }

  const broadcastDone = (ws: ResolvedWorkspace, event: ChatDoneEvent, owner?: string): void => {
    const payload = JSON.stringify(event)
    for (const [client, request] of eventClients) {
      if (client.readyState !== client.OPEN) continue
      if (request.session?.owner !== owner) continue
      if (owner || findWorkspace(loadConfig(), ws.name)?.root === ws.root) client.send(payload)
    }
  }

  const persistTurn = async (ws: ResolvedWorkspace, sessionId: string | undefined, turn: TurnRecord, owner?: string) => {
    if (!sessionId) return
    const meta = await withSessionLock(ws.root, sessionId, () => persistCompletedTurn(ws.root, sessionId, turn))
    try {
      broadcastDone(ws, { type: 'session-done', workspace: ws.name, sessionId, title: meta.title }, owner)
    } catch (err) {
      log('warn', 'chat.notify_error', { persisted: true }, err)
    }
    return true
  }

  async function getSession(ws: ResolvedWorkspace, threadId: string | undefined, reset: boolean): Promise<ChatSession> {
    applyModelConfig(loadConfig())
    const key = sessionKey(ws, threadId)
    let entry = sessions.get(key)
    if (entry && (reset || liveTurns.get(key)?.aborted || (entry.generation !== modelsGeneration && !entry.chat.isStreaming))) {
      dropSession(key)
      entry = undefined
    }
    if (!entry) {
      const chat = await active.createSession(ws.root, threadId, ws.name, ws.private)
      entry = { chat, lastUsed: Date.now(), generation: modelsGeneration }
      sessions.set(key, entry)
    }
    entry.lastUsed = Date.now()
    return entry.chat
  }

  const sweep = setInterval(() => {
    const now = Date.now()
    for (const [key, entry] of sessions) {
      if (now - entry.lastUsed > SESSION_TTL_MS) {
        entry.chat.dispose()
        sessions.delete(key)
      }
    }
  }, SESSION_SWEEP_MS)
  sweep.unref()
  app.addHook('onClose', async () => {
    clearInterval(sweep)
    for (const key of sessions.keys()) dropSession(key)
    await active.close?.()
  })

  app.post('/api/chat', async (request: FastifyRequest<{ Body: ChatRequestBody }>, reply) => {
    const start = performance.now()
    const cfg = workspaceConfig(request)
    const ws = findWorkspace(cfg, request.body?.workspace ?? '')
    if (!ws) {
      annotate({ reason: 'unknown_workspace' })
      reply.code(400).send({ error: 'unknown workspace' })
      return
    }

    const text = lastUserText(request.body ?? {})
    if (!text) {
      reply.code(400).send({ error: 'no user message' })
      return
    }

    const threadId = request.body?.sessionId
    const key = sessionKey(ws, threadId)
    const reset = Boolean(request.body?.reset)
    annotate({ workspace_ref: reference(ws.root), thread_ref: reference(key), backend: active instanceof FakeChatBackend ? 'fake' : 'pi' })

    let session: ChatSession
    try {
      session = await getSession(ws, threadId, reset)
    } catch (err) {
      annotate({ stage: 'setup', reason: 'assistant_unavailable' }, err)
      reply.code(500).send({ error: 'Assistant indisponible.' })
      return
    }

    annotate(session.modelFields ?? {})
    const inflight = liveTurns.get(key)
    if (session.isStreaming && inflight) {
      annotate({ turn_id: inflight.id })
      log('info', 'chat.resumed')
      await streamLiveToReply(reply, inflight)
      return
    }
    if (session.isStreaming) {
      try {
        await session.abort()
      } catch (error) {
        log('warn', 'chat.abort', { outcome: 'error' }, error)
      }
      dropSession(key)
      session = await getSession(ws, threadId, false)
    }

    const chat = session
    if (threadId) {
      try {
        upsertSession(ws.root, threadId, { streaming: true })
      } catch (err) {
        if (err instanceof SessionIdError) {
          reply.code(400).send({ error: err.message })
          return
        }
        throw err
      }
    }

    annotate({ turn_id: request.id })
    const observer = observeTurn(start)
    const turn = new TurnBuilder()
    turn.userText = text
    const events: ChatSessionEvent[] = []
    const listeners = new Set<(event: ChatSessionEvent) => void>()
    const unsubAll = session.subscribe(event => {
      observer.event(event)
      turn.apply(event)
      events.push(event)
      for (const listener of listeners) listener(event)
    })
    let failure: { error: unknown } | undefined
    const promptPromise = session.prompt(text).catch(error => {
      failure = { error }
      throw error
    }).finally(() => unsubAll())
    const live: LiveTurn = { id: request.id, aborted: false, session, turn, events, listeners, promptPromise }
    liveTurns.set(key, live)
    await streamLiveToReply(reply, live)
    // An immediate retry may already own the thread by the time abort settles.
    const stillCurrent = sessions.get(key)?.chat === chat && liveTurns.get(key) === live
    if (liveTurns.get(key) === live) liveTurns.delete(key)
    let persisted: boolean | undefined
    if (!live.aborted && stillCurrent) {
      try {
        persisted = await persistTurn(ws, threadId, turn.toTurn(), request.session?.owner)
      } catch (error) {
        observer.end('persist_failed', false, live.stats, error)
        return
      }
    } else if (live.aborted && threadId && !liveTurns.has(key) && readMeta(ws.root, threadId)?.streaming) {
      try {
        upsertSession(ws.root, threadId, { streaming: false })
      } catch (error) {
        log('error', 'chat.persist_error', { stage: 'storage', reason: 'persist_failed' }, error)
      }
    }
    const reason = live.aborted ? 'abort_requested' : !stillCurrent ? 'session_replaced' : failure ? 'prompt_failed' : undefined
    observer.end(reason, persisted, live.stats, failure?.error)
  })

  app.post('/api/chat/reset', async (request, reply) => {
    const body = (request.body as { workspace?: string; sessionId?: string } | undefined) ?? {}
    const cfg = workspaceConfig(request)
    const ws = findWorkspace(cfg, body.workspace ?? '')
    if (!ws) {
      reply.code(400).send({ error: 'unknown workspace' })
      return
    }
    const entry = sessions.get(sessionKey(ws, body.sessionId))
    if (entry) {
      entry.chat.dispose()
      sessions.delete(sessionKey(ws, body.sessionId))
    }
    reply.send({ ok: true })
  })

  app.post('/api/chat/abort', async (request, reply) => {
    const body = (request.body as { workspace?: string; sessionId?: string } | undefined) ?? {}
    const ws = findWorkspace(workspaceConfig(request), body.workspace ?? '')
    if (!ws) {
      reply.code(400).send({ error: 'unknown workspace' })
      return
    }
    const key = sessionKey(ws, body.sessionId)
    const prefix = sessionKey(ws)
    const keys = new Set<string>([key])
    if (!body.sessionId) {
      for (const [k, e] of sessions) {
        if (k.startsWith(prefix) && e.chat.isStreaming) keys.add(k)
      }
    }
    await Promise.all(
      [...keys].map(async k => {
        const entry = sessions.get(k)
        if (!entry) return
        const live = liveTurns.get(k)
        if (live) live.aborted = true
        try {
          await entry.chat.abort()
          log('info', 'chat.abort', { turn_id: live?.id, outcome: 'success' })
        } catch (error) {
          log('error', 'chat.abort', { turn_id: live?.id, outcome: 'error' }, error)
        }
        if (entry.chat.isStreaming && sessions.get(k) === entry) dropSession(k)
      })
    )
    reply.send({ ok: true })
  })

  app.get('/api/chat/events', { websocket: true }, (sock, req) => {
    bindSocket(req, sock)
    eventClients.set(sock, req)
    sock.on('close', () => eventClients.delete(sock))
  })

  app.get('/api/chat/sessions', async (request, reply) => {
    const ws = findWorkspace(workspaceConfig(request), (request.query as { workspace?: string }).workspace ?? '')
    if (!ws) {
      reply.code(400).send({ error: 'unknown workspace' })
      return
    }
    const list = listStoredSessions(ws.root).map(meta => ({
      id: meta.id,
      title: meta.title,
      modified: meta.modified,
      messageCount: meta.messageCount
    }))
    reply.send({ sessions: list, activeId: readActive(ws.root) ?? null })
  })

  app.put('/api/chat/active', async (request, reply) => {
    const body = (request.body as { workspace?: string; sessionId?: string | null } | undefined) ?? {}
    const ws = findWorkspace(workspaceConfig(request), body.workspace ?? '')
    if (!ws) {
      reply.code(400).send({ error: 'unknown workspace' })
      return
    }
    try {
      writeActive(ws.root, body.sessionId ?? null)
      reply.send({ ok: true, activeId: readActive(ws.root) ?? null })
    } catch (err) {
      if (!(err instanceof SessionIdError)) throw err
      reply.code(400).send({ error: err.message })
    }
  })

  app.put('/api/chat/sessions/:id', async (request, reply) => {
    const id = (request.params as { id: string }).id
    const body = (request.body as { workspace?: string; title?: string; status?: 'regular' | 'archived' } | undefined) ?? {}
    const ws = findWorkspace(workspaceConfig(request), body.workspace ?? '')
    if (!ws) {
      reply.code(400).send({ error: 'unknown workspace' })
      return
    }
    try {
      const patch: { title?: string; status?: 'regular' | 'archived' } = {}
      if (typeof body.title === 'string') patch.title = body.title
      if (body.status === 'regular' || body.status === 'archived') patch.status = body.status
      const meta = upsertSession(ws.root, id, patch)
      reply.send({ session: { id: meta.id, title: meta.title, modified: meta.modified, messageCount: meta.messageCount } })
    } catch (err) {
      if (!(err instanceof SessionIdError)) throw err
      reply.code(400).send({ error: err.message })
    }
  })

  app.get('/api/chat/sessions/:id/messages', async (request, reply) => {
    const id = (request.params as { id: string }).id
    const ws = findWorkspace(workspaceConfig(request), (request.query as { workspace?: string }).workspace ?? '')
    if (!ws) {
      reply.code(400).send({ error: 'unknown workspace' })
      return
    }
    try {
      reply.send(readUi(ws.root, id))
    } catch (err) {
      if (!(err instanceof SessionIdError)) throw err
      reply.code(400).send({ error: err.message })
    }
  })

  app.put('/api/chat/sessions/:id/messages', async (request, reply) => {
    const id = (request.params as { id: string }).id
    const body = (request.body as { workspace?: string; headId?: string | null; messages?: unknown } | undefined) ?? {}
    const ws = findWorkspace(workspaceConfig(request), body.workspace ?? '')
    if (!ws) {
      reply.code(400).send({ error: 'unknown workspace' })
      return
    }
    if (!Array.isArray(body.messages)) {
      reply.code(400).send({ error: 'messages array required' })
      return
    }
    try {
      await withSessionLock(ws.root, id, () => {
        if (readMeta(ws.root, id)?.streaming) return
        const current = readUi(ws.root, id)
        const incoming = body.messages as StoredRepo['messages']
        if (current.messages.length > 0 && incoming.length < current.messages.length) return
        upsertSession(ws.root, id)
        writeUi(ws.root, id, { headId: body.headId ?? null, messages: incoming })
        rebuildTranscript(ws.root, id)
      })
      reply.send({ ok: true })
    } catch (err) {
      if (!(err instanceof SessionIdError)) throw err
      reply.code(400).send({ error: err.message })
    }
  })

  app.delete('/api/chat/sessions/:id', async (request, reply) => {
    const id = (request.params as { id: string }).id
    const ws = findWorkspace(workspaceConfig(request), (request.query as { workspace?: string }).workspace ?? '')
    if (!ws) {
      reply.code(400).send({ error: 'unknown workspace' })
      return
    }
    try {
      const key = sessionKey(ws, id)
      const entry = sessions.get(key)
      if (entry) {
        entry.chat.dispose()
        sessions.delete(key)
      }
      deleteStoredSession(ws.root, id)
      reply.send({ ok: true })
    } catch (err) {
      if (!(err instanceof SessionIdError)) throw err
      reply.code(400).send({ error: err.message })
    }
  })

  app.get('/api/chat/commands', async (request, reply) => {
    const cfg = workspaceConfig(request)
    const ws = findWorkspace(cfg, (request.query as { workspace?: string }).workspace ?? '')
    if (!ws) {
      reply.code(400).send({ error: 'unknown workspace' })
      return
    }
    const sessionId = (request.query as { sessionId?: string }).sessionId
    let session: ChatSession
    try {
      session = await getSession(ws, sessionId, false)
    } catch (err) {
      annotate({ stage: 'setup', reason: 'assistant_unavailable' }, err)
      reply.code(500).send({ error: 'Assistant indisponible.' })
      return
    }
    reply.send({ commands: await session.commands() })
  })
}