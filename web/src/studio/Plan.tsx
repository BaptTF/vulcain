import { useState, type ReactNode } from 'react'
import { ArrowDown, ArrowRight, ArrowUp, BookCheck, Check, ChevronDown, Clock3, FilePenLine, ListChecks, Paperclip, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { curriculum, gradeName, materials, references, sessionCount, skillName, skills, supportIds, type Course, type Generation, type Lesson, type Plan, type Report, type Support } from './api'
import { Modal, OfficialLinks, Outcomes } from './Controls'
import { SourceLink } from './Supports'
import { webLinks } from './linkedDocument'

function LessonMaterials({ item, supports }: { item: Lesson; supports: Support[] }) {
  return <>
    {materials(item, supports).map(s => <p key={s.id} className="lesson-source"><b>{s.kind}</b> · <SourceLink source={s} /></p>)}
    {item.input && <details className="lesson-input"><summary>Exemple de langue · créé pour la classe</summary><p lang="en">{item.input}</p></details>}
  </>
}

export function PlanEditor({ course, close, save, error, busy }: {
  course: Course; close: () => void; save: (p: Plan) => void; error: string; busy: boolean
}) {
  const [plan, set] = useState(course.plan!)
  const guide = curriculum(course.profile)
  const field = <K extends keyof Plan>(k: K, value: Plan[K]) => set({ ...plan, [k]: value })
  const lesson = (i: number, change: Partial<Plan['lessons'][number]>) => field('lessons', plan.lessons.map((l, index) => index === i ? { ...l, ...change } : l))
  const move = (i: number, offset: number) => {
    const list = [...plan.lessons]
    const [removed] = list.splice(i, 1)
    list.splice(i + offset, 0, removed)
    field('lessons', list)
  }
  return (
    <Modal title="Modifier le plan" wide close={close}>
      <form onSubmit={e => { e.preventDefault(); save(plan) }}>
        <div className="sheet-content">
          <label>Problématique<textarea aria-label="Problématique" rows={2} maxLength={400} required value={plan.question} onChange={e => field('question', e.target.value)} /></label>
          {plan.angles.map((angle, i) => (
            <div className="form-grid" key={i}>
              <label>{guide.axisLabel} {i ? 'associé' : 'principal'}
                <select required value={angle.axis <= guide.axes.length ? angle.axis : ''} onChange={e => field('angles', plan.angles.map((a, n) => n === i ? { ...a, axis: +e.target.value } : a))}>
                  {angle.axis > guide.axes.length && <option value="" disabled>Choisir un {guide.axisLabel.toLowerCase()}</option>}
                  {guide.axes.map(a => <option key={a.number} value={a.number} disabled={plan.angles.some((x, n) => n !== i && x.axis === a.number)}>{a.number} · {a.title}</option>)}
                </select>
              </label>
              <label>Objet d’étude<input required maxLength={400} value={angle.focus} onChange={e => field('angles', plan.angles.map((a, n) => n === i ? { ...a, focus: e.target.value } : a))} /></label>
            </div>
          ))}
          <button type="button" className="ghost inline" onClick={() => field('angles', plan.angles.length === 1
            ? [...plan.angles, { axis: plan.angles[0].axis === 1 ? 2 : 1, focus: '' }] : plan.angles.slice(0, 1))}>
            {plan.angles.length === 1 ? <><Plus />Associer un second {guide.axisLabel.toLowerCase()}</> : <><Trash2 />Retirer le second {guide.axisLabel.toLowerCase()}</>}
          </button>
          <label>Tâche finale<textarea required rows={3} maxLength={1000} value={plan.finalTask} onChange={e => field('finalTask', e.target.value)} /></label>
          <label>Lexique<input required maxLength={600} value={plan.vocabulary} onChange={e => field('vocabulary', e.target.value)} /></label>
          <div className="form-grid">
            <label>Grammaire<textarea required rows={3} maxLength={500} value={plan.grammar} onChange={e => field('grammar', e.target.value)} /></label>
            <label>Phonologie<textarea required rows={3} maxLength={500} value={plan.pronunciation} onChange={e => field('pronunciation', e.target.value)} /></label>
          </div>
          {plan.lessons.map((item, i) => (
            <fieldset className="edit-lesson" key={i}>
              <div className="row-head"><h3>Séance {i + 1}</h3>
                <div className="buttons">
                  <button type="button" className="icon-button" aria-label={`Monter la séance ${i + 1}`} disabled={!i} onClick={() => move(i, -1)}><ArrowUp /></button>
                  <button type="button" className="icon-button" aria-label={`Descendre la séance ${i + 1}`} disabled={i === plan.lessons.length - 1} onClick={() => move(i, 1)}><ArrowDown /></button>
                  <button type="button" className="icon-button" aria-label={`Retirer la séance ${i + 1}`} disabled={plan.lessons.length === 1} onClick={() => field('lessons', plan.lessons.filter((_, n) => n !== i))}><Trash2 /></button>
                </div>
              </div>
              <div className="form-grid">
                <label>Titre<input required maxLength={160} value={item.title} onChange={e => lesson(i, { title: e.target.value })} /></label>
                <label>Ajouter un support<select value="" onChange={e => lesson(i, references([...supportIds(item), e.target.value]))}>
                  <option value="" disabled>Choisir dans le corpus…</option>
                  {course.supports.map(s => <option key={s.id} value={s.id} disabled={supportIds(item).includes(s.id)}>{s.kind} · {s.title} {s.locator}</option>)}
                </select></label>
              </div>
              {materials(item, course.supports).map(s => <div key={s.id} className="row-head">
                <span>{s.kind} · <SourceLink source={s} /></span>
                <button type="button" className="ghost" onClick={() => lesson(i, references(supportIds(item).filter(id => id !== s.id)))}>Retirer</button>
              </div>)}
              <label>Exemple de langue en anglais (facultatif)<textarea rows={2} maxLength={900} value={item.input ?? ''} onChange={e => lesson(i, { input: e.target.value || undefined })} /></label>
              <label>Objectif<input required maxLength={600} value={item.goal} onChange={e => lesson(i, { goal: e.target.value })} /></label>
              <label>Activité<textarea rows={3} required maxLength={1200} value={item.activity} onChange={e => lesson(i, { activity: e.target.value })} /></label>
              <div className="skills">{skills.map(skill => {
                const active = item.skills.includes(skill)
                return <button key={skill} type="button" title={skillName[skill]} aria-pressed={active} disabled={active && item.skills.length === 1}
                  onClick={() => lesson(i, { skills: active ? item.skills.filter(k => k !== skill) : [...item.skills, skill] })}>{skill}</button>
              })}</div>
            </fieldset>
          ))}
          <button className="secondary" type="button" disabled={plan.lessons.length >= 10}
            onClick={() => field('lessons', [...plan.lessons, { title: '', goal: '', activity: '', skills: ['EOI'], supportId: '' }])}><Plus />Ajouter une séance</button>
        </div>
        <footer className="sheet-actions">
          {error && <p role="alert" className="form-error">{error}</p>}
          <button type="button" className="ghost" onClick={close}>Annuler</button>
          <button className="primary" disabled={busy}><Check />Enregistrer le plan</button>
        </footer>
      </form>
    </Modal>
  )
}

export function Review({ course, report, close, build }: { course: Course; report?: Report; close: () => void; build: () => void }) {
  const guide = curriculum(course.profile)
  return (
    <Modal title="Valider le plan" close={close}>
      <div className="sheet-content">
        <h3>{course.title}</h3>
        <div className="tags">{gradeName[course.profile.grade]} · {guide.language} · {guide.target} · {sessionCount(course.plan!.lessons.length)} de {course.profile.minutes} min</div>
        <p>{course.plan!.finalTask}</p>
        <p>Vulcain va préparer une fiche professeur, une fiche élève en anglais et une grille d’évaluation modifiable.</p>
        {!!report?.points.length && <div className="notice">
          <b>Points à vérifier</b><ul>{report.points.map(s => <li key={s}>{s}</li>)}</ul>
        </div>}
        {course.documents && <div className="notice">Les trois fiches actuelles seront remplacées, y compris vos modifications. Exportez-les d’abord si vous souhaitez les conserver.</div>}
        <p className="subtle">Les repères du programme ne remplacent pas votre validation pédagogique.</p>
      </div>
      <footer className="sheet-actions"><button className="ghost" onClick={close}>Retour</button>
        <button className="primary" onClick={build}>Valider et construire <ArrowRight /></button>
      </footer>
    </Modal>
  )
}

export function PlanView({ course, report, edit, build, regenerate, supports, documentMenu }: {
  course: Course; report?: Report; edit: () => void; build: () => void; regenerate: () => void; supports: () => void; documentMenu: ReactNode
}) {
  const plan = course.plan!
  const guide = curriculum(course.profile)
  return (
    <div className="plan-view">
      <div className="row-head">
        <h2>Plan de séquence</h2>
        <div className="buttons">
          <button className="icon-button" onClick={regenerate} aria-label="Reproposer un plan" title="Reproposer un plan depuis la discussion"><RefreshCw /></button>
          <button className="secondary" onClick={edit}><FilePenLine />Modifier le plan</button>
        </div>
      </div>
      {course.needsAlignment && <p className="notice" role="status">Le programme a changé. Vérifiez et enregistrez le plan pour {guide.grade} · {guide.year}, ou demandez un nouveau plan.</p>}
      <section className="question-card">
        <div className="eyebrow">Problématique</div>
        <h3>{plan.question}</h3>
        {plan.angles.map(({ axis, focus }) => <p key={axis}><b>{guide.axisLabel} {axis} · {guide.axes[axis - 1]?.title ?? 'À remplacer'}</b><br />{focus}</p>)}
        <p><b>Tâche finale</b><br />{plan.finalTask}</p>
      </section>
      <details className="fold">
        <summary><ListChecks />Objectifs linguistiques<ChevronDown /></summary>
        <p><b>Lexique</b> · {plan.vocabulary}</p><p><b>Grammaire</b> · {plan.grammar}</p><p><b>Phonologie</b> · {plan.pronunciation}</p>
      </details>
      <Outcomes profile={course.profile} />
      <details className="fold">
        <summary><BookCheck />Programme et points à vérifier<ChevronDown /></summary>
        <p>{guide.annualRule} {guide.sequenceRule}</p>
        {report?.programme && <p>{report.programme.prepared.length} {guide.axisLabel.toLowerCase()}(s) déjà préparé(s) pour cette classe.</p>}
        {report?.points.map(s => <p key={s}>{s}</p>)}
        <OfficialLinks profile={course.profile} />
      </details>
      <div className="row-head subhead">
        <h3>{sessionCount(plan.lessons.length)}</h3>
        <div className="buttons">
          <button className="ghost" onClick={supports}><Paperclip />Supports ({course.supports.length})</button>
          {documentMenu}
        </div>
      </div>
      {plan.lessons.map((item, i) => {
        return (
          <article className="lesson" key={i}>
            <span className="lesson-number">{String(i + 1).padStart(2, '0')}</span>
            <div>
              <div className="row-head"><h3>{item.title}</h3><span className="time"><Clock3 size={14} />{course.profile.minutes} min</span></div>
              <p>{item.goal}</p><p className="subtle">{item.activity}</p>
              <LessonMaterials item={item} supports={course.supports} />
              <div className="skills">{item.skills.map(skill => <span key={skill} title={skillName[skill]}>{skill}</span>)}</div>
            </div>
          </article>
        )
      })}
      <footer className="plan-actions">
        {course.profile.count !== plan.lessons.length
          ? <span className="form-error">Nombre de séances à ajuster dans le plan.</span>
          : <span className="subtle">Version {course.revision} · Plan enregistré</span>}
        <button className="primary" disabled={course.needsAlignment || course.profile.count !== plan.lessons.length} onClick={build}>Construire le cours<ArrowRight /></button>
      </footer>
    </div>
  )
}

export function PlanProposal({ course, preview, initialTarget = 0, instruction, setInstruction, close, request, accept, busy, stop, error }: {
  course: Course; preview?: Generation; initialTarget?: number; instruction: string; setInstruction: (s: string) => void; close: () => void
  request: (target?: number) => void; accept: () => void; busy: string; stop: () => void; error: string
}) {
  const [target, setTarget] = useState(initialTarget)
  const plan = preview?.plan
  const guide = curriculum(preview?.profile ?? course.profile)
  return <Modal title={plan ? 'Proposition à vérifier' : 'Proposer une modification'} wide={!!plan} close={busy ? stop : close}>
    <div className="sheet-content proposal">
      {plan && preview ? <>
        {preview.engine !== 'guided' && preview.warning && <p>{preview.warning}</p>}
        {preview.supports.length > course.supports.length && <p>Supports à ajouter si vous acceptez : {preview.supports.length - course.supports.length}.</p>}
        {preview.engine === 'guided' && <p>{preview.warning || 'Mode guidé · Proposition locale à vérifier.'} {target ? 'Seule la mise en pratique orale ou écrite est adaptée.' : ''}</p>}
        <p className="notice">Rien n’a été modifié. Si vous acceptez, {target ? `seule la séance ${target} changera` : 'cette proposition remplacera le plan'}. Les fiches existantes seront conservées.</p>
        {!target && <>
          <p>{guide.grade} · {guide.language} · {sessionCount(plan.lessons.length)} de {preview.profile.minutes} min</p>
          <h3>{plan.question}</h3>
          {plan.angles.map(a => <p key={a.axis}>{guide.axisLabel} {a.axis} · {a.focus}</p>)}
          <p><b>Tâche finale</b> · {plan.finalTask}</p>
          <p><b>Lexique</b> · {plan.vocabulary}</p><p><b>Grammaire</b> · {plan.grammar}</p><p><b>Phonologie</b> · {plan.pronunciation}</p>
        </>}
        {plan.lessons.map((item, i) => (!target || target === i + 1) && <div key={i}>
          <h3>{i + 1}. {item.title}</h3><p>{item.skills.join(' · ')} · {item.goal}</p><p>{item.activity}</p>
          <LessonMaterials item={item} supports={preview.supports} />
          {course.plan?.lessons[i] && <details><summary>Voir l’ancienne séance</summary><p>{course.plan.lessons[i].goal}</p><p>{course.plan.lessons[i].activity}</p></details>}
        </div>)}
      </> : <>
        <p>La discussion et votre consigne serviront à préparer un aperçu. Vous pourrez l’accepter ou l’annuler.</p>
        <label>Partie à retravailler<select value={target} disabled={!!busy} onChange={e => setTarget(Number(e.target.value))}>
          <option value="0">Plan entier</option>
          {!course.needsAlignment && course.plan?.lessons.map((l, i) => <option key={i} value={i + 1}>Séance {i + 1} · {l.title}</option>)}
        </select></label>
        <div className="excerpt-field">
          <label htmlFor="proposal-instruction">Consigne facultative</label>
          <textarea id="proposal-instruction" rows={3} maxLength={6000} disabled={!!busy} value={instruction} onChange={e => setInstruction(e.target.value)} />
        </div>
        {!!webLinks(instruction).length && <p>Vulcain lira les liens publics pour l’aperçu. Les supports seront joints seulement si vous acceptez.</p>}
      </>}
      {busy && <p role="status">{busy}</p>}
    </div>
    <footer className="sheet-actions">
      {error && <p role="alert" className="form-error">{error}</p>}
      <button className="ghost" onClick={busy ? stop : close}>{busy ? 'Arrêter' : 'Annuler'}</button>
      <button className="primary" disabled={!!busy} onClick={() => plan ? accept() : request(target || undefined)}>{plan ? 'Appliquer la proposition' : 'Prévisualiser'}</button>
    </footer>
  </Modal>
}
