import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronDown, ExternalLink, X, type LucideIcon } from 'lucide-react'
import { curriculum, defaultProfile, effectiveFrom, gradeName, grades, languages, references, sessionCount, yearLabel, type Grade, type Profile } from './api'

export function Modal({ title, children, close, wide }: { title: string; children: ReactNode; close: () => void; wide?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])
  return (
    <dialog className={`sheet ${wide ? 'wide' : ''}`} aria-label={title} ref={dialog}
      onCancel={event => { event.preventDefault(); close() }}
      onClick={event => { if (event.target === dialog.current) close() }}>
      <div>
        <header className="sheet-top"><h2>{title}</h2><button className="icon-button" aria-label="Fermer" onClick={close}><X /></button></header>
        {children}
      </div>
    </dialog>
  )
}

export function Picker({ icon: Icon, label, value, options, onChange, children }: {
  icon?: LucideIcon; label: string; value: string; options: [string, string][]; onChange: (value: string) => void; children?: ReactNode
}) {
  return (
    <label className="picker" title={label}>
      {Icon && <Icon size={17} />}
      <span>{children ?? options.find(([key]) => value === key)?.[1]}</span>
      <ChevronDown size={14} />
      <select aria-label={label} value={value} onChange={e => onChange(e.target.value)}>
        {options.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </select>
    </label>
  )
}

export const gradeOptions = grades.map(k => [k, gradeName[k]] as [string, string])
export const counts = Array.from({ length: 10 }, (_, i) => [String(i + 1), sessionCount(i + 1)] as [string, string])
export const withGrade = (profile: Profile, grade: Grade): Profile => ({
  ...profile, grade, year: Math.max(effectiveFrom(grade), profile.year)
})
export function LanguagePick({ profile, set }: { profile: Profile; set: (next: Profile) => void }) {
  const levels = curriculum(profile).levels
  return <Picker label="Langue et cible annuelle" value={profile.language}
    options={languages.map(l => [l, `${l} · ${levels[l]}`])}
    onChange={language => set({ ...profile, language: language as Profile['language'] })} />
}

export function ProfileFields({ profile, set, compact }: { profile: Profile; set: (next: Profile) => void; compact?: boolean }) {
  const levels = curriculum(profile).levels
  const thisYear = defaultProfile().year
  return (
    <div className="form-grid">
      <label>Niveau<select value={profile.grade} onChange={e => set(withGrade(profile, e.target.value as Grade))}>
        {grades.map(key => <option key={key} value={key}>{gradeName[key]}</option>)}
      </select></label>
      <label>Statut de l’anglais<select value={profile.language} onChange={e => set({ ...profile, language: e.target.value as Profile['language'] })}>
        {languages.map(k => <option key={k} value={k}>{k} · {levels[k]}</option>)}
      </select></label>
      {!compact && <>
        <label>Nombre de séances<select value={profile.count} onChange={e => set({ ...profile, count: Number(e.target.value) })}>
          {counts.map(([key, value]) => <option value={key} key={key}>{value}</option>)}
        </select></label>
        <label>Durée d’une séance (min)<input type="number" min={25} max={120} required value={profile.minutes || ''} onChange={e => set({ ...profile, minutes: Number(e.target.value) })} /></label>
      </>}
      <label>Groupe (facultatif)<input value={profile.group} placeholder="Ex. 2de B" maxLength={60} onChange={e => set({ ...profile, group: e.target.value })} /></label>
      <label>Année scolaire<select value={profile.year} onChange={e => set({ ...profile, year: Number(e.target.value) })}>
        {Array.from(new Set([effectiveFrom(profile.grade), 2026, thisYear, thisYear + 1, profile.year])).sort().map(y => <option key={y} value={y}>{yearLabel(y)}</option>)}
      </select></label>
    </div>
  )
}

export function OfficialLinks({ profile }: { profile: Profile }) {
  const guide = curriculum(profile)
  return (
    <div className="official-links">
      {references.map((r, i) => <a href={i === 1 ? guide.annex : r.url} target="_blank" rel="noreferrer" key={r.url}>{r.title} <ExternalLink size={15} /></a>)}
      <small className="subtle">Référentiel vérifié le {new Date(guide.checkedOn).toLocaleDateString('fr-FR', { timeZone: 'UTC' })} · Vérifiez les éventuelles mises à jour pour {guide.year}.</small>
    </div>
  )
}

export function Outcomes({ profile }: { profile: Profile }) {
  const guide = curriculum(profile)
  return <details className="fold">
    <summary><Check /><span>Repères par activité langagière</span><ChevronDown /></summary>
    <p className="subtle">Synthèse des attendus de fin d’année · {guide.language} {guide.target}</p>
    <p><b>Réception</b> · {guide.outcomes.reception}</p>
    <p><b>Production</b> · {guide.outcomes.production}</p>
    <p><b>Médiation et interaction</b> · {guide.outcomes.interaction}</p>
    <p><a target="_blank" rel="noreferrer" href={guide.outcomesSource}>Lire les descripteurs du programme <ExternalLink size={15} /></a></p>
  </details>
}

export function Settings({ initial, courseTitle, guided, onSave, close }: {
  initial: Profile; courseTitle?: string; guided: boolean
  onSave: (values: { profile: Profile; title: string; guided: boolean }) => void; close: () => void
}) {
  const [profile, set] = useState(initial)
  const [title, setTitle] = useState(courseTitle ?? '')
  const [local, setLocal] = useState(guided)
  return (
    <Modal title={courseTitle ? 'Paramètres de la séquence' : 'Paramètres de l’atelier'} close={close}>
      <form onSubmit={e => { e.preventDefault(); onSave({ profile: { ...profile, group: profile.group.trim() }, title: title.trim(), guided: local }) }}>
        <div className="sheet-content">
          {courseTitle && <label>Titre de la séquence<input value={title} onChange={e => setTitle(e.target.value)} required maxLength={160} /></label>}
          <ProfileFields profile={profile} set={set} />
          <p className="subtle">{curriculum(profile).targetNote}</p>
          <label className="check-line"><input type="checkbox" checked={local} onChange={e => setLocal(e.target.checked)} />Mode guidé sans IA</label>
          <p className="subtle">{local
            ? 'Trames locales et conseils prédéfinis. Les thèmes de la sélection sont les mieux accompagnés.'
            : 'L’assistant utilise le modèle configuré pour Vulcain. Les échanges et le corpus lui sont transmis, sans accès aux autres fichiers. Évitez les données personnelles.'}</p>
        </div>
        <footer className="sheet-actions"><button type="button" className="ghost" onClick={close}>Annuler</button>
          <button className="primary" disabled={!!courseTitle && !title.trim()}><Check />Enregistrer</button>
        </footer>
      </form>
    </Modal>
  )
}
