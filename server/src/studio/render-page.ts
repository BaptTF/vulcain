import { randomUUID } from 'node:crypto'
import { camofoxRequest, type CamofoxConfig } from '../../../pi-ext/dist/providers.js'
import type { LinkChoice } from './contract.js'
import { publicAddress } from './public-file.js'

export type Browser = CamofoxConfig

async function json(res: Response) {
  if (!res.ok || !res.body) throw new Error()
  const reader = res.body.getReader()
  const parts: Uint8Array[] = []
  let size = 0
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > 1024 * 1024) throw new Error()
      parts.push(value)
    }
    return JSON.parse(Buffer.concat(parts, size).toString('utf8'))
  } finally {
    await reader.cancel()
  }
}

export async function renderPage(config: Browser, url: URL, signal: AbortSignal) {
  const userId = `studio-${randomUUID()}`
  const timed = AbortSignal.any([signal, AbortSignal.timeout(12000)])
  const call = (method: string, path: string, body?: unknown) =>
    camofoxRequest(config, method, path, body, timed).then(json)
  await publicAddress(url, timed)
  try {
    const { tabId } = await call('POST', '/tabs', { userId, sessionKey: userId })
    if (typeof tabId !== 'string' || !/^[\w-]{1,100}$/.test(tabId)) return
    const path = `/tabs/${tabId}`
    const nav = await call('POST', `${path}/navigate`, { userId, url: url.href })
    if (nav.navigationOk === false || nav.httpStatus >= 400) return
    const snapshot = await call('GET', `${path}/snapshot?userId=${userId}&includeScreenshot=false`)
    const current = new URL(snapshot.url || nav.url || url.href)
    await publicAddress(current, timed)
    const { links } = await call('GET', `${path}/links?userId=${userId}&limit=150`)
    const choices: LinkChoice[] = []
    for (const item of Array.isArray(links) ? links.slice(0, 150) : []) {
      if (typeof item?.url !== 'string') continue
      choices.push({ url: item.url, title: typeof item.text === 'string' ? item.text.slice(0, 250) : '' })
    }
    const lines = String(snapshot.snapshot ?? '').split('\n').flatMap(line => {
      const match = line.trim().match(/^- (?:text|paragraph|heading|strong|listitem)(?:[: ])+\s*"?(.+?)"?(?: \[.*)?$/)
      return match ? [match[1]] : []
    })
    return { url: current, text: [...new Set(lines)].join('\n').slice(0, 50000), choices }
  } catch {
    signal.throwIfAborted()
  } finally {
    await camofoxRequest(config, 'DELETE', `/sessions/${userId}`, undefined, AbortSignal.timeout(2500))
      .then(res => res.body?.cancel()).catch(() => {})
  }
}
