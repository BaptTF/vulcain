import { req, request } from '../api'
import { withReference } from '../identity'
import type { Action, Course, Input, Results, StudioStreamEvent } from '../../../server/src/studio/contract'

export type {
  Action, Copies, Course, DocumentDraft, Generation, Input, Lesson, LinkChoice, PageMarker, Plan, PlanProposalDraft, PlanSketch,
  Profile, PublicPage, Report, Results, Search, StudioStreamEvent, Summary, Support
} from '../../../server/src/studio/contract'
export * from '../../../server/src/studio/curriculum'
export { materials, pdfPage, references, supportIds } from '../../../server/src/studio/materials'
export { ideasFor, fold, type Topic } from '../../../server/src/studio/topics'
export { detectProfile } from '../../../server/src/studio/guided'

export function studio<A extends Action>(action: A, input: Input<A>, signal?: AbortSignal) {
  return req<Results[A]>(`/api/studio/${action}`, { method: 'POST', body: JSON.stringify(input), signal })
}

export async function studioStream<A extends Action>(
  action: A,
  input: Input<A>,
  onEvent: (event: StudioStreamEvent) => void,
  signal?: AbortSignal
): Promise<Results[A]> {
  const res = await request(`/api/studio/${action}`, {
    method: 'POST',
    headers: { accept: 'text/event-stream, application/json' },
    body: JSON.stringify(input),
    signal
  })
  const id = res.headers.get('x-request-id')
  const ct = res.headers.get('content-type') ?? ''
  if (!ct.includes('text/event-stream') || !res.body) {
    const body = await res.json()
    if (typeof body?.warning === 'string') body.warning = withReference(body.warning, id)
    return body as Results[A]
  }
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let finalResult: Results[A] | undefined
  const handleFrame = (frame: string) => {
    const lines = frame.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart())
    if (!lines.length) return
    let event: StudioStreamEvent
    try {
      event = JSON.parse(lines.join('\n')) as StudioStreamEvent
    } catch {
      return
    }
    if (event.type === 'error') throw new Error(withReference(event.error, id))
    if (event.type === 'result') {
      const data = event.data as Record<string, unknown>
      if (data && typeof data.warning === 'string') data.warning = withReference(data.warning, id)
      finalResult = data as Results[A]
      return
    }
    onEvent(event)
  }
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n')
      let boundary = buffer.indexOf('\n\n')
      while (boundary !== -1) {
        handleFrame(buffer.slice(0, boundary))
        buffer = buffer.slice(boundary + 2)
        boundary = buffer.indexOf('\n\n')
      }
    }
    buffer += decoder.decode().replace(/\r\n/g, '\n')
    if (buffer.trim()) handleFrame(buffer)
  } finally {
    reader.releaseLock()
  }
  if (finalResult === undefined) throw new Error(withReference('La réponse a été interrompue.', id))
  return finalResult
}

export const ref = (workspace: string, { id, revision }: Pick<Course, 'id' | 'revision'>) => ({ workspace, id, revision })
export const sessionCount = (n: number) => n === 1 ? '1 séance' : `${n} séances`
export const errorMessage = (e: unknown) => e instanceof Error ? e.message : 'La demande a échoué. Réessayez.'
