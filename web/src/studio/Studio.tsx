import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { ArrowRight, Check, ChevronRight, CircleHelp, ListChecks, LoaderCircle, Menu, MessageCircle, Moon, SlidersHorizontal, Sun, X } from 'lucide-react'
import { getMeta, setTheme, type Meta } from '../api'
import { AccountButton } from '../Account'
import { identity, storageKey } from '../identity'
import WorkspaceModal from '../components/WorkspaceModal'
import { toast, Toaster } from 'sonner'
import { Composer, Inspiration } from './Composer'
import { AddDocument } from './AddDocument'
import { Modal, Settings, withGrade } from './Controls'
import { DocumentMenu, type DocumentChoice } from './DocumentMenu'
import { DocumentsView, Markdown } from './Documents'
import { Library, ProgrammePage } from './Pages'
import { PlanEditor, PlanProposal, PlanView, Review } from './Plan'
import { AttachProposal, DocumentProposal, PlanSketchCard } from './Proposals'
import { Agents, Help, Sidebar, type Overlay, type Page } from './Sidebar'
import { SourceLink, Supports } from './Supports'
import { resolveLinks, type Question } from './linkedDocument'
import {
  curriculum, defaultProfile, detectProfile, errorMessage, gradeName, ideasFor, maxSupports, ref, sessionCount, studio, studioStream,
  docName, type Course, type DocKind, type DocumentDraft, type Generation, type PlanProposalDraft, type PlanSketch, type Profile, type Report,
  type StudioStreamEvent, type Summary, type Support
} from './api'
import '@fontsource-variable/dm-sans'
import '@fontsource-variable/newsreader'
import '@fontsource-variable/newsreader/wght-italic.css'
import './studio.css'

const Notes = lazy(() => import('../App'))
const steps = { discussion: 'Discussion', plan: 'Plan', course: 'Cours' }
type Step = keyof typeof steps
type Route = { page: Page; id?: string; step: Step }

function currentRoute(): Route {
  if (location.pathname === '/notes') return { page: 'notes', step: 'discussion' }
  const [page, id, step] = location.hash.slice(1).split('/')
  if (page === 'library' || page === 'program') return { page, step: 'discussion' }
  return { page: 'atelier', id: page === 'sequence' ? id : undefined, step: step === 'plan' || step === 'course' ? step : 'discussion' }
}

function initialProfile(workspace: string) {
  try {
    const raw = localStorage.getItem(storageKey(`profile.${workspace}`))
    if (raw) return { ...defaultProfile(), ...JSON.parse(raw) } as Profile
  } catch {}
  return defaultProfile()
}

function documentPrompt(items: Support[]) {
  if (!items.length) return ''
  if (items.some(s => s.locator)) return 'Prépare une séquence en suivant les repères du manuel dans l’ordre. Indique les supports et leurs pages sans inventer leur contenu. '
  return items.length === 1 ? `Prépare une séquence à partir de « ${items[0].title} ». ` : 'Prépare une séquence à partir des documents joints. '
}

type Choice = Question & { answer: (indexes: number[]) => void }

function LinkChoice({ question, cancel }: { question: Choice; cancel: () => void }) {
  const { title, choices, limit, answer } = question
  const [selection, setSelection] = useState<number[]>([])
  return <Modal title={title} close={cancel}>
    <section className="sheet-content link-options">
      {limit && <p>{selection.length} / {limit} sélectionnés. Les passages retenus servent à la préparation, sans être imprimés sur la fiche élève.</p>}
      {choices.map((c, i) => limit
        ? <label className="check-line" key={i}>
          <input type="checkbox" checked={selection.includes(i)} disabled={!selection.includes(i) && selection.length === limit}
            onChange={e => setSelection(e.target.checked ? [...selection, i] : selection.filter(j => j !== i))} />{c.title}
        </label>
        : <button type="button" className="secondary" key={i} onClick={() => answer([i])}>{c.title}</button>)}
    </section>
    <footer className="sheet-actions">
      <button className="ghost" onClick={cancel}>Annuler</button>
      {limit && <button className="primary" disabled={!selection.length} onClick={() => answer(selection)}>Continuer</button>}
    </footer>
  </Modal>
}

