import { createHash, randomBytes, randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { and, desc, eq, gt, lte } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import type { FastifyRequest } from 'fastify'
import { loadConfig, vulcainHome, type WorkspaceDef } from './config.js'
import { sqliteFiles, type Postgres } from './db/connection.js'
import { agentKeys, logins, people, sessions, spaces } from './db/schema.js'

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

const identity = {
  owner: people.id, name: people.name, email: people.email, theme: people.theme,
  space: spaces.name, spaceId: spaces.id
}
type Identity = { owner: string; name: string; email: string | null; theme: string; space: string; spaceId: string }

export class Accounts {
  private db: DatabaseSync | Postgres
  private home: string
  private scope: string

  constructor(issuer: string, client: string, db?: Postgres) {
    this.home = path.join(vulcainHome(), 'accounts')
    this.scope = JSON.stringify([issuer, client])
    fs.mkdirSync(this.home, { recursive: true, mode: 0o700 })
    if (db) {
      this.db = db
      return
    }
    this.db = new DatabaseSync(sqliteFiles().accounts)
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

  async begin(login: Login) {
    const id = random()
    const now = Date.now()
    const row = { digest: hash(id), realm: this.scope, until: expires(loginSeconds), data: JSON.stringify(login) }
    if (this.db instanceof DatabaseSync) {
      this.db.prepare('DELETE FROM logins WHERE until <= ?').run(now)
      this.db.prepare('DELETE FROM sessions WHERE until <= ?').run(now)
      this.db.prepare('DELETE FROM agent_keys WHERE until <= ?').run(now)
      this.db.prepare('INSERT INTO logins VALUES (?, ?, ?, ?)').run(row.digest, row.realm, row.until, row.data)
    } else {
      await this.db.delete(logins).where(lte(logins.until, now))
      await this.db.delete(sessions).where(lte(sessions.until, now))
      await this.db.delete(agentKeys).where(lte(agentKeys.until, now))
      await this.db.insert(logins).values(row)
    }
    return id
  }

  async consume(id: string): Promise<Login | undefined> {
    const row = this.db instanceof DatabaseSync
      ? this.db.prepare('DELETE FROM logins WHERE digest = ? AND realm = ? AND until > ? RETURNING data').get(hash(id), this.scope, Date.now())
      : (await this.db.delete(logins).where(and(eq(logins.digest, hash(id)), eq(logins.realm, this.scope), gt(logins.until, Date.now())))
        .returning({ data: logins.data }))[0]
    if (row) return JSON.parse(String(row.data))
  }

  async signIn(subject: string, name: string, email?: string) {
    const token = random()
    const session = { digest: hash(token), until: expires(sessionSeconds), marker: randomUUID() }
    if (this.db instanceof DatabaseSync) {
      const row = this.db.prepare(`INSERT INTO people (id, realm, subject, name, email) VALUES (?,?,?,?,?)
        ON CONFLICT(realm, subject) DO UPDATE SET name=excluded.name, email=excluded.email RETURNING id`)
        .get(randomUUID(), this.scope, subject, name, email ?? null)!
      const owner = String(row.id)
      if (!this.db.prepare('SELECT 1 FROM spaces WHERE owner = ?').get(owner)) await this.createSpace(owner, 'Notes')
      this.db.prepare('INSERT INTO sessions VALUES (?,?,?,?)').run(session.digest, owner, session.until, session.marker)
      return { token, owner }
    }
    return this.db.transaction(async tx => {
      const profile = { name, email: email ?? null }
      const [{ owner }] = await tx.insert(people).values({ id: randomUUID(), realm: this.scope, subject, ...profile })
        .onConflictDoUpdate({ target: [people.realm, people.subject], set: profile }).returning({ owner: people.id })
      if (!await tx.$count(spaces, eq(spaces.owner, owner))) await this.addSpace(tx, owner, 'Notes')
      await tx.insert(sessions).values({ ...session, owner })
      return { token, owner }
    })
  }

  async session(token?: string) {
    if (!token) return
    const digest = hash(token)
    const rows = this.db instanceof DatabaseSync
      ? this.db.prepare(`SELECT s.*, p.name, p.email, p.theme, w.name AS space, w.id AS spaceId
          FROM sessions s JOIN people p ON p.id=s.owner JOIN spaces w ON w.owner=p.id
          WHERE s.digest=? AND p.realm=? AND s.until>? ORDER BY w.rowid`).all(digest, this.scope, Date.now()) as (Identity & Session)[]
      : await this.db.select({ ...identity, marker: sessions.marker, until: sessions.until }).from(sessions)
        .innerJoin(people, eq(people.id, sessions.owner)).innerJoin(spaces, eq(spaces.owner, people.id))
        .where(and(eq(sessions.digest, digest), eq(people.realm, this.scope), gt(sessions.until, Date.now()))).orderBy(spaces.position)
    if (!rows.length) return
    const { owner, marker, until } = rows[0]
    return { owner, marker, until, digest, account: this.account(rows) }
  }

  async logout(session: Session) {
    if (this.db instanceof DatabaseSync) this.db.prepare('DELETE FROM sessions WHERE digest = ?').run(session.digest)
    else await this.db.delete(sessions).where(eq(sessions.digest, session.digest))
  }

  private account(rows: Identity[]): Account {
    const { owner, name, email, theme } = rows[0]
    return {
      user: { id: owner, name, email: email || undefined },
      theme: theme === 'dark' ? 'dark' : 'light',
      workspaces: rows.map(s => ({ name: s.space, path: path.join(this.home, owner, s.spaceId) }))
    }
  }

  async theme(owner: string, value: 'light' | 'dark') {
    if (this.db instanceof DatabaseSync) this.db.prepare('UPDATE people SET theme=? WHERE id=?').run(value, owner)
    else await this.db.update(people).set({ theme: value }).where(eq(people.id, owner))
  }

  private async addSpace(tx: NodePgDatabase, owner: string, name: string) {
    const id = randomUUID()
    const result = await tx.insert(spaces).values({ owner, name, id }).onConflictDoNothing({ target: [spaces.owner, spaces.name] })
    if (!result.rowCount) return false
    await fs.promises.mkdir(path.join(this.home, owner, id), { recursive: true, mode: 0o700 })
    return true
  }

  async createSpace(owner: string, name: string) {
    if (!(this.db instanceof DatabaseSync)) return this.db.transaction(tx => this.addSpace(tx, owner, name))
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

  async keys(owner: string) {
    if (this.db instanceof DatabaseSync) {
      return this.db.prepare('SELECT id,name,created,until FROM agent_keys WHERE owner=? AND until>? ORDER BY created DESC').all(owner, Date.now())
    }
    const { id, name, created, until } = agentKeys
    return this.db.select({ id, name, created, until }).from(agentKeys)
      .where(and(eq(agentKeys.owner, owner), gt(until, Date.now()))).orderBy(desc(created))
  }

  async issue(owner: string, name: string) {
    const token = `vul_${random()}`
    const id = randomUUID()
    const until = expires(90 * 24 * 3600)
    const row = { id, digest: hash(token), owner, name, created: Date.now(), until }
    if (this.db instanceof DatabaseSync) {
      const inserted = this.db.prepare(`INSERT INTO agent_keys SELECT ?,?,?,?,?,?
        WHERE (SELECT COUNT(*) FROM agent_keys WHERE owner=? AND until>?)<10`)
        .run(id, row.digest, owner, name, row.created, until, owner, row.created)
      if (inserted.changes) return { id, token }
      return
    }
    return this.db.transaction(async tx => {
      await tx.select({ id: people.id }).from(people).where(eq(people.id, owner)).for('update')
      if (await tx.$count(agentKeys, and(eq(agentKeys.owner, owner), gt(agentKeys.until, row.created))) >= 10) return
      await tx.insert(agentKeys).values(row)
      return { id, token }
    })
  }

  async byKey(token?: string) {
    if (!token) return
    const rows = this.db instanceof DatabaseSync
      ? this.db.prepare(`SELECT k.owner, k.id AS keyId, p.name, p.email, p.theme, w.name AS space, w.id AS spaceId
          FROM agent_keys k JOIN people p ON p.id=k.owner JOIN spaces w ON w.owner=p.id
          WHERE k.digest=? AND p.realm=? AND k.until>? ORDER BY w.rowid`).all(hash(token), this.scope, Date.now()) as (Identity & { keyId: string })[]
      : await this.db.select({ ...identity, keyId: agentKeys.id }).from(agentKeys)
        .innerJoin(people, eq(people.id, agentKeys.owner)).innerJoin(spaces, eq(spaces.owner, people.id))
        .where(and(eq(agentKeys.digest, hash(token)), eq(people.realm, this.scope), gt(agentKeys.until, Date.now()))).orderBy(spaces.position)
    if (rows.length) return { account: this.account(rows), keyId: rows[0].keyId }
  }

  async revoke(owner: string, id: string) {
    if (this.db instanceof DatabaseSync) return !!this.db.prepare('DELETE FROM agent_keys WHERE id=? AND owner=?').run(id, owner).changes
    return !!(await this.db.delete(agentKeys).where(and(eq(agentKeys.id, id), eq(agentKeys.owner, owner)))).rowCount
  }

  close() {
    if (this.db instanceof DatabaseSync) this.db.close()
  }
}
