import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import Fastify from 'fastify'
import { strFromU8, unzipSync } from 'fflate'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { registerStudio } from '../server/dist/studio/http.js'
import { openDatabase } from '../server/dist/db/connection.js'
import { registerRequestLogs } from '../server/dist/http-logging.js'
import { createLog, requestId } from '../server/dist/logging.js'
import { curriculum, defaultProfile, programmeKey } from '../server/dist/studio/curriculum.js'
import { detectProfile, guidedPlan, guidedDetails, shortTitle } from '../server/dist/studio/guided.js'
import { ideasFor } from '../server/dist/studio/topics.js'
import { topicSupports } from '../server/dist/studio/supports.js'
import { extractPage } from '../server/dist/studio/read-page.js'
import { lessonSection } from '../server/dist/studio/assistant.js'
import { checkLinks } from './links.mjs'

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'vulcain-studio-test-'))
const token = randomUUID()
process.env.VULCAIN_HOME = home
process.env.PI_CODING_AGENT_DIR = path.join(home, 'pi')
process.env.VULCAIN_CHAT_BACKEND = 'fake'
fs.mkdirSync(path.join(home, 'config'))
const workspaces = ['Notes', 'Autre'].map(name => ({ name, path: path.join(home, name) }))
for (const ws of workspaces) fs.mkdirSync(ws.path)
fs.writeFileSync(path.join(home, 'config/config.json'), JSON.stringify({ workspaces, tools: {} }))
const workspace = 'Notes'
const web = Fastify({ logger: false, genReqId: requestId })
const events = []
registerRequestLogs(web, createLog({ write: line => events.push(JSON.parse(line)) }, 'debug'))
const provider = Fastify({ logger: false })
const stdio = new Client({ name: 'studio-stdio-test', version: '1.0.0' })
const http = new Client({ name: 'studio-http-test', version: '1.0.0' })
const call = async (client, name, args) => {
  const result = await client.callTool({ name, arguments: args })
  assert.ok(!result.isError, result.content[0].text)
  assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent)
  return result.structuredContent
}
const api = (name, payload) => web.inject({ method: 'POST', url: `/api/studio/${name}`, payload })
const ref = ({ id, revision }) => ({ workspace, id, revision })

