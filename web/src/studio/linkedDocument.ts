import { request } from '../api'
import { sheetMarkdown } from '../../../server/src/studio/documents'
import { maxExcerptLength, maxSupports, pdfPage, type LinkChoice, type PublicPage, type Support } from './api'
import { importDocument } from './importDocument'
import { detectMarkers, type Marker } from './manual'

export type LinkedDocument = PublicPage & { pages?: string[]; scanned?: boolean; page?: number }
export const supportKey = () => `perso-${crypto.randomUUID()}`

export function contextText(text: string, pages = [text]) {
  if (text.length <= maxExcerptLength) return text
  const limit = Math.floor(maxExcerptLength / pages.length) - 2
  return pages.map(p => p.slice(0, limit)).join('\n\n').trim() || text.slice(0, maxExcerptLength)
}

export function webLinks(text: string) {
  return sheetMarkdown.linkify.match(text)?.filter(m => m.schema === 'https:') ?? []
}

function linkKey(value: string) {
  const url = URL.parse(value)
  if (!url) return value
  if (url.searchParams.get('boardIndex') === '-1') url.searchParams.delete('boardIndex')
  return url.href
}

function reference(numbers: number[]) {
  const first = numbers[0], last = numbers[numbers.length - 1]
  if (first === last) return `support ${first}`
  return `supports ${last - first + 1 === numbers.length ? `${first} à ${last}` : numbers.join(', ')}`
}

export async function readLink(url: string, workspace: string, signal: AbortSignal, progress: (s: string) => void, pageOnly = false): Promise<LinkedDocument> {
  progress('Recherche du document et des supports…')
  const response = await request('/api/studio/read_page', {
    method: 'POST', headers: { accept: 'application/pdf, application/json' },
    body: JSON.stringify({ url, pageOnly }), signal
  })
  if (response.headers.get('content-type')?.startsWith('application/pdf')) {
    progress('Lecture du PDF…')
    const file = new File([await response.blob()], 'document.pdf', { type: 'application/pdf' })
    const source = response.headers.get('x-vulcain-source')
    const resource = source ? decodeURIComponent(source) : url
    const page = pdfPage(resource)
    const { excerpt, pages, scanned } = await importDocument([file], workspace, signal, progress, page)
    const title = decodeURIComponent(response.headers.get('x-vulcain-title') || 'Document PDF')
    return { format: 'pdf', title, text: excerpt, url: resource, pages, scanned, page }
  }
  return response.json()
}

export function markerSupports(items: Marker[], publisher: string, url?: string, sourceUrl = url): Support[] {
  return items.map((row, i) => ({
    id: supportKey(), kind: row.kind, title: row.title.trim() || `${row.kind} ${i + 1}`,
    publisher: publisher.slice(0, 150), locator: row.locator.trim() || `N° ${i + 1}`,
    url: row.url || url, sourceUrl: (row.url || url) !== sourceUrl ? sourceUrl : undefined,
    sourceText: row.sourceText, note: row.sourceText
      ? 'Repère et passage public pour préparer le cours. Vérifier le support original.'
      : 'Repère de manuel uniquement. Consulter le support original.'
  }))
}

function unitNumber(value: string) {
  return value.match(/\b(?:unit[ée]?|chapitre|chapter)\s*(?:n[°o]\s*)?(\d+|[a-z])(?=\b|\s|$)/i)?.[1].toLowerCase()
}

export type Question = {
  title: string
  choices: LinkChoice[]
  limit?: number
}

export async function resolveLinks(text: string, existing: Support[], workspace: string, signal: AbortSignal,
  progress: (s: string) => void, choose: (question: Question) => Promise<number[]>) {
  const matches = webLinks(text)
  const links = [...new Set(matches.map(m => m.raw))]
  if (links.length > 4) throw new Error('Envoyez jusqu’à quatre liens à la fois.')
  const added: Support[] = []
  const warnings: string[] = []
  const references = new Map<string, string>()
  const seen = new Map<string, number[]>()
  const supplied = new Set(links.map(linkKey))
  const remember = (s: Support, i: number) => {
    if (!s.url || !(s.sourceText || s.excerpt || s.locator)) return
    for (const key of new Set([linkKey(s.url), linkKey(s.sourceUrl || s.url)])) {
      seen.set(key, [...(seen.get(key) ?? []), i + 1])
    }
  }
  existing.forEach(remember)
  for (const link of links) {
    let url = link
    let doc: LinkedDocument | undefined
    for (let depth = 0; ; depth++) {
      const known = seen.get(linkKey(url))
      if (known) {
        references.set(link, reference(known))
        break
      }
      const page = await readLink(url, workspace, signal, progress)
      if (!page.choices?.length) {
        doc = page
        break
      }
      if (depth >= 2) throw new Error('Choisissez un lien direct vers le document.')
      const number = unitNumber(text)
      const explicit = page.choices.filter(c => supplied.has(linkKey(c.url)))
      const match = page.format === 'book' && number && page.choices.find(c => unitNumber(c.title) === number)
      const target = match || (explicit.length === 1 && explicit[0]) || page.choices[(await choose({
        title: page.format === 'book' ? 'Quelle unité préparer ?' : 'Quel PDF utiliser ?', choices: page.choices
      }))[0]]
      url = target.url
    }
    if (!doc) continue
    signal.throwIfAborted()
    const resource = doc.url || url
    const previous = seen.get(linkKey(resource))
    if (previous) {
      references.set(link, reference(previous))
      continue
    }
    const offset = existing.length + added.length
    const remaining = maxSupports - offset
    if (remaining < 1) throw new Error('Retirez un support avant d’ajouter un nouveau lien.')
    if (doc.warning) warnings.push(doc.warning)
    if (!doc.text && !doc.markers?.length) throw new Error('Seul le titre est public. Ajoutez un lien vers le chapitre ou joignez le fichier.')
    const title = doc.title || new URL(url).hostname
    let markers: Marker[] = doc.markers ?? detectMarkers(doc.pages ?? [doc.text], doc.page, true)
    if (markers.length > remaining) {
      const selected = await choose({ title: 'Quels supports garder ?', limit: remaining, choices: markers.map(m => ({
        title: `${m.kind} · ${m.title} · ${m.locator}`, url: m.url || url
      })) })
      markers = markers.filter((_, i) => selected.includes(i))
    }
    if (markers.length) added.push(...markerSupports(markers, title, resource, url))
    else {
      const pages = doc.pages ?? [doc.text]
      const partial = doc.text.length > maxExcerptLength
      added.push({
        id: supportKey(), kind: 'Document', title, publisher: new URL(url).hostname.slice(0, 150),
        url: resource, sourceUrl: resource === url ? undefined : url,
        locator: doc.page ? `Page ${doc.page}` : undefined,
        sourceText: contextText(doc.text, pages),
        note: `${doc.format === 'pdf' ? 'PDF' : 'Page publique'} · ${partial ? 'Passages sélectionnés' : 'Texte lu'} pour préparer le cours.`
      })
    }
    const sources = added.slice(offset - existing.length)
    sources.forEach((s, i) => remember(s, offset + i))
    references.set(link, reference(sources.map((_, i) => offset + i + 1)))
  }
  let message = text
  for (const match of matches.reverse()) {
    message = `${message.slice(0, match.index)}[${references.get(match.raw)}]${message.slice(match.lastIndex)}`
  }
  return { added, message, warnings }
}
