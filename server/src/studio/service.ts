import { annotate, elapsed, isSlow, log, reference, scoped, type Fields } from '../logging.js'
import { develop, discuss, indexDocument, propose, type DiscussionTools, type StudioEvents } from './assistant.js'
import { type Action, type Course, type Input, type Plan, type Profile, type Results, completeProfile, inputs, planSchema, supports as corpusSchema } from './contract.js'
import { curriculum, isCollege, preparedAxes, programmeKey } from './curriculum.js'
import { documents } from './documents.js'
import { detectProfile, shortTitle } from './guided.js'
import { references, supportIds } from './materials.js'
import { readPage, type ReadOptions } from './read-page.js'
import { CourseStore, exportDocuments, savePdf, StudioError, validateProfile } from './store.js'
import { searchSupports, topicSupports } from './supports.js'

async function programme(db: CourseStore, profile: Profile, workspace?: string) {
  validateProfile(profile)
  return { ...curriculum(profile), prepared: workspace ? preparedAxes(await db.list(workspace), profile) : [] }
}

async function check(db: CourseStore, workspace: string, course: Course) {
  const { supports, plan, profile } = course
  const points: string[] = []
  const skills = [...new Set(plan?.lessons.flatMap(l => l.skills))]
  if (!plan) points.push('Établir un plan avant de construire les fiches.')
  if (course.needsAlignment) points.push('Le programme a changé. Vérifier et enregistrer le plan ou en demander un nouveau.')
  if (plan && plan.lessons.length !== profile.count) points.push('Adapter le nombre de séances à la durée prévue.')
  if (!supports.length) points.push(plan?.lessons.some(l => l.input)
    ? 'Les exemples créés pour la classe ne sont pas des sources authentiques. Relisez-les avant diffusion.'
    : 'Prévoir un exemple de langue à travailler ou joindre un support.')
  if (supports.some(s => !s.reviewed)) points.push('Vérifier l’accès, les droits de diffusion et le niveau des documents sélectionnés.')
  if (supports.some(s => s.level?.startsWith('B')) && curriculum(profile).target.startsWith('A')) {
    points.push('Un support est proposé au niveau B. Prévoir un extrait court, un lexique et une première écoute ou lecture guidée.')
  }
  if (plan && supports.some(s => !plan.lessons.some(l => supportIds(l).includes(s.id)))) points.push('Un support du corpus n’est associé à aucune séance.')
  if (plan && !skills.includes('MED')) points.push('Envisager une activité de médiation : reformuler un passage pour un autre groupe.')
  if (plan && !skills.includes('CO')) points.push('Pour varier la réception, envisager un court extrait sonore.')
  if (course.outdated) points.push('Les documents datent d’une version précédente du plan.')
  return { programme: await programme(db, profile, workspace), points, skills }
}

function ensureSupports(course: Course, plan: Plan) {
  if (plan.lessons.flatMap(supportIds).some(id => !course.supports.some(s => s.id === id))) {
    throw new StudioError(400, 'Une séance référence un support absent du corpus.')
  }
}

function validateAxes(profile: Profile, numbers: number[]) {
  const guide = curriculum(profile)
  if (numbers.some(n => n > guide.axes.length)) {
    throw new StudioError(400, `${guide.grade} · ${guide.year} : choisissez un ${guide.axisLabel.toLowerCase()} de 1 à ${guide.axes.length}.`)
  }
}

function includeSources(course: Course, additions?: Course['supports']) {
  if (!additions?.length) return
  const result = corpusSchema.safeParse([...course.supports, ...additions])
  if (!result.success) throw new StudioError(400, 'Vérifiez le nombre de supports, les doublons et la longueur des passages.')
  course.supports = result.data
  if (course.documents) course.outdated = true
}

function savePlan(db: CourseStore, workspace: string, course: Course, plan: Plan) {
  validateAxes(course.profile, plan.angles.map(a => a.axis))
  ensureSupports(course, plan)
  const changed = JSON.stringify(plan) !== JSON.stringify(course.plan)
  return db.save(workspace, course, {
    profile: { ...course.profile, count: plan.lessons.length }, messages: course.messages,
    plan, needsAlignment: undefined, outdated: Boolean(course.documents && (changed || course.outdated))
  })
}

const corpusText = (supports: Course['supports']) => JSON.stringify(supports, (key, value) => key === 'reviewed' ? undefined : value)

function reviseProfile(current: Profile, changes: Partial<Profile> = {}) {
  const profile = { ...current, ...changes }
  if (isCollege(profile.grade) && !changes.language && current.language === 'LVC') profile.language = 'LVA'
  validateProfile(profile)
  return profile
}

