import { annotate, elapsed, isSlow, log, reference, scoped, type Fields } from '../logging.js'
import { develop, discuss, propose } from './assistant.js'
import { type Action, type Course, type Input, type Plan, type Profile, type Results, completeProfile, inputs, planSchema } from './contract.js'
import { curriculum, preparedAxes } from './curriculum.js'
import { documents } from './documents.js'
import { detectProfile, shortTitle } from './guided.js'
import { CourseStore, exportDocuments, StudioError, validateYear } from './store.js'
import { searchSupports, topicSupports } from './supports.js'

function programme(db: CourseStore, profile: Profile, workspace?: string) {
  validateYear(profile)
  return { ...curriculum(profile), prepared: workspace ? preparedAxes(db.list(workspace), profile) : [] }
}

function check(db: CourseStore, workspace: string, course: Course) {
  const { supports, plan, profile } = course
  const points: string[] = []
  const skills = [...new Set(plan?.lessons.flatMap(l => l.skills))]
  if (!plan) points.push('Établir un plan avant de construire les fiches.')
  if (plan && plan.lessons.length !== profile.count) points.push('Adapter le nombre de séances à la durée prévue.')
  if (!supports.length) points.push('Ajouter un support authentique en lien avec la problématique.')
  if (supports.some(s => !s.reviewed)) points.push('Vérifier l’accès, les droits de diffusion et le niveau des documents sélectionnés.')
  if (supports.some(s => s.level?.startsWith('B')) && curriculum(profile).target.startsWith('A')) {
    points.push('Un support est proposé au niveau B. Prévoir un extrait court, un lexique et une première écoute ou lecture guidée.')
  }
  if (plan && supports.some(s => !plan.lessons.some(l => s.id === l.supportId))) points.push('Un support du corpus n’est associé à aucune séance.')
  if (plan && !skills.includes('MED')) points.push('Envisager une activité de médiation : reformuler un passage pour un autre groupe.')
  if (plan && !skills.includes('CO')) points.push('Pour varier la réception, envisager un court extrait sonore.')
  if (course.outdated) points.push('Les documents datent d’une version précédente du plan.')
  return { programme: programme(db, profile, workspace), points, skills }
}

function ensureSupports(course: Course, plan: Plan) {
  if (plan.lessons.some(l => l.supportId && !course.supports.some(s => s.id === l.supportId))) {
    throw new StudioError(400, 'Une séance référence un support absent du corpus.')
  }
}

function savePlan(db: CourseStore, workspace: string, course: Course, plan: Plan) {
  ensureSupports(course, plan)
  const changed = JSON.stringify(plan) !== JSON.stringify(course.plan)
  return db.save(workspace, course, {
    profile: { ...course.profile, count: plan.lessons.length }, messages: course.messages,
    plan, outdated: Boolean(course.documents && (changed || course.outdated))
  })
}

const corpusText = (supports: Course['supports']) => JSON.stringify(supports, (key, value) => key === 'reviewed' ? undefined : value)

type Handlers = {
  [A in Action]: (args: Input<A>, signal?: AbortSignal) => Results[A] | Promise<Results[A]>
}

function describeInput(action: Action, args: Input<Action>): Fields {
  const fields: Fields = {}
  if ('id' in args) fields.course_ref = reference(args.id)
  if ('revision' in args) fields.expected_revision = args.revision
  if (action === 'export_documents') fields.format = ('format' in args && args.format) || 'markdown'
  if ('text' in args) fields.document = args.kind
  if (action === 'search_supports') fields.web = 'web' in args && !!args.web
  if (['discuss_course', 'plan_course', 'build_course'].includes(action)) {
    fields.requested = ('engine' in args && args.engine) || 'auto'
  }
  return fields
}

function describeResult(result: Results[Action]): Fields {
  if ('id' in result) return {
    course_ref: reference(result.id), revision: result.revision, lessons: result.plan?.lessons.length,
    supports: result.supports.length, engine: 'engine' in result ? result.engine : undefined
  }
  if ('results' in result) return { results: result.results.length }
  if ('courses' in result) return { results: result.courses.length }
  return {}
}

