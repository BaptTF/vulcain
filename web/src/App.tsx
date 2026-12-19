import { useCallback, useEffect, useRef, useState } from 'react'
import { BookOpen, Eye, Files, MessagesSquare, NotebookPen, Plus } from 'lucide-react'
import { writeFile } from './api'
import { storageKey } from './identity'
import { Modal } from './studio/Controls'
import { errorMessage, maxExcerptLength, type Support } from './studio/api'
import { type Tab } from './components/EditorPane'
import AgentToasts from './components/AgentToasts'
import Workbench, { PANE_IDS, paneTitle, type PaneId, type WorkbenchHandle } from './components/Workbench'
import 'dockview-react/dist/styles/dockview.css'
import './notes.css'

type SavedTabs = { tabs: string[]; active: string | null }

function tabsKey(ws: string): string {
  return storageKey(`tabs.${ws}`)
}

function readSavedTabs(ws: string): SavedTabs {
  if (!ws) return { tabs: [], active: null }
  try {
    const raw = localStorage.getItem(tabsKey(ws))
    if (!raw) return { tabs: [], active: null }
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed?.tabs)) return { tabs: [], active: null }
    const paths = parsed.tabs.filter((p: unknown): p is string => typeof p === 'string')
    const active =
      typeof parsed.active === 'string' && paths.includes(parsed.active)
        ? parsed.active
        : (paths[0] ?? null)
    return { tabs: paths, active }
  } catch {
    return { tabs: [], active: null }
  }
}

function persistTabs(ws: string, tabs: Tab[], active: string | null): void {
  if (!ws) return
  try {
    localStorage.setItem(tabsKey(ws), JSON.stringify({ tabs: tabs.map(t => t.path), active }))
  } catch {}
}

const icons = { tree: Files, editor: NotebookPen, preview: Eye, agent: MessagesSquare }
const compact = window.matchMedia('(max-width: 960px)')
const templates = {
  'Note libre': '',
  'Séance': '## Objectif\n\n\n## Mise en route\n\n\n## Activités\n\n\n## Trace écrite & travail à faire\n\n',
  'Fiche de lecture': '## Source et droits\n\n\n## Extrait\n\n\n## Repérages linguistiques\n\n\n## Questions de compréhension\n\n'
}

