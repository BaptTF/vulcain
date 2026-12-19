import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { isDeepStrictEqual } from 'node:util'
import { sql } from 'drizzle-orm'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { vulcainHome } from '../config.js'
import { defaultLog } from '../logging.js'
import { postgres, sqliteFiles, type Postgres } from './connection.js'
import { agentKeys, courses, imports, logins, people, sessions, spaces } from './schema.js'

function readSource<T>(file: string, read: (db: DatabaseSync) => T) {
  const source = new DatabaseSync(file, { readOnly: true })
  try {
    source.exec('BEGIN')
    if (source.prepare('PRAGMA integrity_check').get()?.integrity_check !== 'ok' ||
      source.prepare('PRAGMA foreign_key_check').get()) throw new Error('Invalid SQLite source')
    return read(source)
  } finally {
    source.close()
  }
}

function sourceRows() {
  const files = sqliteFiles()
  const accounts = readSource(files.accounts, db => ({
    people: db.prepare('SELECT * FROM people ORDER BY id').all() as typeof people.$inferSelect[],
    spaces: db.prepare('SELECT * FROM spaces ORDER BY rowid').all() as typeof spaces.$inferInsert[],
    logins: db.prepare('SELECT * FROM logins ORDER BY digest').all() as typeof logins.$inferSelect[],
    sessions: db.prepare('SELECT * FROM sessions ORDER BY digest').all() as typeof sessions.$inferSelect[],
    agentKeys: db.prepare('SELECT * FROM agent_keys ORDER BY id').all() as typeof agentKeys.$inferSelect[]
  }))
  for (const space of accounts.spaces) {
    if (!fs.statSync(path.join(vulcainHome(), 'accounts', space.owner, space.id)).isDirectory()) {
      throw new Error('Missing workspace')
    }
  }
  const sequences = readSource(files.studio, db => db.prepare('SELECT * FROM courses ORDER BY workspace, id').all().map(row => {
    const course: typeof courses.$inferSelect = {
      workspace: String(row.workspace), id: String(row.id), revision: Number(row.revision),
      data: JSON.parse(String(row.data)), summary: JSON.parse(String(row.summary))
    }
    for (const value of [course.summary, course.data]) {
      if (value.id !== course.id || value.revision !== course.revision) throw new Error('Inconsistent revision')
    }
    return course
  }))
  return { ...accounts, courses: sequences }
}

async function importSqlite(db: Postgres, dryRun: boolean) {
  const source = sourceRows()
  const checked = new Error('Dry run')
  const counts = Object.fromEntries(Object.entries(source).map(([name, rows]) => [name, rows.length]))
  try {
    await db.transaction(async tx => {
      await tx.execute(sql`lock table ${imports}, ${people}, ${spaces}, ${logins}, ${sessions}, ${agentKeys}, ${courses} in exclusive mode`)
      for (const table of [imports, people, spaces, logins, sessions, agentKeys, courses]) {
        if (await tx.$count(table)) throw new Error('Nonempty target')
      }
      if (source.people.length) await tx.insert(people).values(source.people)
      if (source.spaces.length) await tx.insert(spaces).values(source.spaces)
      if (source.logins.length) await tx.insert(logins).values(source.logins)
      if (source.sessions.length) await tx.insert(sessions).values(source.sessions)
      if (source.agentKeys.length) await tx.insert(agentKeys).values(source.agentKeys)
      if (source.courses.length) await tx.insert(courses).values(source.courses)
      const copied = {
        people: await tx.select().from(people).orderBy(people.id),
        spaces: await tx.select({ owner: spaces.owner, id: spaces.id, name: spaces.name }).from(spaces).orderBy(spaces.position),
        logins: await tx.select().from(logins).orderBy(logins.digest),
        sessions: await tx.select().from(sessions).orderBy(sessions.digest),
        agentKeys: await tx.select().from(agentKeys).orderBy(agentKeys.id),
        courses: await tx.select().from(courses).orderBy(sql`${courses.workspace} collate "C"`, courses.id)
      }
      if (!isDeepStrictEqual(copied, JSON.parse(JSON.stringify(source)))) throw new Error('Import mismatch')
      await tx.insert(imports).values({ home: vulcainHome() })
      if (dryRun) throw checked
    })
  } catch (error) {
    if (error !== checked) throw error
  }
  console.log(JSON.stringify({ verified: true, dryRun, counts }))
}

async function main() {
  const [mode, ...extra] = process.argv.slice(2)
  if (extra.length || mode && !['--check-sqlite', '--import-sqlite'].includes(mode)) throw new Error('Invalid option')
  const db = postgres()
  try {
    await migrate(db, { migrationsFolder: path.resolve(import.meta.dirname, '../../drizzle') })
    if (mode) await importSqlite(db, mode === '--check-sqlite')
  } finally {
    await db.$client.end()
  }
}

main().catch(error => {
  defaultLog('error', 'database.migration_failed', { stage: 'storage' }, error)
  process.exitCode = 1
})
