import { Check } from 'lucide-react'
import { docName, type Course, type DocumentDraft, type PlanSketch, type Support } from './api'
import { Modal } from './Controls'
import { Markdown } from './Documents'
import { SourceLink } from './Supports'

/** Lines added and removed between two versions, for a quick sense of the change. */
function changes(before: string, after: string) {
  const old = new Set(before.split('\n').map(l => l.trim()).filter(Boolean))
  const next = new Set(after.split('\n').map(l => l.trim()).filter(Boolean))
  return { added: [...next].filter(l => !old.has(l)).length, removed: [...old].filter(l => !next.has(l)).length }
}

export function PlanSketchCard({ sketch }: { sketch: PlanSketch }) {
  return <section className="plan-sketch" aria-live="polite" aria-label="Plan en cours de rédaction">
    <b>Plan en cours de rédaction…</b>
    {sketch.question && <p lang="en" className="sketch-question">{sketch.question}</p>}
    <ol>{sketch.lessons.map((lesson, i) => <li key={i}><span lang="en">{lesson.title}</span>{lesson.goal && <small>{lesson.goal}</small>}</li>)}</ol>
  </section>
}

export function AttachProposal({ additions, stale, busy, close, apply }: {
  additions: Support[]; stale: boolean; busy: boolean; close: () => void; apply: () => void
}) {
  return <Modal title="Supports proposés" close={close}>
    <div className="sheet-content">
      <p>Vulcain propose de joindre {additions.length === 1 ? 'ce support' : `ces ${additions.length} supports`}, dans l’ordre. Les passages lus servent à préparer le cours, sans être imprimés sur la fiche élève.</p>
      {additions.map(s => <p key={s.id} className="lesson-source"><b>{s.kind}</b> · <SourceLink source={s} />{s.locator && ` · ${s.locator}`}</p>)}
      {stale && <p className="notice">La séquence a changé depuis cette proposition. Redemandez-la à Vulcain.</p>}
    </div>
    <footer className="sheet-actions">
      <button className="ghost" onClick={close}>Annuler</button>
      <button className="primary" disabled={busy || stale} onClick={apply}><Check />Joindre au corpus</button>
    </footer>
  </Modal>
}

export function DocumentProposal({ course, draft, stale, busy, error, close, apply }: {
  course: Course; draft: DocumentDraft; stale: boolean; busy: boolean; error: string; close: () => void; apply: () => void
}) {
  const current = course.documents?.[draft.kind] ?? ''
  const { added, removed } = changes(current, draft.text)
  return <Modal wide title={`Modification proposée · ${docName[draft.kind]}${draft.lesson ? ` · séance ${draft.lesson}` : ''}`} close={close}>
    <div className="sheet-content proposal">
      <p className="notice">Rien n’a été modifié. Si vous appliquez, cette version remplacera la fiche actuelle ({added} ligne{added > 1 ? 's' : ''} ajoutée{added > 1 ? 's' : ''}, {removed} retirée{removed > 1 ? 's' : ''}).</p>
      <p><b>Demande</b> · {draft.instruction}</p>
      {stale && <p className="notice">La séquence a changé depuis cette proposition. Redemandez-la à Vulcain.</p>}
      <article className="document-body" data-kind={draft.kind} lang={draft.kind === 'student' ? 'en' : 'fr'}><Markdown text={draft.text} /></article>
      <details><summary>Voir la version actuelle</summary><article className="document-body"><Markdown text={current} /></article></details>
    </div>
    <footer className="sheet-actions">
      {error && <p role="alert" className="form-error">{error}</p>}
      <button className="ghost" onClick={close}>Annuler</button>
      <button className="primary" disabled={busy || stale} onClick={apply}><Check />Appliquer la modification</button>
    </footer>
  </Modal>
}
