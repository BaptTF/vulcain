import { useEffect, useState, type FormEvent } from 'react'
import { Check, ExternalLink, FileText, Globe2, Headphones, Image, Link2, LoaderCircle, Plus, Search, Video } from 'lucide-react'
import { curriculum, errorMessage, media, studio, type Profile, type Support } from './api'
import { Modal, Picker } from './Controls'

const icons = { Texte: FileText, Image, Audio: Headphones, Vidéo: Video, Document: Link2 }
const formats = media.map(k => [k, k] as [string, string])

export function SourceLink({ source }: { source: Support }) {
  return source.url
    ? <a target="_blank" href={source.url} rel="noreferrer">{source.title} <ExternalLink size={14} /></a>
    : <span>{source.title}</span>
}

function SourceCard({ source, selected, toggle }: { source: Support; selected: boolean; toggle: () => void }) {
  const Icon = icons[source.kind]
  return (
    <article className={`source ${selected ? 'selected' : ''}`}>
      <div className="source-icon"><Icon size={20} /></div>
      <div className="source-info">
        <div className="source-details">{[source.kind, source.level, source.publisher, source.date].filter(Boolean).join(' · ')}</div>
        <h3><SourceLink source={source} /></h3>
        <p>{source.note}</p>
        {source.studentPrompt && <details><summary>Consigne et corrigé indicatif</summary>
          <p lang="en">{source.studentPrompt}</p><p>{source.teacherKey}</p>
        </details>}
        {source.rights && <p className="subtle">{source.rights}</p>}
        {source.excerpt && <details><summary>Lire l’extrait</summary><p>{source.excerpt}</p></details>}
      </div>
      <button className="icon-button" onClick={toggle} aria-pressed={selected} aria-label={`${selected ? 'Retirer' : 'Ajouter'} ${source.title}`} title={selected ? 'Retirer du corpus' : 'Ajouter au corpus'}>
        {selected ? <Check /> : <Plus />}
      </button>
    </article>
  )
}

function AddSource({ add, cancel }: { add: (s: Support) => void; cancel: () => void }) {
  const [error, setError] = useState('')
  const [excerpt, setExcerpt] = useState('')
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const field = (key: string) => String(data.get(key) ?? '').trim()
    const link = field('url')
    const url = link ? URL.parse(link) : null
    if (link && (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password || /[\s<>\\]/.test(link))) {
      return setError('Utilisez une adresse http ou https sans identifiants.')
    }
    if (!link && !excerpt.trim()) return setError('Ajoutez un lien, un texte ou un extrait de document.')
    if (!field('title') || !field('publisher')) return setError('Précisez le titre et la source.')
    add({
      id: `perso-${Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-')}`,
      kind: field('kind') as Support['kind'], title: field('title'), url: link || undefined,
      publisher: field('publisher'), note: field('note') || 'Support ajouté par le professeur.', excerpt: excerpt.trim() || undefined
    })
  }
  return (
    <form className="add-source" onSubmit={submit}>
      <label>Titre<input name="title" required maxLength={250} placeholder="Titre du document" /></label>
      <div className="form-grid">
        <label>Auteur, média ou institution<input name="publisher" required maxLength={150} /></label>
        <label>Format<select name="kind">{media.map(m => <option key={m}>{m}</option>)}</select></label>
      </div>
      <label>Adresse du support<input type="url" name="url" placeholder="https://…" maxLength={2048} /></label>
      <label>Texte ou extrait à distribuer<textarea value={excerpt} maxLength={10000} onChange={e => setExcerpt(e.target.value)} rows={5} placeholder="Copiez un extrait que vous avez le droit de diffuser…" /></label>
      <label className="file-input">Importer un texte (.txt, .md)<input type="file" accept=".txt,.md,text/plain,text/markdown" onChange={async e => {
        const file = e.target.files?.[0]
        if (!file) return
        if (file.size > 40000) return setError('Le texte dépasse 10 000 caractères. Sélectionnez un extrait.')
        const contents = await file.text()
        if (contents.length > 10000) return setError('Le texte dépasse 10 000 caractères. Sélectionnez un extrait.')
        setError('')
        setExcerpt(contents)
      }} /></label>
      <label>Piste d’exploitation (professeur)<textarea name="note" maxLength={1000} rows={2} placeholder="Passage à retenir, difficultés, prérequis…" /></label>
      <p className="subtle">Le lien n’est pas lu automatiquement. L’extrait figurera sur la fiche élève et sera transmis à l’assistant en mode IA. Retirez toute donnée personnelle.</p>
      {!!error && <p className="form-error" role="alert">{error}</p>}
      <div className="buttons"><button type="button" className="secondary" onClick={cancel}>Retour</button><button className="primary"><Plus />Ajouter au corpus</button></div>
    </form>
  )
}

