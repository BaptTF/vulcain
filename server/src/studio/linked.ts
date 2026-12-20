import type { PublicPage, Support } from './contract.js'
import { maxCorpusText, maxSourceLength } from './curriculum.js'
import { detectMarkers, type Marker } from './markers.js'
import { pdfPage } from './materials.js'

export const supportKey = () => `perso-${crypto.randomUUID()}`

const used = (supports: Support[]) => supports.reduce((n, s) => n + (s.excerpt?.length ?? 0) + (s.sourceText?.length ?? 0), 0)

/** Preparation characters left in the corpus for each of `count` new supports. */
export function sourceBudget(existing: Support[], count = 1) {
  return Math.max(0, Math.min(maxSourceLength, Math.floor((maxCorpusText - used(existing) - 400) / Math.max(1, count))))
}

/** Keep each preparation passage within the corpus budget left by `existing`. */
export function fitSources<T extends { sourceText?: string }>(items: T[], existing: Support[]): T[] {
  const budget = sourceBudget(existing, items.filter(item => item.sourceText).length)
  return items.map(item => item.sourceText ? { ...item, sourceText: item.sourceText.slice(0, budget).trim() || undefined } : item)
}

export function contextText(text: string, pages = [text], limit = maxSourceLength) {
  if (text.length <= limit) return text
  const share = Math.max(80, Math.floor(limit / pages.length) - 2)
  return pages.map(p => p.slice(0, share)).join('\n\n').trim().slice(0, limit) || text.slice(0, limit)
}

export function markerSupports(items: Marker[], publisher: string, url?: string, sourceUrl = url): Support[] {
  return items.map((row, i) => ({
    id: supportKey(), kind: row.kind, title: row.title.trim().slice(0, 250) || `${row.kind} ${i + 1}`,
    publisher: publisher.slice(0, 150), locator: row.locator.trim().slice(0, 160) || `N° ${i + 1}`,
    url: row.url || url, sourceUrl: (row.url || url) !== sourceUrl ? sourceUrl : undefined,
    sourceText: row.sourceText, note: row.sourceText
      ? 'Repère et passage public pour préparer le cours. Vérifier le support original.'
      : 'Repère de manuel uniquement. Consulter le support original.'
  }))
}

/** Supports from a page read on the server: ordered markers when the page has them, otherwise one document. */
export function pageSupports(page: PublicPage, link: string, existing: Support[], room: number): Support[] {
  const resource = page.url || link
  const host = new URL(link).hostname.slice(0, 150)
  const title = page.title || host
  const markers = page.markers?.length ? page.markers : detectMarkers([page.text], pdfPage(resource), maxSourceLength)
  if (markers.length) return fitSources(markerSupports(markers.slice(0, room), title, resource, link), existing)
  if (!page.text || room < 1) return []
  return [{
    id: supportKey(), kind: 'Document', title: title.slice(0, 250), publisher: host, url: resource,
    sourceUrl: resource === link ? undefined : link, locator: pdfPage(resource) ? `Page ${pdfPage(resource)}` : undefined,
    sourceText: contextText(page.text, [page.text], sourceBudget(existing)) || undefined,
    note: `${page.format === 'pdf' ? 'PDF' : 'Page publique'} lu pour préparer le cours.`
  }]
}
