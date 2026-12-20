import { useEffect, useState } from 'react'
import { Check, ExternalLink, FileText, Globe2, Headphones, Image, Link2, LoaderCircle, Plus, Search, Video } from 'lucide-react'
import { curriculum, errorMessage, maxSupports, media, studio, type Profile, type Support } from './api'
import { AddDocument } from './AddDocument'
import { Modal, Picker } from './Controls'
import { DocumentMenu, type DocumentChoice } from './DocumentMenu'

const icons = { Texte: FileText, Image, Audio: Headphones, Vidéo: Video, Document: Link2 }
const formats = media.map(k => [k, k] as [string, string])

export function SourceLink({ source }: { source: Support }) {
  const title = [source.title, source.locator].filter(Boolean).join(' · ')
  return source.url
    ? <a target="_blank" href={source.url} rel="noreferrer">{title} <ExternalLink size={14} /></a>
    : <span>{title}</span>
}

function SourceCard({ source, selected, toggle }: { source: Support; selected: boolean; toggle: () => void }) {
  const Icon = icons[source.kind]
  return (
    <article className={`source ${selected ? 'selected' : ''}`}>
      <div className="source-icon"><Icon size={20} /></div>
      <div className="source-info">
        <div className="source-details">{[source.kind, source.level, source.publisher, source.date].filter(Boolean).join(' · ')}</div>
        <h3><SourceLink source={source} /></h3>
        {source.sourceUrl && <a href={source.sourceUrl} rel="noreferrer" target="_blank">Page d’origine <ExternalLink size={14} /></a>}
        <p>{source.note}</p>
        {source.studentPrompt && <details><summary>Consigne et corrigé indicatif</summary>
          <p lang="en">{source.studentPrompt}</p><p>{source.teacherKey}</p>
        </details>}
        {source.rights && <p className="subtle">{source.rights}</p>}
        {source.excerpt && <details><summary>Lire l’extrait</summary><p>{source.excerpt}</p></details>}
        {source.sourceText && <details><summary>Passage de préparation · non imprimé</summary><p>{source.sourceText}</p></details>}
      </div>
      <button className="icon-button" onClick={toggle} aria-pressed={selected} aria-label={`${selected ? 'Retirer' : 'Ajouter'} ${source.title}`} title={selected ? 'Retirer du corpus' : 'Ajouter au corpus'}>
        {selected ? <Check /> : <Plus />}
      </button>
    </article>
  )
}

