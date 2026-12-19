import { req } from '../api'
import type { Action, Course, Input, Results } from '../../../server/src/studio/contract'

export type { Action, Copies, Course, Generation, Input, Lesson, LinkChoice, PageMarker, Plan, Profile, PublicPage, Report, Results, Search, Summary, Support } from '../../../server/src/studio/contract'
export * from '../../../server/src/studio/curriculum'
export { materials, pdfPage, references, supportIds } from '../../../server/src/studio/materials'
export { ideasFor, fold, type Topic } from '../../../server/src/studio/topics'
export { detectProfile } from '../../../server/src/studio/guided'

export function studio<A extends Action>(action: A, input: Input<A>, signal?: AbortSignal) {
  return req<Results[A]>(`/api/studio/${action}`, { method: 'POST', body: JSON.stringify(input), signal })
}

export const ref = (workspace: string, { id, revision }: Pick<Course, 'id' | 'revision'>) => ({ workspace, id, revision })
export const sessionCount = (n: number) => n === 1 ? '1 séance' : `${n} séances`
export const errorMessage = (e: unknown) => e instanceof Error ? e.message : 'La demande a échoué. Réessayez.'
