import { DomUtils as dom, parseDocument } from 'htmlparser2'
import type { PageMarker, PublicPage } from './contract.js'
import type { Reader } from './public-file.js'

type Document = ReturnType<typeof parseDocument>
type Entry = {
  type: string; title?: string; elements?: Entry[]
  element?: {
    page?: number; nbPages?: number; slug?: string; thematicName?: string; numShow?: string
    premium?: boolean; teaser?: boolean; valid?: boolean; isVisible?: boolean
  }
}
type Book = { title?: string; renderer?: string; summary?: { elements?: Entry[] } }
const publisher = 'https://www.lelivrescolaire.fr'
const clean = (s: string) => s.replace(/\s+/g, ' ').trim()
const available = (e: Entry) => e.element && !e.element.premium && !e.element.teaser &&
  e.element.isVisible !== false && e.element.valid !== false

function contents(doc: Document): Book | undefined {
  const script = dom.findOne(n => n.name === 'script' && n.attribs.id === 'id-initial-state', doc.children)
  if (!script) return
  const json = dom.textContent(script).trim().replace(/^window\.__PRELOADED_STATE__\s*=\s*/, '').replace(/;$/, '')
  const data = JSON.parse(json)
  return Object.values<Book>(data.entities?.books ?? {}).find(b => Array.isArray(b.summary?.elements))
}

function links(doc: Document) {
  return dom.findAll(n => n.name === 'a' && !!n.attribs.href, doc.children).flatMap(n => {
    const url = URL.parse(n.attribs.href, publisher)
    return url?.origin === publisher ? [{ path: url.pathname, title: clean(dom.textContent(n)) }] : []
  })
}

async function publisherPage(path: string, download: Reader) {
  const result = await download(new URL(path, publisher))
  if (result.url.origin !== publisher || !result.html) throw new Error()
  return parseDocument(result.html)
}

function publication(url: URL) {
  return /^(www\.)?calameo\.com$/.test(url.hostname) && /^\/(read|books)\/\w+$/.test(url.pathname)
    ? url.pathname.split('/').at(-1) : undefined
}

async function catalogue(id: string, title: string, download: Reader) {
  const words = title.toLowerCase().split(/\W+/).filter(s => s.length > 2)
  const home = await publisherPage('/', download)
  const collections = links(home).filter(l => /collection/i.test(l.path))
  const score = (label: string) => Number(words.some(w => w.length > 3 && label.toLowerCase().includes(w)))
  for (const link of collections.sort((a, b) => score(b.title) - score(a.title)).slice(0, 4)) {
    const collection = await publisherPage(link.path, download)
    const listed = dom.findOne(n => {
      const url = n.name === 'a' && n.attribs.href && URL.parse(n.attribs.href, publisher)
      return !!url && publication(url) === id
    }, collection.children)
    if (!listed) continue
    const examples = links(collection).filter(l => /^\/page\/\d+$/.test(l.path))
    const matching = examples.filter(l => words.some(w => l.title.toLowerCase().endsWith(w)))
    for (const example of (matching.length ? matching : examples).slice(0, 4)) {
      const book = contents(await publisherPage(example.path, download))
      const viewer = book?.renderer && URL.parse(book.renderer)
      if (viewer && publication(viewer) === id) return book
    }
  }
}

function chapters(book: Book) {
  const elements = book.summary?.elements ?? []
  return elements.flatMap(e => e.type === 'Part' ? e.elements ?? [] : [e])
    .filter(e => e.type === 'Chapter' && available(e))
    .map(e => ({
      title: [e.element?.numShow, e.title].filter(Boolean).join(' · ').slice(0, 250),
      pages: (e.elements ?? []).flatMap(p => {
        const meta = p.element
        if (p.type !== 'Page' || !available(p) || !meta?.slug || !/^page\/\d+$/.test(meta.slug)) return []
        const first = meta.page, last = first && first + (meta.nbPages || 1) - 1
        const locator = first ? `p. ${first}${first === last ? '' : `–${last}`}` : ''
        return [{ path: `/${meta.slug}`, title: p.title || meta.thematicName || 'Document', locator }]
      })
    })).filter(c => c.pages.length)
}

