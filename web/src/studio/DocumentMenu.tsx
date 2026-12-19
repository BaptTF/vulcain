import { useState } from 'react'
import * as Menu from '@radix-ui/react-dropdown-menu'
import { ChevronDown, Clipboard, FolderOpen, Layers3, Link2, Plus, Upload } from 'lucide-react'
import { maxFileMB, maxSupports } from './api'
import { extensions } from './importDocument'

export type DocumentChoice = 'notes' | 'text' | 'link' | 'references' | File[]

export function DocumentMenu({ choose, explore, disabled, full, allowNotes = true }: {
  choose: (choice: DocumentChoice) => void
  explore?: () => void
  disabled?: boolean
  full?: boolean
  allowNotes?: boolean
}) {
  const [file, setFile] = useState<HTMLInputElement | null>(null)
  return <>
    <input hidden ref={setFile} type="file" accept={extensions.join(',')} onChange={e => {
      const selected = e.target.files?.[0]
      e.target.value = ''
      if (selected) choose([selected])
    }} />
    <Menu.Root>
      <Menu.Trigger asChild>
        <button type="button" disabled={disabled || (full && !explore)} className="picker document-trigger">
          <Plus size={16} />Ajouter un document<ChevronDown size={14} />
        </button>
      </Menu.Trigger>
      <Menu.Portal container={file?.closest('dialog')}>
        <Menu.Content sideOffset={6} align={explore ? 'start' : 'end'} collisionPadding={10} className="studio-menu document-menu">
          {full ? <Menu.Label>{maxSupports} supports maximum</Menu.Label> : <>
            <Menu.Item onSelect={() => file?.click()} aria-label="Importer un fichier">
              <Upload /><span>Importer un fichier<small>PDF, image, Word, TXT, Markdown · {maxFileMB} Mo</small></span>
            </Menu.Item>
            {allowNotes && <Menu.Item onSelect={() => choose('notes')}><FolderOpen />Depuis mes notes</Menu.Item>}
            <Menu.Item onSelect={() => choose('text')}><Clipboard />Coller un texte</Menu.Item>
            <Menu.Item onSelect={() => choose('link')}><Link2 />Ajouter un lien</Menu.Item>
            <Menu.Item onSelect={() => choose('references')} aria-label="Repères du manuel"><Layers3 /><span>Repères du manuel<small>Format, titre et page, sans extrait</small></span></Menu.Item>
          </>}
          {explore && <>
            <Menu.Separator />
            <Menu.Item onSelect={explore}><Layers3 />{full ? 'Gérer les supports' : 'Explorer les supports'}</Menu.Item>
          </>}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  </>
}
