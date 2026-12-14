import { useEffect, useState, type ReactNode } from 'react'
import { ArrowRight, Check, Clipboard, KeyRound, LoaderCircle, LogOut, Plus, ShieldCheck, UserRound } from 'lucide-react'
import { req } from './api'
import { checkSession, identity, startSession, withReference, type Session } from './identity'
import { Modal } from './studio/Controls'
import { errorMessage } from './studio/api'

const signInMessages: Record<string, string> = {
  failed: 'Connexion refusée ou interrompue. Réessayez avec un compte autorisé.',
  expired: 'La demande de connexion a expiré. Veuillez recommencer.',
  unavailable: 'Authelia est indisponible. Réessayez dans un instant.',
  logout: 'Vous êtes déconnecté de Vulcain.',
  changed: 'Votre session a changé. Reconnectez-vous pour continuer.'
}

function SignIn({ problem }: { problem?: string }) {
  const status = new URLSearchParams(location.search).get('auth') ?? ''
  const ref = location.hash.match(/^#ref=([0-9a-f]{16})$/)?.[1]
  const destination = location.pathname + (ref ? '' : location.hash)
  return <main className="studio sign-in">
    <section>
      <div className="login-brand"><img src="/art/vulcain.svg" alt="" />Vulcain</div>
      <img className="login-art" src="/art/desk.svg" alt="" />
      <h1>Votre atelier <em>d’anglais</em></h1>
      <p>Retrouvez vos notes, vos séquences et la progression de vos classes dans votre espace personnel.</p>
      {problem || signInMessages[status] ? <p className="login-notice" role="status">{problem ?? withReference(signInMessages[status], ref ?? null)}</p> : null}
      {problem ? <button className="primary" onClick={() => location.reload()}>Réessayer</button>
        : <a className="primary" href={`/auth/login?returnTo=${encodeURIComponent(destination)}`}>Continuer avec Authelia <ArrowRight /></a>}
      <small><ShieldCheck size={16} />Accès réservé aux comptes autorisés</small>
    </section>
  </main>
}

export function AccountGate({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>()
  const [problem, setProblem] = useState('')
  useEffect(() => {
    let active = true
    startSession().then(s => {
      if (active) setSession(s)
    }).catch(() => { if (active) setProblem('Impossible de vérifier la connexion.') })
    return () => { active = false }
  }, [])
  useEffect(() => {
    if (!session?.user) return
    const expire = () => {
      setSession({ mode: 'oidc', user: null })
      setProblem(signInMessages.changed)
    }
    const check = () => {
      if (document.visibilityState === 'visible') {
        void checkSession().then(s => { if (s.marker !== session.marker) expire() }).catch(() => {})
      }
    }
    const timer = window.setTimeout(expire, Math.max(0, session.until! - Date.now()))
    window.addEventListener('vulcain:expired', expire)
    window.addEventListener('pageshow', check)
    document.addEventListener('visibilitychange', check)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('vulcain:expired', expire)
      window.removeEventListener('pageshow', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [session])
  if (problem || (session?.mode === 'oidc' && !session.user)) return <SignIn problem={problem || undefined} />
  if (!session) return <div className="loading"><LoaderCircle className="spin" /></div>
  return children
}

export function AccountButton({ agents }: { agents: () => void }) {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const user = identity.user
  if (!user) return null
  const initials = user.name.trim().split(/\s+/).slice(0, 2).map(n => n[0]).join('').toUpperCase()
  const leave = async (all: boolean) => {
    setBusy(true)
    try {
      const result = await req<{ signOut: string }>('/auth/logout', { method: 'POST' })
      location.replace(all ? result.signOut : '/?auth=logout')
    } catch (e) {
      setError(errorMessage(e))
      setBusy(false)
    }
  }
  return <>
    <button className="account-button" onClick={() => setOpen(true)} aria-label={`Mon compte · ${user.name}`} title={user.name}>{initials || <UserRound size={18} />}</button>
    {open && <Modal title="Mon compte" close={() => setOpen(false)}>
      <div className="sheet-content">
        <div className="account-card"><span className="account-button">{initials}</span><div>
          <h3>{user.name}</h3>{user.email && <p>{user.email}</p>}
        </div></div>
        <p><ShieldCheck size={16} /> Connecté avec Authelia. Vos notes et vos séquences sont privées.</p>
        <button className="secondary" onClick={() => { setOpen(false); agents() }}><KeyRound />Gérer mes accès MCP</button>
        <button className="secondary" disabled={busy} onClick={() => void leave(false)}><LogOut />Se déconnecter de Vulcain</button>
        <button className="ghost" disabled={busy} onClick={() => void leave(true)}>Se déconnecter aussi d’Authelia</button>
        <p className="subtle">Sur un ordinateur partagé, déconnectez-vous aussi d’Authelia pour pouvoir changer de compte.</p>
        {error && <p role="alert" className="form-error">{error}</p>}
      </div>
    </Modal>}
  </>
}

type Key = { id: string; name: string; until: number }

export function AgentKeys() {
  const [keys, setKeys] = useState<Key[]>([])
  const [name, setName] = useState('')
  const [token, setToken] = useState('')
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState('')
  const refresh = () => req<{ keys: Key[] }>('/api/agent-keys').then(data => setKeys(data.keys))
  useEffect(() => { void refresh().catch(e => setError(errorMessage(e))) }, [])
  const change = async (id?: string) => {
    setBusy(true)
    setError('')
    try {
      if (id) {
        await req(`/api/agent-keys/${id}`, { method: 'DELETE' })
        setConfirm('')
      } else {
        const created = await req<{ token: string }>('/api/agent-keys', { method: 'POST', body: JSON.stringify({ name }) })
        setToken(created.token)
        setCopied(false)
        setName('')
      }
      await refresh()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  return <>
    <h3>Accès personnel · MCP HTTP</h3>
    <code className="code-line">{location.origin}/mcp</code>
    <p>Utilisez une clé Bearer par agent. Elle donne accès à toutes vos séquences pendant 90 jours, en lecture et en écriture. Ne l’ajoutez jamais à l’URL.</p>
    {token ? <>
      <p className="notice">Copiez cette clé maintenant. Elle ne sera plus affichée ensuite.</p>
      <input aria-label="Clé personnelle" readOnly value={token} onFocus={e => e.target.select()} />
      <div className="buttons">
        <button className="secondary" onClick={() => void navigator.clipboard.writeText(token).then(() => setCopied(true)).catch(() => setError('Sélectionnez la clé et copiez-la manuellement.'))}>
          {copied ? <Check /> : <Clipboard />}{copied ? 'Clé copiée' : 'Copier la clé'}
        </button>
        <button className="primary" onClick={() => setToken('')}>Terminé</button>
      </div>
    </> : <>
      <label>Nom de l’agent<input maxLength={60} value={name} placeholder="Ex. Assistant du lycée" onChange={e => setName(e.target.value)} /></label>
      <button className="primary" disabled={busy || !name.trim()} onClick={() => void change()}><Plus />Créer une clé</button>
      {keys.map(k => <div className="agent-key" key={k.id}>
        <div><strong>{k.name}</strong><p>Expire le {new Date(k.until).toLocaleDateString('fr-FR')}</p></div>
        {confirm === k.id ? <div className="buttons">
          <button className="ghost" onClick={() => setConfirm('')}>Annuler</button>
          <button className="secondary" disabled={busy} onClick={() => void change(k.id)}>Confirmer la révocation</button>
        </div> : <button className="ghost" onClick={() => setConfirm(k.id)}>Révoquer</button>}
      </div>)}
    </>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </>
}
