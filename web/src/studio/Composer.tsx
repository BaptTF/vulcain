import { useEffect, useRef, type ReactNode, type RefObject } from 'react'
import { useDropzone } from 'react-dropzone'
import { ArrowUp, ArrowUpRight, Clock3, GraduationCap, ListChecks, Paperclip, RefreshCw, Square, Upload, X } from 'lucide-react'
import { gradeName, maxSupports, programmeKey, sessionCount, type Profile, type Support, type Topic } from './api'
import { counts, LanguagePick, Picker, withGrade } from './Controls'
import { webLinks } from './linkedDocument'

const compactGrade = { ...gradeName, technologique: '1re techno', terminale_technologique: 'Tle techno' }

interface Props {
  value: string
  setValue: (next: string) => void
  profile: Profile
  setProfile?: (p: Profile) => void
  planMode: boolean
  setPlanMode: (on: boolean) => void
  onSubmit: () => void
  openSupports: () => void
  documentMenu: ReactNode
  onDrop: (files: File[]) => void
  supports: Support[]
  onRemove?: (id: string) => void
  stop?: () => void
  inputRef: RefObject<HTMLTextAreaElement>
}

export function Composer({ value, setValue, profile, setProfile, planMode, setPlanMode, onSubmit, openSupports, documentMenu, onDrop, supports, onRemove, stop, inputRef }: Props) {
  const composing = useRef(false)
  const full = supports.length >= maxSupports
  const { getRootProps, isDragActive } = useDropzone({
    noClick: true, noKeyboard: true, disabled: !!stop, onDrop
  })
  useEffect(() => {
    const input = inputRef.current
    if (!input) return
    input.style.height = 'auto'
    input.style.height = `${Math.min(200, input.scrollHeight)}px`
  }, [inputRef, value])
  const send = () => {
    if (!stop && value.trim()) onSubmit()
  }
  return (
    <form {...getRootProps({ role: 'form' })} className={`composer ${planMode ? 'planning' : ''}`} onSubmit={e => { e.preventDefault(); send() }}>
      {isDragActive && <div className="drop-message"><Upload />{full ? `${maxSupports} supports maximum` : 'Déposez votre document ici'}</div>}
      {!!supports.length && onRemove && <div className="attachments">{supports.map(s =>
        <div key={s.id}>
          <button type="button" onClick={openSupports} title="Voir les documents joints"><Paperclip /><span>{s.title}</span></button>
          <button type="button" disabled={!!stop} onClick={() => onRemove(s.id)} aria-label={`Retirer ${s.title}`} title={`Retirer ${s.title}`}><X /></button>
        </div>
      )}</div>}
      <textarea ref={inputRef} aria-label="Votre message" rows={2} value={value} maxLength={6000} readOnly={!!stop}
        onCompositionStart={() => { composing.current = true }} onCompositionEnd={() => { composing.current = false }}
        onKeyDown={e => {
          if (e.key === 'Enter' && !e.shiftKey && !composing.current) {
            e.preventDefault()
            send()
          }
        }}
        placeholder={setProfile
          ? planMode ? 'Décrivez la séquence à planifier…' : 'Décrivez votre idée de cours, un thème, une envie…'
          : planMode ? 'Quelles consignes intégrer au plan ?' : 'Précisez vos idées, posez une question…'}
        onChange={e => setValue(e.target.value)} />
      {!!webLinks(value).length && <p className="subtle link-hint">À l’envoi, Vulcain lira les liens publics et leurs PDF pour préparer le cours. Les extraits ne seront pas imprimés.</p>}
      <div className="compose-controls">
        {documentMenu}
        {setProfile && <div className="profile-controls">
          <Picker icon={GraduationCap} label="Niveau" value={profile.grade} options="grades" onChange={grade => setProfile(withGrade(profile, grade as Profile['grade']))}>
            {compactGrade[profile.grade]}
          </Picker>
          <LanguagePick profile={profile} set={setProfile} />
          <Picker icon={Clock3} label="Nombre de séances" value={String(profile.count)} options={counts} onChange={n => setProfile({ ...profile, count: +n })} />
        </div>}
        <button className="plan-mode" type="button" aria-label="Mode plan" aria-pressed={planMode} onClick={() => setPlanMode(!planMode)} title="Préparer directement un plan modifiable, sans construire le cours">
          <ListChecks size={18} /><span><span>Mode </span>plan</span><span aria-hidden="true" className="toggle" />
        </button>
        {stop ? <button type="button" className="send" aria-label="Arrêter" onClick={stop}><Square size={17} fill="currentColor" /></button>
          : <button type="submit" className="send" aria-label="Envoyer" disabled={!value.trim()} title={planMode ? 'Proposer un plan' : 'Envoyer'}><ArrowUp size={23} strokeWidth={2.2} /></button>}
      </div>
    </form>
  )
}

export function Inspiration({ items, year, onPick, shuffle }: { items: Topic[]; year: number; onPick: (topic: Topic) => void; shuffle: () => void }) {
  return (
    <section className="ideas">
      <div className="row-head">
        <h2>Pour vous inspirer</h2>
        <button className="ghost" onClick={shuffle}><RefreshCw size={15} />Autres idées</button>
      </div>
      <div className="idea-grid">
        {items.map(item => {
          const key = programmeKey(item.grade, year)
          return (
            <button className="idea" key={item.id} onClick={() => onPick(item)}>
              <div className="cover"><img src={`/art/${item.id}.svg`} alt="" /></div>
              <div className="idea-caption">
                <b>{item.title}<ArrowUpRight size={17} /></b>
                <span>{compactGrade[item.grade]}<i />{key === 'cycle4' ? 'Thème' : 'Axe'} {item.axes[key]}<i />{sessionCount(item.count)}</span>
              </div>
            </button>
          )
        })}
      </div>
    </section>
  )
}
