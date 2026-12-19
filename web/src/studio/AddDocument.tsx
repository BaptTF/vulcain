import { useEffect, useState, type FormEvent } from 'react'
import { useDropzone } from 'react-dropzone'
import { Check, ChevronDown, Clipboard, FileText, FolderOpen, Link2, LoaderCircle, Paperclip, Upload } from 'lucide-react'
import { getTree } from '../api'
import { errorMessage, maxExcerptLength, media, type Support } from './api'
import { canImport, extensions, importDocument, maxFileMB } from './importDocument'
import { Modal } from './Controls'

const methods = [
  ['file', 'Fichier', Upload], ['notes', 'Mes notes', FolderOpen],
  ['text', 'Coller un texte', Clipboard], ['link', 'Ajouter un lien', Link2]
] as const
type Method = typeof methods[number][0]
type Draft = Partial<Pick<Support, 'title' | 'publisher' | 'url' | 'kind' | 'note' | 'excerpt'>> & { filename?: string }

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
  files?: File[]
  forSelection?: boolean
  add: (support: Support) => void
  cancel: () => void
  busy?: boolean
  error?: string
}

export function AddDocument({ workspace, files, forSelection, add, cancel, busy = false, error }: Props) {
  const [method, setMethod] = useState<Method>('file')
  const [input, setInput] = useState<File[] | string | undefined>(files?.length ? files : undefined)
  const [problem, setProblem] = useState('')
  const [drafts, setDrafts] = useState<Partial<Record<Method, Draft>>>({})
  const draft = drafts[method] ?? {}
  const { title = '', excerpt = '', filename, kind = method === 'link' ? 'Document' : 'Texte' } = draft
  const edit = (patch: Draft) => {
    setProblem('')
    setDrafts({ ...drafts, [method]: { ...draft, ...patch } })
  }
  const reading = !!input
  const { getInputProps, getRootProps, isDragActive } = useDropzone({
    noKeyboard: true, onDrop: setInput, disabled: reading || busy
  })
  useEffect(() => {
    if (!input) return
    const controller = new AbortController()
    const { signal } = controller
    setProblem('')
    importDocument(input, workspace, signal).then(doc => {
      if (signal.aborted) return
      const filename = typeof input === 'string' ? input : input[0].name
      setDrafts(prev => ({ ...prev, [method]: { ...doc, filename } }))
    }).catch(e => { if (!signal.aborted) setProblem(errorMessage(e)) })
      .finally(() => { if (!signal.aborted) setInput(undefined) })
    return () => controller.abort()
  }, [input, method, workspace])

  const ready = method === 'text' || method === 'link' || !!filename
  const tooLong = excerpt.length > maxExcerptLength
  const address = draft.url?.trim() ?? ''
  const url = address ? URL.parse(address) : null
  const source = url?.hostname.slice(0, 150) || (method === 'notes' ? 'Mes notes' : 'Document personnel')
  const suggestedTitle = url?.hostname || excerpt.trim().split('\n', 1)[0].slice(0, 80)
  const disabled = !ready || reading || busy || tooLong || !(method === 'link' ? address : excerpt.trim())
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (disabled) return
    if (address && (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password || /[\s<>\\]/.test(address))) {
      return setProblem('Utilisez une adresse http ou https sans identifiants.')
    }
    add({
      id: `perso-${crypto.randomUUID()}`, title: title.trim() || suggestedTitle.slice(0, 250),
      publisher: draft.publisher?.trim() || source, kind,
      url: address || undefined, excerpt: excerpt.trim() || undefined,
      note: draft.note?.trim() || 'Support ajouté par le professeur.'
    })
  }
  const linkField = <label>Adresse du support<input type="url" placeholder="https://…" maxLength={2048} required={method === 'link'}
    value={draft.url ?? ''} onChange={e => edit({ url: e.target.value })} /></label>
  return <Modal title="Ajouter un document" close={() => { if (!busy) cancel() }} wide>
    <form onSubmit={submit}>
      <div className="sheet-content add-source">
        <div className="segments methods" role="group" aria-label="Origine du document">
          {methods.map(([id, label, Icon]) => (id !== 'notes' || workspace !== '__config__') &&
            <button type="button" key={id} aria-pressed={method === id} disabled={busy} onClick={() => {
              setInput(undefined)
              setProblem('')
              setMethod(id)
            }}><Icon />{label}</button>
          )}
        </div>
        {method === 'file' && <div {...getRootProps({ className: `file-drop ${isDragActive ? 'active' : ''} ${filename ? 'loaded' : ''}` })}>
          <input {...getInputProps({ multiple: false, accept: extensions.join(','), 'aria-label': 'Fichier à importer' })} />
          {filename ? <span><FileText /><span title={filename}>{filename}</span></span> : <Upload />}
          <button type="button" className="secondary" disabled={busy || reading}>{filename ? 'Changer de fichier' : 'Choisir un fichier'}</button>
          {!filename && <span>ou glissez-le ici</span>}
          {!filename && <small>PDF avec texte, Word (.docx), TXT ou Markdown (.md) · {maxFileMB} Mo max.</small>}
        </div>}
        {method === 'notes' && <NotesPicker workspace={workspace} value={filename} disabled={busy || reading} choose={setInput} />}
        {reading && <p role="status"><LoaderCircle className="spin" size={16} /> Lecture du document…</p>}
        {method === 'file' && !filename && <p className="subtle">Le fichier reste sur votre appareil. Vous pourrez relire et modifier le texte avant de le joindre.</p>}
        {ready && <>
          {method === 'link' && <>
            {linkField}
            <p className="subtle">Vulcain ne lit pas le lien automatiquement. Ajoutez un extrait pour que l’assistant puisse travailler sur le texte.</p>
          </>}
          <div className="form-grid">
            <label>Titre<input name="title" value={title} maxLength={250} placeholder={suggestedTitle || 'Titre du document'} onChange={e => edit({ title: e.target.value })} /></label>
            <label>Source ou auteur<input name="publisher" maxLength={150} placeholder={source} value={draft.publisher ?? ''} onChange={e => edit({ publisher: e.target.value })} /></label>
          </div>
          <p className="subtle">L’extrait figurera sur la fiche élève et sera transmis à l’assistant en mode IA. Vérifiez les droits de diffusion et retirez les données personnelles.</p>
          <label>Extrait à joindre
            <textarea value={excerpt} onChange={e => edit({ excerpt: e.target.value })} rows={6} aria-describedby="excerpt-size"
              placeholder={method === 'link' ? 'Facultatif' : 'Collez ou écrivez votre texte ici…'} />
          </label>
          <span id="excerpt-size" className={tooLong ? 'form-error' : 'subtle'}>
            {tooLong && 'Raccourcissez l’extrait. '}{excerpt.length.toLocaleString('fr-FR')} / {maxExcerptLength.toLocaleString('fr-FR')} caractères
          </span>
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
        <button className="primary" disabled={disabled}>
          {busy ? <LoaderCircle className="spin" /> : forSelection ? <Check /> : <Paperclip />}
          {forSelection ? 'Ajouter à la sélection' : 'Joindre le document'}
        </button>
      </footer>
    </form>
  </Modal>
}
