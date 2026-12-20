import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useDropzone } from 'react-dropzone'
import { Check, ChevronDown, FileText, LoaderCircle, Paperclip } from 'lucide-react'
import { getTree } from '../api'
import { errorMessage, maxExcerptLength, maxSourceLength, media, studio, type Support } from './api'
import { canImport, extensions, importDocument, pageImages } from './importDocument'
import { detectMarkers, type Marker } from '../../../server/src/studio/markers'
import { contextText, fitSources, markerSupports, sourceBudget, supportKey } from '../../../server/src/studio/linked'
import { readLink, type LinkedDocument } from './linkedDocument'
import { Modal } from './Controls'
import type { DocumentChoice } from './DocumentMenu'

const headings = { file: 'Vérifier le document', notes: 'Joindre une note', text: 'Coller un texte', link: 'Ajouter un lien', references: 'Repères du manuel' }
type Draft = Partial<Pick<Support, 'title' | 'publisher' | 'url' | 'kind' | 'note' | 'excerpt'>> & {
  filename?: string; pages?: string[]; scanned?: boolean; file?: File
}
type Row = Marker & { selected: boolean }
const blank: Row = { kind: 'Vidéo', title: '', locator: '', selected: true }

function samples(draft: Draft) {
  const pages = draft.pages ?? [draft.excerpt ?? '']
  const limit = Math.min(4000, Math.floor(50000 / pages.length))
  return pages.map(page => page.length <= limit ? page : `${page.slice(0, limit - 220)}\n…\n${page.slice(-215)}`)
}

function NotesPicker({ workspace, value, choose, disabled }: {
  workspace: string; value?: string; choose: (path: string) => void; disabled: boolean
}) {
  const [notes, setNotes] = useState<string[]>()
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    getTree(workspace).then(({ entries }) => {
      if (active) setNotes(entries.filter(e => e.type === 'file' && canImport(e.name) && !/(^|\/)\./.test(e.path)).map(e => e.path))
    }).catch(e => { if (active) setError(errorMessage(e)) })
    return () => { active = false }
  }, [workspace])
  if (error) return <p className="form-error" role="alert">{error}</p>
  if (!notes) return <p role="status">Chargement des notes…</p>
  if (!notes.length) return <p>Aucun document compatible dans cet espace. Choisissez un fichier sur votre appareil ou collez un texte.</p>
  return <label>Choisir une note
    <select value={value ?? ''} disabled={disabled} onChange={e => choose(e.target.value)}>
      <option value="" disabled>Notes et fichiers de cet espace…</option>
      {notes.map(path => <option key={path} value={path}>{path}</option>)}
    </select>
  </label>
}

interface Props {
  workspace: string
  choice: DocumentChoice
  forSelection?: boolean
  add: (supports: Support[]) => void
  existing: Support[]
  remaining: number
  guided: boolean
  cancel: () => void
  busy?: boolean
  error?: string
}