function revise(course: Course, instruction?: string, profile?: Partial<Profile>) {
  if (instruction) course.messages.push({ role: 'user', text: instruction })
  const next = reviseProfile(course.profile, profile)
  if (course.documents && JSON.stringify(course.profile) !== JSON.stringify(next)) course.outdated = true
  course.profile = next
}

async function preparePlan(db: CourseStore, args: Input<'preview_plan'>, preview: boolean, signal?: AbortSignal, onEvent?: StudioEvents) {
  const course = await db.get(args)
  includeSources(course, args.additions)
  if (args.lesson && !course.plan?.lessons[args.lesson - 1]) throw new StudioError(400, 'Séance introuvable dans ce plan.')
  if (args.lesson && course.needsAlignment) throw new StudioError(409, 'Vérifiez d’abord le plan pour le nouveau programme.')
  if (args.lesson && course.plan?.lessons.length !== course.profile.count) throw new StudioError(409, 'Ajustez d’abord le nombre de séances du plan.')
  const request = args.instruction || (preview && [...course.messages].reverse().find(m => m.role === 'user')?.text)
  revise(course, args.instruction, !args.lesson && request ? detectProfile(request, course.profile.grade) : undefined)
  const { value, ...info } = await propose(course, { engine: args.engine, signal, onEvent }, args.lesson)
  signal?.throwIfAborted()
  const plan = planSchema.parse(value)
  if (!preview) return { ...await savePlan(db, args.workspace, course, plan), ...info }
  validateAxes(course.profile, plan.angles.map(a => a.axis))
  ensureSupports(course, plan)
  return { ...course, plan, ...info }
}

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
  if (['discuss_course', 'plan_course', 'preview_plan', 'index_document', 'build_course'].includes(action)) {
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
  if ('items' in result) return { results: result.items.length }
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

export type ServiceOptions = ReadOptions & { onEvent?: StudioEvents }

export function studioService(db: CourseStore, options: ServiceOptions = {}) {
  const handlers: Handlers = {
    list_workspaces: () => ({ workspaces: db.workspaces() }),
    get_curriculum: ({ profile, workspace }) => programme(db, completeProfile(profile), workspace),
    read_page: ({ url, pageOnly }, signal) => readPage(url, signal, { ...options, pageOnly }),
    async save_pdf({ workspace, url }, signal) {
      const root = db.root(workspace)
      let bytes: Buffer | undefined
      const page = await readPage(url, signal, { ...options, receivePdf: file => { bytes = file } })
      signal?.throwIfAborted()
      if (!bytes || page.format !== 'pdf') throw new StudioError(422, page.warning || 'Sélectionnez le PDF à conserver.', 'search_unavailable')
      return { title: page.title, url: page.url || url, path: await savePdf(root, workspace, page.title, bytes) }
    },
    index_document: ({ pages }, signal) => indexDocument(pages, signal),
    search_supports(args, signal) {
      if (args.grade) {
        const profile = completeProfile({ grade: args.grade, ...(args.year && { year: args.year }) })
        validateProfile(profile)
        if (args.axis) validateAxes(profile, [args.axis])
      }
      return searchSupports(args, signal)
    },
    list_courses: async ({ workspace }) => ({ courses: await db.list(workspace) }),
    get_course: args => db.get(args),
    check_course: async args => check(db, args.workspace, await db.get(args)),
    create_course({ workspace, brief, title, profile, supports }) {
      const selected = completeProfile({ ...detectProfile(brief), ...profile })
      return db.create(workspace, {
        brief, title: title ?? shortTitle(brief, selected), profile: selected,
        supports: supports ?? (/\bsans (?:aucun |mes |les )?(?:docs?|documents?|supports?)\b/i.test(brief) ? [] : topicSupports(brief, selected).slice(0, 2))
      })
    },
    async update_course(args) {
      const course = await db.get(args)
      const { title = course.title, archived = course.archived, supports = course.supports } = args
      const profile = reviseProfile(course.profile, args.profile)
      const differentProgramme = programmeKey(profile.grade, profile.year) !== programmeKey(course.profile.grade, course.profile.year)
      const changed = title !== course.title || JSON.stringify(profile) !== JSON.stringify(course.profile) ||
        corpusText(supports) !== corpusText(course.supports)
      const plan = course.plan && {
        ...course.plan,
        lessons: course.plan.lessons.map(l => ({
          ...l, ...references(supportIds(l).filter(id => supports.some(s => s.id === id)))
        }))
      }
      return db.save(args.workspace, course, {
        archived, title, supports, profile, plan, needsAlignment: !!plan && (differentProgramme || course.needsAlignment),
        outdated: Boolean(course.documents && (changed || course.outdated))
      })
    },
    async discuss_course(args, signal) {
      const course = await db.get(args)
      includeSources(course, args.additions)
      if (!course.plan && args.message !== course.brief) {
        course.profile = reviseProfile(course.profile, detectProfile(args.message, course.profile.grade))
      }
      const tools: DiscussionTools = {
        async search({ query, web, kind }) {
          const { results, warning } = await searchSupports({
            query, web, kind, grade: course.profile.grade, year: course.profile.year
          }, signal)
          return {
            warning,
            results: results.slice(0, 6).map(({ id, title, publisher, kind, level, url, note, date, reviewed }) => ({
              id, title, publisher, kind, level, url, note, date, reviewed
            }))
          }
        },
        async read({ url, pageOnly }) {
          const page = await readPage(url, signal, { ...options, pageOnly })
          return {
            format: page.format, title: page.title, url: page.url, warning: page.warning,
            text: page.text.slice(0, 4500),
            choices: page.choices?.slice(0, 12),
            markers: page.markers?.slice(0, 20).map(({ kind, title, locator, url }) => ({ kind, title, locator, url }))
          }
        },
        async propose({ instruction, lesson }) {
          const draft = structuredClone(course)
          if (lesson && !draft.plan?.lessons[lesson - 1]) throw new StudioError(400, 'Séance introuvable dans ce plan.')
          if (lesson && draft.needsAlignment) throw new StudioError(409, 'Vérifiez d’abord le plan pour le nouveau programme.')
          if (lesson && draft.plan?.lessons.length !== draft.profile.count) throw new StudioError(409, 'Ajustez d’abord le nombre de séances du plan.')
          revise(draft, instruction, !lesson ? detectProfile(instruction, draft.profile.grade) : undefined)
          const { value } = await propose(draft, { engine: args.engine ?? 'model', signal }, lesson)
          signal?.throwIfAborted()
          const plan = planSchema.parse(value)
          validateAxes(draft.profile, plan.angles.map(a => a.axis))
          ensureSupports(draft, plan)
          const summary = lesson
            ? `Aperçu prêt pour la séance ${lesson} (${plan.lessons[lesson - 1].title}).`
            : `Aperçu du plan prêt (${plan.lessons.length} séances, problématique : ${plan.question}).`
          return { summary, proposal: { plan, profile: draft.profile, lesson, instruction } }
        }
      }
      const { value, ...info } = await discuss(course, args.message, {
        engine: args.engine, signal, onEvent: options.onEvent, tools
      }, args.document)
      signal?.throwIfAborted()
      course.messages.push({ role: 'user', text: args.message }, { role: 'assistant', text: value.text })
      const saved = await db.save(args.workspace, course, { messages: course.messages })
      return { ...saved, ...info, ...(value.proposal ? { proposal: value.proposal } : {}) }
    },
    plan_course: (args, signal) => preparePlan(db, args, false, signal, options.onEvent),
    preview_plan: (args, signal) => preparePlan(db, args, true, signal, options.onEvent),
    async save_plan(args) {
      const course = await db.get(args)
      includeSources(course, args.additions)
      revise(course, args.instruction, args.profile)
      return savePlan(db, args.workspace, course, args.plan)
    },
    async build_course(args, signal) {
      const course = await db.get(args)
      if (!course.plan) throw new StudioError(409, 'Un plan est nécessaire avant de construire le cours.')
      if (course.needsAlignment) throw new StudioError(409, 'Le programme a changé. Vérifiez et enregistrez le plan ou demandez un nouveau plan.')
      if (course.plan.lessons.length !== course.profile.count) throw new StudioError(409, 'Adaptez le nombre de séances du plan avant de le valider.')
      const { value, ...info } = await develop(course, course.plan, { engine: args.engine, signal, onEvent: options.onEvent })
      signal?.throwIfAborted()
      const pack = documents(course, course.plan, value)
      return { ...await db.save(args.workspace, course, { documents: pack, outdated: false }), ...info }
    },
    export_documents: async args => exportDocuments(db, args.workspace, await db.get(args), args.format),
    async edit_document(args) {
      const course = await db.get(args)
      if (!course.documents) throw new StudioError(409, 'Construisez les documents avant de les modifier.')
      return db.save(args.workspace, course, { documents: { ...course.documents, [args.kind]: args.text } })
    }
  }
  return <A extends Action>(action: A, raw: unknown, signal?: AbortSignal) =>
    scoped({ action }, () => observe(action, raw, handlers[action], signal))
}

export type StudioService = ReturnType<typeof studioService>
