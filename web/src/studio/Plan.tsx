import { useState } from 'react'
import { ArrowDown, ArrowRight, ArrowUp, BookCheck, Check, ChevronDown, Clock3, FilePenLine, ListChecks, Paperclip, Plus, RefreshCw, Trash2, Upload } from 'lucide-react'
import { curriculum, gradeName, maxSupports, sessionCount, skillName, skills, type Course, type Plan, type Report } from './api'
import { Modal, OfficialLinks, Outcomes } from './Controls'
import { SourceLink } from './Supports'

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
                <label>Support<select value={item.supportId} onChange={e => lesson(i, { supportId: e.target.value })}>
                  <option value="">Sans support spécifique</option>
                  {course.supports.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}
                </select></label>
              </div>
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

export function PlanView({ course, report, edit, build, regenerate, supports, addDocument }: {
  course: Course; report?: Report; edit: () => void; build: () => void; regenerate: () => void; supports: () => void; addDocument: () => void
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
          <button className="secondary" disabled={course.supports.length >= maxSupports} onClick={addDocument}><Upload />Ajouter un document</button>
        </div>
      </div>
      {plan.lessons.map((item, i) => {
        const support = course.supports.find(s => s.id === item.supportId)
        return (
          <article className="lesson" key={i}>
            <span className="lesson-number">{String(i + 1).padStart(2, '0')}</span>
            <div>
              <div className="row-head"><h3>{item.title}</h3><span className="time"><Clock3 size={14} />{course.profile.minutes} min</span></div>
              <p>{item.goal}</p><p className="subtle">{item.activity}</p>
              <div className="skills">{item.skills.map(skill => <span key={skill} title={skillName[skill]}>{skill}</span>)}
                {support && <SourceLink source={support} />}
              </div>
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
