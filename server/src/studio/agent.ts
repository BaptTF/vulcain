import os from 'node:os'
import { createAgentSession, SessionManager, SettingsManager, type ModelRuntime, type ToolDefinition } from '@earendil-works/pi-coding-agent'
import { staticResources } from '../pi-resources.js'
import type { StudioStreamEvent } from './contract.js'
import { StudioError } from './store.js'

type Model = NonNullable<ReturnType<ModelRuntime['getModel']>>
type Assistant = Awaited<ReturnType<ModelRuntime['completeSimple']>>

/** A Studio capability offered to the pi agent. Tools only read or prepare drafts; nothing is saved without the teacher. */
export type AgentTool = {
  name: string
  status: string
  description: string
  parameters: Record<string, unknown>
  run: (args: Record<string, unknown>, signal: AbortSignal) => Promise<unknown>
}

export type AgentRun = {
  runtime: ModelRuntime
  model: Model
  system: string
  prompt: string
  tools: AgentTool[]
  signal: AbortSignal
  onEvent?: (event: StudioStreamEvent) => void
  onPayload?: (payload: unknown) => unknown
  onResponse?: (status: number) => void
  onToolOutput?: (text: string) => void
}

export type AgentResult = {
  text: string
  stopReason: Assistant['stopReason']
  timedOut: boolean
  toolCalls: number
  toolErrors: number
  usage: { input: number; output: number; cacheRead: number }
}

const idleMs = () => Number(process.env.VULCAIN_AGENT_IDLE_MS) || 90_000
const totalMs = () => Number(process.env.VULCAIN_AGENT_TOTAL_MS) || 240_000
const maxToolCalls = 8

/** One teacher turn on the same pi agent runtime as the notes chat, with Studio tools only and an in-memory session. */
export async function runAgent(run: AgentRun): Promise<AgentResult> {
  const controller = new AbortController()
  let timedOut = false
  const stop = (timeout: boolean) => {
    if (controller.signal.aborted) return
    timedOut ||= timeout
    controller.abort()
  }
  const cancel = () => stop(false)
  run.signal.addEventListener('abort', cancel, { once: true })
  const tools: ToolDefinition[] = run.tools.map(tool => ({
    name: tool.name,
    label: tool.status,
    description: tool.description,
    parameters: tool.parameters as ToolDefinition['parameters'],
    async execute(_id, params, signal) {
      const output = await tool.run((params ?? {}) as Record<string, unknown>, signal ?? controller.signal).catch(error => {
        throw new Error(error instanceof StudioError ? error.message : 'Action indisponible.')
      })
      const text = JSON.stringify(output ?? {}).slice(0, 14000)
      run.onToolOutput?.(text)
      return { content: [{ type: 'text' as const, text }], details: {} }
    }
  }))
  const { session } = await createAgentSession({
    cwd: os.tmpdir(), modelRuntime: run.runtime, model: run.model, thinkingLevel: 'off',
    settingsManager: SettingsManager.inMemory(), resourceLoader: staticResources(run.system),
    sessionManager: SessionManager.inMemory(os.tmpdir()), customTools: tools,
    ...(tools.length ? { tools: tools.map(t => t.name) } : { noTools: 'all' as const })
  })
  const agent = session.agent
  const previousPayload = agent.onPayload
  agent.onPayload = async (payload, model) => {
    const next = (await previousPayload?.(payload, model)) ?? payload
    return run.onPayload ? run.onPayload(next) : next
  }
  const previousResponse = agent.onResponse
  agent.onResponse = async (response, model) => {
    run.onResponse?.(response.status)
    await previousResponse?.(response, model)
  }
  let toolCalls = 0
  let toolErrors = 0
  const previousCheck = agent.beforeToolCall
  agent.beforeToolCall = async (context, signal) => {
    const earlier = await previousCheck?.(context, signal)
    if (earlier?.block) return earlier
    if (++toolCalls > maxToolCalls) {
      return { block: true, reason: 'Limite d’outils atteinte pour ce message. Réponds maintenant au professeur avec ce que tu sais.' }
    }
  }
  let idle: NodeJS.Timeout | undefined
  let running = 0
  let streamed = false
  const arm = () => {
    clearTimeout(idle)
    if (!running) idle = setTimeout(() => stop(true), idleMs())
  }
  const total = setTimeout(() => stop(true), totalMs())
  const abort = () => void session.abort()
  controller.signal.addEventListener('abort', abort, { once: true })
  const unsubscribe = session.subscribe(event => {
    if (event.type === 'message_update') {
      const update = event.assistantMessageEvent
      if (update.type === 'text_delta' && update.delta) {
        streamed = true
        run.onEvent?.({ type: 'delta', text: update.delta })
      }
      arm()
    } else if (event.type === 'tool_execution_start') {
      running++
      clearTimeout(idle)
      if (streamed) run.onEvent?.({ type: 'reset' })
      streamed = false
      run.onEvent?.({ type: 'status', label: run.tools.find(t => t.name === event.toolName)?.status ?? 'Vulcain travaille…' })
    } else if (event.type === 'tool_execution_end') {
      running = Math.max(0, running - 1)
      if (event.isError) toolErrors++
      run.onEvent?.({ type: 'status', label: 'Vulcain rédige sa réponse…' })
      arm()
    } else if (event.type === 'auto_retry_start') {
      run.onEvent?.({ type: 'status', label: 'Nouvel essai auprès du modèle…' })
      arm()
    }
  })
  try {
    arm()
    await session.prompt(run.prompt).catch(error => {
      if (!controller.signal.aborted) throw error
    })
    const replies = session.messages.filter((m): m is Assistant => (m as { role?: string }).role === 'assistant')
    const last = replies.at(-1)
    const usage = { input: 0, output: 0, cacheRead: 0 }
    for (const reply of replies) {
      usage.input += reply.usage?.input ?? 0
      usage.output += reply.usage?.output ?? 0
      usage.cacheRead += reply.usage?.cacheRead ?? 0
    }
    const text = last?.content.filter(c => c.type === 'text').map(c => c.text).join('').trim() ?? ''
    return { text, stopReason: controller.signal.aborted ? 'aborted' : last?.stopReason ?? 'error', timedOut, toolCalls, toolErrors, usage }
  } finally {
    clearTimeout(idle)
    clearTimeout(total)
    unsubscribe()
    run.signal.removeEventListener('abort', cancel)
    controller.signal.removeEventListener('abort', abort)
    session.dispose()
  }
}
