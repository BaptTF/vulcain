import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react'
import { EditorState, type Extension } from '@codemirror/state'
import {
  EditorView,
  drawSelection,
  dropCursor,
  highlightActiveLine,
  keymap,
  lineNumbers
} from '@codemirror/view'
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import {
  HighlightStyle,
  StreamLanguage,
  bracketMatching,
  foldGutter,
  indentOnInput,
  syntaxHighlighting
} from '@codemirror/language'
import { closeBrackets } from '@codemirror/autocomplete'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { languages as codeLanguages } from '@codemirror/language-data'
import { json } from '@codemirror/lang-json'
import { tags as t } from '@lezer/highlight'
import { indentWithTab } from '@codemirror/commands'
import { toast } from 'sonner'
import { BookOpen, Check, Download, FileText, Plus } from 'lucide-react'
import { downloadWord } from '../download'
import { subscribeWatch } from '../watch-client'
import * as api from '../api'
import { NativePdfFrame } from './PdfViewer'
import { MarkdownView, TypstView } from './Preview'

export interface Tab {
  path: string
}

interface Props {
  ws: string
  create: () => void
  tabs: Tab[]
  activePath: string | null
  onActivate: (path: string) => void
  onClose: (path: string) => void
  flushRef?: MutableRefObject<(() => void) | null>
  onLiveChange?: (path: string | null, content: string) => void
}

const vulcainHighlight = HighlightStyle.define([
  { tag: t.heading, color: 'var(--hl-heading)', fontWeight: '700' },
  { tag: t.strong, fontWeight: '700' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.strikethrough, textDecoration: 'line-through' },
  { tag: t.link, color: 'var(--hl-link)', textDecoration: 'underline' },
  { tag: t.comment, color: 'var(--hl-comment)', fontStyle: 'italic' },
  { tag: t.keyword, color: 'var(--hl-keyword)' },
  { tag: t.string, color: 'var(--hl-string)' },
  { tag: t.number, color: 'var(--hl-number)' },
  { tag: t.variableName, color: 'var(--accent)' },
  { tag: t.typeName, color: 'var(--hl-number)' },
  { tag: t.meta, color: 'var(--muted)' }
])

const cmTheme = EditorView.theme({
  '&': { backgroundColor: 'transparent', height: '100%' },
  '.cm-gutters': { backgroundColor: 'transparent', border: 'none', color: 'var(--muted)' },
  '.cm-activeLine': { background: 'var(--accent-soft)' },
  '.cm-activeLineGutter': { background: 'var(--accent-soft)' },
  '.cm-selectionBackground, ::selection': { background: 'var(--accent-soft)' },
  '.cm-cursor': { borderLeftColor: 'var(--accent)' }
})

