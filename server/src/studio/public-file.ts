import { lookup } from 'node:dns/promises'
import { get } from 'node:https'
import type { IncomingMessage } from 'node:http'
import { isIP } from 'node:net'
import ipaddr from 'ipaddr.js'
import { maxFileMB } from './curriculum.js'
import { StudioError } from './store.js'

const denied = 'Utilisez un lien public en HTTPS sans identifiants.'
const oversized = `Ce PDF dépasse ${maxFileMB} Mo. Choisissez plutôt un chapitre ou un extrait.`
const maxHtml = 2 * 1024 * 1024
const maxPdf = maxFileMB * 1024 * 1024

export function publicLink(url: URL) {
  const host = url.hostname
  return url.protocol === 'https:' && !url.port && !url.username && !url.password && !isIP(host) &&
    host.length <= 253 && /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(host) && url.href.length <= 2048
}

export async function publicAddress(url: URL, signal: AbortSignal) {
  if (!publicLink(url)) throw new StudioError(400, denied, 'invalid_input')
  const { address } = await lookup(url.hostname, { family: 4 })
  if (ipaddr.parse(address).range() !== 'unicast') throw new StudioError(400, denied, 'invalid_input')
  signal.throwIfAborted()
  return address
}

async function request(url: URL, signal: AbortSignal) {
  const host = url.hostname
  const address = await publicAddress(url, signal)
  return new Promise<IncomingMessage>((resolve, reject) => {
    get({
      hostname: address, servername: host, path: url.pathname + url.search, agent: false, signal,
      headers: { Host: host, Accept: 'text/html, application/pdf, application/octet-stream', 'Accept-Encoding': 'identity' }
    }, resolve).on('error', reject)
  })
}

type Resource = { url: URL; html: string; pdf?: undefined } | { url: URL; pdf: Buffer; html?: undefined }

export function reader(signal: AbortSignal) {
  let budget = 18 * 1024 * 1024
  let requests = 22
  const download = async (url: URL, redirects = 0): Promise<Resource> => {
    signal.throwIfAborted()
    if (--requests < 0 || budget <= 0) throw new Error()
    const response = await request(url, signal)
    try {
      const { statusCode, headers } = response
      if (statusCode && [301, 302, 303, 307, 308].includes(statusCode) && redirects < 3 && headers.location) {
        return download(new URL(headers.location, url), redirects + 1)
      }
      if (statusCode === 403 && /^(www\.)?calameo\.com$/.test(url.hostname)) return { url, html: '' }
      if (statusCode !== 200) throw new Error()
      const type = headers['content-type']?.split(';')[0].trim().toLowerCase()
      const html = type === 'text/html' || type === 'application/xhtml+xml'
      if (!html && type !== 'application/pdf' && type !== 'application/octet-stream' && type !== 'application/x-pdf') {
        throw new StudioError(422, 'Ce lien ne renvoie ni une page web ni un PDF.', 'search_unavailable')
      }
      const limit = html ? maxHtml : maxPdf
      const check = (size: number) => {
        if (size > limit) throw new StudioError(422, html ? 'Cette page est trop volumineuse.' : oversized, 'length_limit')
      }
      check(Number(headers['content-length']))
      let size = 0
      const chunks: Buffer[] = []
      for await (const chunk of response) {
        signal.throwIfAborted()
        budget -= chunk.length
        if (budget < 0) throw new Error()
        size += chunk.length
        check(size)
        chunks.push(chunk)
      }
      const bytes = Buffer.concat(chunks, size)
      if (html) return { url, html: bytes.toString('utf8') }
      if (!bytes.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
        throw new StudioError(422, 'Le téléchargement ne contient pas de PDF lisible.', 'search_unavailable')
      }
      return { url, pdf: bytes }
    } finally {
      response.destroy()
    }
  }
  return download
}

export type Reader = ReturnType<typeof reader>
