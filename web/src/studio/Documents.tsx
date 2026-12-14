import { useMemo, useState } from 'react'
import { Check, Clipboard, Download, FileDown, FilePenLine, FolderPlus, LoaderCircle } from 'lucide-react'
import MarkdownIt from 'markdown-it'
import DOMPurify from 'dompurify'
import { docKinds, docName, errorMessage, ref, studio, type Copies, type Course, type DocKind } from './api'
import { Modal } from './Controls'
import { storageKey } from '../identity'

const md = new MarkdownIt({ html: false, breaks: true }).disable('image')
md.renderer.rules.link_open = (tokens, i, options, _env, renderer) => {
  tokens[i].attrSet('target', '_blank')
  tokens[i].attrSet('rel', 'noreferrer')
  return renderer.renderToken(tokens, i, options)
}

export function Markdown({ text }: { text: string }) {
  const html = useMemo(() => DOMPurify.sanitize(md.render(text), { ADD_ATTR: ['target'] }), [text])
  return <div className="studio-markdown" dangerouslySetInnerHTML={{ __html: html }} />
}

function typst(text: string, kind: DocKind) {
  const quote = (value: string) => JSON.stringify(value.replace(/\p{Cc}/gu, ' '))
  const lines = [
    '#set page(paper: "a4", margin: 20mm, numbering: "1 / 1")',
    `#set text(font: "Atkinson Hyperlegible", size: 11pt, lang: "${kind === 'student' ? 'en' : 'fr'}")`,
    '#set par(leading: 0.7em, spacing: 0.85em)',
    '#show heading: set text(fill: rgb("174f45"))',
    '#show link: it => text(fill: rgb("175c54"), underline(it))',
    `#text(size: 9pt, fill: rgb("566761"), ${quote(kind === 'student' ? 'ENGLISH    /    WORKSHEET' : `ANGLAIS    /    ${docName[kind].toUpperCase()}`)})`,
    '#line(length: 100%, stroke: 0.5pt + rgb("a7bcb1"))'
  ]
  let prefix = ''
  for (const token of md.parse(text, {})) {
    if (token.type === 'heading_open') prefix = '='.repeat(Number(token.tag.slice(1))) + ' '
    if (token.type === 'list_item_open') prefix = '- '
    if (token.type === 'hr') lines.push('#line(length: 100%)')
    if (token.type === 'code_block' || token.type === 'fence') lines.push(`#text(${quote(token.content)})`)
    if (token.type !== 'inline') continue
    let link = false
    const body = (token.children ?? []).map(child => {
      if (child.type === 'link_open') {
        const url = child.attrGet('href') || ''
        link = /^https?:\/\//i.test(url)
        return link ? `#link(${quote(url)})[` : ''
      }
      if (child.type === 'link_close') return link ? ']' : ''
      if (child.type === 'softbreak' || child.type === 'hardbreak') return '#linebreak()'
      if (child.type === 'strong_open') return '#strong['
      if (child.type === 'em_open') return '#emph['
      if (child.type === 'strong_close' || child.type === 'em_close') return ']'
      return child.content ? `#text(${quote(child.content)})` : ''
    }).join('')
    lines.push(prefix + body)
    prefix = ''
  }
  return lines.join('\n\n')
}

function download(name: string, data: Blob) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(data)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}

