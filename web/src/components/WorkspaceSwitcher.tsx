import { useEffect, useState } from 'react'
import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import { ChevronsUpDown, FolderPlus } from 'lucide-react'
import { identity } from '../identity'
import { createWorkspace, getMeta, removeWorkspace } from '../api'
import { confirmDelete } from '../confirmDelete'

interface Props {
  activeWs: string
  onSelect: (name: string) => void
  onOpenFolder: () => void
  year: string
}

export default function WorkspaceSwitcher({ activeWs, onSelect, onOpenFolder, year }: Props) {
  const [workspaces, setWorkspaces] = useState<{ name: string; root?: string }[]>([])
  const [busy, setBusy] = useState(false)
  const [creating, setCreating] = useState(false)
  const [newName, setNewName] = useState('')
  const [error, setError] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)

  const refresh = () => {
    getMeta()
      .then(m => setWorkspaces(m.workspaces))
      .catch(() => {})
  }

  useEffect(() => {
    refresh()
  }, [])

  const requestRemove = (name: string) => {
    const current = activeWs
    setMenuOpen(false)
    confirmDelete(
      name,
      async () => {
        await removeWorkspace(name)
        const meta = await getMeta()
        setWorkspaces(meta.workspaces)
        if (name === current) onSelect(meta.defaultWorkspace)
      },
      {
        description: 'Le workspace sera retiré de la config. Les fichiers ne sont pas supprimés.',
        success: `« ${name} » retiré`
      }
    )
  }

  const isConfigWs = activeWs === '__config__'

  const startCreate = () => {
    setCreating(true)
    setNewName('')
    setError('')
  }

  const submitCreate = async () => {
    const name = newName.trim()
    if (!name) return
    if (/[\\/:*?"<>|]/.test(name)) {
      setError('Nom d’espace invalide')
      return
    }
    setBusy(true)
    setError('')
    try {
      await createWorkspace(name)
      refresh()
      onSelect(name)
      setMenuOpen(false)
      setCreating(false)
    } catch (e: any) {
      setError(e.message)
    }
    setBusy(false)
  }

  const cancelCreate = () => {
    setCreating(false)
    setNewName('')
    setError('')
  }

  return (
    <DropdownMenu.Root
      open={menuOpen}
      onOpenChange={open => {
        setMenuOpen(open)
        if (open) {
          refresh()
          setCreating(false)
          setError('')
        }
      }}
    >
      <DropdownMenu.Trigger asChild>
        <button className="workspace-choice" aria-label="Changer d’espace" title="Changer d’espace">
          <div className="avatar">EN</div>
          <div><b>{isConfigWs ? 'Configuration' : activeWs === 'Notes' ? 'Mon espace' : activeWs}</b><small>Anglais · {year}</small></div>
          <ChevronsUpDown size={16} />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="ws-menu" side="top" sideOffset={6} align="start">
          {workspaces.map(w => (
            <div key={w.name} className="ws-menu-row">
              <DropdownMenu.Item
                className={`ws-menu-item${w.name === activeWs ? ' active' : ''}`}
                onSelect={() => onSelect(w.name)}
              >
                <span className="ws-menu-name">{w.name === '__config__' ? 'Configuration' : w.name === 'Notes' ? 'Mon espace' : w.name}</span>
                {w.root && w.name !== '__config__' && <span className="ws-menu-path">{w.root}</span>}
              </DropdownMenu.Item>
              {!identity.user && w.name !== '__config__' && (
                <DropdownMenu.Item
                  className="ws-menu-remove"
                  title="Retirer de la config"
                  onSelect={() => requestRemove(w.name)}
                >
                  ×
                </DropdownMenu.Item>
              )}
            </div>
          ))}
          <DropdownMenu.Separator className="ws-menu-sep" />
          {creating ? (
            <div className="ws-create">
              <input
                className="ws-create-input"
                autoFocus
                value={newName}
                placeholder="Nom de l’espace"
                maxLength={80}
                onKeyDownCapture={e => { if (e.key.length === 1) e.stopPropagation() }}
                onChange={e => setNewName(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') void submitCreate()
                  if (e.key === 'Escape') cancelCreate()
                }}
              />
              {error && <div className="ws-error">{error}</div>}
              <div className="ws-create-actions">
                <button className="btn" disabled={busy} onClick={cancelCreate}>
                  Annuler
                </button>
                <button className="btn primary" disabled={busy || !newName.trim()} onClick={() => void submitCreate()}>
                  Créer
                </button>
              </div>
            </div>
          ) : (
            <DropdownMenu.Item
              className="ws-menu-item"
              onSelect={e => {
                e.preventDefault()
                startCreate()
              }}
            >
              <FolderPlus size={16} /><span className="ws-menu-name">Nouvel espace…</span>
            </DropdownMenu.Item>
          )}
          {!identity.user && <DropdownMenu.Item className="ws-menu-item" onSelect={() => onOpenFolder()}>
            <span className="ws-menu-name">Ouvrir un dossier…</span>
          </DropdownMenu.Item>}
          {busy && <div className="ws-menu-note">…</div>}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}