function Workshop({ workspace, choose, dark, toggleTheme, focusSession }: {
  workspace: string; choose: (name: string, session?: string) => void; dark: boolean; toggleTheme: () => void; focusSession?: string
}) {
  const [route, setRoute] = useState(currentRoute)
  const [overlay, setOverlay] = useState<Overlay>(null)
  const [rail, setRail] = useState(false)
  const [folders, setFolders] = useState(false)
  const [guided, setGuided] = useState(() => localStorage.getItem(storageKey('guided')) === 'true')
  const [selection, setSelection] = useState(() => initialProfile(workspace))
  const [detected, setDetected] = useState<Partial<Profile>>({})
  const profile = withGrade({ ...selection, ...detected }, detected.grade ?? selection.grade)
  const setProfile = (next: Profile) => {
    setSelection(next)
    setDetected({})
  }
  const [attachments, setAttachments] = useState<Support[]>([])
  const [courses, setCourses] = useState<Summary[]>([])
  const [current, setCurrent] = useState<Course>()
  const [report, setReport] = useState<Report>()
  const [otherIdeas, setOtherIdeas] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [warning, setWarning] = useState('')
  const [busy, setBusy] = useState('')
  const [pending, setPending] = useState('')
  const [streaming, setStreaming] = useState('')
  const [chat, setChat] = useState(false)
  const [document, setDocument] = useState<DocKind>('teacher')
  const [preview, setPreview] = useState<Generation>()
  const [previewTarget, setPreviewTarget] = useState(0)
  const [inlineProposal, setInlineProposal] = useState<PlanProposalDraft>()
  const [documentDraft, setDocumentDraft] = useState<DocumentDraft>()
  const [sketch, setSketch] = useState<PlanSketch>()
  const [instruction, setInstruction] = useState('')
  const [question, setQuestion] = useState<Choice>()
  const panel = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const action = useRef<AbortController>()
  const { id, page } = route
  const course = current && id === current.id ? current : undefined
  const step = (route.step === 'course' && !course?.documents) || (route.step === 'plan' && !course?.plan) ? 'discussion' : route.step
  const active = course?.profile ?? profile
  const guide = curriculum(active)
  const engine = guided ? 'guided' as const : undefined
  const recent = useRef(0)
  const refresh = useCallback(async () => {
    if (workspace === '__config__') return
    const seq = ++recent.current
    const { courses } = await studio('list_courses', { workspace })
    if (seq === recent.current) setCourses(courses)
  }, [workspace])

  const navigate = useCallback((next: Route, hash: string) => {
    const url = next.page === 'notes' ? '/notes' : `/${hash}`
    if (location.pathname + location.hash !== url) history.pushState(null, '', url)
    setRoute(next)
    setPreview(undefined)
    setPreviewTarget(0)
    setInlineProposal(undefined)
    setDocumentDraft(undefined)
    setStreaming('')
    setChat(false)
    setDocument('teacher')
    setOverlay(null)
    setRail(false)
    if (next.page !== 'notes') {
      setMessage('')
      setDetected({})
    }
    setError('')
    setWarning('')
  }, [])
  const go = (target: Page) => {
    if (busy) return
    if (target !== 'notes' && workspace === '__config__') {
      location.assign(target === 'atelier' ? '/' : `/#${target}`)
      return
    }
    if (target === 'program') setProfile(active)
    navigate({ page: target, step: 'discussion' }, target === 'atelier' ? '' : `#${target}`)
    if (target !== 'notes') setAttachments([])
    if (target === 'atelier') setProfile(initialProfile(workspace))
  }
  const show = (courseId: string, target: Step) => navigate({ page: 'atelier', id: courseId, step: target }, `#sequence/${courseId}/${target}`)
  const open = (c: Summary) => {
    if (!busy) show(c.id, c.stage === 'Cours' ? 'course' : c.stage === 'Plan' ? 'plan' : 'discussion')
  }
  const modal = (value: Overlay) => {
    if (busy) return
    if (value === 'replan') {
      setPreviewTarget(0)
      const lastUser = [...(course?.messages ?? [])].reverse().find(m => m.role === 'user')?.text
      setInstruction(message.trim() || (lastUser && lastUser !== course?.brief ? lastUser : ''))
    }
    setRail(false)
    setError('')
    setOverlay(value)
  }
  const openInlineProposal = (proposal: PlanProposalDraft) => {
    if (!course || busy) return
    setRail(false)
    setError('')
    if (!proposal.plan) return setOverlay('attach')
    setPreview({
      ...course, plan: proposal.plan, profile: proposal.profile ?? course.profile,
      supports: [...course.supports, ...proposal.additions ?? []], revision: proposal.revision ?? course.revision
    })
    setPreviewTarget(proposal.lesson ?? 0)
    setInstruction(proposal.instruction ?? '')
    setOverlay('replan')
  }
  const stale = (draft?: { revision?: number }) => !!course && draft?.revision !== undefined && draft.revision !== course.revision
  const close = () => {
    setPreview(undefined)
    setPreviewTarget(0)
    setError('')
    setOverlay(null)
  }

  useEffect(() => {
    const back = () => {
      action.current?.abort()
      navigate(currentRoute(), location.hash)
    }
    window.addEventListener('popstate', back)
    return () => {
      action.current?.abort()
      window.removeEventListener('popstate', back)
    }
  }, [navigate])

  useEffect(() => {
    const update = () => { void refresh().catch(e => setError(errorMessage(e))) }
    update()
    window.addEventListener('focus', update)
    return () => window.removeEventListener('focus', update)
  }, [refresh, page])

  const knownRevision = courses.find(c => c.id === id)?.revision
  useEffect(() => {
    if (!id || overlay || busy || (course && (knownRevision ?? 0) <= course.revision)) return
    const controller = new AbortController()
    studio('get_course', { workspace, id }, controller.signal).then(setCurrent)
      .catch(e => { if (!controller.signal.aborted) setError(errorMessage(e)) })
    return () => controller.abort()
  }, [workspace, id, course, knownRevision, overlay, busy])

  useEffect(() => {
    setReport(undefined)
    if (!course || !course.plan) return
    const controller = new AbortController()
    studio('check_course', { workspace, id: course.id }, controller.signal)
      .then(setReport).catch(e => { if (!controller.signal.aborted) setError(errorMessage(e)) })
    return () => controller.abort()
  }, [workspace, course])

  useEffect(() => {
    const viewport = step !== 'discussion' && chat ? panel.current : scroll.current
    if (!viewport) return
    if (step !== 'discussion' && !chat) return
    const turns = viewport.querySelectorAll('.user-turn')
    const lastTurn = turns[turns.length - 1]
    if (!lastTurn) viewport.scrollTop = 0
    else lastTurn.scrollIntoView({ block: 'start' })
  }, [id, page, step, course?.messages.length, pending, streaming, inlineProposal, documentDraft, chat])

  useEffect(() => { if (step !== 'discussion' && scroll.current) scroll.current.scrollTop = 0 }, [id, page, step])

  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !overlay) {
        if (rail) setRail(false)
        if (busy) action.current?.abort()
        else if (!rail) setChat(false)
      }
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [overlay, rail, busy])

  const run = async (label: string, task: (signal: AbortSignal) => Promise<Generation>, target?: Step | 'preview') => {
    if (action.current) return false
    const controller = new AbortController()
    action.current = controller
    setBusy(label)
    setError('')
    setWarning('')
    try {
      const { engine, warning, proposal, documentDraft, ...result } = await task(controller.signal)
      if (controller.signal.aborted) return false
      if (target === 'preview') {
        setPreview({ ...result, engine, warning })
        return true
      }
      setCurrent(result)
      setInlineProposal(proposal)
      setDocumentDraft(documentDraft)
      if (target) show(result.id, target)
      setWarning(warning ?? (engine === 'guided' ? 'Mode guidé · Proposition locale à adapter à votre classe.' : ''))
      setOverlay(null)
      return true
    } catch (e) {
      if (!controller.signal.aborted) setError(errorMessage(e))
      return false
    } finally {
      action.current = undefined
      setBusy('')
      setPending('')
      setStreaming('')
      setSketch(undefined)
      void refresh().catch(e => setError(errorMessage(e)))
    }
  }
  const streamEvent = (signal: AbortSignal) => (event: StudioStreamEvent) => {
    if (signal.aborted) return
    if (event.type === 'status') setBusy(event.label)
    else if (event.type === 'delta') setStreaming(prev => prev + event.text)
    else if (event.type === 'reset') setStreaming('')
    else if (event.type === 'plan') setSketch(event.sketch)
    else if (event.type === 'progress') {
      setBusy(event.done < event.total ? `Rédaction des fiches · séance ${event.done + 1} sur ${event.total}…` : 'Mise en forme des trois fiches…')
    }
  }

  const ask = (question: Question, signal: AbortSignal) => new Promise<number[]>((resolve, reject) => {
    signal.throwIfAborted()
    const stop = () => {
      setQuestion(undefined)
      reject(signal.reason)
    }
    signal.addEventListener('abort', stop, { once: true })
    setQuestion({ ...question, answer(indexes) {
      signal.removeEventListener('abort', stop)
      setQuestion(undefined)
      resolve(indexes)
    } })
  })

  const resolve = (text: string, signal: AbortSignal) => resolveLinks(text, course?.supports ?? attachments, workspace, signal,
    label => { if (!signal.aborted) setBusy(label) }, question => ask(question, signal))

  const send = async (plan: boolean, text: string) => {
    if (busy || (!text && !course)) return
    if (plan && course?.plan) {
      modal('replan')
      return
    }
    close()
    setMessage('')
    const working = plan ? 'Préparation du plan…' : 'Vulcain prépare sa réponse…'
    let landing: string | undefined
    const done = await run(working, async signal => {
      let draft = course
      const { added, message, warnings } = await resolve(text, signal)
      signal.throwIfAborted()
      setBusy(working)
      if (!draft) {
        const all = [...attachments, ...added]
        draft = await studio('create_course', {
          workspace, brief: message, profile, supports: all.length ? all : undefined
        }, signal)
        setCurrent(draft)
        show(draft.id, 'discussion')
        setAttachments([])
      }
      setPending(message)
      const turn = { ...ref(workspace, draft), engine, additions: course && added.length ? added : undefined }
      const onEvent = streamEvent(signal)
      const result = plan
        ? await studioStream('plan_course', { ...turn, instruction: course ? message || undefined : undefined }, onEvent, signal)
        : await studioStream('discuss_course', { ...turn, message, document: step === 'course' ? document : undefined }, onEvent, signal)
      if (warnings.length) result.warning = [...warnings, result.warning].filter(Boolean).join(' ')
      if (!plan && result.plan && !draft.plan) landing = result.id
      return result
    }, plan ? 'plan' : undefined)
    if (!done && text) setMessage(text)
    if (done && landing) show(landing, 'plan')
  }

  const launch = (p: Profile, text: string) => {
    if (busy) return
    if (page !== 'atelier' || id) go('atelier')
    setProfile(p)
    setMessage(text)
    requestAnimationFrame(() => input.current?.focus())
  }
  const openSources = () => modal('sources')
  const addDocument = (document: DocumentChoice) => modal({ document })
  const supports = course?.supports ?? attachments
  const full = supports.length >= maxSupports
  const documentMenu = <DocumentMenu choose={addDocument} explore={() => modal(full ? 'sources' : 'explore')} full={full} disabled={!!busy} />
  const update = (patch: Partial<Pick<Course, 'title' | 'profile' | 'supports'>>) =>
    course && run('Enregistrement…', signal => studio('update_course', { ...ref(workspace, course), ...patch }, signal))
  const saveSupports = (list: Support[]) => {
    if (course) {
      void update({ supports: list })?.then(saved => {
        if (!saved) return
        if (list.length > supports.length) toast.success('Document joint à la séquence', {
          description: course.plan ? 'Utilisez « Modifier le plan » pour l’associer à une séance.' : undefined
        })
        else toast.success('Supports enregistrés')
      })
      return
    }
    close()
    if (page !== 'atelier') go('atelier')
    if (page !== 'atelier' || !message.trim() || message === documentPrompt(attachments)) setMessage(documentPrompt(list))
    setAttachments(list)
    requestAnimationFrame(() => input.current?.focus())
  }
  const ideas = ideasFor(profile)
  const composer = <Composer value={message} setValue={text => {
    setMessage(text)
    if (!course) setDetected(detectProfile(text, selection.grade))
  }} inputRef={input} profile={active}
  setProfile={course ? undefined : setProfile} onSubmit={() => void send(false, message.trim())}
  supports={supports} onRemove={course ? undefined : key => saveSupports(attachments.filter(s => s.id !== key))}
  documentMenu={documentMenu} onDrop={full ? openSources : addDocument} openSupports={openSources}
  stop={busy ? () => action.current?.abort() : undefined} />
  const stepIndex = Object.keys(steps).indexOf(step)
  const thread = course && <>
    {course.messages[0]?.text !== course.brief && pending !== course.brief && <div className="user-turn">{course.brief}</div>}
    {course.messages.map((m, index) => m.role === 'user'
      ? <div className="user-turn" key={index}>{m.text}</div>
      : <div className="assistant-turn" key={index}>
        <div className="agent-label"><img src="/art/vulcain.svg" alt="" />Vulcain</div><Markdown text={m.text} />
      </div>)}
    {pending && <div className="user-turn">{pending}</div>}
    {streaming && <div className="assistant-turn streaming-turn">
      <div className="agent-label"><img src="/art/vulcain.svg" alt="" />Vulcain</div><Markdown text={streaming} />
    </div>}
    {sketch && busy && <PlanSketchCard sketch={sketch} />}
    {inlineProposal && !busy && <section className="proposal-card" role="region" aria-label="Proposition de Vulcain">
      <div>
        <b>{!inlineProposal.plan ? `${inlineProposal.additions?.length ?? 0} support${(inlineProposal.additions?.length ?? 0) > 1 ? 's' : ''} à joindre`
          : inlineProposal.lesson ? `Aperçu prêt · Séance ${inlineProposal.lesson}` : 'Aperçu du plan prêt'}</b>
        <p className="subtle">{!inlineProposal.plan ? inlineProposal.additions?.map(s => s.title).join(' · ')
          : inlineProposal.lesson ? inlineProposal.plan.lessons[inlineProposal.lesson - 1]?.title : inlineProposal.plan.question}</p>
        {stale(inlineProposal) && <p className="form-error">La séquence a changé depuis cette proposition.</p>}
      </div>
      <div className="buttons">
        <button className="ghost" onClick={() => setInlineProposal(undefined)}>Ignorer</button>
        <button className="primary" disabled={stale(inlineProposal)} onClick={() => openInlineProposal(inlineProposal)}>
          <ListChecks />{inlineProposal.plan ? 'Voir et appliquer' : 'Voir et joindre'}
        </button>
      </div>
    </section>}
    {documentDraft && !busy && <section className="proposal-card" role="region" aria-label="Fiche modifiée proposée">
      <div>
        <b>{docName[documentDraft.kind]} modifiée{documentDraft.lesson ? ` · séance ${documentDraft.lesson}` : ''}</b>
        <p className="subtle">{documentDraft.instruction}</p>
        {stale(documentDraft) && <p className="form-error">La séquence a changé depuis cette proposition.</p>}
      </div>
      <div className="buttons">
        <button className="ghost" onClick={() => setDocumentDraft(undefined)}>Ignorer</button>
        <button className="primary" disabled={stale(documentDraft)} onClick={() => { setError(''); setOverlay('docdraft') }}><ListChecks />Voir et appliquer</button>
      </div>
    </section>}
  </>
  const notification = error || warning
  return (
    <div className={`studio ${rail ? 'rail-toggled' : ''}`} data-appearance={dark ? 'night' : 'day'}>
      <button className="drawer-backdrop" aria-label="Fermer le menu" onClick={() => setRail(false)} />
      <Toaster theme={dark ? 'dark' : 'light'} position="bottom-right" richColors closeButton />
      <Sidebar {...{ workspace, page, open, modal }} choose={name => { setRail(false); choose(name) }}
        onOpenFolder={() => setFolders(true)} courseId={id} profile={active}
        navigate={go} library={courses} toggle={() => setRail(!rail)} />
      <main className="studio-main">
        <header className="studio-topbar">
          <button className="icon-button expand" aria-label="Ouvrir le menu" onClick={() => setRail(!rail)}><Menu /></button>
          <div className="crumb">
            <button onClick={() => go('atelier')}>Atelier</button>
            <ChevronRight size={15} />
            <span>{page === 'notes' ? 'Notes et fichiers' : page === 'library' ? 'Mes séquences' : page === 'program' ? 'Programme' : course?.title ?? 'Nouvelle séquence'}</span>
          </div>
          <div className="top-tools">
            {page !== 'notes' && <button className="course-settings" onClick={() => modal('settings')} aria-label="Configurer la classe">
              <SlidersHorizontal size={16} />{active.minutes} min<span> par séance</span>
            </button>}
            <button className="icon-button" onClick={toggleTheme} aria-label={dark ? 'Thème clair' : 'Thème sombre'} title={dark ? 'Thème clair' : 'Thème sombre'}>{dark ? <Sun /> : <Moon />}</button>
            <button className="icon-button help-button" aria-label="Guide de l’atelier" onClick={() => modal('help')} title="Guide de l’atelier"><CircleHelp /></button>
            <AccountButton agents={() => modal('mcp')} />
          </div>
        </header>
        {course && <div className="step-bar">
          <div className="stepper">
            {(Object.keys(steps) as Step[]).map((key, i) => (
              <button key={key} aria-current={step === key ? 'step' : undefined} disabled={!!busy || (i === 1 && !course.plan) || (i === 2 && !course.documents)}
                onClick={() => show(course.id, key)}>
                <span>{stepIndex > i ? <Check size={14} /> : i + 1}</span>{steps[key]}
              </button>
            ))}
          </div>
          <button className="profile-line" onClick={() => modal('settings')}>{gradeName[active.grade]} {guide.language} · {guide.target} · {sessionCount(active.count)} <SlidersHorizontal size={15} /></button>
          {step !== 'discussion' && <button className="secondary discuss" aria-expanded={chat} onClick={() => setChat(!chat)}><MessageCircle />Discuter avec Vulcain</button>}
        </div>}
        {notification && !overlay && <div className={`status-line ${error ? 'is-error' : ''}`} role={error ? 'alert' : 'status'}>
          {notification}<button className="icon-button" aria-label="Masquer" onClick={() => { setError(''); setWarning('') }}><X /></button>
        </div>}
        {busy && <div className="status-line working" role="status"><LoaderCircle className="spin" size={17} />{busy}<button className="ghost" onClick={() => action.current?.abort()}>Arrêter</button></div>}
        {page === 'notes' ? <Suspense fallback={<div className="loading"><LoaderCircle className="spin" /></div>}>
          <Notes workspace={workspace} theme={dark ? 'dark' : 'light'} choose={choose} focusSession={focusSession} prepare={support => saveSupports([support])} />
        </Suspense> : <div className="studio-work"><div className="studio-scroll" ref={scroll}>
          {page === 'atelier' && !id && <div className="home-wrap">
            <div className="home">
              <img className="mast-art" src="/art/desk.svg" alt="" />
              <h1>Que prépare-t-on <em>aujourd’hui&nbsp;?</em></h1>
              <p className="intro">De la première idée à la séquence d’anglais prête pour la classe.</p>
              {composer}
              <Inspiration year={profile.year} items={ideas.slice(otherIdeas ? 3 : 0, otherIdeas ? 6 : 3)} shuffle={() => setOtherIdeas(!otherIdeas)}
                onPick={topic => launch({ ...withGrade(profile, topic.grade), count: topic.count }, `${topic.title} — ${topic.focus}. ${topic.question}`)} />
            </div>
          </div>}
          {page === 'library' && <Library items={courses} open={open} create={() => go('atelier')} archive={c => {
            void studio('update_course', { ...ref(workspace, c), archived: !c.archived }).then(refresh).catch(e => setError(errorMessage(e)))
          }} />}
          {page === 'program' && <ProgrammePage workspace={workspace} profile={selection} set={setProfile} prepare={launch} />}
          {id && !course && !error && <div className="loading"><LoaderCircle className="spin" /></div>}
          {course && step === 'discussion' && <div className="thread">
            {thread}
            {!busy && <>
              <section className="thread-sources">
                <div className="row-head"><h3>Supports retenus</h3><button className="ghost" onClick={openSources}>Gérer les supports <ChevronRight size={16} /></button></div>
                {course.supports.length ? course.supports.map(s => <p key={s.id}><SourceLink source={s} /><small>{s.kind} · {s.publisher}</small></p>) : <p className="subtle">Aucun document pour le moment.</p>}
              </section>
              <div className="next-step">
                {course.plan && <button className="secondary" onClick={() => modal('replan')}>Reproposer un plan</button>}
                {course.plan ? <button className="primary" onClick={() => show(course.id, 'plan')}>Voir le plan <ArrowRight /></button>
                  : <button className="primary" onClick={() => void send(true, message.trim())}><ListChecks />Proposer un plan</button>}
              </div>
            </>}
          </div>}
          {course && step === 'plan' && course.plan && <PlanView course={course} report={report} edit={() => modal('edit')} build={() => modal('review')} regenerate={() => modal('replan')} supports={openSources} documentMenu={documentMenu} />}
          {course && step === 'course' && course.documents && <DocumentsView key={course.id} workspace={workspace} course={course} kind={document} onSelect={setDocument}
            save={(kind, text, revision) => run('Enregistrement…', signal => studio('edit_document', { workspace, id: course.id, revision, kind, text }, signal))} />}
        </div>
        {chat && course && step !== 'discussion' && <aside className="discussion-panel" aria-label="Discussion avec Vulcain">
          <div className="row-head"><h3>{step === 'course' ? docName[document] : 'Plan'} · Discussion</h3><button className="icon-button" aria-label="Fermer la discussion" onClick={() => setChat(false)}><X /></button></div>
          <div className="panel-thread" ref={panel} aria-live="polite">{thread}</div>
          <p className="subtle">Demandez une modification du plan ou d’une fiche : Vulcain prépare un aperçu, rien ne change sans votre accord.{step === 'course' && !guided && ' La fiche ouverte est partagée avec l’assistant.'}</p>
          {composer}
        </aside>}
        </div>}
        {course && step === 'discussion' && <div className="thread-foot">{composer}</div>}
      </main>
      {overlay === 'attach' && course && inlineProposal?.additions && <AttachProposal additions={inlineProposal.additions} stale={stale(inlineProposal)} busy={!!busy} close={close}
        apply={() => void run('Ajout des supports…', signal => studio('update_course', {
          ...ref(workspace, course), revision: inlineProposal.revision ?? course.revision, supports: [...course.supports, ...inlineProposal.additions!]
        }, signal))} />}
      {overlay === 'docdraft' && course && documentDraft && <DocumentProposal course={course} draft={documentDraft} stale={stale(documentDraft)} busy={!!busy} error={error} close={close}
        apply={() => {
          const { kind, text, revision } = documentDraft
          void run('Enregistrement de la fiche…', signal => studio('edit_document', { workspace, id: course.id, revision: revision ?? course.revision, kind, text }, signal))
            .then(saved => {
              if (!saved) return
              show(course.id, 'course')
              setDocument(kind)
            })
        }} />}
      {overlay && typeof overlay === 'object' && <AddDocument workspace={workspace} choice={overlay.document} busy={!!busy} error={error} guided={guided} existing={supports} remaining={maxSupports - supports.length}
        cancel={close} add={items => saveSupports([...supports, ...items])} />}
      {(overlay === 'sources' || overlay === 'explore') && <Supports initial={supports} explore={overlay === 'explore'} profile={active} close={close} workspace={workspace} busy={!!busy} error={error} guided={guided}
        initialQuery={course && !course.supports.length ? course.title : ''} onSave={saveSupports} />}
      {overlay === 'settings' && <Settings initial={active} guided={guided} close={close} courseTitle={course?.title}
        onSave={values => {
          close()
          setGuided(values.guided)
          localStorage.setItem(storageKey('guided'), String(values.guided))
          if (course) void update({ title: values.title, profile: values.profile })
          else {
            setProfile(values.profile)
            localStorage.setItem(storageKey(`profile.${workspace}`), JSON.stringify(values.profile))
          }
        }} />}
      {overlay === 'edit' && course && <PlanEditor course={course} close={close} error={error} busy={!!busy} save={plan => {
        void run('Enregistrement du plan…', signal => studio('save_plan', { ...ref(workspace, course), plan }, signal))
      }} />}
      {overlay === 'review' && course && <Review course={course} report={report} close={close} build={() => {
        close()
        void run('Construction des trois fiches…', signal => studioStream('build_course', { ...ref(workspace, course), confirmed: true, engine }, streamEvent(signal), signal), 'course')
      }} />}
      {overlay === 'replan' && course && <PlanProposal course={course} preview={preview} initialTarget={previewTarget} instruction={instruction} setInstruction={setInstruction}
        busy={busy} stop={() => action.current?.abort()} error={error} close={close}
        request={lesson => void run('Préparation de l’aperçu…', async signal => {
          const { added, message, warnings } = await resolve(instruction.trim(), signal)
          signal.throwIfAborted()
          setBusy('Préparation de l’aperçu…')
          const result = await studioStream('preview_plan', {
            ...ref(workspace, course), lesson, instruction: message || undefined, engine, additions: added.length ? added : undefined
          }, streamEvent(signal), signal)
          if (warnings.length) result.warning = [...warnings, result.warning].filter(Boolean).join(' ')
          return result
        }, 'preview')}
        accept={() => preview?.plan && void run('Enregistrement du plan…', signal => studio('save_plan', {
          ...ref(workspace, preview), plan: preview.plan!, profile: preview.profile, instruction: preview.messages[course.messages.length]?.text,
          additions: preview.supports.length > course.supports.length ? preview.supports.slice(course.supports.length) : undefined
        }, signal), 'plan')} />}
      {overlay === 'help' && <Help close={close} />}
      {question && <LinkChoice question={question} cancel={() => action.current?.abort()} />}
      {overlay === 'mcp' && <Agents close={close} />}
      {!identity.user && <WorkspaceModal open={folders} onSelect={choose} onClose={() => setFolders(false)} />}
    </div>
  )
}

