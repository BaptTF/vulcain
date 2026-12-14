import { useEffect, useState } from 'react'
import { Archive, ArchiveRestore, ArrowUpRight, BookOpen, Check, ChevronDown, CircleDashed, Plus, Search } from 'lucide-react'
import { curriculum, errorMessage, fold, gradeName, sessionCount, studio, type Profile, type Programme, type Summary } from './api'
import { OfficialLinks, Outcomes, Picker, ProfileFields } from './Controls'

export function Library({ items, open, archive, create }: {
  items: Summary[]; open: (c: Summary) => void; archive: (c: Summary) => void; create: () => void
}) {
  const [query, setQuery] = useState('')
  const [archived, setArchived] = useState(false)
  const [grade, setGrade] = useState('')
  const filtered = items.filter(item => item.archived === archived && (!grade || item.profile.grade === grade) &&
    fold(`${item.title} ${item.profile.group}`).includes(fold(query)))
  return (
    <div className="inner-page library">
      <div className="row-head"><h1>Mes séquences</h1><button className="secondary" onClick={create}><Plus />Créer</button></div>
      <div className="filters">
        <label className="search-box"><Search /><input type="search" aria-label="Rechercher une séquence" value={query}
          onChange={e => setQuery(e.target.value)} placeholder="Rechercher par titre ou groupe…" /></label>
        <Picker label="Niveau" value={grade} options="allGrades" onChange={setGrade} />
        <button className="secondary" aria-pressed={archived} onClick={() => setArchived(!archived)}><Archive />Archives</button>
      </div>
      {filtered.map(item => (
        <div className="course-row" key={item.id}>
          <button onClick={() => open(item)}>
            <div className="source-icon"><BookOpen /></div>
            <div>
              <strong>{item.title}</strong>
              <small>{gradeName[item.profile.grade]} {item.profile.language} {item.profile.group} · {curriculum(item.profile).target} · {sessionCount(item.profile.count)} · {new Date(item.updated).toLocaleDateString('fr-FR')}</small>
            </div>
            <span className="stage-badge">{item.stage}</span>
            <ArrowUpRight size={18} />
          </button>
          <button className="icon-button" aria-label={archived ? 'Restaurer' : 'Archiver'} title={archived ? 'Restaurer' : 'Archiver'} onClick={() => archive(item)}>
            {archived ? <ArchiveRestore /> : <Archive />}
          </button>
        </div>
      ))}
      {!filtered.length && <div className="empty-list">
        <BookOpen /><h3>{items.length ? 'Aucune séquence trouvée' : 'Votre bibliothèque est prête'}</h3>
        <p>{items.length ? 'Changez les filtres ou votre recherche.' : 'Retrouvez ici les discussions, plans et cours que vous préparez.'}</p>
        {!items.length && <button className="primary" onClick={create}>Commencer une séquence</button>}
      </div>}
    </div>
  )
}

export function ProgrammePage({ workspace, profile, set, prepare }: {
  workspace: string; profile: Profile; set: (p: Profile) => void; prepare: (p: Profile, text: string) => void
}) {
  const [data, setData] = useState<Programme>()
  const [error, setError] = useState('')
  const guide = curriculum(profile)
  useEffect(() => {
    const controller = new AbortController()
    setData(undefined)
    setError('')
    const timer = setTimeout(() => {
      studio('get_curriculum', { workspace, profile }, controller.signal)
        .then(setData).catch(e => { if (!controller.signal.aborted) setError(errorMessage(e)) })
    }, 180)
    return () => { clearTimeout(timer); controller.abort() }
  }, [profile, workspace])
  return (
    <div className="inner-page curriculum">
      <h1>Programme officiel</h1>
      <p>{guide.subject} · Programme applicable à partir de la rentrée {guide.effectiveFrom}</p>
      <ProfileFields profile={profile} set={set} compact />
      <section className="question-card">
        <h3>{guide.requiredAxes === null ? 'Repère' : 'Objectif'} {guide.language} · {guide.target}</h3>
        <p>{guide.targetNote}</p>
        <p><b>{guide.annualRule}</b> {guide.sequenceRule}</p>
        <p>{guide.supportRule}</p>
      </section>
      <Outcomes profile={profile} />
      <div className="row-head subhead"><h2>Progression annuelle</h2>
        <span className="stage-badge">{data ? data.prepared.length : '…'} / {guide.axes.length} {guide.axisLabel.toLowerCase()}s préparés</span>
      </div>
      <p className="subtle">Cours construits, à jour et non archivés pour ce niveau, cette langue, ce groupe et cette année. Ce suivi ne mesure pas ce qui a été enseigné.</p>
      {error && <p className="form-error">{error}</p>}
      {guide.axes.map(a => (
        <details className="fold" key={a.title}>
          <summary>
            {data?.prepared.includes(a.number) ? <Check className="ok" /> : <CircleDashed />}
            <span>{guide.axisLabel} {a.number} · {a.title}</span>
            {a.number === 6 && <small>{guide.axisSixRequired ? 'Obligatoire' : 'Recommandé'}</small>}<ChevronDown />
          </summary>
          <p className="subtle">Exemples d’objets d’étude. Sélectionnez une piste pour démarrer une séquence :</p>
          {a.examples.map(text => <button className="ghost example" key={text} onClick={() => prepare(profile, `${guide.axisLabel} ${a.number} : ${text}. Aide-moi à choisir un support et une problématique.`)}>{text}<ArrowUpRight /></button>)}
        </details>
      ))}
      <h3>Textes de référence</h3>
      <OfficialLinks profile={profile} />
    </div>
  )
}
