import { readFile, readFileBytes } from '../api'
import { maxFileMB } from './api'
import type { Worker } from 'tesseract.js'

export const extensions = ['.pdf', '.docx', '.txt', '.md', '.markdown', '.jpg', '.jpeg', '.png', '.webp']
const image = /\.(jpe?g|png|webp)$/i
export const canImport = (name: string) => extensions.some(ext => name.toLowerCase().endsWith(ext))
const maxTextLength = 250000
const tooLong = 'Ce document est trop long à importer. Copiez et collez seulement le passage à étudier.'

class ImportError extends Error {}

type Progress = (status: string) => void
const maxSide = 1800

function recognition(signal: AbortSignal, progress: Progress) {
  let worker: Worker | undefined
  const close = () => {
    void worker?.terminate()
    worker = undefined
  }
  const read = async (canvas: HTMLCanvasElement, label: string) => {
    signal.throwIfAborted()
    progress(`Reconnaissance du texte sur cet appareil · ${label}`)
    if (!worker) {
      const { createWorker } = await import('tesseract.js')
      const base = `${location.origin}/assets/ocr`
      worker = await createWorker('eng+fra', 1, {
        workerPath: `${base}/worker.min.js`, workerBlobURL: false, corePath: base, langPath: base,
        errorHandler: () => close()
      })
      signal.throwIfAborted()
    }
    const current = worker
    return new Promise<string>((resolve, reject) => {
      const stop = () => reject(signal.reason)
      signal.addEventListener('abort', stop, { once: true })
      current.recognize(canvas).then(result => resolve(result.data.text.trim()), reject)
        .finally(() => signal.removeEventListener('abort', stop))
    })
  }
  return { read, close }
}

async function photoText(file: File, read: ReturnType<typeof recognition>['read']) {
  const bitmap = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    const scale = Math.min(2, maxSide / Math.max(bitmap.width, bitmap.height))
    canvas.width = Math.ceil(bitmap.width * scale)
    canvas.height = Math.ceil(bitmap.height * scale)
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    return await read(canvas, 'Image')
  } finally {
    bitmap.close()
  }
}

async function pdfText(data: Uint8Array, signal: AbortSignal, ocr: ReturnType<typeof recognition>, progress: Progress, target?: number) {
  const { pdfjs } = await import('../pdf-worker')
  signal.throwIfAborted()
  const task = pdfjs.getDocument({ data, isEvalSupported: false, useWorkerFetch: false })
  try {
    const pdf = await task.promise
    if (target && target > pdf.numPages) throw new ImportError('Cette page n’existe pas dans le PDF. Vérifiez le numéro ou retirez-le du lien.')
    if (!target && pdf.numPages > 100) throw new ImportError(tooLong)
    const pages: string[] = []
    let total = 0
    let scanned = false
    for (let i = target ?? 1; i <= (target ?? pdf.numPages); i++) {
      signal.throwIfAborted()
      const label = `Page ${i} sur ${pdf.numPages}`
      progress(label)
      const page = await pdf.getPage(i)
      const { items } = await page.getTextContent()
      let text = ''
      for (const item of items) {
        if ('str' in item) text += item.str + (item.hasEOL ? '\n' : '')
      }
      if (!text.trim() || /^\s*\d{1,4}\s*$/.test(text)) {
        const size = page.getViewport({ scale: 1 })
        const viewport = page.getViewport({ scale: maxSide / Math.max(size.width, size.height) })
        const canvas = document.createElement('canvas')
        canvas.width = Math.ceil(viewport.width)
        canvas.height = Math.ceil(viewport.height)
        await page.render({ canvas, viewport }).promise
        text = await ocr.read(canvas, label)
        canvas.width = canvas.height = 0
        scanned = true
      }
      page.cleanup()
      pages.push(text.trim())
      total += text.length
      if (total > maxTextLength) throw new ImportError(tooLong)
    }
    return { pages, scanned }
  } finally {
    await task.destroy()
  }
}

const jpeg = (canvas: HTMLCanvasElement) => ({ data: canvas.toDataURL('image/jpeg', 0.72).split(',')[1], mimeType: 'image/jpeg' as const })

/** One JPEG per page (PDF up to `limit` pages, or a photo) for the vision inventory. */
export async function pageImages(file: File, signal: AbortSignal, progress: Progress, limit = 24) {
  const side = 1400
  if (image.test(file.name)) {
    const bitmap = await createImageBitmap(file)
    try {
      const canvas = document.createElement('canvas')
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height))
      canvas.width = Math.ceil(bitmap.width * scale)
      canvas.height = Math.ceil(bitmap.height * scale)
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = 'white'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      return [jpeg(canvas)]
    } finally {
      bitmap.close()
    }
  }
  if (!/\.pdf$/i.test(file.name)) return
  const { pdfjs } = await import('../pdf-worker')
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, useWorkerFetch: false })
  try {
    const pdf = await task.promise
    if (pdf.numPages > limit) return
    const images = []
    for (let i = 1; i <= pdf.numPages; i++) {
      signal.throwIfAborted()
      progress(`Préparation des images · page ${i} sur ${pdf.numPages}`)
      const page = await pdf.getPage(i)
      const size = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: side / Math.max(size.width, size.height) })
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      await page.render({ canvas, viewport }).promise
      images.push(jpeg(canvas))
      canvas.width = canvas.height = 0
      page.cleanup()
    }
    return images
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
  const data = /\.(docx|pdf)$/i.test(path) || image.test(path) ? await readFileBytes(workspace, path) : await readFile(workspace, path)
  if (data === null) throw new Error()
  return new File([typeof data === 'string' ? data : new Uint8Array(data)], path.split('/').pop()!)
}

export async function importDocument(input: File[] | string, workspace: string, signal: AbortSignal, progress: Progress, page?: number) {
  const ocr = recognition(signal, progress)
  try {
    if (Array.isArray(input) && input.length !== 1) throw new ImportError('Choisissez un seul fichier à la fois.')
    const file = typeof input === 'string' ? await workspaceFile(workspace, input) : input[0]
    if (!canImport(file.name)) throw new ImportError('Format non pris en charge. Choisissez un PDF, une image, un DOCX, un TXT ou un Markdown, ou collez un extrait.')
    if (file.size > maxFileMB * 1024 * 1024) throw new ImportError(`Ce fichier dépasse ${maxFileMB} Mo. Collez plutôt un extrait.`)
    const data = new Uint8Array(await file.arrayBuffer())
    const photo = image.test(file.name)
    const pdf = /\.pdf$/i.test(file.name) ? await pdfText(data, signal, ocr, progress, page) : undefined
    const text = pdf ? pdf.pages.join('\n\n') : photo ? await photoText(file, ocr.read)
      : /\.docx$/i.test(file.name) ? await wordText(data)
      : new TextDecoder('utf-8', { fatal: true }).decode(data)
    if (text.includes('\0')) throw new Error()
    if (text.length > maxTextLength) throw new ImportError(tooLong)
    const excerpt = text.replace(/\r\n?/g, '\n').trim()
    if (!excerpt) throw new ImportError('Aucun texte reconnu. Décrivez le support ou collez un extrait ci-dessous.')
    return { title: file.name.replace(/\.[^.]+$/, '').trim().slice(0, 250), excerpt, pages: pdf?.pages ?? [excerpt], scanned: photo || pdf?.scanned, file }
  } catch (e) {
    if (e instanceof ImportError) throw e
    throw new Error('Lecture impossible. Vérifiez le fichier ou collez un extrait ci-dessous.')
  } finally {
    ocr.close()
  }
}
