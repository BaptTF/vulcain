import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Accounts } from '../server/dist/accounts.js'
import { CourseStore } from '../server/dist/studio/store.js'
import { defaultProfile } from '../server/dist/studio/curriculum.js'

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vulcain-pg-'))
const home = path.join(root, 'home')
const cluster = path.join(root, 'data')
const user = 'vulcain_test'
const pg = { VULCAIN_DATABASE: 'postgres', PGHOST: root, PGDATABASE: 'postgres', PGUSER: user, PGPORT: '5432' }
const env = { ...process.env, VULCAIN_HOME: home, ...pg }
const run = (file, ...args) => execFileSync(process.execPath, [file, ...args], { env, stdio: 'inherit' })
const migrate = (...args) => run('server/dist/db/migrate.js', ...args)
const issuer = 'https://issuer.test'
process.env.VULCAIN_HOME = home
process.env.VULCAIN_DATABASE = 'sqlite'
const accounts = new Accounts(issuer, 'studio')
const flow = { state: 'test', nonce: 'nonce', verifier: 'verifier', destination: '/' }
const pending = await accounts.begin(flow)
const alice = await accounts.signIn('teacher-a', 'Alice')
const bob = await accounts.signIn('teacher-b', 'Bob')
await accounts.theme(alice.owner, 'dark')
await accounts.createSpace(alice.owner, 'Anglais')
const key = await accounts.issue(alice.owner, 'Test')
const store = new CourseStore()
const identity = await accounts.byKey(key.token)
const original = await store.scoped(identity.account).create('Notes', {
  title: 'Débat', brief: 'Should we go?', profile: defaultProfile(), supports: []
})
store.close()
accounts.close()
const sources = ['accounts/accounts.sqlite', 'studio.sqlite'].map(name => path.join(home, name))
const before = sources.map(file => fs.readFileSync(file))
execFileSync('initdb', ['-D', cluster, '-U', user, '--encoding=UTF8', '--no-locale', '--auth-local=trust', '--auth-host=reject'])
const ctl = (...args) => execFileSync('pg_ctl', ['-D', cluster, '-w', ...args])
ctl('-l', path.join(root, 'postgres.log'), '-o', `-c listen_addresses='' -k '${root}' -p 5432`, 'start')
try {
  migrate()
  const { openDatabase } = await import('../server/dist/db/connection.js')
  Object.assign(process.env, pg)
  process.env.VULCAIN_DATABASE = 'invalid'
  await assert.rejects(openDatabase(), /Configuration/)
  process.env.VULCAIN_DATABASE = 'postgres'
  await assert.rejects(openDatabase(), /SQLite/)
  migrate('--check-sqlite')
  await assert.rejects(openDatabase(), /SQLite/)
  migrate('--import-sqlite')
  const db = await openDatabase()
  assert.ok(db)
  try {
    const target = new Accounts(issuer, 'studio', db)
    const other = new Accounts(issuer, 'other', db)
    const session = await target.session(alice.token)
    const races = await Promise.all([target.createSpace(bob.owner, 'Cours'), target.createSpace(bob.owner, 'Cours')])
    assert.deepEqual(races.sort(), [false, true])
    const keys = await Promise.all(Array.from({ length: 11 }, (_, i) => target.issue(bob.owner, `key-${i}`)))
    assert.equal(keys.filter(Boolean).length, 10)
    assert.equal((await target.keys(bob.owner)).length, 10)
    assert.equal(session.account.user.id, alice.owner)
    assert.equal(session.account.theme, 'dark')
    assert.deepEqual(session.account.workspaces, identity.account.workspaces)
    assert.deepEqual(session.account.workspaces.map(w => w.name), ['Notes', 'Anglais'])
    assert.equal(await other.session(alice.token), undefined)
    assert.equal(await other.byKey(key.token), undefined)
    assert.equal((await target.byKey(key.token)).keyId, key.id)
    assert.deepEqual(await target.consume(pending), flow)
    assert.equal(await target.consume(pending), undefined)
    const courses = new CourseStore(db)
    const a = courses.scoped(session.account)
    const b = courses.scoped((await target.session(bob.token)).account)
    const ref = { workspace: 'Notes', id: original.id, revision: 1 }
    assert.deepEqual(await a.get(ref), original)
    assert.deepEqual(await b.list('Notes'), [])
    await assert.rejects(b.get(ref), { statusCode: 404 })
    const writes = await Promise.allSettled(['A', 'B'].map(title => a.save('Notes', original, { title })))
    assert.equal(writes.filter(r => r.status === 'fulfilled').length, 1)
    assert.equal(writes.find(r => r.status === 'rejected').reason.statusCode, 409)
    await assert.rejects(a.get(ref), { statusCode: 409 })
    assert.equal((await a.list('Notes'))[0].revision, 2)
    await target.revoke(alice.owner, key.id)
    await target.logout(session)
    assert.equal(await target.session(alice.token), undefined)
    assert.equal(await target.byKey(key.token), undefined)
    assert.throws(() => execFileSync(process.execPath, ['server/dist/db/migrate.js', '--import-sqlite'], { env, stdio: 'pipe' }))
    assert.equal((await a.list('Notes'))[0].revision, 2)
    assert.ok(sources.every((file, i) => before[i].equals(fs.readFileSync(file))))
    console.log('PASS SQLite import, isolation, session, key, workspace order, simultaneous updates and no reimport')
  } finally {
    await db.$client.end()
  }
  run('test/accounts.mjs')
  run('test/studio.mjs')
} finally {
  ctl('stop')
}
