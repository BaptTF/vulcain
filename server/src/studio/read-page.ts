import { lookup } from 'node:dns/promises'
import { get } from 'node:https'
import type { IncomingMessage } from 'node:http'
import { isIP } from 'node:net'
import { Parser } from 'htmlparser2'
import ipaddr from 'ipaddr.js'
import { StudioError } from './store.js'

const unavailable = 'Page non lisible sans connexion ou lecteur interactif. Importez le PDF ou une capture, ou décrivez les supports.'
const denied = 'Utilisez une page publique en HTTPS sans identifiants.'
const maxBytes = 2 * 1024 * 1024
const skip = new Set(['script', 'style', 'svg', 'noscript', 'nav', 'footer', 'form', 'button', 'template'])

export function extractPage(html: string) {
  let text = '', title = '', heading = '', capture = '', depth = 0, main = '', inside = 0
  const parser = new Parser({
    onopentag(tag, attrs) {
      if (depth || skip.has(tag) || 'hidden' in attrs || attrs['aria-hidden'] === 'true') { depth++; return }
      if (tag === 'main' || tag === 'article') inside++
      if (tag === 'title' || (tag === 'h1' && !heading)) capture = tag
      if (tag === 'audio' || tag === 'video' || tag === 'img') append(`\n${tag} : ${(attrs.title || attrs.alt || '').slice(0, 200)}\n`)
      if (/^(?:h[1-6]|li|p|div|br|section|tr)$/.test(tag)) append('\n')
    },
    ontext(value) {
      if (depth) return
      if (capture === 'title') title += value
      if (capture === 'h1') heading += value
      if (capture !== 'title') append(value)
    },
    onclosetag(tag) {
      if (depth) { depth--; return }
      if (capture === tag) capture = ''
      if (tag === 'main' || tag === 'article') inside--
    }
  })
  function append(value: string) {
    text += value
    if (inside) main += value
  }
  parser.end(html)
  const clean = (s: string) => s.trim().replace(/\s+/g, ' ')
  const start = heading ? text.indexOf(heading) : -1
  const body = main.trim().length > 80 ? main : start > 0 ? text.slice(start) : text
  const lines = body.split('\n').map(clean).filter(s => s.length > 1 && !/^(?:img :|Page suivante|Afficher la correction|Présenter la ressource)$/.test(s))
  return { title: clean(heading || title).slice(0, 250), text: [...new Set(lines)].join('\n').slice(0, 50000) }
}

async function download(url: URL, signal: AbortSignal, redirects = 0): Promise<string> {
  const host = url.hostname
  if (url.protocol !== 'https:' || url.port || url.username || url.password || !host.includes('.') || isIP(host) ||
    !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host) || url.href.length > 2048) throw new StudioError(400, denied, 'invalid_input')
  const { address } = await lookup(host, { family: 4 })
  if (ipaddr.parse(address).range() !== 'unicast') throw new StudioError(400, denied, 'invalid_input')
  signal.throwIfAborted()
  const response = await new Promise<IncomingMessage>((resolve, reject) => {
    get({
      hostname: address, servername: host, path: url.pathname + url.search, agent: false, signal,
      headers: { Host: host, Accept: 'text/html', 'Accept-Encoding': 'identity' }
    }, resolve).on('error', reject)
  })
  const { statusCode, headers } = response
  if ([301, 302, 303, 307, 308].includes(statusCode ?? 0) && redirects < 3 && headers.location) {
    response.destroy()
    return download(new URL(headers.location, url), signal, redirects + 1)
  }
  if (statusCode !== 200 || !/^text\/html\b/i.test(headers['content-type'] ?? '') || Number(headers['content-length']) > maxBytes) {
    response.destroy()
    throw new Error()
  }
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of response) {
    size += chunk.length
    if (size > maxBytes) throw new Error()
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

let active = 0
export async function readPage(address: string, signal?: AbortSignal) {
  if (active >= 5) throw new StudioError(429, 'Trop de lectures en cours. Réessayez dans un instant.', 'rate_limit')
  active++
  try {
    const timeout = AbortSignal.timeout(10000)
    const page = extractPage(await download(new URL(address), signal ? AbortSignal.any([timeout, signal]) : timeout))
    if (page.text.length < 35 && !page.title) throw new Error()
    if (page.text.length < 35) return { title: page.title, text: '' }
    return page
  } catch (e) {
    if (e instanceof StudioError) throw e
    throw new StudioError(422, unavailable, 'search_unavailable')
  } finally {
    active--
  }
}