// An MCP tool failure can ride an HTTP 200. Record the operation once here,
// independently of the transport and without serializing its input or output.
async function observe<A extends Action>(action: A, raw: unknown, run: Handlers[A], signal?: AbortSignal): Promise<Results[A]> {
  const start = performance.now()
  try {
    if (!Object.hasOwn(inputs, action)) throw new StudioError(404, 'Action inconnue.', 'invalid_action')
    const parsed = inputs[action].safeParse(raw)
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      const field = issue.path.join(' · ')
      const reason = issue.code === 'custom' ? issue.message : 'Vérifiez les champs obligatoires et leur format.'
      throw new StudioError(400, field ? `${reason} (${field})` : reason, 'invalid_input')
    }
    const args = parsed.data as Input<A>
    const fields = describeInput(action, args)
    annotate(fields)
    if (fields.requested || fields.web) log('info', 'studio.started')
    const result = await run(args, signal)
    const duration_ms = elapsed(start)
    const slow = isSlow(duration_ms)
    const fallback = 'warning' in result && !!result.warning
    const read = /^(list|get|check)_/.test(action) || (action === 'search_supports' && !fields.web)
    log(fallback ? 'warn' : read && !slow ? 'debug' : 'info', 'studio.action', {
      ...describeResult(result), duration_ms, slow, outcome: fallback ? 'fallback' : 'success'
    })
    return result
  } catch (error) {
    const status = error instanceof StudioError ? error.statusCode : 500
    const cancelled = signal?.aborted
    const reason = error instanceof StudioError ? error.reason ??
      (status === 400 ? 'invalid_input' : status === 404 ? 'not_found' : status === 409 ? 'precondition' : undefined) : undefined
    log(cancelled ? 'info' : status >= 500 ? 'error' : 'warn', 'studio.action', {
      duration_ms: elapsed(start), status: cancelled ? 499 : status,
      outcome: cancelled ? 'cancelled' : status >= 500 ? 'error' : 'rejected',
      ...(cancelled ? { reason: 'client_closed' } : reason ? { reason } : {})
    }, error instanceof StudioError ? undefined : error)
    throw error
  }
}

export function studioService(db: CourseStore) {
  const handlers: Handlers = {
    list_workspaces: () => ({ workspaces: db.workspaces() }),
    get_curriculum: ({ profile, workspace }) => programme(db, completeProfile(profile), workspace),
    search_supports: searchSupports,
    list_courses: ({ workspace }) => ({ courses: db.list(workspace) }),
    get_course: args => db.get(args),
    check_course: args => check(db, args.workspace, db.get(args)),
    create_course({ workspace, brief, title, profile, supports }) {
      return db.create(workspace, {
        brief, title: title ?? shortTitle(brief),
        profile: completeProfile({ ...detectProfile(brief), ...profile }),
        supports: supports ?? topicSupports(brief).slice(0, 2)
      })
    },
    update_course(args) {
      const course = db.get(args)
      const { title = course.title, archived = course.archived, supports = course.supports } = args
      const profile = { ...course.profile, ...args.profile }
      const changed = title !== course.title || JSON.stringify(profile) !== JSON.stringify(course.profile) ||
        corpusText(supports) !== corpusText(course.supports)
      const plan = course.plan && {
        ...course.plan,
        lessons: course.plan.lessons.map(l => l.supportId && !supports.some(s => s.id === l.supportId) ? { ...l, supportId: '' } : l)
      }
      return db.save(args.workspace, course, {
        archived, title, supports, profile, plan, outdated: Boolean(course.documents && (changed || course.outdated))
      })
    },
    async discuss_course(args, signal) {
      const course = db.get(args)
      if (!course.plan && args.message !== course.brief) {
        course.profile = { ...course.profile, ...detectProfile(args.message, course.profile.grade) }
        validateYear(course.profile)
      }
      const { value, ...info } = await discuss(course, args.message, { engine: args.engine, signal })
      signal?.throwIfAborted()
      course.messages.push({ role: 'user', text: args.message }, { role: 'assistant', text: value })
      return { ...db.save(args.workspace, course, { messages: course.messages }), ...info }
    },
    async plan_course(args, signal) {
      const course = db.get(args)
      if (args.instruction) {
        course.messages.push({ role: 'user', text: args.instruction })
        const profile = { ...course.profile, ...detectProfile(args.instruction, course.profile.grade) }
        if (course.documents && JSON.stringify(course.profile) !== JSON.stringify(profile)) course.outdated = true
        course.profile = profile
        validateYear(course.profile)
      }
      const { value, ...info } = await propose(course, { engine: args.engine, signal })
      signal?.throwIfAborted()
      return { ...savePlan(db, args.workspace, course, planSchema.parse(value)), ...info }
    },
    save_plan: args => savePlan(db, args.workspace, db.get(args), args.plan),
    async build_course(args, signal) {
      const course = db.get(args)
      if (!course.plan) throw new StudioError(409, 'Un plan est nécessaire avant de construire le cours.')
      if (course.plan.lessons.length !== course.profile.count) throw new StudioError(409, 'Adaptez le nombre de séances du plan avant de le valider.')
      const { value, ...info } = await develop(course, course.plan, { engine: args.engine, signal })
      signal?.throwIfAborted()
      const pack = documents(course, course.plan, value)
      return { ...db.save(args.workspace, course, { documents: pack, outdated: false }), ...info }
    },
    export_documents: args => exportDocuments(db, args.workspace, db.get(args), args.format),
    edit_document(args) {
      const course = db.get(args)
      if (!course.documents) throw new StudioError(409, 'Construisez les documents avant de les modifier.')
      return db.save(args.workspace, course, { documents: { ...course.documents, [args.kind]: args.text } })
    }
  }
  return <A extends Action>(action: A, raw: unknown, signal?: AbortSignal) =>
    scoped({ action }, () => observe(action, raw, handlers[action], signal))
}

export type StudioService = ReturnType<typeof studioService>
