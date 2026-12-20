import { execFile } from 'node:child_process'
import { Parser } from 'htmlparser2'
import type { LinkChoice, PublicPage } from './contract.js'
import { pdfPage } from './materials.js'
import { publicLink, reader, type Reader } from './public-file.js'
import { renderPage, type Browser } from './render-page.js'
import { StudioError } from './store.js'
import { readTextbook, UnrecognizedTextbook } from './textbook.js'

const unavailable = 'Impossible de lire ce lien public. Vérifiez l’adresse, essayez la page de l’éditeur ou joignez un fichier.'
const skip = new Set(['script', 'style', 'svg', 'noscript', 'nav', 'footer', 'form', 'button', 'template'])
const clean = (s: string) => s.trim().replace(/\s+/g, ' ')

function fileTitle(url: URL) {
  const last = url.pathname.split('/').pop() || ''
  try {
    return clean(decodeURIComponent(last).replace(/\.pdf$/i, '').replace(/[_-]/g, ' ')).slice(0, 250) || url.hostname
  } catch {
    return url.hostname
  }
}

function downloads(url?: URL) {
  const files = new Map<string, LinkChoice>()
  const collect = (attrs: Record<string, string>, label = '', base = url) => {
    if (!base || files.size >= 32) return
    const href = attrs.href || attrs.src || attrs.data || attrs.content
    if (!href || href.startsWith('#')) return
    let link = URL.parse(href, base)
    if (!link || !publicLink(link)) return
    const file = link.searchParams.get('file')
    if (file && /\/viewer\.html$/i.test(link.pathname)) link = URL.parse(file, link) ?? link
    if (!publicLink(link)) return
    const name = clean(label || attrs.title || attrs['aria-label'] || attrs.download || '')
    if (!/\.pdf(?:$|[?#&])/i.test(link.href) && !/^application\/pdf\b/i.test(attrs.type || '') &&
      !/\bpdf\b/i.test(`${name} ${attrs.download ?? ''}`) && attrs.name !== 'citation_pdf_url' &&
      !/^(?:télécharger|download)\b(?!.*(?:app(?:lication)?|word|docx|pptx|zip|mp3|mp4)\b)/i.test(name)) return
    const key = link.href.split('#')[0]
    if (key === url?.href.split('#')[0] || files.has(key)) return
    files.set(key, { url: link.href, title: name.slice(0, 250) || fileTitle(link) })
  }
  return { collect, choices: () => [...files.values()] }
}

export function extractPage(html: string, url?: URL) {
  let text = '', title = '', heading = '', capture = '', depth = 0, main = '', inside = 0, og = ''
  let base = url
  let anchor: { attrs: Record<string, string>; text: string } | undefined
  const { collect, choices } = downloads(url)
  const parser = new Parser({
    onopentag(tag, attrs) {
      if (tag === 'base' && attrs.href && url && base === url) base = URL.parse(attrs.href, url) ?? base
      if (tag === 'meta' && attrs.property === 'og:title') og = attrs.content || ''
      if (tag === 'meta' && attrs.name === 'citation_pdf_url') collect(attrs, '', base)
      if (tag === 'link' && attrs.rel === 'alternate') collect(attrs, '', base)
      if (depth || skip.has(tag) || 'hidden' in attrs || attrs['aria-hidden'] === 'true') { depth++; return }
      if (tag === 'a' && attrs.href) anchor = { attrs, text: '' }
      if (['iframe', 'object', 'embed'].includes(tag)) collect(attrs, '', base)
      if (tag === 'main' || tag === 'article') inside++
      if (tag === 'title' || (tag === 'h1' && !heading)) capture = tag
      if (tag === 'audio' || tag === 'video' || tag === 'img') append(`\n${tag} : ${(attrs.title || attrs.alt || '').slice(0, 200)}\n`)
      if (/^(?:h[1-6]|li|p|div|br|section|tr)$/.test(tag)) append('\n')
    },
    ontext(value) {
      if (depth) return
      if (anchor) anchor.text += value
      if (capture === 'title') title += value
      if (capture === 'h1') heading += value
      if (capture !== 'title') append(value)
    },
    onclosetag(tag) {
      if (depth) { depth--; return }
      if (tag === 'a' && anchor) {
        collect(anchor.attrs, anchor.text, base)
        anchor = undefined
      }
      if (capture === tag) capture = ''
      if (tag === 'main' || tag === 'article') inside--
    }
  })
  function append(value: string) {
    text += value
    if (inside) main += value
  }
  parser.end(html)
  const start = heading ? text.indexOf(heading) : -1
  const body = main.trim().length > 80 ? main : start > 0 ? text.slice(start) : text
  const lines = body.split('\n').map(clean).filter(s => s.length > 1 && !/^(?:img :|Page suivante|Afficher la correction|Présenter la ressource)$/.test(s))
  return { title: clean(heading || og || title).slice(0, 250), text: [...new Set(lines)].join('\n').slice(0, 50000), choices: choices() }
}

function pdfText(bytes: Buffer, signal: AbortSignal, page?: number) {
  return new Promise<string>((resolve, reject) => {
    const range = page ? ['-f', String(page), '-l', String(page)] : ['-l', '100']
    const child = execFile('pdftotext', ['-q', ...range, '-enc', 'UTF-8', '-', '-'], {
      signal, timeout: 8000, maxBuffer: 1024 * 1024, env: { PATH: process.env.PATH }
    }, (error, stdout) => {
      if (error) return reject(new StudioError(422, 'PDF non lisible. Essayez la lecture dans l’atelier.', 'search_unavailable'))
      resolve(stdout.trim().slice(0, 50000))
    })
    child.stdin?.on('error', reject)
    child.stdin?.end(bytes)
  })
}

export type ReadOptions = { pageOnly?: boolean; receivePdf?: (pdf: Buffer) => void; browser?: Browser }

async function resolveLink(url: URL, download: Reader, signal: AbortSignal, options: ReadOptions): Promise<PublicPage> {
  const pdf = async (bytes: Buffer, title: string, url: string): Promise<PublicPage> => {
    if (options.receivePdf) {
      options.receivePdf(bytes)
      return { format: 'pdf', title, url, text: '' }
    }
    const text = await pdfText(bytes, signal, pdfPage(url))
    return { format: 'pdf', title, url, text, warning: text ? undefined : 'PDF sans texte sélectionnable. L’atelier permet la reconnaissance des scans.' }
  }
  const visited = new Set<string>()
  let fallback: PublicPage | undefined
  let rendered = false
  let target = url
  for (let step = 0; step < 4; step++) {
    const key = target.href.split('#')[0]
    if (visited.has(key)) break
    visited.add(key)
    try {
      const resource = await download(target)
      if (resource.pdf) return await pdf(resource.pdf, fallback?.title || fileTitle(target), target.href)
      const { title, text, choices } = extractPage(resource.html, resource.url)
      const page: PublicPage = { format: 'html', title, text: text.length >= 35 ? text : '', url: target.href }
      if (options.pageOnly) {
        if (!resource.html) throw new Error()
        return page
      }
      const book = await readTextbook(resource.url, resource.html, title, download, signal).catch(error => {
        if (!(error instanceof UnrecognizedTextbook)) throw error
        page.warning = 'Structure du manuel non reconnue : lecture simplifiée de la page. Vérifiez les supports repérés.'
      })
      if (book) return book
      if (!rendered && !choices.length && options.browser?.baseUrl && /<script\b/i.test(resource.html) &&
        (text.length < 250 || /(?:télécharger|download|\bpdf\b|enable javascript)/i.test(resource.html))) {
        rendered = true
        const result = await renderPage(options.browser, resource.url, signal)
        if (result) {
          const files = downloads(result.url)
          for (const link of result.choices) files.collect({ href: link.url }, link.title)
          choices.push(...files.choices())
          if (result.text.length > page.text.length) page.text = result.text
        }
      }
      if (choices.length > 1) return { ...page, choices }
      if (!choices.length && (page.text || title) && !step) return page
      if (!choices.length) break
      fallback ??= page
      target = new URL(choices[0].url)
    } catch (error) {
      signal.throwIfAborted()
      if (!fallback) throw error
      if (error instanceof StudioError && error.reason === 'length_limit') fallback.warning = error.message
      break
    }
  }
  if (!fallback) throw new Error()
  fallback.warning ??= 'Le PDF indiqué n’a pas pu être lu. Seule la page de présentation est disponible.'
  return fallback
}

let active = 0
export async function readPage(address: string, signal?: AbortSignal, options: ReadOptions = {}) {
  if (active >= 5) throw new StudioError(429, 'Trop de lectures en cours. Réessayez dans un instant.', 'rate_limit')
  active++
  try {
    const timeout = AbortSignal.timeout(24000)
    const combined = signal ? AbortSignal.any([signal, timeout]) : timeout
    return await resolveLink(new URL(address), reader(combined), combined, options)
  } catch (e) {
    signal?.throwIfAborted()
    if (e instanceof StudioError) throw e
    throw new StudioError(422, unavailable, 'search_unavailable')
  } finally {
    active--
  }
}
