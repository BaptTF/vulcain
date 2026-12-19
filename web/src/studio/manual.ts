import { maxExcerptLength, type Support } from './api'

export type Marker = Pick<Support, 'kind' | 'title' | 'url' | 'sourceText'> & { locator: string }

const formats: Record<string, Support['kind']> = {
  video: 'Vidéo', audio: 'Audio', podcast: 'Audio', image: 'Image', img: 'Image', photo: 'Image',
  text: 'Texte', texte: 'Texte', article: 'Texte'
}

function pageNumber(text: string) {
  const footer = text.trim().slice(-180)
  return footer.match(/(?:^|\||\n)\s*(\d{1,4})\s*$/)?.[1]
    ?? text.match(/^\s*(?:page|p\.)\s*(\d{1,4})\s*$/im)?.[1]
    ?? text.match(/\b[A-Z]{2,10}P(\d{2,4})\b/)?.[1]
}

export function detectMarkers(pages: string[], target?: number, includeContext = false): Marker[] {
  const items: Marker[] = []
  for (const [index, text] of pages.entries()) {
    const start = items.length
    const printed = pageNumber(text)
    const locator = printed ? `p. ${printed}` : target || pages.length > 1 ? `Page ${target ?? index + 1}` : ''
    const lines = text.split('\n').map(line => line.trim()).filter(Boolean)
    const watch = /\bwatch (?:both |the |these )?videos?\b/i.test(text)
    const read = /\bread (?:the |this )?(?:text|article|excerpt)\b/i.test(text)
    for (const [i, line] of lines.entries()) {
      if (items.length >= 48) break
      const label = line.match(/^(?:\d+[.)]?\s*)?(vid[eé]o|audio|podcast|image|img|photo|text[e]?|article)\s*(?:\d+\s*)?[:–—-]\s*(.{1,160})$/i)
      if (label) {
        const kind = formats[label[1].toLowerCase().replace('é', 'e')]
        if (kind === 'Image' && /^(placeholder |animation |logo |world$)/i.test(label[2])) continue
        items.push({ kind, title: label[2], locator })
        continue
      }
      const credits = [...line.matchAll(/["”»]\s*,?\s*([^,"”]{2,55}),\s*(?:19|20)\d{2}\b/g)]
      if (!credits.length || !watch && !/^(?:[“"«]|.{0,4}[“"«])/.test(line)) continue
      const quoted = credits.length === 1 && line.match(/[“"«]([^"”»]{3,100})["”»]/)?.[1]
      for (const credit of credits) {
        const source = credit[1].trim()
        items.push({ kind: watch ? 'Vidéo' : 'Document', title: quoted ? `${quoted} · ${source}` : source, locator })
      }
      const next = lines[i + 1]
      if (read && next && /^[A-Z][\p{L} ’'!?:-]{2,65}$/u.test(next) && !/^(watch|read|listen|look|unit)\b/i.test(next)) {
        items.push({ kind: 'Texte', title: next, locator })
      }
    }
    if (includeContext && items.length > start) {
      const group = items.slice(start)
      const support = group.find(item => item.kind === 'Texte') ?? group[0]
      support.sourceText = text.trim().slice(0, Math.floor(maxExcerptLength / pages.length))
    }
    if (items.length >= 48) break
  }
  return items.slice(0, 48)
}
