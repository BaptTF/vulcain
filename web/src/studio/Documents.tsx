import { useMemo, useState } from 'react'
import * as Menu from '@radix-ui/react-dropdown-menu'
import { Archive, Check, ChevronDown, Clipboard, Download, FileDown, FilePenLine, FileText, FolderPlus, LoaderCircle } from 'lucide-react'
import DOMPurify from 'dompurify'
import { sheetLabel, sheetMarkdown as md } from '../../../server/src/studio/documents'
import { docKinds, docName, errorMessage, ref, studio, type Copies, type Course, type DocKind, type Input } from './api'
import { Modal } from './Controls'
import { download, downloadWord } from '../download'
import { storageKey } from '../identity'

md.renderer.rules.link_open = (tokens, i, options, _env, renderer) => {
  tokens[i].attrSet('target', '_blank')
  tokens[i].attrSet('rel', 'noreferrer')
  return renderer.renderToken(tokens, i, options)
}

export function Markdown({ text }: { text: string }) {
  const html = useMemo(() => DOMPurify.sanitize(md.render(text), { ADD_ATTR: ['target'] }), [text])
  return <div className="studio-markdown" dangerouslySetInnerHTML={{ __html: html }} />
}

export function typst(text: string, kind: DocKind) {
  const quote = (value: string) => JSON.stringify(value.replace(/\p{Cc}/gu, ' '))
  const lines = [
    '#set page(paper: "a4", margin: 20mm, numbering: "1 / 1")',
    `#set text(font: "Atkinson Hyperlegible", size: 11pt, lang: "${kind === 'student' ? 'en' : 'fr'}")`,
    '#set par(leading: 0.7em, spacing: 0.85em)',
    '#show heading: set text(fill: rgb("174f45"))',
    '#show link: it => text(fill: rgb("175c54"), underline(it))',
    `#text(size: 9pt, fill: rgb("566761"), ${quote(sheetLabel(kind))})`,
    '#line(length: 100%, stroke: 0.5pt + rgb("a7bcb1"))'
  ]
  let prefix = ''
  let table: string[][] | undefined
  let quoteLines: string[] | undefined
  const lists: ('ul' | 'ol')[] = []
  const emit = (value: string) => {
    if (quoteLines) quoteLines.push(value)
    else lines.push(value)
  }
  for (const token of md.parse(text, {})) {
    if (token.type === 'blockquote_open') quoteLines = []
    if (token.type === 'blockquote_close' && quoteLines) {
      if (quoteLines.length) {
        lines.push(`#block(inset: (left: 10pt, y: 4pt), stroke: (left: 2pt + rgb("175c54")))[\n${quoteLines.join('\n\n')}\n]`)
      }
      quoteLines = undefined
    }
    if (token.type === 'bullet_list_open') lists.push('ul')
    if (token.type === 'ordered_list_open') lists.push('ol')
    if (token.type === 'bullet_list_close' || token.type === 'ordered_list_close') lists.pop()
    if (token.type === 'table_open') table = []
    if (token.type === 'tr_open') table?.push([])
    if (token.type === 'table_close' && table) {
      const [headers, ...rows] = table
      const columns = kind === 'assessment' && headers.length === 2 ? '(1fr, 28mm)' : headers.length
      emit(`#table(columns: ${columns}, inset: 6pt, stroke: 0.5pt + rgb("bdcec4"),
        fill: (_, row) => if row == 0 { rgb("e1eee7") },
        table.header(${headers.map(cell => `[#strong[${cell}]]`).join(', ')}),
        ${rows.flat().map(cell => `[${cell}]`).join(', ')}
      )`)
      table = undefined
    }
    if (token.type === 'heading_open') prefix = '='.repeat(Number(token.tag.slice(1))) + ' '
    if (token.type === 'list_item_open') {
      const indent = '  '.repeat(Math.max(0, lists.length - 1))
      prefix = `${indent}${lists.at(-1) === 'ol' ? '+ ' : '- '}`
    }
    if (token.type === 'hr') emit('#line(length: 100%)')
    if (token.type === 'code_block' || token.type === 'fence') emit(`#raw(${quote(token.content)}, block: true)`)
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
      if (child.type === 'code_inline') return `#raw(${quote(child.content)})`
      return child.content ? `#text(${quote(child.content)})` : ''
    }).join('')
    if (table) table.at(-1)?.push(body)
    else emit(prefix + body)
    prefix = ''
  }
  return lines.join('\n\n')
}

