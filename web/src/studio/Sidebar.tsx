import {
  ArrowUpRight, BookMarked, BookOpen, ChevronDown, ChevronRight, FileText, FolderOpen,
  Layers3, MessageSquare, PanelLeft, Plug, Plus, Settings2
} from 'lucide-react'
import { curriculum, gradeName, preparedAxes, yearLabel, type Profile, type Summary } from './api'
import { Modal } from './Controls'

export type Page = 'atelier' | 'library' | 'program'
export type Overlay = 'sources' | 'settings' | 'mcp' | 'help' | 'edit' | 'review' | 'replan' | null
const stages = { Discussion: MessageSquare, Plan: Layers3, Cours: FileText }

export function Sidebar({ page, courseId, workspace, workspaces, choose, profile, library, open, navigate, modal, toggle }: {
  page: Page; courseId?: string; workspace: string; workspaces: string[]; choose: (next: string) => void
  profile: Profile; library: Summary[]; open: (item: Summary) => void; navigate: (page: Page) => void
  modal: (next: Overlay) => void; toggle: () => void
}) {
  const guide = curriculum(profile)
  const active = library.filter(c => !c.archived)
  const axes = preparedAxes(active, profile)
  return (
    <aside className="studio-rail" aria-label="Navigation">
      <div className="brand-row">
        <button className="brand" onClick={() => navigate('atelier')}><img src="/art/vulcain.svg" alt="" />Vulcain</button>
        <button className="icon-button" aria-label="Réduire le menu" title="Réduire le menu" onClick={toggle}><PanelLeft /></button>
      </div>
      <button className="primary new-course" onClick={() => navigate('atelier')}><Plus size={20} />Nouvelle séquence</button>
      <nav>
        <button aria-current={page === 'library' ? 'page' : undefined} onClick={() => navigate('library')}><BookOpen />Mes séquences</button>
        <button onClick={() => modal('sources')}><Layers3 />Supports</button>
        <button aria-current={page === 'program' ? 'page' : undefined} onClick={() => navigate('program')}><BookMarked />Programme officiel</button>
        <a href="/notes"><FolderOpen />Notes et fichiers<ArrowUpRight size={14} /></a>
      </nav>
      {!!active.length && <div className="recent">
        <div className="eyebrow">Récents</div>
        {active.slice(0, 6).map(c => {
          const Icon = stages[c.stage]
          return <button key={c.id} aria-current={courseId === c.id ? 'page' : undefined} onClick={() => open(c)}><Icon /><span>{c.title}</span></button>
        })}
      </div>}
      <div className="rail-base">
        <button className="progress" onClick={() => navigate('program')} aria-label="Voir la progression annuelle">
          <span><strong>Progression annuelle</strong><ChevronRight size={15} /></span>
          <span>{gradeName[profile.grade]} {profile.language} {profile.group}</span>
          <div>{guide.axes.map(a => <i key={a.number} className={axes.includes(a.number) ? 'done' : ''} />)}</div>
          <span>{axes.length} axe{axes.length !== 1 ? 's' : ''} préparé{axes.length !== 1 ? 's' : ''} sur 6</span>
        </button>
        <nav>
          <button onClick={() => modal('mcp')}><Plug />Connecter un agent</button>
          <button onClick={() => modal('settings')}><Settings2 />Paramètres</button>
        </nav>
        <div className="workspace-choice">
          <div className="avatar">EN</div>
          <div><b>{workspace === 'Notes' ? 'Mon espace' : workspace}</b><small>Anglais · {yearLabel(profile.year)}</small></div>
          {workspaces.length > 1 ? <><ChevronDown size={17} /><select aria-label="Espace de travail" value={workspace} onChange={e => choose(e.target.value)}>
            {workspaces.map(w => <option key={w}>{w}</option>)}
          </select></> : null}
        </div>
      </div>
    </aside>
  )
}

export function Help({ close }: { close: () => void }) {
  return <Modal title="Préparer un cours" close={close}>
    <div className="sheet-content">
      <h3>1. Partir d’une idée</h3>
      <p>Choisissez le niveau, la langue et le nombre de séances. Réglez la durée et le groupe dans les paramètres. L’icône trombone ouvre les documents d’appui.</p>
      <h3>2. Discuter ou planifier</h3>
      <p>Échangez avec Vulcain, puis demandez un plan. Le mode plan permet de passer directement à cette étape. Ajustez les axes, l’ordre des séances et le corpus.</p>
      <h3>3. Valider et construire</h3>
      <p>Vérifiez le programme et les sources. Après votre accord, exportez séparément les trois fiches, en PDF ou en Markdown. Les séquences restent dans votre espace.</p>
    </div>
  </Modal>
}

export function Agents({ close }: { close: () => void }) {
  return <Modal title="Connecter un agent" close={close}>
    <div className="sheet-content">
      <p>Le serveur MCP permet de préparer les séquences et d’exporter des copies dans les notes, sans accès général aux fichiers ou à la configuration.</p>
      <h3>En local · stdio</h3>
      <p>Après compilation, indiquez à votre client MCP la commande <code>node</code> et le chemin absolu vers <code>server/dist/studio/stdio.js</code>. Utilisez le même dossier <code>VULCAIN_HOME</code> que l’application.</p>
      <h3>À distance · Streamable HTTP</h3>
      <code className="code-line">{location.origin}/mcp</code>
      <p>Ce transport est désactivé tant que <code>VULCAIN_MCP_TOKEN</code> n’est pas défini sur le serveur. N’exposez que la route MCP en HTTPS. Renseignez le jeton Bearer dans le client, jamais dans l’URL.</p>
      <p className="notice">Un agent autorisé peut lire vos séquences et les modifier. Demandez-lui de vous présenter le plan avant de construire les documents.</p>
    </div>
  </Modal>
}