const TypstLang = StreamLanguage.define({
  name: 'typst',
  token(stream) {
    if (stream.match('//')) {
      stream.skipToEnd()
      return 'comment'
    }
    if (stream.match(/^"(\\.|[^"\\])*"/)) return 'string'
    if (stream.sol() && stream.match(/^=+[^=]*/)) return 'meta'
    if (stream.match(/^\$[^$]*\$/)) return 'string'
    if (stream.sol() && stream.match(/^\s*(?:[-+*]|\d+\.)\s/)) return 'keyword'
    if (stream.match(/^[A-Za-z_][\w-]*(?=\s*\()/)) return 'keyword'
    if (stream.match(/^@[A-Za-z0-9_.\-/]+/)) return 'typeName'
    if (stream.match(/^#[A-Za-z][\w.]*/)) return 'variableName'
    if (stream.match(/^\d+(\.\d+)*(em|pt|cm|mm|in|deg|%|fr|px)?/)) return 'number'
    stream.next()
    return null
  }
})

function langExtensions(path: string): Extension[] {
  if (/\.md$/i.test(path)) return [EditorView.lineWrapping, markdown({ base: markdownLanguage, codeLanguages })]
  if (/\.txt$/i.test(path)) return [EditorView.lineWrapping]
  if (/\.json$/i.test(path)) return [json()]
  if (/\.typ$/i.test(path)) return [TypstLang]
  return []
}

const baseExtensions: Extension[] = [
  lineNumbers(),
  foldGutter(),
  history(),
  drawSelection(),
  dropCursor(),
  indentOnInput(),
  bracketMatching(),
  closeBrackets(),
  highlightActiveLine(),
  syntaxHighlighting(vulcainHighlight),
  cmTheme,
  keymap.of([indentWithTab, ...defaultKeymap, ...historyKeymap])
]

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg|avif|bmp|ico)$/i
const WORD_EXT = /\.docx$/i

const AUTOSAVE_DELAY = 1000
const SAVE_GUARD_WINDOW = 400

export default function EditorPane({
  ws,
  create,
  tabs,
  activePath,
  onActivate,
  onClose,
  flushRef,
  onLiveChange
}: Props) {
  const [contents, setContents] = useState<Record<string, string>>({})
  const [dirty, setDirty] = useState<Record<string, boolean>>({})
  const [exporting, setExporting] = useState(false)
  const contentsRef = useRef<Record<string, string>>({})
  contentsRef.current = contents
  const dirtyRef = useRef<Record<string, boolean>>({})
  dirtyRef.current = dirty
  const saveTimersRef = useRef<Record<string, number>>({})
  const saveGuardRef = useRef<Record<string, number>>({})

  const doSave = useCallback(
    async (path: string): Promise<void> => {
      const content = contentsRef.current[path]
      if (content === undefined) return
      try {
        await api.writeFile(ws, path, content)
        saveGuardRef.current[path] = Date.now()
        if (contentsRef.current[path] === content) setDirty(d => (d[path] ? { ...d, [path]: false } : d))
      } catch (e: any) {
        toast.error('Sauvegarde impossible', { description: e.message })
      }
    },
    [ws]
  )

  const flush = useCallback(() => {
    for (const path of Object.keys(dirtyRef.current)) {
      if (!dirtyRef.current[path]) continue
      const timer = saveTimersRef.current[path]
      if (timer) {
        window.clearTimeout(timer)
        delete saveTimersRef.current[path]
      }
      void doSave(path)
    }
  }, [doSave])

  useEffect(() => {
    if (flushRef) flushRef.current = flush
    return () => {
      flush()
      if (flushRef) flushRef.current = null
    }
  }, [flush, flushRef])

  useEffect(() => {
    const onBeforeUnload = () => flush()
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [flush])

  const loadFile = useCallback(
    (path: string, opts?: { force?: boolean }) => {
      if (WORD_EXT.test(path) || (!opts?.force && contentsRef.current[path] !== undefined)) return
      let cancelled = false
      api
        .readFile(ws, path)
        .then(c => {
          if (!cancelled) {
            setContents(prev => ({ ...prev, [path]: c }))
            setDirty(d => (d[path] ? { ...d, [path]: false } : d))
          }
        })
        .catch(e => {
          if (cancelled) return
          const msg = String((e as Error)?.message ?? e)
          if (/read failed 404|file not found|ENOENT/i.test(msg)) {
            onClose(path)
            return
          }
          setContents(prev => ({ ...prev, [path]: `// erreur de lecture: ${msg}` }))
        })
      return () => {
        cancelled = true
      }
    },
    [ws, onClose]
  )

  useEffect(() => {
    if (activePath) loadFile(activePath)
  }, [activePath, loadFile])

  const save = useCallback(async () => {
    if (!activePath) return
    await doSave(activePath)
  }, [activePath, doSave])

  useEffect(() => {
    const timers: number[] = []
    const unsub = subscribeWatch(ws, msg => {
      if (msg.event !== 'change') return
      if (!tabs.some(t => t.path === msg.path)) return
      const lastSave = saveGuardRef.current[msg.path] ?? 0
      if (Date.now() - lastSave < SAVE_GUARD_WINDOW) return
      const timer = window.setTimeout(() => {
        if (!dirtyRef.current[msg.path]) loadFile(msg.path, { force: true })
      }, 200)
      timers.push(timer)
    })
    return () => {
      for (const t of timers) window.clearTimeout(t)
      unsub()
    }
  }, [ws, tabs, loadFile])

  const handleChange = useCallback(
    (path: string, value: string) => {
      setContents(prev => ({ ...prev, [path]: value }))
      setDirty(d => ({ ...d, [path]: true }))
      const existing = saveTimersRef.current[path]
      if (existing) window.clearTimeout(existing)
      saveTimersRef.current[path] = window.setTimeout(() => {
        delete saveTimersRef.current[path]
        void doSave(path)
      }, AUTOSAVE_DELAY)
    },
    [doSave]
  )

  const handleClose = useCallback(
    (path: string) => {
      if (dirtyRef.current[path]) {
        const timer = saveTimersRef.current[path]
        if (timer) {
          window.clearTimeout(timer)
          delete saveTimersRef.current[path]
        }
        void doSave(path)
      }
      onClose(path)
    },
    [doSave, onClose]
  )

  const onLiveChangeRef = useRef(onLiveChange)
  onLiveChangeRef.current = onLiveChange
  const content = activePath ? contents[activePath] ?? '' : ''

  useEffect(() => {
    onLiveChangeRef.current?.(activePath, content)
  }, [activePath, content])

  return (
    <>
      {!!tabs.length && <div className="tabbar">
        {tabs.map(t => (
          <div
            key={t.path}
            className={`tab${t.path === activePath ? ' active' : ''}`}
            onClick={() => onActivate(t.path)}
            title={t.path}
          >
            {dirty[t.path] && <span className="dirty-dot" />}
            <span>{t.path.split('/').pop()}</span>
            <button
              className="icon-btn"
              aria-label={`Fermer ${t.path}`}
              onClick={e => {
                e.stopPropagation()
                handleClose(t.path)
              }}
            >
              ×
            </button>
          </div>
        ))}
      </div>}
      {!activePath ? (
        <div className="empty-state note-welcome">
          <img src="/art/desk.svg" alt="" />
          <h2>Une idée à garder ?</h2>
          <p>Ouvrez un fichier ou partez d’une page blanche, d’un plan de séance ou d’une fiche de lecture.</p>
          <button className="secondary" onClick={create}><Plus />Créer une note</button>
        </div>
      ) : IMAGE_EXT.test(activePath) ? (
        <div className="editor-area" style={{ alignItems: 'center', justifyContent: 'center', display: 'flex' }}>
          <img src={api.fileUrl(ws, activePath)} style={{ maxWidth: '90%', maxHeight: '90%' }} alt={activePath} />
        </div>
      ) : /\.pdf$/i.test(activePath) ? (
        <div className="editor-pdf">
          <NativePdfFrame src={api.fileUrl(ws, activePath)} title={activePath} />
        </div>
      ) : WORD_EXT.test(activePath) ? (
        <div className="empty-state note-welcome">
          <FileText size={32} />
          <h2>{activePath.split('/').pop()}</h2>
          <p>Ouvrez ce document dans Word ou LibreOffice pour le modifier.</p>
          <a className="primary" download href={api.downloadUrl(ws, activePath)}><Download />Télécharger le document Word</a>
        </div>
      ) : (
        <><div className={`editor-area${/\.(md|txt)$/i.test(activePath) ? ' prose-editor' : ''}`}>
          <div className="editor-half">
            <div className="cm-editor-host">
              <CodeEditor
                key={`${ws}:${activePath}`}
                value={content}
                extensions={langExtensions(activePath)}
                onChange={v => handleChange(activePath, v)}
                onSave={save}
              />
            </div>
          </div>
        </div>
        <div className="note-status">
          <span>{content.trim() ? content.trim().split(/\s+/).length : 0} mots</span>
          {dirty[activePath] ? 'Modifications en cours' : contents[activePath] !== undefined && <span><Check size={14} />Enregistré</span>}
          {ws !== '__config__' && /\.md$/i.test(activePath) && <button className="note-word" aria-label="Exporter la note en Word (.docx)"
            disabled={exporting || !content.trim()} onClick={async () => {
              setExporting(true)
              try {
                await downloadWord(activePath.split('/').pop()!.replace(/\.md$/i, '') || 'Note', content)
              } catch {
                toast.error('Échec de l’export Word de la note.')
              } finally {
                setExporting(false)
              }
            }}><Download size={14} />Word</button>}
        </div></>
      )}
    </>
  )
}

export function PreviewPane({
  ws,
  path,
  content
}: {
  ws: string
  path: string | null
  content: string
}) {
  const isMd = !!path && /\.md$/i.test(path)
  const isTyp = !!path && /\.typ$/i.test(path)
  if (!path || (!isMd && !isTyp)) {
    return (
      <div className="panel-preview" data-testid="preview">
        <div className="empty-state note-welcome"><BookOpen size={26} /><p>Ouvrez une note Markdown ou Typst pour afficher sa mise en page.</p></div>
      </div>
    )
  }
  return (
    <div className={`panel-preview${isTyp ? ' panel-preview-typ' : ''}`} data-testid="preview">
      {isMd ? <MarkdownView source={content} /> : <TypstView key={path} ws={ws} path={path} source={content} />}
    </div>
  )
}

function CodeEditor({
  value,
  onChange,
  onSave,
  extensions
}: {
  value: string
  onChange: (v: string) => void
  onSave: () => void
  extensions: Extension[]
}) {
  const hostRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<EditorView | null>(null)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
  const onSaveRef = useRef(onSave)
  onSaveRef.current = onSave
  const syncingRef = useRef(false)

  useEffect(() => {
    if (!hostRef.current) return
    const view = new EditorView({
      parent: hostRef.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          ...baseExtensions,
          ...extensions,
          EditorView.updateListener.of(update => {
            if (update.docChanged && !syncingRef.current) onChangeRef.current(update.state.doc.toString())
          }),
          keymap.of([
            {
              key: 'Mod-s',
              preventDefault: true,
              run: () => {
                onSaveRef.current()
                return true
              }
            }
          ])
        ]
      })
    })
    viewRef.current = view
    return () => {
      view.destroy()
      viewRef.current = null
    }
  }, [])

  useEffect(() => {
    const v = viewRef.current
    if (!v) return
    if (v.state.doc.toString() !== value) {
      syncingRef.current = true
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } })
      syncingRef.current = false
    }
  }, [value])

  return <div ref={hostRef} style={{ position: 'absolute', inset: 0, overflow: 'hidden' }} />
}
