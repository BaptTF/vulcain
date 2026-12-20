#!/usr/bin/env node
// Teacher scenarios against the configured model, in a throwaway home: no production data is read or written.
// Usage: node scripts/eval-studio.mjs [--only=3,6]   (reads llm/tools from VULCAIN_EVAL_CONFIG or $VULCAIN_HOME/config/config.json)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const sourceHome = process.env.VULCAIN_HOME || path.join(os.homedir(), '.vulcain')
const source = JSON.parse(fs.readFileSync(process.env.VULCAIN_EVAL_CONFIG || path.join(sourceHome, 'config/config.json'), 'utf8'))
if (!source.llm?.provider) throw new Error('No llm.provider in the source configuration.')
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'vulcain-eval-'))
const workspace = 'Eval'
fs.mkdirSync(path.join(home, 'config'), { recursive: true })
fs.mkdirSync(path.join(home, workspace))
fs.writeFileSync(path.join(home, 'config/config.json'), JSON.stringify({ workspaces: [{ name: workspace, path: path.join(home, workspace) }], tools: source.tools ?? {}, llm: source.llm }))
Object.assign(process.env, { VULCAIN_HOME: home, PI_CODING_AGENT_DIR: path.join(home, 'pi'), VULCAIN_LOG_LEVEL: 'silent' })
delete process.env.VULCAIN_CHAT_BACKEND

const root = new URL('..', import.meta.url)
const { studioService } = await import(new URL('server/dist/studio/service.js', root))
const { CourseStore } = await import(new URL('server/dist/studio/store.js', root))
const { supportIds } = await import(new URL('server/dist/studio/materials.js', root))
const store = new CourseStore()
const only = process.argv.find(a => a.startsWith('--only='))?.slice(7).split(',').map(Number)

const manual = [
  ['Vidéo', 'A neuroscientist explains conspiracy theories · Inverse', 'p. 140'],
  ['Vidéo', 'Why we are all attracted to conspiracy theories · The Guardian', 'p. 140'],
  ['Texte', 'Awakenings', 'p. 140'],
  ['Texte', 'The moon landing hoax, explained', 'p. 142'],
  ['Image', 'Cartoon: Fake news', 'p. 143']
].map(([kind, title, locator], i) => ({ id: `unit9-${i}`, kind, title, locator, publisher: 'Manuel Tle', note: 'Repère de manuel uniquement.' }))
const london = [{ id: 'london', kind: 'Texte', title: 'A day in London', publisher: 'School magazine', note: 'Texte fourni.',
  excerpt: 'Today the train is running late, so Amira walks along the Thames. She stops at a market in Borough and buys a sandwich before school.' }]

const scenarios = [
  { brief: '6e LVA, 3 séances sur le dragon gallois.', build: true },
  { brief: '4e LVA, 4 séances : découvrir Dublin et l’Irlande.' },
  { brief: '3e LVB, 3 séances sur le travail des enfants au XIXe siècle.', build: true },
  { brief: '2de LVA, 3 séances sur Londres à partir de ce texte.', supports: london, build: true },
  { brief: 'Première LVA, 3 séances sur Ellis Island et le rêve américain.' },
  { brief: 'Terminale LVA : prépare l’unité 9 en 3 séances, garde les deux vidéos et le texte de la page 140 ensemble.', supports: manual, grouped: true, build: true },
  { brief: 'Terminale technologique LVA, 2 séances sans document sur le référendum écossais.' },
  { brief: '5e LVA, 3 séances sur la nourriture au Royaume-Uni.', ask: 'Propose une activité de médiation pour la séance 2.' },
  { brief: 'Seconde LVA, 3 séances sur les réseaux sociaux.', ask: 'Remplace la séance 2 par une activité d’écoute sur un podcast court.', expect: 'proposal' },
  { brief: 'Seconde LVA sur la publicité.', agentFirst: 'Prépare-moi une séquence de 3 séances sur la publicité, avec une tâche finale orale.', expect: 'plan' },
  { brief: '6e LVA, 3 séances sur Halloween.', build: true, ask: 'Sur la fiche élève, simplifie les consignes de la séance 1.', document: 'student', expect: 'documentDraft' },
  { brief: 'Terminale LVA, 3 séances sur le Brexit.', ask: 'Trouve un document authentique récent sur le Brexit à étudier.', expect: 'search' }
]

