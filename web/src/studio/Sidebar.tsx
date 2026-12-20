import {
  BookMarked, BookOpen, ChevronRight, FileText, FolderOpen,
  Layers3, MessageSquare, PanelLeft, Plug, Plus, Settings2
} from 'lucide-react'
import { curriculum, gradeName, preparedAxes, yearLabel, type Profile, type Summary } from './api'
import WorkspaceSwitcher from '../components/WorkspaceSwitcher'
import { AgentKeys } from '../Account'
import { identity } from '../identity'
import { Modal } from './Controls'
import type { DocumentChoice } from './DocumentMenu'

export type Page = 'atelier' | 'library' | 'program' | 'notes'
export type Overlay = 'sources' | 'explore' | 'settings' | 'mcp' | 'help' | 'edit' | 'review' | 'replan' | 'attach' | 'docdraft' | { document: DocumentChoice } | null
const stages = { Discussion: MessageSquare, Plan: Layers3, Cours: FileText }

export function Sidebar({ page, courseId, workspace, onOpenFolder, choose, profile, library, open, navigate, modal, toggle }: {
  page: Page; courseId?: string; workspace: string; onOpenFolder: () => void; choose: (next: string) => void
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
        <a href="/notes" aria-current={page === 'notes' ? 'page' : undefined} onClick={e => {
          if (!e.ctrlKey && !e.metaKey && !e.shiftKey) { e.preventDefault(); navigate('notes') }
        }}><FolderOpen />Notes et fichiers</a>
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
          <span>{axes.length} {guide.axisLabel.toLowerCase()}{axes.length !== 1 ? 's' : ''} préparé{axes.length !== 1 ? 's' : ''} sur {guide.axes.length}</span>
        </button>
        <nav>
          <button onClick={() => modal('mcp')}><Plug />Connecter un agent</button>
          <button onClick={() => modal('settings')}><Settings2 />Paramètres</button>
        </nav>
        <WorkspaceSwitcher activeWs={workspace} onSelect={choose} onOpenFolder={onOpenFolder} year={yearLabel(profile.year)} />
      </div>
    </aside>
  )
}

export function Help({ close }: { close: () => void }) {
  return <Modal title="Préparer un cours" close={close}>
    <div className="sheet-content">
      <h3>1. Partir d’une idée ou d’un document</h3>
      <p>Choisissez le niveau, la langue et le nombre de séances. Décrivez votre projet ou cliquez sur « Ajouter un document » pour importer un PDF, un fichier Word ou texte, choisir une note, coller un extrait ou ajouter un lien. Vous pouvez aussi glisser un fichier sur la zone de message.</p>
      <p>Collez un lien HTTPS dans le message : à l’envoi, Vulcain lit la page, recherche les PDF et propose un choix si nécessaire. Pour un manuel avec sommaire, précisez l’unité. Via « Ajouter un lien », vous pouvez vérifier le contenu avant de l’utiliser ou garder uniquement le lien.</p>
      <p>Pour les scans et captures, la reconnaissance du texte se fait sur cet appareil. Relisez l’extrait avant de l’imprimer sur la fiche élève. Pour garder seulement l’ordre des supports, utilisez les repères du manuel.</p>
      <h3>2. Discuter ou planifier</h3>
      <p>Échangez avec Vulcain, puis demandez un plan. Le mode plan permet de passer directement à cette étape. Depuis le plan ou les fiches, « Discuter avec Vulcain » ouvre la conversation sur place. Prévisualisez une modification de séance ou du plan avant de l’appliquer.</p>
      <h3>3. Valider et construire</h3>
      <p>Vérifiez le programme et les sources. Une fois le cours construit, ouvrez une fiche et téléchargez-la en Word, PDF ou Markdown. La flèche à côté de Word regroupe les trois fiches dans un fichier ZIP, corrigé professeur compris.</p>
      <h3>4. Partir de vos notes</h3>
      <p>Dans Notes et fichiers, créez une note ou importez un texte. Ouvrez-le et choisissez « Préparer une séquence » pour en joindre un extrait à l’atelier.</p>
    </div>
  </Modal>
}

export function Agents({ close }: { close: () => void }) {
  return <Modal title="Connecter un agent" close={close}>
    <div className="sheet-content">
      <p>Le serveur MCP permet de préparer les séquences et d’exporter des copies Word ou Markdown dans les notes, sans accès général aux fichiers ou à la configuration.</p>
      {identity.user ? <AgentKeys /> : <><h3>En local · stdio</h3>
      <p>Après compilation, indiquez à votre client MCP la commande <code>node</code> et le chemin absolu vers <code>server/dist/studio/stdio.js</code>. Utilisez le même dossier <code>VULCAIN_HOME</code> que l’application.</p>
      <h3>À distance · Streamable HTTP</h3>
      <code className="code-line">{location.origin}/mcp</code>
      <p>Ce transport est désactivé tant que <code>VULCAIN_MCP_TOKEN</code> n’est pas défini sur le serveur. N’exposez que la route MCP en HTTPS. Renseignez le jeton Bearer dans le client, jamais dans l’URL.</p></>}
      <p className="notice">Un agent autorisé peut lire vos séquences et les modifier. Demandez-lui de vous présenter le plan avant de construire les documents.</p>
    </div>
  </Modal>
}
