import { readFile, readFileBytes } from '../api'

export const extensions = ['.pdf', '.docx', '.txt', '.md', '.markdown']
export const canImport = (name: string) => extensions.some(ext => name.toLowerCase().endsWith(ext))
export const maxFileMB = 10
const maxTextLength = 250000
const tooLong = 'Ce document est trop long à importer. Copiez et collez seulement le passage à étudier.'

class ImportError extends Error {}

async function pdfText(data: Uint8Array, signal: AbortSignal) {
  const { pdfjs } = await import('../pdf-worker')
  signal.throwIfAborted()
  const task = pdfjs.getDocument({ data, isEvalSupported: false, useWorkerFetch: false })
  try {
    const pdf = await task.promise
    if (pdf.numPages > 100) throw new ImportError(tooLong)
    let text = ''
    for (let i = 1; i <= pdf.numPages; i++) {
      signal.throwIfAborted()
      const page = await pdf.getPage(i)
      const { items } = await page.getTextContent()
      for (const item of items) {
        if ('str' in item) text += item.str + (item.hasEOL ? '\n' : '')
      }
      text += '\n'
      if (text.length > maxTextLength) throw new ImportError(tooLong)
    }
    return text
  } finally {
    await task.destroy()
  }
}

async function wordText(data: Uint8Array) {
  const { unzipSync, strFromU8 } = await import('fflate')
  const part = 'word/document.xml'
  let size = 0
  const body = unzipSync(data, { filter: entry => {
    if (entry.name !== part) return false
    size += entry.originalSize
    if (size > 4 * 1024 * 1024) throw new ImportError(tooLong)
    return true
  } })[part]
  if (!body) throw new Error()
  const source = strFromU8(body)
  if (/<!DOCTYPE/i.test(source)) throw new Error()
  const xml = new DOMParser().parseFromString(source, 'application/xml')
  if (xml.documentElement.localName !== 'document' || xml.querySelector('parsererror')) throw new Error()
  const parts: string[] = []
  for (const node of xml.getElementsByTagNameNS(xml.documentElement.namespaceURI, '*')) {
    if (node.localName === 't') parts.push(node.textContent ?? '')
    if (node.localName === 'p' || node.localName === 'br') parts.push('\n')
    if (node.localName === 'tab') parts.push('\t')
  }
  return parts.join('')
}

async function workspaceFile(workspace: string, path: string) {
  const data = /\.(docx|pdf)$/i.test(path) ? await readFileBytes(workspace, path) : await readFile(workspace, path)
  if (data === null) throw new Error()
  return new File([typeof data === 'string' ? data : new Uint8Array(data)], path.split('/').pop()!)
}

export async function importDocument(input: File[] | string, workspace: string, signal: AbortSignal) {
  try {
    if (Array.isArray(input) && input.length !== 1) throw new ImportError('Choisissez un seul fichier à la fois.')
    const file = typeof input === 'string' ? await workspaceFile(workspace, input) : input[0]
    if (!canImport(file.name)) throw new ImportError('Format non pris en charge. Choisissez un PDF, un DOCX, un TXT ou un Markdown, ou collez un extrait.')
    if (file.size > maxFileMB * 1024 * 1024) throw new ImportError(`Ce fichier dépasse ${maxFileMB} Mo. Collez plutôt un extrait.`)
    const data = new Uint8Array(await file.arrayBuffer())
    const pdf = /\.pdf$/i.test(file.name)
    const text = pdf ? await pdfText(data, signal)
      : /\.docx$/i.test(file.name) ? await wordText(data)
      : new TextDecoder('utf-8', { fatal: true }).decode(data)
    if (text.includes('\0')) throw new Error()
    if (text.length > maxTextLength) throw new ImportError(tooLong)
    const excerpt = text.replace(/\r\n?/g, '\n').trim()
    if (!excerpt) throw new ImportError(pdf
      ? 'Aucun texte sélectionnable dans ce PDF. Pour un document scanné, collez un extrait.'
      : 'Aucun texte à importer. Choisissez un autre fichier ou collez un extrait.')
    return { title: file.name.replace(/\.[^.]+$/, '').trim().slice(0, 250), excerpt }
  } catch (e) {
    if (e instanceof ImportError) throw e
    throw new Error('Lecture impossible. Vérifiez que le fichier est lisible et non protégé, ou collez un extrait.')
  }
}
