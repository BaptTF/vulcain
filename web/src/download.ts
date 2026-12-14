import type { Documents } from '../../server/src/studio/contract'
import { docKinds, type DocKind } from '../../server/src/studio/curriculum'
import { docxMime } from '../../server/src/studio/documents'

function saveBlob(name: string, data: Blob) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(data)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}

// Browser-only generation: never send these events, filenames or errors to a server.
export async function download(name: string, format: 'pdf' | 'docx' | 'zip' | 'markdown', kind: DocKind | 'note' | 'all',
  render: () => Blob | Promise<Blob>) {
  const start = performance.now()
  let bytes: number | undefined
  try {
    const file = await render()
    saveBlob(name, file)
    bytes = file.size
  } finally {
    const success = bytes !== undefined
    const level = success ? 'debug' : 'warn'
    console[level](JSON.stringify({
      time: new Date().toISOString(), level, service: 'vulcain-web', event: 'document.export',
      format, document: kind === 'all' || kind === 'note' || docKinds.includes(kind) ? kind : undefined,
      duration_ms: Math.round(performance.now() - start), bytes, outcome: success ? 'generated' : 'error'
    }))
  }
}

export function downloadWord(name: string, content: string | Documents, kind?: DocKind) {
  const single = typeof content === 'string'
  const format = single ? 'docx' : 'zip'
  return download(`${name}.${format}`, format, single ? kind ?? 'note' : 'all', async () => {
    const { wordArchive, wordDocument } = await import('../../server/src/studio/docx')
    const data = single ? wordDocument(content, kind) : wordArchive(content)
    return new Blob([new Uint8Array(data)], { type: single ? docxMime : 'application/zip' })
  })
}