export default function Studio() {
  const [workspace, setWorkspace] = useState('')
  const [dark, setDark] = useState(false)
  const [focusSession, setFocusSession] = useState<string>()
  const [error, setError] = useState('')
  useEffect(() => {
    getMeta().then((data: Meta) => {
      const names = data.workspaces.map(w => w.name).filter(w => w !== '__config__' || location.pathname === '/notes')
      const stored = localStorage.getItem(storageKey('ws'))
      const selected = stored && names.includes(stored) ? stored : names[0]
      setDark(identity.user ? data.theme === 'dark' : localStorage.getItem(storageKey('studio.dark')) === 'true')
      if (selected) {
        setWorkspace(selected)
        localStorage.setItem(storageKey('ws'), selected)
      } else setError('Ajoutez un espace de travail pour démarrer.')
    }).catch(e => setError(errorMessage(e)))
  }, [])
  useEffect(() => {
    document.documentElement.dataset.appearance = dark ? 'night' : 'day'
  }, [dark])
  if (!workspace) return <div className="loading">{error ? <p>{error} <a href="/notes">Ouvrir les notes</a></p> : <LoaderCircle className="spin" />}</div>
  return <Workshop key={workspace} workspace={workspace} dark={dark} toggleTheme={() => {
    if (identity.user) void setTheme(dark ? 'light' : 'dark').catch(() => setDark(dark))
    else localStorage.setItem(storageKey('studio.dark'), String(!dark))
    setDark(!dark)
  }} focusSession={focusSession} choose={(name, session) => {
    if (name === workspace) return
    const path = location.pathname === '/notes' || name === '__config__' ? '/notes' : '/'
    history.replaceState(null, '', path)
    localStorage.setItem(storageKey('ws'), name)
    setFocusSession(session)
    setWorkspace(name)
  }} />
}