export default function Notes({ workspace: activeWs, theme, choose, focusSession, prepare }: {
  workspace: string
  theme: 'light' | 'dark'
  choose: (name: string, session?: string) => void
  focusSession?: string
  prepare: (support: Support) => void
}) {
  const [saved] = useState(() => readSavedTabs(activeWs))
  const [tabs, setTabs] = useState<Tab[]>(() => saved.tabs.map(path => ({ path })))
  const [activeTab, setActiveTab] = useState(saved.active)
  const [creating, setCreating] = useState(false)
  const [sessionFocus, setSessionFocus] = useState(focusSession ? { ws: activeWs, sessionId: focusSession } : null)
  const [activeSessionId, setActiveSessionId] = useState<string | undefined>(undefined)
  const flushRef = useRef<(() => void) | null>(null)
  const workbenchRef = useRef<WorkbenchHandle>(null)
  const [mobile, setMobile] = useState(compact.matches)
  const [view, setView] = useState<PaneId>(focusSession ? 'agent' : saved.active ? 'editor' : 'tree')
  const [excerpt, setExcerpt] = useState<string>()

  const [panes, setPanes] = useState<Record<PaneId, boolean>>(() => {
    const defaults = { tree: true, editor: true, preview: false, agent: !!focusSession }
    try {
      const raw = localStorage.getItem(storageKey('panes.v3'))
      if (raw) return { ...defaults, ...JSON.parse(raw) }
    } catch {}
    return defaults
  })

  const handlePanesChange = useCallback((next: Record<PaneId, boolean>) => {
    setPanes(prev => (PANE_IDS.every(id => prev[id] === next[id]) ? prev : next))
  }, [])

  useEffect(() => {
    const resize = () => setMobile(compact.matches)
    compact.addEventListener('change', resize)
    return () => compact.removeEventListener('change', resize)
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(storageKey('panes.v3'), JSON.stringify(panes))
    } catch {}
  }, [panes])

  useEffect(() => {
    persistTabs(activeWs, tabs, activeTab)
  }, [tabs, activeTab, activeWs])

  const openFile = useCallback((path: string) => {
    setTabs(prev => {
      if (prev.some(t => t.path === path)) return prev
      return [...prev, { path }]
    })
    setActiveTab(path)
    setView('editor')
    workbenchRef.current?.show('editor')
  }, [])

  useEffect(() => {
    const key = storageKey(`openCopy.${activeWs}`)
    const copy = sessionStorage.getItem(key)
    if (!copy) return
    sessionStorage.removeItem(key)
    if (/^Cours - [\p{Letter}\p{Number} -]+\/[123] - [\p{Letter} ]+\.(md|docx)$/u.test(copy)) openFile(copy)
  }, [openFile, activeWs])

  const closeTab = useCallback((path: string) => {
    setTabs(prev => {
      const next = prev.filter(t => t.path !== path)
      return next
    })
    setActiveTab(cur => cur === path ? tabs.filter(t => t.path !== path).at(-1)?.path ?? null : cur)
  }, [tabs])

  const openAgentSession = useCallback(
    (workspace: string, sessionId: string) => {
      if (workspace !== activeWs) return choose(workspace, sessionId)
      setView('agent')
      workbenchRef.current?.show('agent')
      setSessionFocus({ ws: workspace, sessionId })
    },
    [choose, activeWs]
  )

  const onSessionFocusApplied = useCallback(() => setSessionFocus(null), [])

  const onActiveThreadChange = useCallback((workspace: string, sessionId: string | undefined) => {
    if (workspace === activeWs) setActiveSessionId(sessionId)
  }, [activeWs])

  const title = activeTab?.split('/').pop()?.replace(/\.(md|txt)$/i, '') ?? ''
  return (
    <div className="app notes">
      <AgentToasts activeWs={activeWs} activeSessionId={activeSessionId} onOpen={openAgentSession} />
      <header className="notes-head">
        <h1>Mes notes</h1>
        {activeTab && /\.(md|txt)$/i.test(activeTab) && activeWs !== '__config__' &&
          <button className="secondary" aria-label="Préparer une séquence" title="Préparer une séquence avec cette note" onClick={() => {
            const text = workbenchRef.current?.text()
            if (text !== undefined) setExcerpt(text)
          }}><BookOpen /><span>Préparer une séquence</span></button>}
        <button className="primary" onClick={() => setCreating(true)}><Plus />Nouvelle note</button>
      </header>
      <div className="viewbar" role="group" aria-label="Affichage des notes">
        {PANE_IDS.map(id => {
          const Icon = icons[id]
          const active = mobile ? id === view : panes[id]
          return <button key={id} className={`pane-toggle${active ? ' active' : ''}`} data-view={id}
            aria-pressed={active} onClick={() => mobile ? setView(id) : workbenchRef.current?.togglePane(id)}>
            <Icon size={16} />{paneTitle[id]}
          </button>
        })}
      </div>
      <div className="main-panels">
        <Workbench
          ref={workbenchRef}
          ws={activeWs}
          theme={theme}
          mobileView={mobile ? view : undefined}
          create={() => setCreating(true)}
          panes={panes}
          onPanesChange={handlePanesChange}
          tabs={tabs}
          activePath={activeTab}
          onActivate={setActiveTab}
          onClose={closeTab}
          onOpen={openFile}
          flushRef={flushRef}
          sessionFocus={sessionFocus}
          onSessionFocusApplied={onSessionFocusApplied}
          onActiveThreadChange={onActiveThreadChange}
        />
      </div>
      {creating && <CreateNote workspace={activeWs} close={() => setCreating(false)} open={openFile} />}
      {excerpt !== undefined && <Modal title="Préparer une séquence" close={() => setExcerpt(undefined)}>
        <div className="sheet-content">
          <p>Choisissez l’extrait de « {title} » à joindre au corpus. Votre note reste intacte. Retirez les données personnelles avant de continuer.</p>
          <label>Extrait de la note<textarea rows={9} value={excerpt} onChange={e => setExcerpt(e.target.value)} /></label>
          <span className={excerpt.length > maxExcerptLength ? 'form-error' : 'subtle'}>{excerpt.length.toLocaleString('fr-FR')} / {maxExcerptLength.toLocaleString('fr-FR')} caractères</span>
        </div>
        <footer className="sheet-actions">
          <button className="ghost" onClick={() => setExcerpt(undefined)}>Annuler</button>
          <button className="primary" disabled={!excerpt.trim() || excerpt.length > maxExcerptLength} onClick={() => prepare({
            id: `note-${crypto.randomUUID()}`, title: title.slice(0, 250) || 'Ma note', kind: 'Texte', publisher: 'Mes notes',
            note: 'Extrait sélectionné par le professeur.', excerpt: excerpt.trim()
          })}>Joindre à une nouvelle séquence</button>
        </footer>
      </Modal>}
    </div>
  )
}

function CreateNote({ workspace, open, close }: { workspace: string; open: (path: string) => void; close: () => void }) {
  const [name, setName] = useState('')
  const [template, setTemplate] = useState<keyof typeof templates>('Note libre')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const title = name.trim().replace(/\.md$/i, '').trim()
  const create = async () => {
    if (!title || busy) return
    if (/^[.]|[\\/:*?"<>|]/.test(title)) return setError('Choisissez un titre sans caractères spéciaux.')
    setBusy(true)
    try {
      const filename = `${title}.md`
      await writeFile(workspace, filename, `# ${title}\n\n${templates[template]}`, true)
      open(filename)
      close()
    } catch (e) {
      setError(errorMessage(e))
      setBusy(false)
    }
  }
  return <Modal title="Nouvelle note" close={close}>
    <form onSubmit={e => { e.preventDefault(); void create() }}>
      <div className="sheet-content">
        <label>Titre de la note<input autoFocus required maxLength={100} value={name} onChange={e => setName(e.target.value)} placeholder="Ex. New York, a city of contrasts" /></label>
        <label>Modèle<select value={template} onChange={e => setTemplate(e.target.value as keyof typeof templates)}>
          {Object.keys(templates).map(t => <option key={t}>{t}</option>)}
        </select></label>
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>
      <footer className="sheet-actions">
        <button type="button" className="ghost" onClick={close}>Annuler</button>
        <button className="primary" disabled={busy || !title}>Créer la note</button>
      </footer>
    </form>
  </Modal>
}