try {
  delete process.env.VULCAIN_MCP_TOKEN
  const db = await openDatabase()
  if (db) web.addHook('onClose', () => db.$client.end())
  registerStudio(web, db)
  const base = await web.listen({ host: '127.0.0.1', port: 0 })
  assert.equal((await web.inject({ method: 'POST', url: '/mcp', payload: {} })).statusCode, 404)
  process.env.VULCAIN_MCP_TOKEN = token
  const headers = { authorization: `Bearer ${token}` }
  assert.equal((await web.inject({ method: 'POST', url: '/mcp', payload: {} })).statusCode, 401)
  assert.equal((await web.inject({ method: 'POST', url: '/mcp', headers: { ...headers, origin: 'https://untrusted.test' }, payload: {} })).statusCode, 403)
  assert.equal((await web.inject({ method: 'GET', url: '/mcp', headers })).statusCode, 405)
  await http.connect(new StreamableHTTPClientTransport(new URL('/mcp', base), { requestInit: { headers } }))
  const transport = new StdioClientTransport({
    command: process.execPath, args: ['server/dist/studio/stdio.js'],
    stderr: 'pipe',
    env: {
      ...db && { VULCAIN_DATABASE: 'postgres', PGHOST: process.env.PGHOST, PGPORT: process.env.PGPORT,
        PGUSER: process.env.PGUSER, PGDATABASE: process.env.PGDATABASE },
      VULCAIN_HOME: home, VULCAIN_CHAT_BACKEND: 'fake', PI_CODING_AGENT_DIR: process.env.PI_CODING_AGENT_DIR, VULCAIN_LOG_LEVEL: 'debug'
    }
  })
  let diagnostics = ''
  transport.stderr.on('data', chunk => { diagnostics += chunk.toString() })
  await stdio.connect(transport)
  const tools = await http.listTools()
  assert.ok(tools.tools.some(t => t.name === 'build_course' && t.inputSchema.required.includes('confirmed')))
  const bad = await stdio.callTool({ name: 'get_course', arguments: { workspace, id: '../../config' } })
  assert.equal(bad.isError, true)
  const unknownTool = await http.callTool({ name: 'PRIVATE_UNKNOWN_TOOL', arguments: {} })
  assert.equal(unknownTool.isError, true)
  assert.ok(events.some(e => e.event === 'mcp.request' && e.rpc === 'tools/call' && e.reason === 'invalid_action'))
  const rejected = await http.callTool({ name: 'list_courses', arguments: { workspace: '__config__' } })
  assert.equal(rejected.isError, true)
  assert.match(rejected._meta.request_id, /^[a-f0-9]{16}$/)
  assert.equal(events.filter(e => e.request_id === rejected._meta.request_id && e.level === 'warn').length, 1)
  assert.equal((await api('create_course', { workspace, brief: 'a'.repeat(6001) })).statusCode, 400)
  assert.deepEqual((await call(stdio, 'list_workspaces', {})).workspaces, ['Notes', 'Autre'])
  assert.equal((await api('list_courses', { workspace: '__config__' })).statusCode, 404)
  assert.equal((await api('constructor', {})).statusCode, 404)
  assert.equal((await api('create_course', { workspace, brief: '  ' })).statusCode, 400)
  console.log('PASS MCP stdio + Streamable HTTP, origin, authorization and workspace boundaries')

  const programme = await call(stdio, 'get_curriculum', { profile: { grade: 'seconde', language: 'LVB' } })
  assert.equal(programme.target, 'A2+')
  assert.equal(programme.requiredAxes, 5)
  assert.equal(programme.axisSixRequired, true)
  assert.ok(programme.axes[5].title.includes('Commonwealth'))
  assert.match(programme.outcomes.reception, /informations/)
  assert.match(programme.annex, /#page=6$/)
  assert.equal((await api('get_curriculum', { profile: { year: 2025, grade: 'seconde' } })).statusCode, 200)
  assert.equal((await api('get_curriculum', { profile: { year: 2025, grade: 'premiere' } })).statusCode, 400)
  assert.equal((await api('create_course', { workspace, brief: 'Nouveau sujet en première', profile: { year: 2025 } })).statusCode, 400)
  const tech = await call(http, 'get_curriculum', { profile: { grade: 'technologique', language: 'LVA' } })
  assert.equal(tech.target, 'B1+')
  assert.equal(tech.requiredAxes, 3)
  assert.equal(tech.axisSixRequired, false)
  assert.ok(tech.axes[5].title.includes('américaines'))
  const terminale = await call(stdio, 'get_curriculum', { profile: { grade: 'terminale', language: 'LVA' } })
  assert.equal(terminale.target, 'B2')
  assert.equal(terminale.effectiveFrom, 2026)
  assert.equal(terminale.requiredAxes, 5)
  assert.equal(terminale.axisSixRequired, true)
  assert.deepEqual(terminale.axes.map(a => a.title), [
    'Espace privé et espace public', 'Territoire et mémoire', 'Fictions et réalités',
    'Enjeux et formes de la communication', 'Citoyenneté et mondes virtuels', 'Le Royaume-Uni et ses nations'
  ])
  assert.match(terminale.outcomes.production, /argumentation/)
  assert.match(terminale.annex, /#page=33$/)
  assert.match(terminale.outcomesSource, /#page=35$/)
  const terminaleTech = await call(http, 'get_curriculum', { profile: { grade: 'terminale_technologique' } })
  assert.equal(terminaleTech.target, 'B2')
  assert.equal(terminaleTech.requiredAxes, 3)
  assert.equal(terminaleTech.axisSixRequired, false)
  assert.deepEqual(terminaleTech.axes, terminale.axes)
  for (const [language, target] of [['LVB', 'B1'], ['LVC', 'A2+ / B1']]) {
    const guide = await call(http, 'get_curriculum', { profile: { grade: 'terminale', language } })
    assert.equal(guide.target, target)
    assert.ok(guide.outcomes.interaction)
  }
  const tooEarly = await api('get_curriculum', { profile: { grade: 'terminale', year: 2025 } })
  assert.equal(tooEarly.statusCode, 400)
  assert.match(tooEarly.json().error, /terminale.*2026/i)
  const resource = await http.readResource({ uri: 'vulcain://programme/anglais' })
  assert.equal(resource.contents[0].mimeType, 'application/json')
  assert.deepEqual(JSON.parse(resource.contents[0].text).filter(g => g.target === 'B2').map(g => g.grade), ['Terminale', 'Terminale techno'])
  const sources = await call(stdio, 'search_supports', { query: 'Ellis Island' })
  assert.ok(sources.results.some(s => s.url.startsWith('https://www.loc.gov/') && s.note))
  assert.equal((await api('create_course', { workspace, brief: 'Test', supports: [{ ...sources.results[0], url: 'javascript:void(0)' }] })).statusCode, 400)
  console.log('PASS dated curricula, CEFR targets, catalogue and support validation')

  const profile = { grade: 'premiere', language: 'LVB', count: 3, minutes: 50, group: '1G2' }
  const created = await call(stdio, 'create_course', { workspace, profile, brief: 'The American Dream à Ellis Island', supports: [sources.results[0]] })
  assert.equal((await api('get_course', { workspace: 'Autre', id: created.id })).statusCode, 404)
  assert.equal((await api('build_course', { ...ref(created), confirmed: true })).statusCode, 409)
  assert.equal((await api('export_documents', { ...ref(created), confirmed: true })).statusCode, 409)
  const discussed = await call(http, 'discuss_course', { ...ref(created), message: 'Je voudrais un podcast.' })
  assert.equal(discussed.messages.length, 2)
  assert.ok(!discussed.plan)
  const planned = await call(stdio, 'plan_course', ref(discussed))
  assert.ok(!planned.documents)
  assert.match(planned.plan.finalTask, /podcast/i)
  assert.equal(planned.plan.lessons.length, 3)
  assert.equal((await api('save_plan', { ...ref(planned), plan: { ...planned.plan, angles: [planned.plan.angles[0], planned.plan.angles[0]] } })).statusCode, 400)
  assert.equal((await api('build_course', { ...ref(planned), confirmed: false })).statusCode, 400)
  const plan = structuredClone(planned.plan)
  plan.lessons[0].title = 'A golden door?'
  const edited = await call(http, 'save_plan', { ...ref(planned), plan })
  assert.equal((await api('build_course', { ...ref(planned), confirmed: true })).statusCode, 409)
  const built = await call(stdio, 'build_course', { ...ref(edited), confirmed: true })
  assert.match(built.documents.teacher, /A golden door\?/)
  assert.match(built.documents.teacher, /50 min/)
  assert.ok(built.documents.student.includes(sources.results[0].url))
  assert.ok(!built.documents.student.includes('Corrigé'))
  assert.match(built.documents.assessment, /20/)
  assert.equal((await api('export_documents', { ...ref(built), confirmed: false })).statusCode, 400)
  assert.equal((await api('export_documents', { ...ref(built), confirmed: true, path: '../' })).statusCode, 400)
  const copies = await call(http, 'export_documents', { ...ref(built), confirmed: true })
  const other = await call(stdio, 'export_documents', { ...ref(built), confirmed: true })
  assert.notEqual(copies.folder, other.folder)
  for (const [kind, file] of Object.entries(copies.files)) {
    assert.equal(path.dirname(file), copies.folder)
    assert.equal(path.dirname(path.join(workspaces[0].path, copies.folder)), workspaces[0].path)
    assert.equal(fs.readFileSync(path.join(workspaces[0].path, file), 'utf8'), built.documents[kind])
  }
  const wordArgs = { ...ref(built), confirmed: true, format: 'docx' }
  assert.equal((await api('export_documents', { ...wordArgs, confirmed: false })).statusCode, 400)
  assert.equal((await api('export_documents', { ...wordArgs, format: 'other' })).statusCode, 400)
  const word = await call(stdio, 'export_documents', wordArgs)
  const readWord = file => unzipSync(fs.readFileSync(path.join(workspaces[0].path, file)))
  for (const file of Object.values(word.files)) {
    assert.equal(path.dirname(file), word.folder)
    assert.match(file, /\.docx$/)
    const parts = readWord(file)
    assert.match(strFromU8(parts['[Content_Types].xml']), /wordprocessingml\.document\.main\+xml/)
    assert.match(strFromU8(parts['_rels/.rels']), /Target="word\/document.xml"/)
    assert.match(strFromU8(parts['word/document.xml']), /w:pStyle w:val="Heading1"/)
  }
  assert.match(strFromU8(readWord(word.files.teacher)['word/document.xml']), /Corrigé indicatif/)
  const worksheet = readWord(word.files.student)
  assert.ok(strFromU8(worksheet['word/_rels/document.xml.rels']).includes(sources.results[0].url))
  assert.match(strFromU8(worksheet['word/styles.xml']), /en-GB/)
  assert.ok(!Object.values(worksheet).some(value => strFromU8(value).includes('Corrigé indicatif')))
  assert.match(strFromU8(readWord(word.files.assessment)['word/document.xml']), /<w:tbl>.*Total/s)
  const annual = await call(http, 'get_curriculum', { workspace, profile })
  assert.deepEqual(annual.prepared, plan.angles.map(a => a.axis))
  assert.deepEqual((await call(stdio, 'get_curriculum', { workspace, profile: { ...profile, group: '1G3' } })).prepared, [])
  const editedText = '# My own worksheet\n\n> **Café** & <culture>\n\n1. *Read* [this](https://example.org/?a=1&b=2)\n2. Talk\n\n[Local](file:///test)'
  const updated = await call(http, 'edit_document', { ...ref(built), kind: 'student', text: editedText })
  assert.equal((await api('export_documents', wordArgs)).statusCode, 409)
  const editedWord = await call(http, 'export_documents', { ...wordArgs, ...ref(updated) })
  assert.notEqual(word.folder, editedWord.folder)
  const revisedWorksheet = readWord(editedWord.files.student)
  const body = strFromU8(revisedWorksheet['word/document.xml'])
  assert.match(body, /My own worksheet/)
  assert.match(body, /<w:b\/>.*Café.*&amp; &lt;culture&gt;/s)
  assert.match(body, /<w:numPr>.*<w:i\/>.*Read.*<w:hyperlink/s)
  const rels = strFromU8(revisedWorksheet['word/_rels/document.xml.rels'])
  assert.match(rels, /https:\/\/example.org\/\?a=1&amp;b=2/)
  assert.doesNotMatch(rels, /file:/)
  assert.deepEqual(readWord(word.files.student), worksheet)
  console.log('PASS DOCX copies via MCP: native structure, edits, links, separate worksheets and version checks')
  const modified = await call(stdio, 'update_course', { ...ref(updated), title: 'Another title' })
  assert.equal(modified.outdated, true)
  assert.equal((await api('export_documents', { ...ref(modified), confirmed: true })).statusCode, 409)
  assert.equal((await api('export_documents', { ...wordArgs, ...ref(modified) })).statusCode, 409)
  assert.equal(modified.documents.student, editedText)
  const archived = await call(http, 'update_course', { ...ref(modified), archived: true })
  assert.equal(archived.archived, true)
  assert.equal((await api('get_course', { workspace, id: archived.id })).json().revision, archived.revision)
  assert.deepEqual((await call(stdio, 'get_curriculum', { workspace, profile })).prepared, [])
  console.log('PASS shared state, discussion, plan review, revisions, construction, edits and annual tracking')

  const london = await call(stdio, 'create_course', { workspace, brief: 'Londres en seconde LVB, 4 séances de 45 minutes.' })
  const londonPlan = await call(http, 'plan_course', ref(london))
  const londonPack = await call(stdio, 'build_course', { ...ref(londonPlan), confirmed: true })
  assert.equal(londonPack.profile.minutes, 45)
  assert.ok(londonPack.documents.student.includes('Westminster'))
  assert.ok(!londonPack.documents.student.includes('foreground'))
  assert.ok(londonPack.documents.teacher.includes('Jubilee'))
  assert.equal(londonPack.documents.student.split('Westminster').length, 2)
  assert.ok(!londonPack.documents.student.includes('Jubilee'))
  const same = await call(http, 'save_plan', { ...ref(londonPack), plan: londonPack.plan })
  assert.equal(same.outdated, false)
  const revised = await call(http, 'plan_course', { ...ref(same), instruction: 'Plutôt 3 séances et un débat' })
  assert.equal(revised.profile.count, 3)
  assert.match(revised.plan.finalTask, /debate/)
  const draftProfile = await call(stdio, 'create_course', { workspace, brief: 'Aide-moi à préparer une séquence en seconde sur le Commonwealth.' })
  const refined = await call(http, 'discuss_course', { ...ref(draftProfile), message: 'Finalement deux séances de 50 minutes, en LVB.' })
  const shorter = await call(stdio, 'plan_course', ref(refined))
  assert.equal(shorter.plan.lessons.length, 2)
  assert.equal(shorter.profile.language, 'LVB')
  assert.equal(shorter.profile.minutes, 50)
  const podcast = await call(stdio, 'create_course', { workspace, brief: 'Première LVB, trois séances sur Ellis Island.' })
  const timed = await call(http, 'discuss_course', { ...ref(podcast), message: 'Je souhaite un podcast final de 60 secondes.' })
  assert.equal(timed.profile.grade, 'premiere')
  const pair = await call(http, 'plan_course', {
    ...ref(timed), instruction: 'Prévois une séance par support et un podcast final en anglais de 60 secondes. Conserve les deux séances de 50 min.'
  })
  assert.deepEqual(pair.profile, { ...podcast.profile, count: 2, minutes: 50 })
  assert.equal(pair.plan.lessons.length, 2)
  const perSource = await call(stdio, 'plan_course', { ...ref(pair), instruction: 'Une séance par support. Termine la seconde séance par une vidéo de 25 minutes.' })
  assert.deepEqual(perSource.profile, pair.profile)
  const younger = await call(http, 'plan_course', { ...ref(perSource), instruction: 'Adapte les séances pour mes secondes : quatre séances de 45 minutes.' })
  assert.deepEqual(younger.profile, { ...pair.profile, grade: 'seconde', count: 4, minutes: 45 })
  console.log('PASS class and lesson totals stay distinct from podcast duration and per-source instructions')

  const scotland = await call(http, 'create_course', { workspace, brief: 'Pour mes terminales LVA, 3 séances sur le référendum écossais.' })
  assert.equal(scotland.profile.grade, 'terminale')
  const exchange = await call(stdio, 'discuss_course', { ...ref(scotland), message: 'Un débat en tâche terminale.' })
  assert.match(exchange.messages.at(-1).text, /Terminale LVA · cible annuelle B2/)
  const debate = await call(http, 'plan_course', ref(exchange))
  assert.equal(debate.plan.angles[0].axis, 6)
  assert.match(debate.plan.finalTask, /counterargument/)
  const pack = await call(stdio, 'build_course', { ...ref(debate), confirmed: true })
  assert.match(pack.documents.teacher, /Cible annuelle B2/)
  assert.match(pack.documents.assessment, /objection/)
  assert.ok(pack.documents.student.includes(debate.plan.finalTask))
  assert.deepEqual((await call(http, 'check_course', { workspace, id: pack.id })).programme.prepared, [6])
  assert.deepEqual((await call(http, 'get_curriculum', { workspace, profile: { grade: 'terminale_technologique' } })).prepared, [])
  const axisSix = await call(http, 'search_supports', { grade: 'terminale_technologique', axis: 6 })
  assert.ok(axisSix.results.some(s => s.level === 'B2' && s.publisher.includes('Scottish Government')))
  assert.ok(!axisSix.results.some(s => s.id === 'ellis'))
  const digital = await call(stdio, 'create_course', { workspace, brief: 'Tle STMG LVB, intelligence artificielle à l’école.' })
  assert.equal(digital.profile.grade, 'terminale_technologique')
  const digitalPlan = await call(http, 'plan_course', ref(digital))
  assert.equal(digitalPlan.plan.angles[0].axis, 5)
  assert.doesNotMatch(digitalPlan.plan.finalTask, /counterargument/)
  assert.equal((await call(http, 'check_course', { workspace, id: digital.id })).programme.target, 'B1')
  const keepGrade = await call(http, 'create_course', { workspace, brief: 'Première LVB avec une tâche terminale et un support B2.' })
  assert.equal(keepGrade.profile.grade, 'premiere')
  const retargeted = await call(http, 'discuss_course', { ...ref(keepGrade), message: 'Finalement, je veux un cours de niveau B2.' })
  assert.equal(retargeted.profile.grade, 'terminale')
  assert.equal(retargeted.profile.language, 'LVA')
  const adapted = await call(http, 'plan_course', { ...ref(digitalPlan), instruction: 'Niveau B2, avec une synthèse.' })
  assert.equal(adapted.profile.grade, 'terminale_technologique')
  assert.equal(adapted.profile.language, 'LVA')
  console.log('PASS Terminale: B2 guided course, technology track, support filters and annual progression')

  const college = [
    ['sixieme', 'Sixième', 2025, 'A1+', 'A1', 5, 'Arts et expression des sentiments', '6e, séance sur le dragon gallois', 4],
    ['cinquieme', 'Cinquième', 2026, 'A2', 'A1+', 13, 'Le Royaume-Uni', 'Pour mes cinquièmes, à Londres en métro', 6],
    ['quatrieme', 'Quatrième', 2027, 'A2+', 'A1+', 20, 'L’Irlande', '4ᵉ : le pont de Dublin', 6],
    ['troisieme', 'Troisième', 2028, 'B1', 'A2', 28, 'Les États-Unis', 'En 3ème, le travail des enfants', 2]
  ]
  assert.deepEqual(JSON.parse(resource.contents[0].text).slice(0, 4).map(g => g.grade), college.map(row => row[1]))
  for (const [grade, name, year, LVA, LVB, firstPage, lastAxis, brief, expected] of college) {
    const profile = { grade, year, group: 'Collège' }
    const guide = await call(stdio, 'get_curriculum', { profile })
    assert.equal(guide.grade, name)
    assert.equal(guide.effectiveFrom, year)
    assert.deepEqual(guide.levels, { LVA, LVB })
    assert.equal(guide.target, LVA)
    assert.equal(guide.requiredAxes, 5)
    assert.equal(guide.axisSixRequired, grade !== 'sixieme')
    assert.equal(guide.axes.length, grade === 'sixieme' ? 5 : 6)
    assert.equal(guide.axes.at(-1).title, lastAxis)
    assert.ok(guide.axes.every(a => a.examples.length >= 2))
    assert.ok(guide.annex.includes('440358.pdf#page=' + firstPage))
    const other = (await api('get_curriculum', { profile: { ...profile, language: 'LVB' } })).json()
    assert.equal(other.target, LVB)
    assert.ok(other.outcomes.interaction)
    assert.equal((await api('get_curriculum', { profile: { ...profile, language: 'LVC' } })).statusCode, 400)
    if (year > 2025) {
      const previous = await call(http, 'get_curriculum', { profile: { ...profile, year: year - 1, language: 'LVB' } })
      assert.equal(previous.effectiveFrom, 2020)
      assert.equal(previous.newProgrammeFrom, year)
      assert.equal(previous.target, grade === 'cinquieme' ? 'A1' : LVB)
      assert.match(previous.targetNote, /au moins deux activités/)
      assert.equal(previous.requiredAxes, null)
      assert.equal(previous.axisSixRequired, false)
      assert.deepEqual(previous.axes.map(a => a.title), ['Langages', 'École et société', 'Voyages et migrations', 'Rencontres avec d’autres cultures'])
      assert.match(previous.annualRule, new RegExp(`sans quota annuel.*${year}`))
      assert.match(previous.outcomesSource, /attendus/)
      assert.equal((await api('search_supports', { grade, year: year - 1, axis: 5 })).statusCode, 400)
    }
    const draft = await call(http, 'create_course', { workspace, brief, profile: { year, group: profile.group, count: 3 } })
    assert.equal(draft.profile.grade, grade)
    assert.ok(draft.supports[0].teacherKey)
    const search = await call(stdio, 'search_supports', { grade, year, axis: expected })
    assert.ok(search.results.some(s => s.id === draft.supports[0].id))
    const prepared = await call(stdio, 'plan_course', ref(draft))
    assert.equal(prepared.plan.angles[0].axis, expected)
    const built = await call(http, 'build_course', { ...ref(prepared), confirmed: true })
    assert.match(built.documents.teacher, new RegExp(`${name} LVA.*Cible annuelle ${LVA.replace('+', '\\+')}`))
    assert.match(built.documents.teacher, /Annexe 3 · Programme d’anglais du collège/)
    assert.ok(!built.documents.student.includes(draft.supports[0].teacherKey))
    assert.doesNotMatch(built.documents.student, /counterargument|evidence|Corrigé|lycée|problématique/)
    assert.match(built.documents.assessment, /Total.*20/)
    assert.deepEqual((await call(http, 'get_curriculum', { workspace, profile })).prepared, [expected])
    assert.deepEqual((await call(http, 'get_curriculum', { workspace, profile: { ...profile, year: year + 1 } })).prepared, [])
    if (grade === 'troisieme') assert.match(built.documents.student, /your opinion/)
    for (const y of new Set([year, 2026])) {
      const p = { ...defaultProfile(), grade, year: y, language: 'LVB' }
      const ideas = ideasFor(p)
      assert.ok(ideas.length >= 6)
      for (const t of ideas.slice(0, 6)) {
        const text = `${t.title} — ${t.focus}. ${t.question}`
        const course = { profile: p, title: shortTitle(text, p), brief: text, supports: topicSupports(text, p), messages: [] }
        assert.ok(fs.existsSync(`web/public/art/${t.id}.svg`))
        assert.equal(course.title, t.title)
        assert.deepEqual(course.supports.map(s => s.id), t.sources)
        const plan = guidedPlan(course)
        assert.equal(plan.angles[0].axis, t.axes[programmeKey(grade, y)])
        assert.ok(curriculum(p).axes[plan.angles[0].axis - 1])
        assert.equal(guidedDetails(course, plan).lessons.length, p.count)
      }
    }
  }
  console.log('PASS collège: four dated programmes, both languages, cycle 4, local sources, suggested projects and separated documents')

  assert.deepEqual(detectProfile('La 3e séance, la quatrième étape et la 6ème question.'), {})
  assert.deepEqual(detectProfile('5ème LV2, rentrée 2026, en 2 séances.'), { grade: 'cinquieme', language: 'LVB', year: 2026, count: 2 })
  assert.equal(detectProfile('Séquence pour ma 4eB, première séance.').grade, 'quatrieme')
  assert.equal(detectProfile('En sixième : la troisième personne du singulier').grade, 'sixieme')
  assert.equal(detectProfile('Première, puis une 3e activité de 60 secondes').grade, 'premiere')
  const beginner = await call(stdio, 'create_course', { workspace, brief: '6e LVB, un podcast sur le dragon gallois en dix séances. Axe 6.' })
  const advice = await call(http, 'discuss_course', { ...ref(beginner), message: 'Comment différencier ?' })
  assert.match(advice.messages.at(-1).text, /répéter.*à deux/)
  const firstPlan = await call(stdio, 'plan_course', ref(advice))
  assert.equal(firstPlan.plan.lessons.length, 10)
  assert.match(firstPlan.plan.finalTask, /podcast.*two short sentences/)
  assert.equal(firstPlan.plan.angles[0].axis, 4)
  assert.equal((await api('save_plan', { ...ref(firstPlan), plan: { ...firstPlan.plan, angles: [{ axis: 6, focus: 'Non défini' }] } })).statusCode, 400)
  const firstPack = await call(http, 'build_course', { ...ref(firstPlan), confirmed: true })
  const firstWord = await call(stdio, 'export_documents', { ...ref(firstPack), confirmed: true, format: 'docx' })
  assert.match(strFromU8(readWord(firstWord.files.teacher)['word/document.xml']), /Le dragon est rouge/)
  assert.doesNotMatch(strFromU8(readWord(firstWord.files.student)['word/document.xml']), /Le dragon est rouge|Corrigé/)
  assert.match(strFromU8(readWord(firstWord.files.assessment)['word/document.xml']), /<w:tbl>.*énoncés très courts/s)

  const ireland = await call(http, 'create_course', { workspace, brief: 'Quatrième, visite de Dublin', profile: { year: 2027 } })
  const visit = await call(stdio, 'plan_course', ref(ireland))
  const transition = await call(http, 'update_course', { ...ref(visit), profile: { year: 2026 } })
  assert.equal(transition.needsAlignment, true)
  assert.deepEqual(transition.plan, visit.plan)
  assert.equal((await api('build_course', { ...ref(transition), confirmed: true })).statusCode, 409)
  assert.equal((await api('save_plan', { ...ref(transition), plan: visit.plan })).statusCode, 400)
  const aligned = await call(http, 'plan_course', ref(transition))
  assert.ok(!aligned.needsAlignment)
  assert.equal(aligned.plan.angles[0].axis, 3)
  const cycle = await call(stdio, 'build_course', { ...ref(aligned), confirmed: true })
  assert.match(cycle.documents.teacher, /Thème 3 · Voyages et migrations/)
  assert.match(cycle.documents.teacher, /Repère de progression A2\+/)
  assert.doesNotMatch(cycle.documents.teacher, /Cible annuelle|axe 6|lycée/)
  assert.deepEqual((await call(http, 'check_course', { workspace, id: cycle.id })).programme.prepared, [3])
  assert.equal((await api('update_course', { ...ref(cycle), profile: { language: 'LVC' } })).statusCode, 400)
  console.log('PASS collège: grade detection, A1 scaffolding, DOCX, curriculum change without losing a plan or validating obsolete axes')

  const lessons = await call(http, 'search_supports', {})
  assert.ok(lessons.results.every(s => s.studentPrompt && s.teacherKey))
  const byAxis = await call(http, 'search_supports', { grade: 'seconde', axis: 6 })
  assert.ok(byAxis.results.some(s => s.id === 'declaration'))
  assert.ok(!byAxis.results.some(s => s.id === 'tube'))
  const poem = lessons.results.find(s => s.id === 'colossus')
  assert.match(poem.excerpt, /golden door/)
  assert.ok(poem.rights)
  const one = await call(http, 'create_course', { workspace, brief: 'Une séance', profile: { count: 1 }, supports: [poem] })
  const onePlan = await call(http, 'plan_course', ref(one))
  const invalid = structuredClone(onePlan.plan)
  invalid.lessons[0].supportId = 'missing'
  assert.equal((await api('save_plan', { ...ref(onePlan), plan: invalid })).statusCode, 400)
  const material = await call(http, 'build_course', { ...ref(onePlan), confirmed: true })
  assert.ok(material.documents.student.includes('golden door'))
  assert.ok(!material.documents.student.includes(poem.teacherKey))
  const reviewed = await call(http, 'update_course', { ...ref(material), supports: [{ ...poem, reviewed: true }] })
  assert.equal(reviewed.outdated, false)
  const changed = await call(stdio, 'update_course', { ...ref(reviewed), supports: [] })
  assert.equal(changed.plan.lessons[0].supportId, '')
  assert.equal(changed.outdated, true)
  console.log('PASS educational scaffolding, distinct copies in Notes and support lifecycle')

  const page = extractPage('<title>Lesson</title><nav>Menu</nav><main><h1>My lesson</h1><p>Watch the video, then tell your partner about it.</p><script>hidden()</script><audio title="Recording"></audio></main>')
  assert.equal(page.title, 'My lesson')
  assert.match(page.text, /Watch the video/)
  assert.match(page.text, /Recording/)
  assert.doesNotMatch(page.text, /hidden|Menu/)
  assert.equal((await api('read_page', { url: 'http://example.org' })).statusCode, 400)
  await checkLinks(api, web, url => call(http, 'read_page', { url }), workspaces[0].path)
  const alone = await call(http, 'create_course', { workspace, brief: 'Terminale, une séance sans document sur les rumeurs', supports: [] })
  const solo = await call(http, 'plan_course', ref(alone))
  assert.match(solo.plan.lessons[0].input, /[a-z]{3,}/i)
  const soloPack = await call(http, 'build_course', { ...ref(solo), confirmed: true })
  assert.ok(soloPack.documents.student.includes(solo.plan.lessons[0].input))
  assert.doesNotMatch(soloPack.documents.student, /from the documents|from a source/)
  const preview = await call(http, 'preview_plan', { ...ref(soloPack), instruction: 'Propose un débat en deux séances.' })
  assert.equal(preview.plan.lessons.length, 2)
  const intact = await call(http, 'get_course', { workspace, id: solo.id })
  assert.equal(intact.revision, soloPack.revision)
  assert.deepEqual(intact.plan, soloPack.plan)
  assert.ok(intact.documents)
  const trip = await call(http, 'create_course', { workspace, brief: 'Terminale LVA, transports à Londres sans document, quatre séances.' })
  assert.deepEqual(trip.supports, [])
  const journey = await call(http, 'plan_course', ref(trip))
  assert.match(journey.plan.question, /London/)
  assert.match(journey.plan.lessons[0].input, /Tube|bus/)
  assert.equal(new Set(journey.plan.lessons.map(l => l.goal)).size, 4)
  assert.ok(journey.plan.lessons.every(l => !l.supportId && l.input && l.activity && l.skills.length))
  const tripPack = await call(http, 'build_course', { ...ref(journey), confirmed: true })
  assert.doesNotMatch(tripPack.documents.student, /rumour|school radio|from the documents/)
  const story = await call(http, 'create_course', { workspace, brief: 'Une séance de première pour raconter un souvenir au prétérit, sans support.' })
  const past = await call(http, 'plan_course', ref(story))
  assert.match(past.plan.lessons[0].goal, /prétérit/)
  assert.match(past.plan.lessons[0].input, /was|went/)
  const manual = ['Vidéo', 'Vidéo', 'Texte'].map((kind, i) => ({
    kind, id: `manual-${i}`, title: ['Intro', 'Interview', 'Story'][i], locator: 'p. 84', publisher: 'English', note: 'Repère professeur'
  }))
  const chapter = await call(http, 'create_course', { workspace, brief: 'Une séance sur les rumeurs, table ronde.', supports: manual })
  const ordered = await call(http, 'plan_course', ref(chapter))
  const first = ordered.plan.lessons[0]
  assert.equal(first.supportId, 'manual-0')
  assert.deepEqual(first.additionalSupportIds, ['manual-1', 'manual-2'])
  assert.ok(['CO', 'CE'].every(s => first.skills.includes(s)))
  assert.match(first.activity, /vidéo.*texte/i)
  assert.doesNotMatch((await call(http, 'check_course', { workspace, id: chapter.id })).points.join(' '), /aucune séance/)
  for (const bad of [['manual-0'], ['absent']]) {
    const plan = { ...ordered.plan, lessons: [{ ...first, additionalSupportIds: bad }] }
    assert.equal((await api('save_plan', { ...ref(ordered), plan })).statusCode, 400)
  }
  const joined = await call(http, 'build_course', { ...ref(ordered), confirmed: true })
  assert.match(joined.documents.student, /Video.*Intro.*p\. 84.*Video.*Interview.*Text.*Story/s)
  assert.doesNotMatch(joined.documents.student, /Repère professeur/)
  const pruned = await call(http, 'update_course', { ...ref(joined), supports: manual.slice(1) })
  assert.equal(pruned.plan.lessons[0].supportId, 'manual-1')
  assert.deepEqual(pruned.plan.lessons[0].additionalSupportIds, ['manual-2'])
  console.log('PASS public page text, self-contained language input and non-destructive plan preview')

  const replies = []
  const requests = []
  provider.post('/v1/chat/completions', (req, reply) => {
    requests.push(req.body)
    const next = replies.shift()
    const chunk = (delta, reason = null) => `data: ${JSON.stringify({
      id: 'studio', object: 'chat.completion.chunk', created: 1711551234, model: req.body.model,
      choices: [{ index: 0, delta, finish_reason: reason }]
    })}\n\n`
    if (next && typeof next === 'object' && Array.isArray(next.toolCalls)) {
      const calls = next.toolCalls.map((call, index) => ({
        index, id: call.id ?? `call_${index}`, type: 'function',
        function: { name: call.name, arguments: JSON.stringify(call.arguments) }
      }))
      return reply.type('text/event-stream').send(
        chunk({ role: 'assistant', tool_calls: calls }) + chunk({}, 'tool_calls') + 'data: [DONE]\n\n'
      )
    }
    const text = String(next ?? '')
    const mid = Math.max(1, Math.floor(text.length / 2))
    const parts = text.length > 1 ? [text.slice(0, mid), text.slice(mid)] : [text]
    const body = parts.map((part, i) => chunk(i === 0 ? { role: 'assistant', content: part } : { content: part })).join('')
    return reply.type('text/event-stream').send(body + chunk({}, 'stop') + 'data: [DONE]\n\n')
  })
  provider.get('/search', ({ query }) => ({
    results: [
      { title: `Source on ${query.q}`, url: 'https://example.org/interview', content: 'Interview with a librarian' },
      { title: 'Invalid link', url: 'javascript:void(0)', content: '' }
    ]
  }))
  const address = await provider.listen({ host: '127.0.0.1', port: 0 })
  const setup = (model, extra = {}) => fs.writeFileSync(path.join(home, 'config/config.json'), JSON.stringify({
    workspaces,
    tools: { webSearch: { provider: 'searxng', baseUrl: address } },
    llm: { provider: { name: 'studio-fixture', api: 'openai-completions', apiKey: '-', baseUrl: `${address}/v1`, ...extra, models: [{ id: model, name: model, maxTokens: 10000 }] } }
  }))
  setup('model-a')
  delete process.env.VULCAIN_CHAT_BACKEND
  const search = await call(http, 'search_supports', { query: 'Birmingham', web: true })
  assert.equal(search.results.length, 1)
  assert.equal(search.results[0].title, 'Source on Birmingham')
  assert.ok(!search.results[0].reviewed)
  const draft = await call(http, 'create_course', { workspace, brief: 'Ellis Island en première, 3 séances.' })
  replies.push('Associons une photographie au poème.')
  const conversation = await call(http, 'discuss_course', { ...ref(draft), engine: 'model', message: 'Quel document choisir ?' })
  assert.equal(conversation.engine, 'model')
  assert.match(conversation.messages.at(-1).text, /photographie/)
  assert.equal(requests[0].model, 'model-a')
  assert.ok(JSON.stringify(requests[0].messages).includes('Les aires anglophones américaines'))
  const senior = await call(http, 'create_course', { workspace, brief: 'Niveau B2 : le Royaume-Uni et ses nations.' })
  replies.push('Comparons deux prises de position.')
  await call(http, 'discuss_course', { ...ref(senior), engine: 'model', message: 'Comment les faire argumenter ?' })
  const context = JSON.stringify(requests.at(-1).messages)
  assert.match(context, /Le Royaume-Uni et ses nations/)
  assert.match(context, /B2/)
  assert.doesNotMatch(context, /Les aires anglophones américaines/)
  const unit = await call(http, 'create_course', {
    workspace, brief: 'Garde les supports de chaque page ensemble, en deux séances.',
    supports: [...manual.map(s => ({ ...s, sourceText: `Public caption for ${s.title}` })),
      { ...manual[2], id: 'closing', title: 'Last article', locator: 'p. 85' }]
  })
  replies.push(JSON.stringify({ ...ordered.plan, lessons: ['page-1', 'page-2'].map(supportId => ({
    ...first, skills: ['EOI'], supportId, additionalSupportIds: []
  })) }))
  const grouped = await call(http, 'plan_course', { ...ref(unit), engine: 'model' })
  const sourceContext = JSON.parse(requests.at(-1).messages.at(-1).content)
  assert.deepEqual(sourceContext.supports.map(s => s.id), ['page-1', 'page-2'])
  assert.deepEqual(sourceContext.supports[0].items.map(s => s.kind), ['Vidéo', 'Vidéo', 'Texte'])
  assert.equal(sourceContext.supports[0].items[2].sourceText, 'Public caption for Story')
  assert.equal(grouped.plan.lessons[0].supportId, 'manual-0')
  assert.deepEqual(grouped.plan.lessons[0].additionalSupportIds, ['manual-1', 'manual-2'])
  assert.deepEqual(grouped.plan.lessons[0].skills, ['CO', 'CE', 'EOI'])
  assert.equal(grouped.plan.lessons[1].supportId, 'closing')
  const mixedLocators = await call(http, 'update_course', {
    ...ref(grouped),
    supports: [
      { ...manual[0], locator: 'Page 84' },
      { ...manual[1], locator: 'p. 84' },
      { ...manual[2], locator: 'pages 84' },
      { ...manual[2], id: 'closing', title: 'Last article', locator: 'p. 85' }
    ]
  })
  replies.push(JSON.stringify({ ...grouped.plan, lessons: ['page-1', 'page-2'].map(supportId => ({
    ...first, skills: ['EOI'], supportId, additionalSupportIds: []
  })) }))
  const replanned = await call(http, 'preview_plan', { ...ref(mixedLocators), engine: 'model', instruction: 'Refais tout le plan en gardant les groupes.' })
  const replanContext = JSON.parse(requests.at(-1).messages.at(-1).content)
  assert.deepEqual(replanContext.supports.map(s => s.id), ['page-1', 'page-2'])
  assert.equal(replanned.plan.lessons[0].supportId, 'manual-0')
  assert.deepEqual(replanned.plan.lessons[0].additionalSupportIds, ['manual-1', 'manual-2'])
  const modelPlan = { ...plan, question: 'Who could cross the threshold?' }
  replies.push('```json\n' + JSON.stringify(modelPlan) + '\n```')
  const proposed = await call(http, 'plan_course', { ...ref(conversation), engine: 'model' })
  assert.equal(proposed.plan.question, modelPlan.question)
  replies.push(JSON.stringify({ ...modelPlan, grammar: ['Modals', 'Adverbs'] }))
  const adjusted = await call(http, 'preview_plan', { ...ref(proposed), engine: 'model' })
  assert.match(adjusted.plan.grammar, /Modals.*Adverbs/)
  replies.push(JSON.stringify({ ...modelPlan, grammar: '' }), JSON.stringify(modelPlan))
  const retried = await call(http, 'preview_plan', { ...ref(proposed), engine: 'model' })
  assert.equal(retried.plan.grammar, modelPlan.grammar)
  setup('custom-reasoning-model', { reasoningEffort: 'low', jsonMode: true })
  replies.push(JSON.stringify({ items: manual.map(({ kind, title }) => ({ kind, title: `${title} https://invented.example/clip`, page: 1, printed: '84' })) }))
  const configuredModel = await call(http, 'index_document', { pages: ['Intro / Interview / Story'] })
  assert.equal(configuredModel.items.length, 3)
  assert.ok(configuredModel.items.every(item => !/https?:/.test(item.title)), 'invented links are dropped from structured answers')
  assert.equal(requests.at(-1).reasoning_effort, 'low')
  assert.equal(requests.at(-1).response_format.type, 'json_object')
  setup('opencode-go/deepseek-v4.1-flash')
  replies.push(JSON.stringify({ items: manual.map(({ kind, title }) => ({ kind, title, page: 1, printed: '84' })) }))
  const inventory = await call(http, 'index_document', { pages: ['Intro / Interview / Story'] })
  assert.deepEqual(inventory.items.map(i => i.kind), ['Vidéo', 'Vidéo', 'Texte'])
  assert.equal(requests.at(-1).reasoning_effort, 'none')
  assert.equal(requests.at(-1).response_format.type, 'json_object')
  replies.push(JSON.stringify({ items: [{ kind: 'Vidéo', title: 'Missing page', page: 2 }] }))
  assert.equal((await api('index_document', { pages: ['One page'] })).statusCode, 502)
  const change = { ...proposed.plan.lessons[1], title: 'Compare the two accounts' }
  replies.push(JSON.stringify(change))
  const focused = await call(http, 'preview_plan', { ...ref(proposed), engine: 'model', lesson: 2, instruction: 'Comparer les versions.' })
  assert.deepEqual(focused.plan, { ...proposed.plan, lessons: [proposed.plan.lessons[0], change, proposed.plan.lessons[2]] })
  assert.equal((await call(http, 'get_course', { workspace, id: proposed.id })).revision, proposed.revision)
  assert.equal((await api('preview_plan', { ...ref(proposed), lesson: 9 })).statusCode, 400)
  const agentLesson = { ...proposed.plan.lessons[1], title: 'Compare two voices on Ellis Island' }
  replies.push(
    { toolCalls: [
      { id: 'call_search', name: 'search_supports', arguments: { query: 'Birmingham', web: true } },
      { id: 'call_prop', name: 'propose_plan_change', arguments: { lesson: 2, instruction: 'Comparer deux témoignages.' } }
    ] },
    JSON.stringify(agentLesson),
    'J’ai trouvé https://example.org/interview et ignoré https://invented.invalid/fake — vous pouvez vérifier l’aperçu de la séance 2.'
  )
  const stream = async (action, payload) => {
    const res = await fetch(`${base}/api/studio/${action}`, {
      method: 'POST', headers: { 'content-type': 'application/json', accept: 'text/event-stream' }, body: JSON.stringify(payload)
    })
    assert.equal(res.status, 200)
    assert.match(res.headers.get('content-type') ?? '', /text\/event-stream/)
    const raw = await res.text()
    return { raw, events: raw.split('\n\n').filter(frame => frame.startsWith('data:')).map(frame => JSON.parse(frame.slice(5))) }
  }
  const { events: sseEvents } = await stream('discuss_course', { ...ref(proposed), engine: 'model', message: 'Cherche un support sur Birmingham et adapte la séance 2.' })
  assert.ok(sseEvents.some(e => e.type === 'status' && /Recherche de supports/.test(e.label)))
  assert.ok(sseEvents.some(e => e.type === 'status' && /aperçu du plan/.test(e.label)))
  assert.ok(sseEvents.some(e => e.type === 'delta'))
  const streamedResult = sseEvents.find(e => e.type === 'result')?.data
  assert.ok(streamedResult)
  assert.equal(streamedResult.proposal.lesson, 2)
  assert.equal(streamedResult.proposal.plan.lessons[1].title, 'Compare two voices on Ellis Island')
  assert.match(streamedResult.messages.at(-1).text, /https:\/\/example\.org\/interview/)
  assert.match(streamedResult.messages.at(-1).text, /\[lien non vérifié retiré\]/)
  assert.doesNotMatch(streamedResult.messages.at(-1).text, /invented\.invalid/)
  assert.equal((await call(http, 'get_course', { workspace, id: proposed.id })).plan.lessons[1].title, proposed.plan.lessons[1].title)
  assert.equal(streamedResult.proposal.revision, streamedResult.revision)
  assert.ok(!streamedResult.messages.some(m => m.role === 'user' && m.text === 'Comparer deux témoignages.'))
  const renamed = await call(http, 'update_course', { ...ref(streamedResult), title: 'Renamed elsewhere' })
  assert.equal((await api('save_plan', { workspace, id: proposed.id, revision: streamedResult.proposal.revision, plan: streamedResult.proposal.plan })).statusCode, 409)
  const proposedAfterAgent = await call(http, 'update_course', { ...ref(renamed), title: streamedResult.title })
  const fresh = await call(http, 'create_course', { workspace, brief: 'Ellis Island en première, 3 séances.' })
  process.env.VULCAIN_SSE_HEARTBEAT_MS = '5'
  replies.push(
    { toolCalls: [{ id: 'call_plan', name: 'propose_plan_change', arguments: { instruction: 'Prépare la séquence en trois séances.' } }] },
    JSON.stringify(modelPlan),
    'Le plan est prêt : trois séances autour d’Ellis Island.'
  )
  const agentPlan = await stream('discuss_course', { ...ref(fresh), engine: 'model', message: 'Fais-moi le plan.' })
  delete process.env.VULCAIN_SSE_HEARTBEAT_MS
  assert.match(agentPlan.raw, /^: ping$/m)
  assert.ok(agentPlan.events.some(e => e.type === 'plan' && e.sketch.question))
  const landed = agentPlan.events.find(e => e.type === 'result').data
  assert.equal(landed.plan.question, modelPlan.question)
  assert.equal(landed.proposal, undefined)
  assert.equal(landed.revision, fresh.revision + 2)
  setup('model-b')
  const details = {
    lessons: modelPlan.lessons.map(({ title }) => ({
      title: 'Unexpected replacement title',
      starter: `Début : ${title}`, steps: 'Faire lire le texte.', instructions: 'Look for the speaker.',
      answer: 'Réponse réservée au professeur.', help: 'Glossaire', challenge: 'Explain why.', takeaway: 'I can now…'
    })),
    criteria: ['Pertinence', 'Culture', 'Structure', 'Intelligibilité']
  }
  replies.push(JSON.stringify(details))
  const generated = await call(http, 'build_course', { ...ref(proposedAfterAgent), engine: 'model', confirmed: true })
  assert.equal(requests.at(-1).model, 'model-b')
  assert.ok(generated.documents.student.includes(modelPlan.lessons[0].title))
  assert.ok(!generated.documents.student.includes('Unexpected replacement title'))
  assert.ok(generated.documents.teacher.includes('Réponse réservée au professeur.'))
  assert.ok(!generated.documents.student.includes('Réponse réservée au professeur.'))
  assert.ok(generated.documents.student.includes('Look for the speaker.'))
  assert.equal((await api('save_plan', { ...ref(focused), plan: focused.plan })).statusCode, 409)
  const section = lessonSection(generated.documents.student, 'student', 1)
  assert.ok(section)
  replies.push(
    { toolCalls: [{ id: 'call_doc', name: 'propose_document_edit', arguments: { document: 'student', lesson: 1, instruction: 'Ajoute un mot-clé à souligner.' } }] },
    section.text.replace('Look for the speaker.', 'Look for the speaker and underline one key word.'),
    'Voici la séance 1 modifiée sur la fiche élève, à vérifier avant de l’appliquer.'
  )
  const revisedSheet = await call(http, 'discuss_course', { ...ref(generated), engine: 'model', document: 'student', message: 'Rends la séance 1 plus guidée.' })
  assert.equal(revisedSheet.documentDraft.kind, 'student')
  assert.equal(revisedSheet.documentDraft.lesson, 1)
  assert.equal(revisedSheet.documentDraft.revision, revisedSheet.revision)
  assert.match(revisedSheet.documentDraft.text, /underline one key word/)
  assert.equal(revisedSheet.documentDraft.text.replace('Look for the speaker and underline one key word.', 'Look for the speaker.'), generated.documents.student)
  assert.deepEqual(revisedSheet.documents, generated.documents)
  assert.equal((await api('edit_document', { workspace, id: generated.id, revision: generated.revision, kind: 'student', text: revisedSheet.documentDraft.text })).statusCode, 409)
  const applied = await call(http, 'edit_document', { workspace, id: generated.id, revision: revisedSheet.documentDraft.revision, kind: 'student', text: revisedSheet.documentDraft.text })
  assert.match(applied.documents.student, /underline one key word/)
  replies.push('Fais repérer le locuteur.')
  const alongside = await call(http, 'discuss_course', { ...ref(applied), document: 'student', message: 'Que manque-t-il sur la fiche ?' })
  assert.match(JSON.stringify(requests.at(-1).messages), /Look for the speaker/)
  assert.doesNotMatch(JSON.stringify(requests.at(-1).messages), /Réponse réservée au professeur/)
  assert.deepEqual(alongside.documents, applied.documents)
  assert.deepEqual(alongside.plan, generated.plan)
  const incomplete = structuredClone(details)
  delete incomplete.lessons[0].answer
  replies.push(JSON.stringify(incomplete), JSON.stringify(incomplete))
  assert.equal((await api('build_course', { ...ref(alongside), confirmed: true, engine: 'model' })).statusCode, 502)
  assert.equal((await api('get_course', { workspace, id: generated.id })).json().revision, alongside.revision)
  const junior = await call(http, 'create_course', { workspace, brief: '6e LVB, une séance sur le dragon gallois.' })
  const lesson = { ...modelPlan, lessons: [{ ...modelPlan.lessons[0], supportId: 'welsh-flag' }], angles: [{ axis: 6, focus: 'N’existe pas en sixième' }] }
  replies.push(JSON.stringify(lesson))
  assert.equal((await api('plan_course', { ...ref(junior), engine: 'model' })).statusCode, 502)
  assert.match(JSON.stringify(requests.at(-1).messages), /Collège, Sixième LVB.*A1.*pointer.*Imaginaire, contes et légendes/)
  assert.equal((await api('get_course', { workspace, id: junior.id })).json().revision, junior.revision)
  replies.push(JSON.stringify({ ...lesson, question: 'What is on the flag?', angles: [{ axis: 4, focus: 'Wales' }] }))
  const valid = await call(http, 'plan_course', { ...ref(junior), engine: 'model' })
  assert.equal(valid.engine, 'model')
  assert.equal(valid.plan.angles[0].axis, 4)
  replies.push('Invalid JSON')
  assert.equal((await api('plan_course', ref(alongside))).statusCode, 502)
  const another = await call(http, 'create_course', { workspace, brief: 'Voyager en train' })
  replies.push('Invalid JSON')
  const fallback = await call(http, 'plan_course', ref(another))
  assert.equal(fallback.engine, 'guided')
  assert.ok(fallback.warning)
  const actions = events.filter(e => e.event === 'studio.action')
  const schemaFailure = actions.find(e => e.reason === 'invalid_schema' && e.action === 'build_course')
  assert.equal(schemaFailure.action, 'build_course')
  assert.equal(schemaFailure.field, 'answer')
  assert.equal(schemaFailure.index, 0)
  assert.equal(schemaFailure.status, 502)
  assert.equal(schemaFailure.provider_status, 200)
  const degraded = actions.at(-1)
  assert.equal(degraded.outcome, 'fallback')
  assert.equal(degraded.level, 'warn')
  assert.equal(degraded.engine, 'guided')
  assert.equal(degraded.reason, 'invalid_json')
  assert.ok(degraded.model_ms >= 0)
  assert.equal(degraded.transport, 'mcp_http')
  assert.ok(events.some(e => e.event === 'studio.started' && e.request_id === degraded.request_id))
  const stdioEvents = diagnostics.split('\n').filter(line => line.startsWith('{')).map(line => JSON.parse(line))
  assert.ok(stdioEvents.some(e => e.event === 'mcp.request' && e.action === 'get_course' && e.reason === 'invalid_input'))
  const exported = stdioEvents.find(e => e.action === 'export_documents' && e.format === 'docx')
  assert.equal(exported.transport, 'mcp_stdio')
  assert.match(exported.request_id, /^[a-f0-9]{16}$/)
  for (const privateText of [home, token, modelPlan.question, generated.id, details.lessons[0].answer, created.brief, 'Birmingham', 'PRIVATE_UNKNOWN_TOOL', '../../config']) {
    assert.ok(!(diagnostics + JSON.stringify(events)).includes(privateText), 'studio content in diagnostics')
  }
  console.log('PASS safe studio diagnostics: MCP stderr, model schema rejection and guided fallback')
  console.log('PASS in-process pi, local simulated model and search, invalid response and configuration changes')
} finally {
  await Promise.all([http.close(), stdio.close(), web.close(), provider.close()])
  fs.rmSync(home, { recursive: true, force: true })
}