export function DocumentsView({ workspace, course, save }: {
  workspace: string; course: Course; save: (kind: DocKind, text: string, revision: number) => Promise<boolean>
}) {
  const [kind, setKind] = useState<DocKind>('teacher')
  const [draft, setDraft] = useState<{ text: string; revision: number }>()
  const [exporting, setExporting] = useState(false)
  const [copies, setCopies] = useState<Copies>()
  const [loading, setLoading] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')
  const text = course.documents![kind]
  const basename = `${course.title.replace(/[^\p{Letter}\p{Number} -]/gu, '').slice(0, 80)} - ${docName[kind]}`
  const exportPdf = async () => {
    setLoading(true)
    setError('')
    try {
      const { typstPdfBytes } = await import('../typst')
      const data = await typstPdfBytes(typst(text, kind))
      download(`${basename}.pdf`, new Blob([new Uint8Array(data)], { type: 'application/pdf' }))
    } catch (e) {
      setError(`Échec de l’export PDF. ${errorMessage(e)}`)
    } finally {
      setLoading(false)
    }
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setError('Copie indisponible. Téléchargez la fiche au format Markdown.')
    }
  }
  const exportToNotes = async () => {
    setLoading(true)
    setError('')
    setExporting(false)
    try {
      setCopies(await studio('export_documents', { ...ref(workspace, course), confirmed: true }))
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setLoading(false)
    }
  }
  return (
    <div className="docs">
      {course.outdated && <p className="notice">Ces fiches correspondent à une ancienne version. Validez le plan mis à jour pour les reconstruire.</p>}
      <div className="document-nav">
        <div className="segments">{docKinds.map(key => <button key={key} aria-pressed={key === kind} onClick={() => { setKind(key); setError('') }}>{docName[key]}</button>)}</div>
        <div className="buttons">
          <button className="icon-button" aria-label="Modifier la fiche" title="Modifier la fiche" onClick={() => { setError(''); setDraft({ text, revision: course.revision }) }}><FilePenLine /></button>
          <button className="icon-button" aria-label="Copier" title="Copier le texte Markdown" onClick={copy}>{copied ? <Check /> : <Clipboard />}</button>
          <button className="icon-button" aria-label="Télécharger en Markdown" title="Télécharger en Markdown" onClick={() => download(`${basename}.md`, new Blob([text], { type: 'text/markdown' }))}><Download /></button>
          <button className="icon-button" disabled={loading || course.outdated} aria-label="Copier dans les notes" title="Copier les trois fiches dans les notes" onClick={() => setExporting(true)}><FolderPlus /></button>
          <button className="primary" disabled={loading} onClick={exportPdf} aria-label="Exporter en PDF">
            {loading ? <LoaderCircle className="spin" /> : <FileDown />}PDF
          </button>
        </div>
      </div>
      {copies && <p className="status-line">Copies enregistrées dans « {copies.folder} ».
        <a href="/notes" onClick={() => {
          localStorage.setItem(storageKey('ws'), workspace)
          sessionStorage.setItem(storageKey(`openCopy.${workspace}`), copies.files[kind])
        }}>Ouvrir dans les notes</a></p>}
      {error && !draft && <p role="alert" className="form-error">{error}</p>}
      <article className="document-body" lang={kind === 'student' ? 'en' : 'fr'}><Markdown text={text} /></article>
      {exporting && <Modal title="Copier dans les notes" close={() => setExporting(false)}>
        <div className="sheet-content"><p>Les trois fiches seront copiées en Markdown dans un nouveau dossier de l’espace « {workspace} ». Ces copies sont indépendantes : les modifications dans les notes ne changeront pas votre séquence.</p></div>
        <footer className="sheet-actions">
          <button className="ghost" onClick={() => setExporting(false)}>Annuler</button>
          <button className="primary" onClick={exportToNotes}>Créer les copies</button>
        </footer>
      </Modal>}
      {draft && <Modal wide title={`Modifier · ${docName[kind]}`} close={() => setDraft(undefined)}>
        <div className="sheet-content">
          <textarea className="document-edit" aria-label="Contenu Markdown" maxLength={100000} value={draft.text} onChange={e => setDraft({ ...draft, text: e.target.value })} />
          {error && <p role="alert" className="form-error">{error}</p>}
        </div>
        <footer className="sheet-actions">
          <button className="ghost" onClick={() => setDraft(undefined)}>Annuler</button>
          <button className="primary" disabled={!draft.text.trim() || loading} onClick={async () => {
            setLoading(true)
            if (await save(kind, draft.text, draft.revision)) {
              setDraft(undefined)
              setError('')
            } else setError('La modification n’a pas pu être enregistrée. Conservez une copie de votre texte avant de rouvrir la fiche.')
            setLoading(false)
          }}>Enregistrer</button>
        </footer>
      </Modal>}
    </div>
  )
}