export function DocumentsView({ workspace, course, save, onSelect }: {
  workspace: string; course: Course; save: (kind: DocKind, text: string, revision: number) => Promise<boolean>
  onSelect: (kind: DocKind) => void
}) {
  const [kind, setKind] = useState<DocKind>('teacher')
  const [draft, setDraft] = useState<{ text: string; revision: number }>()
  const [format, setFormat] = useState<Input<'export_documents'>['format']>()
  const [copies, setCopies] = useState<Copies>()
  const [pending, setPending] = useState<'PDF' | 'Word' | 'notes' | 'edit'>()
  const loading = !!pending
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')
  const text = course.documents![kind]
  const title = course.title.replace(/[^\p{Letter}\p{Number} -]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Anglais'
  const basename = `${title} - ${docName[kind]}`
  const exportFile = async (type: 'PDF' | 'Word' | 'zip' | 'Markdown') => {
    const label = type === 'zip' ? 'Word' : type
    if (label !== 'Markdown') setPending(label)
    setError('')
    try {
      if (type === 'Word') await downloadWord(basename, text, kind)
      else if (type === 'zip') await downloadWord(`${title} - Fiches Word`, course.documents!)
      else if (type === 'Markdown') await download(`${basename}.md`, 'markdown', kind, () => new Blob([text], { type: 'text/markdown' }))
      else await download(`${basename}.pdf`, 'pdf', kind, async () => {
        const { typstPdfBytes } = await import('../typst')
        const data = await typstPdfBytes(typst(text, kind))
        return new Blob([new Uint8Array(data)], { type: 'application/pdf' })
      })
    } catch (e) {
      setError(`Échec de l’export ${label}. ${errorMessage(e)}`)
    } finally {
      setPending(undefined)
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
    setPending('notes')
    setError('')
    setFormat(undefined)
    try {
      setCopies(await studio('export_documents', { ...ref(workspace, course), confirmed: true, format }))
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setPending(undefined)
    }
  }
  return (
    <div className="docs">
      {course.outdated && <p className="notice">Ces fiches correspondent à une ancienne version. Validez le plan mis à jour pour les reconstruire.</p>}
      <div className="document-nav">
        <div className="segments">{docKinds.map(key => <button key={key} aria-pressed={key === kind} onClick={() => { setKind(key); onSelect(key); setError('') }}>{docName[key]}</button>)}</div>
        <div className="buttons document-actions">
          <div className="document-tools">
            <button className="icon-button" disabled={loading} aria-label="Modifier la fiche" title="Modifier la fiche" onClick={() => { setError(''); setDraft({ text, revision: course.revision }) }}><FilePenLine /></button>
            <button className="icon-button" aria-label="Copier" title="Copier le texte Markdown" onClick={copy}>{copied ? <Check /> : <Clipboard />}</button>
            <button className="icon-button" aria-label="Télécharger en Markdown" title="Télécharger en Markdown" disabled={loading} onClick={() => exportFile('Markdown')}><Download /></button>
            <button className="icon-button" disabled={loading || course.outdated} aria-label="Copier dans les notes" title="Copier les trois fiches dans les notes" onClick={() => setFormat('markdown')}>
              {pending === 'notes' ? <LoaderCircle className="spin" /> : <FolderPlus />}
            </button>
          </div>
          <div className="word-actions">
            <button className="secondary" disabled={loading} onClick={() => exportFile('Word')} aria-label="Exporter en Word (.docx)" title={`Télécharger : ${docName[kind]} (.docx)`}>
              {pending === 'Word' ? <LoaderCircle className="spin" /> : <FileText />}Word
            </button>
            <Menu.Root>
              <Menu.Trigger asChild>
                <button className="secondary" disabled={loading} aria-label="Options d’export Word" title="Télécharger les trois fiches Word"><ChevronDown /></button>
              </Menu.Trigger>
              <Menu.Portal>
                <Menu.Content className="studio-menu" align="end" sideOffset={6} collisionPadding={12}>
                  <Menu.Item onSelect={() => void exportFile('Word')}>
                    <FileText /><span>{docName[kind]}<small>Word modifiable · .docx</small></span>
                  </Menu.Item>
                  <Menu.Item onSelect={() => void exportFile('zip')}>
                    <Archive /><span>Les trois fiches Word<small>Archive ZIP avec le corrigé professeur</small></span>
                  </Menu.Item>
                </Menu.Content>
              </Menu.Portal>
            </Menu.Root>
          </div>
          <button className="primary" disabled={loading} onClick={() => exportFile('PDF')} aria-label="Exporter en PDF">
            {pending === 'PDF' ? <LoaderCircle className="spin" /> : <FileDown />}PDF
          </button>
        </div>
      </div>
      {copies && <p className="status-line">Copies enregistrées dans « {copies.folder} ».
        <a href="/notes" onClick={() => {
          localStorage.setItem(storageKey('ws'), workspace)
          sessionStorage.setItem(storageKey(`openCopy.${workspace}`), copies.files[kind])
        }}>Ouvrir dans les notes</a></p>}
      {error && !draft && <p role="alert" className="form-error">{error}</p>}
      <article className="document-body" data-kind={kind} lang={kind === 'student' ? 'en' : 'fr'}><Markdown text={text} /></article>
      {format && <Modal title="Copier dans les notes" close={() => setFormat(undefined)}>
        <div className="sheet-content">
          <p>Les trois fiches seront copiées dans un nouveau dossier de l’espace « {workspace} ». Les copies sont indépendantes de la séquence.</p>
          <div className="segments" role="group" aria-label="Format des copies">
            <button aria-pressed={format === 'markdown'} onClick={() => setFormat('markdown')}>Markdown</button>
            <button aria-pressed={format === 'docx'} onClick={() => setFormat('docx')}>Word (.docx)</button>
          </div>
          <p className="subtle">{format === 'docx' ? 'À télécharger et modifier dans Word ou LibreOffice.' : 'À modifier directement dans les notes de Vulcain.'}</p>
        </div>
        <footer className="sheet-actions">
          <button className="ghost" onClick={() => setFormat(undefined)}>Annuler</button>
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
            setPending('edit')
            if (await save(kind, draft.text, draft.revision)) {
              setDraft(undefined)
              setError('')
            } else setError('La modification n’a pas pu être enregistrée. Conservez une copie de votre texte avant de rouvrir la fiche.')
            setPending(undefined)
          }}>Enregistrer</button>
        </footer>
      </Modal>}
    </div>
  )
}