export function Supports({ initial, profile, onSave, close, initialQuery = '' }: {
  initial: Support[]; profile: Profile; onSave: (items: Support[]) => void; close: () => void; initialQuery?: string
}) {
  const [query, setQuery] = useState(initialQuery)
  const [kind, setKind] = useState('')
  const [axis, setAxis] = useState('')
  const [web, setWeb] = useState('')
  const [results, setResults] = useState<Support[]>([])
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [adding, setAdding] = useState(false)
  const [selected, setSelected] = useState(initial)
  const [tab, setTab] = useState<'search' | 'chosen'>('search')
  const guide = curriculum(profile)
  const isSelected = (s: Support) => selected.some(x => x.id === s.id)
  const toggle = (s: Support) => setSelected(prev => isSelected(s) ? prev.filter(x => x.id !== s.id) : [...prev, s])
  useEffect(() => {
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
  }, [query, profile.grade, profile.year, kind, axis, web])

  return (
    <Modal title={adding ? 'Ajouter un support' : 'Supports pédagogiques'} close={close} wide>
      <div className="sheet-content">
        {adding ? <AddSource cancel={() => setAdding(false)} add={s => {
          toggle(s)
          setAdding(false)
          setTab('chosen')
        }} /> : <>
          <div className="row-head">
            <div className="segments">
              <button aria-pressed={tab === 'search'} onClick={() => setTab('search')}>Explorer</button>
              <button aria-pressed={tab === 'chosen'} onClick={() => setTab('chosen')}>Mon corpus ({selected.length})</button>
            </div>
            <button className="ghost" onClick={() => setAdding(true)}><Plus />Lien ou texte</button>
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
            {!busy && !results.length && <p>Aucun support trouvé. Essayez un autre terme ou ajoutez un lien.</p>}
            {results.map(s => <SourceCard key={s.id} source={s} selected={isSelected(s)} toggle={() => toggle(s)} />)}
          </> : <>
            {!selected.length && <p>Choisissez un document dans « Explorer » ou ajoutez un lien.</p>}
            {selected.map(s => <div key={s.id} className="corpus-item">
              <SourceCard source={s} selected toggle={() => toggle(s)} />
              <label className="check-line"><input type="checkbox" checked={!!s.reviewed}
                onChange={() => setSelected(selected.map(item => item.id === s.id ? { ...item, reviewed: !item.reviewed } : item))} />
                J’ai vérifié l’accès, le niveau et les droits d’utilisation.</label>
            </div>)}
          </>}
        </>}
      </div>
      {!adding && <footer className="sheet-actions">
        <span className="subtle">{selected.length > 12 ? '12 supports maximum' : `${selected.length} support${selected.length !== 1 ? 's' : ''}`}</span>
        <button className="ghost" onClick={close}>Annuler</button>
        <button className="primary" onClick={() => onSave(selected)} disabled={selected.length > 12}><Check />Appliquer</button>
      </footer>}
    </Modal>
  )
}