type Page = ReturnType<typeof chapters>[number]['pages'][number]

function section(doc: Document, page: Page) {
  const root = dom.findOne(n => n.attribs['data-content-md-doc-id'] === page.path.split('/').at(-1), doc.children)
  if (!root) return
  const url = publisher + page.path
  const text = clean(dom.textContent(root)).slice(0, 6000)
  const markers: PageMarker[] = []
  const add = (kind: PageMarker['kind'], title: string, sourceText: string) => {
    markers.push({ url, locator: page.locator, kind, title: title.slice(0, 250), sourceText: sourceText.slice(0, 1800) || undefined })
  }
  for (const block of dom.findAll(n => !!n.attribs['data-content-md-doc-id'], root.children)) {
    const tag = (name: string) => dom.findOne(n => n.attribs['data-content-md-tag'] === name, block.children)
    const heading = dom.findOne(n => n.name === 'h3', block.children)
    const name = heading ? clean(dom.textContent(heading)).replace(/^\d+\s*/, '') : ''
    const content = clean(dom.textContent(block))
    const audio = dom.findOne(n => n.name === 'audio', block.children)
    const picture = tag('picture')?.attribs['data-content-md-alt']
    if (tag('video')) {
      const credit = content.match(/[“"]([^”"]{3,150})[”"]\s*,\s*([^,]{2,60}),\s*\d{4}/)
      add('Vidéo', credit ? `${credit[1]} · ${credit[2]}` : name || page.title, content)
    } else if (tag('text')) {
      add('Texte', name && !/^texte$|\.mp3$/i.test(name) ? name : page.title, content)
    } else if (audio?.attribs.title) {
      add('Audio', audio.attribs.title, content)
    } else if (picture && !name) {
      add('Image', picture, content)
    }
  }
  if (!markers.length && text) add('Document', page.title, text)
  return { text: `${page.locator} · ${page.title}\n${text}`, markers }
}

/** A known publisher page whose structure could not be read: the caller falls back to plain page reading and says so. */
export class UnrecognizedTextbook extends Error {}

export async function readTextbook(url: URL, html: string, title: string, download: Reader, signal: AbortSignal): Promise<PublicPage | undefined> {
  const viewer = publication(url)
  if (!viewer && url.origin !== publisher) return
  try {
    const doc = parseDocument(html)
    const book = viewer ? await catalogue(viewer, title, download) : contents(doc)
    if (!book) {
      if (viewer) return
      throw new UnrecognizedTextbook()
    }
    const units = chapters(book)
    const unit = units.find(c => c.pages.some(p => p.path === url.pathname))
    if (!unit) {
      if (!units.length) return
      const choices = units.slice(0, 60).map(c => ({ title: c.title, url: publisher + c.pages[0].path }))
      return { format: 'book', title: book.title || title, text: '', choices }
    }
    const maxUnitPages = 16
    const pages = unit.pages[0].path === url.pathname ? unit.pages.slice(0, maxUnitPages) : unit.pages.filter(p => p.path === url.pathname)
    const parts = []
    for (let i = 0; i < pages.length; i += 2) {
      const batch = await Promise.all(pages.slice(i, i + 2).map(async p => {
        try {
          return section(p.path === url.pathname ? doc : await publisherPage(p.path, download), p)
        } catch {
          return undefined
        }
      }))
      signal.throwIfAborted()
      for (const part of batch) if (part) parts.push(part)
    }
    if (!parts.length) throw new UnrecognizedTextbook()
    return {
      format: 'chapter', title: pages.length > 1 ? unit.title : title, text: parts.map(p => p.text).join('\n\n').slice(0, 50000),
      markers: parts.flatMap(p => p.markers).slice(0, 48),
      warning: parts.length < pages.length || unit.pages.length > maxUnitPages ? 'Lecture partielle de l’unité. Vérifiez les repères disponibles.' : undefined
    }
  } catch {
    signal.throwIfAborted()
    if (!viewer) throw new UnrecognizedTextbook()
  }
}
