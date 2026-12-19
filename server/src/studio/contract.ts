import { z } from 'zod'
import { defaultProfile, docKinds, grades, languages, maxExcerptLength, maxSupports, media, skills, type Programme } from './curriculum.js'

const text = (limit: number) => z.string().trim().min(1).max(limit)
const axis = z.int().min(1).max(6)
const year = z.int().min(2025).max(2100).describe('Année de rentrée, ex. 2026 pour 2026–2027. Détermine le programme applicable.')
const profile = z.strictObject({
  grade: z.enum(grades), language: z.enum(languages).describe('LVA ou LVB au collège (LVB bilangue en sixième). LVC au lycée uniquement.'),
  count: z.int().min(1).max(10), minutes: z.int().min(25).max(120), group: z.string().trim().max(60), year
})
const supportId = z.string().regex(/^[\w-]{1,64}$/)
export const publicUrl = z.url({ protocol: /^https?$/ }).max(2048).refine(raw => {
  const u = URL.parse(raw)
  return !!u && !u.username && !u.password && !/[\s<>\\]/.test(raw)
})
export const supportSchema = z.strictObject({
  id: supportId,
  title: text(250),
  publisher: text(150),
  url: publicUrl.optional(),
  kind: z.enum(media),
  level: z.string().max(40).optional(),
  note: text(1000),
  date: text(80).optional(),
  rights: text(400).optional(),
  studentPrompt: text(600).optional(),
  teacherKey: text(800).optional(),
  excerpt: text(maxExcerptLength).optional(),
  reviewed: z.boolean().optional()
}).refine(s => s.url || s.excerpt, 'Ajouter un lien ou un extrait.')
const supports = z.array(supportSchema).max(maxSupports).refine(
  rows => new Set(rows.map(s => s.id)).size === rows.length,
  'Un même support ne peut être ajouté qu’une fois.'
)
const lessonSchema = z.strictObject({
  title: text(160), goal: text(600), activity: text(1200),
  skills: z.array(z.enum(skills)).min(1).max(6).refine(s => new Set(s).size === s.length, 'Activité langagière en double.'),
  supportId: z.union([supportId, z.literal('')])
})
export const planSchema = z.strictObject({
  angles: z.array(z.strictObject({ axis, focus: text(400) })).min(1).max(2)
    .refine(rows => rows.length === 1 || rows[0].axis !== rows[1].axis, 'Choisir deux axes différents.'),
  question: text(400), finalTask: text(1000),
  vocabulary: text(600), grammar: text(500), pronunciation: text(500),
  lessons: z.array(lessonSchema).min(1).max(10)
})
export const detailSchema = z.object({
  lessons: z.array(z.object({
    starter: text(600), steps: text(1600), instructions: text(1500), answer: text(1100),
    help: text(600), challenge: text(600), takeaway: text(600)
  })).min(1).max(10),
  criteria: z.array(text(450)).length(4)
})
export type LessonDetails = z.infer<typeof detailSchema>
export type Profile = z.infer<typeof profile>
export type Support = z.infer<typeof supportSchema>
export type Plan = z.infer<typeof planSchema>
export type Lesson = Plan['lessons'][number]
export type Documents = Record<typeof docKinds[number], string>
export type Copies = { folder: string; files: Documents }
export type Turn = { role: 'user' | 'assistant'; text: string }
export type Course = {
  id: string
  revision: number
  updated: string
  archived: boolean
  title: string
  profile: Profile
  brief: string
  supports: Support[]
  messages: Turn[]
  plan?: Plan
  needsAlignment?: boolean
  documents?: Documents
  outdated?: boolean
}
export type Summary = Pick<Course, 'id' | 'title' | 'profile' | 'archived' | 'updated' | 'revision' | 'outdated'> & {
  stage: 'Discussion' | 'Plan' | 'Cours'
  axes: number[]
}
export type Report = { programme: Programme; points: string[]; skills: string[] }
export type Search = { results: Support[]; warning?: string }
export type Generation = Course & { warning?: string; engine?: 'guided' | 'model' }
const workspace = text(250)
const locate = { workspace, id: z.uuid() }
const modify = { ...locate, revision: z.int().positive().describe('Révision courante retournée par get_course.') }
const engine = z.enum(['model', 'guided']).optional().describe('guided : sans modèle externe. Par défaut : assistant configuré, sinon mode guidé.')
const selection = { grade: z.enum(grades).optional(), year: year.optional(), axis: axis.optional() }
export const inputs = {
  list_workspaces: z.strictObject({}),
  get_curriculum: z.strictObject({ workspace: workspace.optional(), profile: profile.partial().optional() }),
  search_supports: z.strictObject({
    query: text(350).optional(), ...selection, kind: z.enum(media).optional(),
    web: z.boolean().optional().describe('Ajouter les résultats non vérifiés du moteur configuré, après accord du professeur.')
  }),
  list_courses: z.strictObject({ workspace }),
  get_course: z.strictObject(locate),
  check_course: z.strictObject(locate),
  create_course: z.strictObject({
    workspace, brief: text(6000), title: text(160).optional(), profile: profile.partial().optional(), supports: supports.optional()
  }),
  update_course: z.strictObject({ ...modify, title: text(160).optional(), archived: z.boolean().optional(), profile: profile.partial().optional(), supports: supports.optional() }),
  discuss_course: z.strictObject({ ...modify, message: text(6000), engine }),
  plan_course: z.strictObject({ ...modify, instruction: text(6000).optional(), engine }),
  save_plan: z.strictObject({ ...modify, plan: planSchema }),
  build_course: z.strictObject({ ...modify, confirmed: z.literal(true).describe('Uniquement après accord explicite du professeur sur cette révision du plan.'), engine }),
  edit_document: z.strictObject({ ...modify, kind: z.enum(docKinds), text: text(100000) }),
  export_documents: z.strictObject({
    ...modify,
    format: z.enum(['markdown', 'docx']).optional().describe('Copies Markdown par défaut, ou trois fichiers Word modifiables.'),
    confirmed: z.literal(true).describe('Avec accord du professeur, créer un nouveau dossier de copies dans les notes.')
  })
}
export type Action = keyof typeof inputs
export type Input<A extends Action> = z.infer<typeof inputs[A]>
export interface Results {
  list_workspaces: { workspaces: string[] }
  get_curriculum: Programme
  search_supports: Search
  list_courses: { courses: Summary[] }
  get_course: Course
  check_course: Report
  create_course: Course
  update_course: Course
  discuss_course: Generation
  plan_course: Generation
  save_plan: Course
  build_course: Generation
  edit_document: Course
  export_documents: Copies
}
export const completeProfile = (value?: Partial<Profile>): Profile => ({ ...defaultProfile(), ...value })