export function Supports({ initial, explore, profile, onSave, close, initialQuery = '', workspace, busy: saving, error, guided }: {
  initial: Support[]; profile: Profile; onSave: (items: Support[]) => void; close: () => void; initialQuery?: string
  workspace: string; explore: boolean; busy: boolean; error: string; guided: boolean
}) {
  const [query, setQuery] = useState(initialQuery)
  const [kind, setKind] = useState('')
  const [axis, setAxis] = useState('')
  const [web, setWeb] = useState('')
  const [results, setResults] = useState<Support[]>([])
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [adding, setAdding] = useState<DocumentChoice>()
  const [selected, setSelected] = useState(initial)
  const [tab, setTab] = useState<'search' | 'chosen'>(explore || !initial.length ? 'search' : 'chosen')
  const guide = curriculum(profile)
  const isSelected = (s: Support) => selected.some(x => x.id === s.id)
  const toggle = (s: Support) => setSelected(prev => isSelected(s) ? prev.filter(x => x.id !== s.id) : [...prev, s])
  useEffect(() => {
    if (adding || tab !== 'search') return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      setBusy(true)
      setNotice('')
      studio('search_supports', {
        query: query.trim() || undefined, kind: kind as Support['kind'] || undefined,
        grade: profile.grade, year: profile.year, axis: Number(axis) || undefined, web: !!web
      }, controller.signal).then(data => {
        if (controller.signal.aborted) return
        setResults(data.results)
        setNotice(data.warning ?? '')
      }).catch(e => {
        if (!controller.signal.aborted) setNotice(errorMessage(e))
      }).finally(() => {
        if (!controller.signal.aborted) setBusy(false)
      })
    }, 170)
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [query, profile.grade, profile.year, kind, axis, web, tab, adding])

  if (adding) return <AddDocument workspace={workspace} choice={adding} guided={guided} existing={selected} remaining={maxSupports - selected.length} forSelection cancel={() => setAdding(undefined)} add={items => {
    setSelected([...selected, ...items])
    setAdding(undefined)
    setTab('chosen')
  }} />
  return (
    <Modal title="Supports pédagogiques" close={close} wide>
      <div className="sheet-content">
          <div className="row-head">
            <div className="segments">
              <button aria-pressed={tab === 'search'} onClick={() => setTab('search')}>Explorer</button>
              <button aria-pressed={tab === 'chosen'} onClick={() => setTab('chosen')}>Ma sélection ({selected.length})</button>
            </div>
            <DocumentMenu choose={setAdding} allowNotes={workspace !== '__config__'} full={selected.length >= maxSupports} disabled={saving} />
          </div>
          {tab === 'search' ? <>
            <form className="search-row" onSubmit={e => { e.preventDefault(); setWeb(query.trim()); setAxis(''); setKind('') }}>
              <label className="search-box"><Search /><input type="search" aria-label="Rechercher un support" maxLength={350} value={query} placeholder="Rechercher un support, un thème…"
                onChange={e => { setQuery(e.target.value); setWeb('') }} /></label>
              <button className="secondary" disabled={busy || !query.trim()} title="Envoyer la recherche au moteur configuré"><Globe2 />Sur le web</button>
            </form>
            <div className="filters">
              <Picker label="Format de support" value={kind} options={[['', 'Tous les formats'], ...formats]} onChange={k => { setKind(k); setWeb('') }} />
              <Picker label={`${guide.axisLabel} · ${guide.grade}`} value={axis} onChange={a => { setAxis(a); setWeb('') }}
                options={[['', `Tous les ${guide.axisLabel.toLowerCase()}s`], ...guide.axes.map(a => [String(a.number), `${guide.axisLabel} ${a.number} · ${a.title}`] as [string, string])]} />
            </div>
            <p className="subtle">{web ? 'Résultats locaux et pistes web non vérifiées. Consultez les originaux avant de les retenir.' : 'Sélection anglophone · Niveaux indicatifs après étayage. Les filtres par axe correspondent à votre classe.'}</p>
            {notice && <p className="notice">{notice}</p>}
            {busy && <LoaderCircle className="spin" aria-label="Recherche en cours" />}
            {!busy && !results.length && <p>Aucun support trouvé. Essayez un autre terme ou ajoutez votre propre document.</p>}
            {results.map(s => <SourceCard key={s.id} source={s} selected={isSelected(s)} toggle={() => toggle(s)} />)}
          </> : <>
            {!selected.length && <p>Choisissez un support dans « Explorer » ou ajoutez votre propre document.</p>}
            {selected.map(s => <div key={s.id} className="corpus-item">
              <SourceCard source={s} selected toggle={() => toggle(s)} />
              <label className="check-line"><input type="checkbox" checked={!!s.reviewed}
                onChange={() => setSelected(selected.map(item => item.id === s.id ? { ...item, reviewed: !item.reviewed } : item))} />
                J’ai vérifié l’accès, le niveau et les droits d’utilisation.</label>
            </div>)}
          </>}
      </div>
      <footer className="sheet-actions">
        {error && <p className="form-error" role="alert">{error}</p>}
        <span className="subtle">{selected.length >= maxSupports ? `${maxSupports} supports maximum` : `${selected.length} support${selected.length !== 1 ? 's' : ''}`}</span>
        <button className="ghost" onClick={close} disabled={saving}>Annuler</button>
        <button className="primary" onClick={() => onSave(selected)} disabled={selected.length > maxSupports || saving}><Check />Appliquer</button>
      </footer>
    </Modal>
  )
}
