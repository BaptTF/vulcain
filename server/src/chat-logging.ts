import { AsyncLocalStorage } from 'node:async_hooks'
import type { ChatSession, ChatSessionEvent } from './chat.js'
import { callRef, elapsed, isSlow, log, toolFields, type Fields } from './logging.js'

// Track the producer, not each SSE connection: a tab can leave and replay the
// same turn, and a model can fail even after the response headers were sent.
export function observeTurn(start: number, idleMs = 30_000) {
  let firstText: number | undefined
  let agentError = false
  let toolCount = 0
  let toolErrors = 0
  const tools = new Map<string, { start: number; fields: Fields }>()
  log('info', 'chat.started')

  // One checkpoint per turn, not a log line for each heartbeat or token.
  let notified = false
  const idle = setTimeout(() => {
    notified = true
    const pending = tools.values().next().value
    log('warn', 'chat.waiting', {
      ...pending?.fields, stage: pending ? 'tool' : 'model', duration_ms: elapsed(start), first_text_ms: firstText
    })
  }, idleMs)
  idle.unref()

  const observeTool = AsyncLocalStorage.bind((event: Extract<ChatSessionEvent, { toolCall: unknown }>) => {
    const { toolCallId, toolName, isError } = event.toolCall
    const pending = tools.get(toolCallId)
    const fields = pending?.fields ?? { ...toolFields(toolName), call_ref: callRef(toolCallId) }
    if (event.type !== 'tool_result') {
      if (!pending) {
        log('debug', 'chat.tool_started', fields)
        tools.set(toolCallId, { start: performance.now(), fields })
      }
      return
    }
    toolCount++
    if (isError) toolErrors++
    tools.delete(toolCallId)
    const duration_ms = pending && elapsed(pending.start)
    const slow = duration_ms !== undefined && isSlow(duration_ms)
    log(isError ? 'warn' : slow ? 'info' : 'debug', 'chat.tool', {
      ...fields, duration_ms, slow, outcome: isError ? 'error' : 'success'
    })
  })

  return {
    event(event: ChatSessionEvent) {
      if (!notified) idle.refresh()
      if (event.type === 'error') agentError = true
      if (event.type === 'text_delta' && firstText === undefined && event.delta) firstText = elapsed(start)
      if ('toolCall' in event) observeTool(event)
    },
    end(reason: Fields['reason'], persisted: boolean | undefined, stats?: ReturnType<ChatSession['getUsage']>, error?: unknown) {
      clearTimeout(idle)
      reason ??= agentError ? 'agent_error' : undefined
      const cancelled = reason === 'abort_requested' || reason === 'session_replaced'
      const duration_ms = elapsed(start)
      log(reason && !cancelled ? 'error' : 'info', 'chat.turn', {
        outcome: cancelled ? 'cancelled' : reason ? 'error' : 'success', reason, persisted,
        stage: reason === 'persist_failed' ? 'storage' : undefined,
        duration_ms, slow: isSlow(duration_ms), first_text_ms: firstText, tool_count: toolCount, tool_errors: toolErrors,
        session_input_tokens: stats?.usage.inputTokens, session_output_tokens: stats?.usage.outputTokens,
        session_cached_tokens: stats?.usage.cachedInputTokens, context_percent: stats?.contextUsage.percent ?? undefined
      }, error)
    }
  }
}