export function AddDocument({ workspace, choice, forSelection, add, existing, cancel, busy = false, error, remaining, guided }: Props) {
  const method = Array.isArray(choice) ? 'file' : choice
  const [input, setInput] = useState<File[] | string | undefined>(Array.isArray(choice) ? choice : undefined)
  const [problem, setProblem] = useState('')
  const [draft, setDraft] = useState<Draft>({})
  const [status, setStatus] = useState('')
  const [notice, setNotice] = useState('')
  const [linked, setLinked] = useState<LinkedDocument>()
  const [saved, setSaved] = useState('')
  const [linkOnly, setLinkOnly] = useState(false)
  const [print, setPrint] = useState(method !== 'link')
  const [rows, setRows] = useState<Row[] | undefined>(method === 'references' ? [blank] : undefined)
  const [loading, setLoading] = useState(false)
  const action = useRef<AbortController>()
  useEffect(() => () => action.current?.abort(), [])
  const { title = '', excerpt = '', filename, kind = method === 'link' ? 'Document' : 'Texte' } = draft
  const markers = useMemo(() => linked?.markers ?? detectMarkers(draft.pages ?? [excerpt], linked?.page, maxSourceLength), [draft.pages, excerpt, linked])
  const review = (items: Marker[]) => {
    setProblem('')
    setRows(items.map((item, i) => ({ ...item, selected: i < remaining })))
  }
  const edit = (patch: Draft) => {
    setProblem('')
    setDraft({ ...draft, ...patch })
  }
  const reading = !!input || loading
  const { getInputProps, getRootProps, isDragActive, open } = useDropzone({
    noClick: true, noKeyboard: true, onDrop: setInput, disabled: method !== 'file' || reading || busy
  })
  useEffect(() => {
    if (!input) return
    const controller = new AbortController()
    const { signal } = controller
    setProblem('')
    setNotice('')
    setStatus('Extraction du texte…')
    setRows(undefined)
    setDraft({})
    const filename = typeof input === 'string' ? input : input[0]?.name
    importDocument(input, workspace, signal, text => { if (!signal.aborted) setStatus(text) }).then(doc => {
      if (signal.aborted) return
      setPrint(!(doc.scanned || /\.pdf$/i.test(filename ?? '')))
      setDraft({ ...doc, filename, file: /\.(pdf|jpe?g|png|webp)$/i.test(doc.file.name) ? doc.file : undefined })
    }).catch(e => {
      if (signal.aborted) return
      setPrint(true)
      setDraft({ filename })
      setProblem(errorMessage(e))
    })
      .finally(() => { if (!signal.aborted) setInput(undefined) })
    return () => controller.abort()
  }, [input, workspace])

  const ready = !input && (method !== 'notes' || !!filename)
  const contextOnly = !!excerpt && !print
  const tooLong = !contextOnly && excerpt.length > maxExcerptLength
  const address = draft.url?.trim() ?? ''
  const url = address ? URL.parse(address) : null
  const source = url?.hostname.slice(0, 150) || (method === 'notes' ? 'Mes notes' : 'Document personnel')
  const suggestedTitle = url?.hostname || excerpt.trim().split('\n', 1)[0].slice(0, 80)
  const validUrl = url && !url.username && !url.password && !/[\s<>\\]/.test(address)
  const selected = rows?.filter(row => row.selected) ?? []
  const disabled = !ready || reading || busy || (rows ? !selected.length || selected.length > remaining
    : tooLong || !(method === 'link' ? address : excerpt.trim()))
  const update = (index: number, patch: Partial<Row>) => setRows(rows?.map((row, i) => i === index ? { ...row, ...patch } : row))
  const request = async (operation: 'read' | 'index' | 'save', target = address, pageOnly = false) => {
    if (reading || busy || action.current) return
    const controller = new AbortController()
    action.current = controller
    const { signal } = controller
    setLoading(true)
    setStatus(operation === 'index' ? 'Repérage des supports…' : operation === 'save' ? 'Enregistrement du PDF…' : 'Lecture de la page publique…')
    setProblem('')
    setNotice('')
    try {
      if (operation === 'save') {
        const result = await studio('save_pdf', { workspace, url: target, confirmed: true }, signal)
        if (!signal.aborted) setSaved(result.path)
      } else if (operation === 'index') {
        const images = draft.file ? await pageImages(draft.file, signal, status => { if (!signal.aborted) setStatus(status) }) : undefined
        setStatus('Repérage des supports…')
        const { items } = await studio('index_document', { pages: samples(draft), images }, signal)
        if (!signal.aborted) review(items.map(({ kind, title, page, printed }) => ({
          kind, title, locator: printed ? `p. ${printed}` : draft.pages?.length ? `Page ${linked?.page ?? page}` : ''
        })))
      } else {
        const result = await readLink(target, workspace, signal, status => { if (!signal.aborted) setStatus(status) }, pageOnly)
        if (signal.aborted) return
        setLinked(result)
        setSaved('')
        setPrint(false)
        edit({ url: target, title: linked ? result.title : title || result.title, excerpt: result.text, pages: result.pages, scanned: result.scanned })
        if (result.markers?.length) review(result.markers)
        setNotice(result.warning || (result.choices?.length ? '' : result.page ? `PDF récupéré · page ${result.page}.` : result.format === 'pdf' ? `PDF récupéré · ${result.pages?.length} page(s).`
          : result.text ? 'Texte public récupéré. Vérifiez le passage à conserver.'
            : 'Seul le titre est accessible. Ajoutez les repères manuellement ou importez le PDF ou une capture.'))
      }
    } catch (e) {
      if (!signal.aborted) setProblem(errorMessage(e))
    } finally {
      action.current = undefined
      if (!signal.aborted) setLoading(false)
    }
  }
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (disabled) return
    if (address && (!validUrl || !['http:', 'https:'].includes(url!.protocol))) {
      return setProblem('Utilisez une adresse http ou https sans identifiants.')
    }
    const resource = linked?.url || address || undefined
    if (rows) return add(fitSources(markerSupports(selected, title.trim() || source, resource, address || undefined), existing))
    if (method === 'link' && !linkOnly && !linked && !excerpt.trim()) {
      if (url?.protocol !== 'https:') return setProblem('La lecture nécessite une adresse HTTPS. Vous pouvez aussi garder le lien seul.')
      return void request('read')
    }
    add([{
      id: supportKey(), title: title.trim() || suggestedTitle.slice(0, 250),
      publisher: draft.publisher?.trim() || source, kind,
      url: resource, sourceUrl: resource !== address ? address || undefined : undefined,
      locator: linked?.page ? `Page ${linked.page}` : undefined,
      excerpt: contextOnly ? undefined : excerpt.trim() || undefined,
      sourceText: contextOnly && excerpt.trim() ? contextText(excerpt.trim(), draft.pages, sourceBudget(existing)) || undefined : undefined,
      note: draft.note?.trim() || 'Support ajouté par le professeur.'
    }])
  }
  const linkField = <label>Adresse du support<input type="url" placeholder="https://…" maxLength={2048} required={method === 'link'}
    disabled={reading} value={draft.url ?? ''} onChange={e => {
      if (!linked) return edit({ url: e.target.value })
      setLinked(undefined)
      setNotice('')
      edit({ url: e.target.value, title: '', excerpt: '', pages: undefined, scanned: false })
    }} /></label>
  return <Modal title={rows ? headings.references : headings[method]} wide={!!rows} close={() => { if (!busy) cancel() }}>
    <form onSubmit={submit}>
      <div className="sheet-content add-source">
        {method === 'file' && <div {...getRootProps({ className: `file-row ${isDragActive ? 'active' : ''}` })}>
          <input {...getInputProps({ multiple: false, accept: extensions.join(','), 'aria-label': 'Fichier à importer' })} />
          <FileText size={17} />
          <span title={filename}>{isDragActive ? 'Déposez le fichier ici' : filename || (reading ? 'Lecture…' : 'Fichier non importé')}</span>
          <button type="button" className="ghost" onClick={open} disabled={busy || reading}>Changer de fichier</button>
        </div>}
        {method === 'notes' && <NotesPicker workspace={workspace} value={filename} disabled={busy || reading} choose={setInput} />}
        {reading && <p role="status"><LoaderCircle className="spin" size={16} /> {status}</p>}
        {notice && <p className="notice">{notice}</p>}
        {rows && <>
          <label>Manuel ou source<input maxLength={150} value={title} placeholder={source} onChange={e => edit({ title: e.target.value })} /></label>
          <p className="subtle">Le repérage peut être incomplet. Vérifiez l’ordre, le format et la page. {rows.some(r => r.sourceText)
            ? 'Les passages des supports cochés servent à préparer le cours, sans être imprimés sur la fiche élève.'
            : 'Seuls les repères cochés seront joints, sans le texte du manuel.'}</p>
          <div className="row-head">
            <span className={selected.length > remaining ? 'form-error' : 'subtle'}>{selected.length} / {remaining} sélectionnés</span>
            <button type="button" className="ghost" onClick={() => setRows(rows.map((row, i) => ({ ...row, selected: !selected.length && i < remaining })))}>
              {selected.length ? 'Tout décocher' : 'Tout cocher'}
            </button>
          </div>
          {rows.map((row, i) => <div key={i} className="reference-row">
            <input type="checkbox" aria-label={`Retenir le support ${i + 1}`} checked={row.selected} onChange={e => update(i, { selected: e.target.checked })} />
            <select aria-label={`Format ${i + 1}`} value={row.kind} onChange={e => update(i, { kind: e.target.value as Support['kind'] })}>
              {media.map(m => <option key={m}>{m}</option>)}
            </select>
            <input aria-label={`Titre ${i + 1}`} placeholder="Titre facultatif" maxLength={250} value={row.title} onChange={e => update(i, { title: e.target.value })} />
            <input aria-label={`Page ${i + 1}`} placeholder="Page" maxLength={160} value={row.locator} onChange={e => update(i, { locator: e.target.value })} />
          </div>)}
          <button className="ghost inline" type="button" disabled={rows.length >= 48} onClick={() => setRows([...rows, blank])}>Ajouter un repère</button>
          {method !== 'references' && <button type="button" className="ghost inline" onClick={() => setRows(undefined)}>Revenir à l’extrait</button>}
        </>}
        {ready && !rows && !loading && <>
          {method === 'link' && <>
            {linkField}
            {!linked && !excerpt && <>
              <p className="subtle">Vulcain cherche le PDF ou les pages publiques du manuel, sans connexion au site.</p>
              <label className="check-line"><input type="checkbox" checked={linkOnly} onChange={e => setLinkOnly(e.target.checked)} />Garder uniquement le lien</label>
              {!linkOnly && <button className="secondary inline" type="button" disabled={!validUrl || url?.protocol !== 'https:' || busy} onClick={() => void request('read')}>Lire la page publique</button>}
            </>}
            {!!linked?.choices?.length && <section className="link-options">
              <b>{linked.format === 'book' ? 'Choisissez une unité' : 'PDF disponibles'}</b>
              {linked.choices.map(c => <button className="secondary" key={c.url} type="button" disabled={busy} onClick={() => void request('read', c.url)}>{c.title}</button>)}
            </section>}
            {linked?.format === 'pdf' && (saved
              ? <p role="status">PDF enregistré dans mes notes : {saved}</p>
              : <button type="button" className="secondary inline" disabled={busy} onClick={() => void request('save', linked.url || address)}>Enregistrer le PDF dans mes notes</button>)}
            {(linked?.format === 'chapter' || (linked?.format === 'pdf' && linked.url !== address)) &&
              <button type="button" className="ghost inline" disabled={busy} onClick={() => void request('read', address, true)}>Lire cette page seulement</button>}
          </>}
          {draft.scanned && <p className="notice">Texte reconnu sur cet appareil{draft.pages && draft.pages.length > 1 && ` · ${draft.pages.length} pages`}. Vérifiez les titres et les numéros de page.</p>}
          <section className="manual-options">
            <b>Utiliser le manuel sans le recopier</b>
            {!!markers.length && <>
              <p className="subtle">{markers.length} repère{markers.length > 1 ? 's possibles' : ' possible'}{linked?.markers ? ' dans le manuel en ligne.' : ' sur cet appareil. Aucun envoi du texte.'}</p>
              <button className="secondary" type="button" disabled={busy} onClick={() => review(markers)}>Voir les repères détectés</button>
            </>}
            {!guided && !!excerpt.trim() && <>
              <p className="subtle">{draft.file
                ? 'Le repérage envoie au modèle le texte reconnu et une image de chaque page (24 maximum), pour lire la mise en page. Retirez les données personnelles.'
                : 'Le repérage envoie au modèle des passages du texte ci-dessous (50 000 caractères maximum), pas le fichier. Retirez les données personnelles.'}</p>
              <button className="secondary" type="button" disabled={busy} onClick={() => void request('index')}>Repérer les supports avec l’IA</button>
            </>}
            <button className="ghost" type="button" disabled={busy} onClick={() => { setRows([blank]); setProblem('') }}>Saisir les repères</button>
          </section>
          <div className="form-grid">
            <label>Titre<input name="title" value={title} maxLength={250} placeholder={suggestedTitle || 'Titre du document'} onChange={e => edit({ title: e.target.value })} /></label>
            <label>Source ou auteur<input name="publisher" maxLength={150} placeholder={source} value={draft.publisher ?? ''} onChange={e => edit({ publisher: e.target.value })} /></label>
          </div>
          <div className="excerpt-field">
            <div className="row-head">
              <label htmlFor="excerpt">Extrait à joindre</label>
              <span id="excerpt-size" className={tooLong ? 'form-error' : 'subtle'}>
                {excerpt.length.toLocaleString('fr-FR')} / {maxExcerptLength.toLocaleString('fr-FR')}
              </span>
            </div>
            <textarea id="excerpt" value={excerpt} onChange={e => {
              if (linked?.markers) setLinked({ ...linked, markers: undefined })
              edit({ excerpt: e.target.value, pages: undefined })
            }} rows={5}
              aria-describedby="excerpt-size" aria-invalid={tooLong}
              placeholder={method === 'link' ? 'Facultatif' : 'Collez ou écrivez votre texte ici…'} />
            {tooLong && <p role="alert" className="form-error">Utilisez les repères du manuel ou raccourcissez l’extrait pour le joindre.</p>}
          </div>
          {!!excerpt && <label className="check-line"><input type="checkbox" checked={print} onChange={e => setPrint(e.target.checked)} />Imprimer l’extrait sur la fiche élève</label>}
          <p className="subtle">{contextOnly ? 'Pour la préparation uniquement. En mode IA, jusqu’à 10 000 caractères seront transmis à l’assistant.' : 'L’extrait figurera sur la fiche élève et sera transmis à l’assistant en mode IA.'} Vérifiez les droits et retirez les données personnelles.</p>
          <details>
            <summary>Précisions facultatives <ChevronDown size={16} /></summary>
            {method !== 'link' && linkField}
            <label>Format<select value={kind} onChange={e => edit({ kind: e.target.value as Support['kind'] })}>
              {media.map(m => <option key={m}>{m}</option>)}
            </select></label>
            <label>Piste d’exploitation (professeur)<textarea value={draft.note ?? ''} onChange={e => edit({ note: e.target.value })} maxLength={1000} rows={2} placeholder="Passage à retenir, difficultés, prérequis…" /></label>
          </details>
        </>}
      </div>
      <footer className="sheet-actions">
        {(problem || error) && <p className="form-error" role="alert">{problem || error}</p>}
        <button type="button" className="ghost" disabled={busy} onClick={cancel}>{forSelection ? 'Retour' : 'Annuler'}</button>
        {ready && <button className="primary" disabled={disabled}>
          {busy ? <LoaderCircle className="spin" /> : forSelection ? <Check /> : <Paperclip />}
          {forSelection ? 'Ajouter à la sélection' : rows ? 'Joindre les repères' : 'Joindre le document'}
        </button>}
      </footer>
    </form>
  </Modal>
}