const french = /\b(séance|élèves|les|des|une|avec|pour)\b|[éèêàùç]/i
const urls = text => [...String(text).matchAll(/https?:\/\/[^\s<>)\]"'`,]+/g)].map(m => m[0].replace(/[.,;:!?)}\]]+$/, ''))
const timed = async (fn) => { const start = performance.now(); const value = await fn(); return [value, Math.round(performance.now() - start)] }

async function play(n, scenario) {
  const events = []
  const service = studioService(store, { onEvent: e => events.push(e) })
  const call = (action, args) => service(action, { workspace, ...args })
  const row = { n, ok: true, notes: [] }
  const check = (condition, note) => { if (!condition) { row.ok = false; row.notes.push(note) } }
  let course = await call('create_course', { brief: scenario.brief, supports: scenario.supports })
  if (scenario.agentFirst) {
    let ms
    ;[course, ms] = await timed(() => call('discuss_course', { id: course.id, revision: course.revision, message: scenario.agentFirst, engine: 'model' }))
    row.agent_ms = ms
    check(course.plan, 'agent did not create the first plan')
  } else {
    let ms
    ;[course, ms] = await timed(() => call('plan_course', { id: course.id, revision: course.revision, engine: 'model' }))
    row.plan_ms = ms
  }
  const plan = course.plan
  if (plan) {
    check(plan.lessons.length === course.profile.count, `lessons ${plan.lessons.length}/${course.profile.count}`)
    check(plan.lessons.every(l => l.goal && l.activity), 'empty goal or activity')
    check(!french.test(plan.lessons.map(l => l.title).join(' ') + plan.question), 'French in English fields')
    check(!course.supports.length ? plan.lessons.every(l => l.input) : true, 'lesson without support lacks a language example')
    check(events.some(e => e.type === 'plan'), 'no live plan sketch')
    if (scenario.grouped) {
      const lesson = plan.lessons.find(l => supportIds(l).includes('unit9-0'))
      check(lesson && supportIds(lesson).slice(0, 3).join() === 'unit9-0,unit9-1,unit9-2', 'page 140 split or reordered')
    }
    row.question = plan.question
    row.titles = plan.lessons.map(l => l.title)
  }
  if (scenario.build && plan) {
    let ms
    ;[course, ms] = await timed(() => call('build_course', { id: course.id, revision: course.revision, confirmed: true, engine: 'model' }))
    row.build_ms = ms
    check(!/corrigé/i.test(course.documents.student), 'answer key on the student sheet')
    check(events.some(e => e.type === 'progress'), 'no build progress')
    const allowed = new Set([...course.supports.map(s => s.url), ...urls(course.documents.teacher.split('## Repères officiels')[1] ?? '')])
    check(urls(course.documents.student + course.documents.teacher).every(u => allowed.has(u)), 'invented URL in sheets')
  }
  if (scenario.ask) {
    const before = course
    let result, ms
    ;[result, ms] = await timed(() => call('discuss_course', { id: course.id, revision: course.revision, message: scenario.ask, document: scenario.document, engine: 'model' }))
    row.agent_ms = ms
    const reply = result.messages.at(-1).text
    row.reply = reply.slice(0, 160)
    check(urls(reply).every(u => !/lien non vérifié/.test(u)), 'unverified link')
    check(JSON.stringify(result.plan) === JSON.stringify(before.plan) && JSON.stringify(result.documents) === JSON.stringify(before.documents), 'discussion modified the course')
    if (scenario.expect === 'proposal') check(result.proposal?.plan && result.proposal.revision === result.revision, 'no plan proposal')
    if (scenario.expect === 'documentDraft') check(result.documentDraft?.kind === 'student', 'no worksheet draft')
    if (scenario.expect === 'search') check(events.some(e => e.type === 'status' && /Recherche/.test(e.label)), 'search tool not used')
  }
  return row
}

const rows = []
for (const [i, scenario] of scenarios.entries()) {
  if (only && !only.includes(i + 1)) continue
  try {
    rows.push(await play(i + 1, scenario))
  } catch (error) {
    rows.push({ n: i + 1, ok: false, notes: [error?.message ?? String(error)] })
  }
  const r = rows.at(-1)
  console.log(`${r.ok ? 'PASS' : 'FAIL'} #${r.n} plan ${r.plan_ms ?? '-'} ms · build ${r.build_ms ?? '-'} ms · agent ${r.agent_ms ?? '-'} ms ${r.notes.join(' ; ')}`)
  if (r.question) console.log(`     ${r.question} | ${r.titles.join(' / ')}`)
  if (r.reply) console.log(`     ${r.reply.replace(/\s+/g, ' ')}`)
}
const median = key => { const v = rows.map(r => r[key]).filter(Boolean).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : undefined }
console.log(JSON.stringify({ passed: rows.filter(r => r.ok).length, total: rows.length, median_ms: { plan: median('plan_ms'), build: median('build_ms'), agent: median('agent_ms') } }))
store.close()
fs.rmSync(home, { recursive: true, force: true })
