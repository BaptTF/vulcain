import { createHash, randomBytes, randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { FastifyRequest } from 'fastify'
import { loadConfig, vulcainHome, type WorkspaceDef } from './config.js'

export const sessionSeconds = 8 * 60 * 60
export const loginSeconds = 10 * 60
const random = () => randomBytes(32).toString('base64url')
const hash = (value: string) => createHash('sha256').update(value).digest('hex')
const expires = (seconds: number) => Date.now() + seconds * 1000

type User = { id: string; name: string; email?: string }
type Login = { state: string; nonce: string; verifier: string; destination: string; loginId?: string }
type Session = { digest: string; marker: string; until: number; owner: string }
type Account = {
  user: User
  theme: 'dark' | 'light'
  workspaces: WorkspaceDef[]
}

declare module 'fastify' {
  interface FastifyRequest {
    account?: Account
    session?: Session
    accounts?: Accounts
  }
}

export const workspaceConfig = (request: FastifyRequest) => request.account ?? loadConfig()

export class Accounts {
  private db: DatabaseSync
  private home: string
  private scope: string

  constructor(issuer: string, client: string) {
    this.home = path.join(vulcainHome(), 'accounts')
    this.scope = JSON.stringify([issuer, client])
    fs.mkdirSync(this.home, { recursive: true, mode: 0o700 })
    this.db = new DatabaseSync(path.join(this.home, 'accounts.sqlite'))
    this.db.exec(`
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS people (
        id TEXT PRIMARY KEY, realm TEXT NOT NULL, subject TEXT NOT NULL, name TEXT NOT NULL,
        email TEXT, theme TEXT NOT NULL DEFAULT 'light', UNIQUE(realm,subject)
      );
      CREATE TABLE IF NOT EXISTS spaces (
        owner TEXT NOT NULL REFERENCES people, name TEXT NOT NULL, id TEXT NOT NULL UNIQUE, PRIMARY KEY(owner,name)
      );
      CREATE TABLE IF NOT EXISTS logins (
        digest TEXT PRIMARY KEY, realm TEXT NOT NULL, until INTEGER NOT NULL, data TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS sessions (
        digest TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES people, until INTEGER NOT NULL, marker TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS agent_keys (
        id TEXT PRIMARY KEY, digest TEXT UNIQUE NOT NULL, owner TEXT NOT NULL REFERENCES people,
        name TEXT NOT NULL, created INTEGER NOT NULL, until INTEGER NOT NULL
      )
    `)
  }

  begin(login: Login) {
    const id = random()
    const now = Date.now()
    this.db.prepare('DELETE FROM logins WHERE until <= ?').run(now)
    this.db.prepare('DELETE FROM sessions WHERE until <= ?').run(now)
    this.db.prepare('INSERT INTO logins VALUES (?, ?, ?, ?)').run(hash(id), this.scope, expires(loginSeconds), JSON.stringify(login))
    return id
  }

  consume(id: string): Login | undefined {
    const row = this.db.prepare('DELETE FROM logins WHERE digest = ? AND realm = ? AND until > ? RETURNING data').get(hash(id), this.scope, Date.now())
    if (row) return JSON.parse(String(row.data))
  }

  signIn(subject: string, name: string, email?: string) {
    const row = this.db.prepare(`INSERT INTO people (id, realm, subject, name, email) VALUES (?,?,?,?,?)
      ON CONFLICT(realm, subject) DO UPDATE SET name=excluded.name, email=excluded.email RETURNING id`)
      .get(randomUUID(), this.scope, subject, name, email ?? null)!
    const owner = String(row.id)
    if (!this.db.prepare('SELECT 1 FROM spaces WHERE owner = ?').get(owner)) this.createSpace(owner, 'Notes')
    const token = random()
    this.db.prepare('INSERT INTO sessions VALUES (?,?,?,?)').run(hash(token), owner, expires(sessionSeconds), randomUUID())
    return { token, owner }
  }

  session(token?: string) {
    if (!token) return
    return this.db.prepare(`SELECT s.* FROM sessions s JOIN people p ON p.id=s.owner
      WHERE s.digest=? AND p.realm=? AND s.until>?`).get(hash(token), this.scope, Date.now()) as Session | undefined
  }

  logout(session: Session) {
    this.db.prepare('DELETE FROM sessions WHERE digest = ?').run(session.digest)
  }

  account(owner: string): Account {
    const user = this.db.prepare('SELECT name, email, theme FROM people WHERE id = ? AND realm = ?').get(owner, this.scope)!
    const spaces = this.db.prepare('SELECT name,id FROM spaces WHERE owner = ? ORDER BY rowid').all(owner)
    return {
      user: { id: owner, name: String(user.name), email: user.email ? String(user.email) : undefined },
      theme: user.theme === 'dark' ? 'dark' : 'light',
      workspaces: spaces.map(s => ({ name: String(s.name), path: path.join(this.home, owner, String(s.id)) }))
    }
  }

  theme(owner: string, value: 'light' | 'dark') {
    this.db.prepare('UPDATE people SET theme=? WHERE id=?').run(value, owner)
  }

  createSpace(owner: string, name: string) {
    const id = randomUUID()
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const added = this.db.prepare('INSERT INTO spaces VALUES (?,?,?) ON CONFLICT(owner,name) DO NOTHING').run(owner, name, id)
      if (added.changes) fs.mkdirSync(path.join(this.home, owner, id), { recursive: true, mode: 0o700 })
      this.db.exec('COMMIT')
      return !!added.changes
    } catch (e) {
      this.db.exec('ROLLBACK')
      throw e
    }
  }

  keys(owner: string) {
    return this.db.prepare('SELECT id,name,created,until FROM agent_keys WHERE owner=? AND until>? ORDER BY created DESC').all(owner, Date.now())
  }

  issue(owner: string, name: string) {
    const token = `vul_${random()}`
    const id = randomUUID()
    const until = expires(90 * 24 * 3600)
    this.db.prepare('INSERT INTO agent_keys VALUES (?,?,?,?,?,?)').run(id, hash(token), owner, name, Date.now(), until)
    return { id, token }
  }

  byKey(token?: string) {
    if (!token) return
    const key = this.db.prepare(`SELECT k.owner, k.id FROM agent_keys k JOIN people p ON p.id=k.owner
      WHERE k.digest=? AND p.realm=? AND k.until>?`).get(hash(token), this.scope, Date.now())
    if (key) return { account: this.account(String(key.owner)), keyId: String(key.id) }
  }

  revoke(owner: string, id: string) {
    return !!this.db.prepare('DELETE FROM agent_keys WHERE id=? AND owner=?').run(id, owner).changes
  }

  close() {
    this.db.close()
  }
}
