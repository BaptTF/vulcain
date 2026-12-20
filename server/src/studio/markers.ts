import type { Support } from './contract.js'

export type Marker = Pick<Support, 'kind' | 'title' | 'url' | 'sourceText'> & { locator: string }

const formats: Record<string, Support['kind']> = {
  video: 'Vidéo', audio: 'Audio', podcast: 'Audio', recording: 'Audio', track: 'Audio', listen: 'Audio',
  image: 'Image', img: 'Image', photo: 'Image', picture: 'Image', illustration: 'Image', cartoon: 'Image',
  painting: 'Image', poster: 'Image', map: 'Image', infographic: 'Image',
  text: 'Texte', texte: 'Texte', article: 'Texte', extract: 'Texte', extrait: 'Texte', poem: 'Texte',
  doc: 'Document', document: 'Document'
}
const label = /^(?:\d+[.)]?\s*)?(vid[eé]o|audio|podcast|recording|track|listen|image|img|photo|picture|illustration|cartoon|painting|poster|map|infographic|text[e]?|article|extract|extrait|poem|doc(?:ument)?\.?)\s*(?:[A-Z0-9]{1,3}\s*)?[:–—-]\s*(.{1,160})$/i

function pageNumber(text: string) {
  const footer = text.trim().slice(-180)
  return footer.match(/(?:^|\||\n)\s*(\d{1,4})\s*$/)?.[1]
    ?? text.match(/^\s*(?:page|p\.)\s*(\d{1,4})\s*$/im)?.[1]
    ?? text.match(/\b[A-Z]{2,10}P(\d{2,4})\b/)?.[1]
}

/** Ordered media markers, page by page. With `context`, each page group keeps up to that many characters of page text as preparation text. */
export function detectMarkers(pages: string[], target?: number, context = 0): Marker[] {
  const items: Marker[] = []
  for (const [index, text] of pages.entries()) {
    const start = items.length
    const seen = new Set<string>()
    const printed = pageNumber(text)
    const locator = printed ? `p. ${printed}` : target || pages.length > 1 ? `Page ${target ?? index + 1}` : ''
    const push = (marker: Marker) => {
      const key = `${marker.kind}|${marker.title.toLowerCase()}|${marker.locator}`
      if (seen.has(key) || items.length >= 48) return
      seen.add(key)
      items.push(marker)
    }
    const lines = text.split('\n').map(line => line.trim()).filter(Boolean)
    const watch = /\bwatch (?:both |the |these )?videos?\b/i.test(text)
    const listen = /\blisten (?:to )?(?:both |the |these )?(?:audio|recording|track|podcast|interview)s?\b/i.test(text)
    const read = /\bread (?:the |this )?(?:text|article|excerpt|extract)\b/i.test(text)
    for (const [i, line] of lines.entries()) {
      if (items.length >= 48) break
      const found = line.match(label)
      if (found) {
        const kind = formats[found[1].toLowerCase().replace('é', 'e').replace(/\.$/, '')]
        if (!kind || (kind === 'Image' && /^(placeholder |animation |logo |world$)/i.test(found[2]))) continue
        push({ kind, title: found[2].trim(), locator })
        continue
      }
      const credits = [...line.matchAll(/["”»]\s*,?\s*([^,"”]{2,55}),\s*(?:19|20)\d{2}\b/g)]
      if (!credits.length || (!watch && !listen && !/^(?:[“"«]|.{0,4}[“"«])/.test(line))) continue
      const quoted = credits.length === 1 && line.match(/[“"«]([^"”»]{3,100})["”»]/)?.[1]
      for (const credit of credits) {
        const source = credit[1].trim()
        push({ kind: watch ? 'Vidéo' : listen ? 'Audio' : 'Document', title: quoted ? `${quoted} · ${source}` : source, locator })
      }
      const next = lines[i + 1]
      if (read && next && /^[A-Z][\p{L} ’'!?:-]{2,65}$/u.test(next) && !/^(watch|read|listen|look|unit)\b/i.test(next)) {
        push({ kind: 'Texte', title: next, locator })
      }
    }
    if (context > 0 && items.length > start) {
      const group = items.slice(start)
      const support = group.find(item => item.kind === 'Texte') ?? group[0]
      support.sourceText = text.trim().slice(0, context) || undefined
    }
    if (items.length >= 48) break
  }
  return items.slice(0, 48)
}
