import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import dns from 'node:dns/promises'
import https from 'node:https'
import { syncBuiltinESMExports } from 'node:module'
import { Readable } from 'node:stream'
import { mock } from 'node:test'
import { readPage } from '../server/dist/studio/read-page.js'

const pdf = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R 6 0 R] /Count 2 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 400 300] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj
4 0 obj << /Length 53 >> stream
BT /F1 16 Tf 40 180 Td (A walk through London) Tj ET
endstream
endobj
5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj
6 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 400 300] /Contents 7 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj
7 0 obj << /Length 51 >> stream
BT /F1 16 Tf 40 180 Td (A trip to Cambridge) Tj ET
endstream
endobj
trailer << /Root 1 0 R /Size 6 >>
%%EOF`

const page = (id, title, number, premium = false) => ({
  id, type: 'Page', title, element: { page: number, nbPages: 1, slug: `page/${id}`, premium, valid: true }
})
const chapter = {
  type: 'Chapter', title: 'School news', element: { numShow: 'Unit 6', isVisible: true },
  elements: [page(71, null, 44), page(72, 'News at six', 45), page(73, 'Extra', 46, true)]
}
const book = { title: 'New Garden Tle', renderer: 'https://www.calameo.com/read/0123456789abc', summary: { elements: [{ type: 'Part', elements: [chapter] }] } }
const summary = `<script id="id-initial-state">window.__PRELOADED_STATE__ = ${JSON.stringify({ entities: { books: { 8: book } } })};</script>`
const html = text => ({ body: `<title>London</title><main>${text}</main>` })
const files = {
  '/lesson': html('<p>Download the main document for our lesson today.</p><a href="files/handout.pdf">Pupil handout</a>'),
  '/files/handout.pdf': { status: 302, location: 'https://cdn.example.org/data' },
  '/data': { type: 'application/octet-stream', body: pdf },
  '/viewer': html('<iframe src="https://cdn.example.org/book.pdf#page=2"></iframe>'),
  '/book.pdf': { type: 'application/pdf', body: pdf },
  '/choice': html('<a href="one.pdf">Lesson</a><a href="one.pdf#page=4">Duplicate</a><a href="/print">Download PDF</a><a href="http://example.org/unsafe.pdf">No</a><a href="/photo.jpg">Photo</a>'),
  '/interactive': html('<div id="root"></div><script src="lesson.js"></script>'),
  '/materials': html('<a href="/viewer">Download worksheet</a>'),
  '/big-stream': { type: 'application/pdf', body: Buffer.alloc(10 * 1024 * 1024 + 1) },
  '/js-private': { status: 302, location: 'https://private.example.org/interactive' },
  '/wrong': { type: 'application/zip', body: pdf },
  '/not.pdf': { type: 'application/pdf', body: '<html>Not a PDF</html>' },
  '/oversize': { type: 'application/pdf', body: pdf, size: 25 * 1024 * 1024 },
  '/unsafe': { status: 302, location: 'https://private.example.org/book.pdf' },
  '/loop': { status: 302, location: '/loop' },
  '/badlink': html('<p>There is enough text here to keep reading the lesson.</p><a href="https://private.example.org/one.pdf">Handout</a>'),
  '/read/0123456789abc': html('New Garden Tle<meta property="og:title" content="New Garden Tle"><meta name="author" content="Lelivrescolaire.fr Éditions">'),
  '/books/0123456789abc': { status: 403 },
  '/read/0123456789def': { status: 403 },
  '/': html('<a href="/collection-new-garden">Collection New Garden</a>'),
  '/collection-new-garden': html('<a href="https://www.calameo.com/read/0123456789abc?mode=normal">Feuilleter</a><a href="/page/72">Exemple Tle</a>'),
  '/page/71': html(`${summary}<div data-content-md-doc-id="71"><h1>School news</h1>How do we know what is true? Investigate three items.</div>`),
  '/page/72': html(`${summary}<div data-content-md-doc-id="72"><h1>News at six</h1>
    <div data-content-md-doc-id="v1"><h3>1First video</h3><div data-content-md-tag="video"></div></div>
    <div data-content-md-doc-id="v2"><h3>2Second video</h3><div data-content-md-tag="video"></div></div>
    <div data-content-md-doc-id="t3"><h3>3Our article</h3><div data-content-md-tag="text">A report from our school.</div></div></div>`)
}

async function browserChecks(url) {
  const sessions = new Set()
  const closed = new Set()
  const browser = { baseUrl: 'https://renderer.example.org' }
  let fail = false
  const fetch = mock.method(globalThis, 'fetch', async (input, init) => {
    const target = new URL(input)
    assert.equal(target.origin, browser.baseUrl)
    const args = init.body ? JSON.parse(init.body) : {}
    if (target.pathname === '/tabs') {
      assert.ok(!sessions.has(args.userId))
      sessions.add(args.userId)
      return Response.json({ tabId: 'test-tab' })
    }
    if (target.pathname.startsWith('/sessions/')) {
      assert.equal(init.method, 'DELETE')
      closed.add(target.pathname.split('/').pop())
      return Response.json({ ok: true })
    }
    assert.ok(sessions.has(args.userId ?? target.searchParams.get('userId')))
    if (target.pathname.endsWith('/navigate')) {
      assert.equal(args.url, `${url}/interactive`)
      if (fail) throw new Error('Browser unavailable')
      return Response.json({ ok: true })
    }
    if (target.pathname.endsWith('/links')) return Response.json({ links: [
      { text: 'Public handout', url: `${url}/book.pdf` },
      { text: 'Private', url: 'https://127.0.0.1/private.pdf' }
    ] })
    if (target.pathname.endsWith('/snapshot')) return Response.json({ url: `${url}/interactive`, snapshot: '- heading "My class"\n- text: Our worksheet' })
    throw new Error('Unexpected browser operation')
  })
  try {
    const result = await readPage(`${url}/interactive`, undefined, { browser })
    assert.match(result.text, /A walk through London/)
    assert.equal(result.url, `${url}/book.pdf`)
    assert.equal(result.format, 'pdf')
    fail = true
    assert.equal((await readPage(`${url}/interactive`, undefined, { browser })).title, 'London')
    await assert.rejects(readPage(`${url}/js-private`, undefined, { browser }), { statusCode: 400 })
    assert.equal(sessions.size, 2)
    assert.deepEqual(closed, sessions)
  } finally {
    fetch.mock.restore()
  }
}

export async function withPublicFiles(run) {
  const paths = []
  const lookup = mock.method(dns, 'lookup', async host => ({ address: host === 'private.example.org' ? '10.0.0.1' : '93.184.216.34', family: 4 }))
  const get = mock.method(https, 'get', (options, cb) => {
    assert.equal(options.hostname, '93.184.216.34')
    assert.equal(options.servername, options.headers.Host)
    assert.equal(options.headers.Cookie, undefined)
    paths.push(options.path)
    const { status = 200, location, body = '', type = 'text/html', size } = files[options.path] ?? { status: 404 }
    const stream = Readable.from([Buffer.from(body)])
    stream.statusCode = status
    stream.headers = { 'content-type': type, location, 'content-length': size }
    queueMicrotask(() => cb(stream))
    return stream
  })
  syncBuiltinESMExports()
  try {
    return await run(paths)
  } finally {
    get.mock.restore()
    lookup.mock.restore()
    syncBuiltinESMExports()
  }
}

export async function checkLinks(api, web, read, root) {
  const url = 'https://example.org'
  await withPublicFiles(async paths => {
    const doc = await read(`${url}/lesson`)
    assert.equal(doc.format, 'pdf')
    assert.match(doc.text, /A walk through London/)
    assert.match(doc.text, /A trip to Cambridge/)
    assert.deepEqual(paths, ['/lesson', '/files/handout.pdf', '/data'])
    assert.equal(doc.pdf, undefined)
    const file = await web.inject({ method: 'POST', url: '/api/studio/read_page', headers: { accept: 'application/pdf, application/json' }, payload: { url: `${url}/viewer` } })
    assert.equal(file.headers['content-type'], 'application/pdf')
    assert.match(file.headers['content-disposition'], /^attachment/)
    assert.equal(file.headers['cache-control'], 'no-store')
    assert.equal(file.rawPayload.toString(), pdf)
    assert.equal(decodeURIComponent(file.headers['x-vulcain-source']), 'https://cdn.example.org/book.pdf#page=2')
    const choices = await read(`${url}/choice`)
    assert.deepEqual(choices.choices.map(c => c.url), [`${url}/one.pdf`, `${url}/print`])
    for (const path of ['not.pdf', 'oversize', 'big-stream', 'wrong', 'loop']) {
      assert.equal((await api('read_page', { url: `${url}/${path}` })).statusCode, 422)
    }
    assert.equal((await api('read_page', { url: `${url}/unsafe` })).statusCode, 400)
    const fallback = await read(`${url}/badlink`)
    assert.match(fallback.text, /enough text/)
    assert.ok(fallback.warning)
    assert.equal(paths.filter(p => p === '/book.pdf').length, 1)
    const focused = await read(`${url}/materials`)
    assert.match(focused.text, /A trip to Cambridge/)
    assert.doesNotMatch(focused.text, /London/)
    assert.equal((await api('read_page', { url: `${url}/book.pdf#page=99` })).statusCode, 422)
    for (const host of ['127.0.0.1', 'example.org:8080', 'user@example.org', 'bad..example.org', '-invalid.example.org']) {
      assert.equal((await api('read_page', { url: `https://${host}/lesson` })).statusCode, 400)
    }
    await browserChecks(url)
    const menu = await read('https://www.calameo.com/read/0123456789abc')
    assert.equal(menu.choices[0].url, 'https://www.lelivrescolaire.fr/page/71')
    const blocked = await read('https://www.calameo.com/books/0123456789abc')
    assert.deepEqual(blocked.choices, menu.choices)
    assert.equal((await api('read_page', { url: 'https://www.calameo.com/read/0123456789def' })).statusCode, 422)
    const unit = await read(menu.choices[0].url)
    assert.deepEqual(unit.markers.map(m => [m.kind, m.locator]), [['Document', 'p. 44'], ['Vidéo', 'p. 45'], ['Vidéo', 'p. 45'], ['Texte', 'p. 45']])
    assert.equal(unit.markers[3].title, 'Our article')
    assert.ok(unit.markers.slice(1).every(m => m.url.endsWith('/72')))
    assert.ok(!paths.includes('/page/73'))
    const save = { workspace: 'Notes', url: `${url}/lesson`, confirmed: true }
    for (const patch of [{ workspace: '__config__' }, { workspace: '../Autre' }, { path: '../other.pdf' }, { confirmed: false }, { url: 'file:///tmp/one.pdf' }]) {
      assert.ok((await api('save_pdf', { ...save, ...patch })).statusCode >= 400)
    }
    const first = (await api('save_pdf', save)).json()
    assert.match(first.path, /^London - [\da-f-]+\.pdf$/)
    assert.equal(first.url, `${url}/files/handout.pdf`)
    assert.equal(fs.readFileSync(path.join(root, first.path), 'utf8'), pdf)
    const another = (await api('save_pdf', save)).json()
    assert.notEqual(another.path, first.path)
    assert.equal((await api('save_pdf', { ...save, url: `${url}/choice` })).statusCode, 422)
    console.log('PASS public links: PDF discovery, selection, redirects, isolated browser delivery and public textbook units')
  })
}
