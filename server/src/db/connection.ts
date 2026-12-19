import fs from 'node:fs'
import path from 'node:path'
import { eq, sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'
import { vulcainHome } from '../config.js'
import { defaultLog } from '../logging.js'
import { imports } from './schema.js'

export const sqliteFiles = () => ({
  accounts: path.join(vulcainHome(), 'accounts', 'accounts.sqlite'),
  studio: path.join(vulcainHome(), 'studio.sqlite')
})

export function postgres() {
  const { VULCAIN_DATABASE, PGHOST, PGDATABASE, PGUSER, PGSSLROOTCERT, VULCAIN_PG_PASSWORD_FILE } = process.env
  if (VULCAIN_DATABASE !== 'postgres' || !PGHOST || !PGDATABASE || !PGUSER) {
    throw new Error('Configuration PostgreSQL incomplète.')
  }
  const pool = new Pool({
    application_name: 'vulcain', max: 5, connectionTimeoutMillis: 2000, idleTimeoutMillis: 60000,
    password: VULCAIN_PG_PASSWORD_FILE ? fs.readFileSync(VULCAIN_PG_PASSWORD_FILE, 'utf8') : undefined,
    statement_timeout: 10000, allowExitOnIdle: true,
    ssl: PGHOST.startsWith('/') ? false : {
      rejectUnauthorized: true, ca: PGSSLROOTCERT ? fs.readFileSync(PGSSLROOTCERT) : undefined
    }
  })
  pool.on('error', error => defaultLog('warn', 'database.error', { stage: 'storage' }, error))
  return drizzle(pool)
}

export type Postgres = ReturnType<typeof postgres>

export async function openDatabase() {
  const mode = process.env.VULCAIN_DATABASE ?? 'sqlite'
  if (mode === 'sqlite') return
  const db = postgres()
  try {
    const [imported] = await db.select().from(imports).where(eq(imports.home, vulcainHome()))
    if (!imported && Object.values(sqliteFiles()).some(file => fs.existsSync(file))) {
      throw new Error('Import SQLite requis avant le démarrage.')
    }
    return db
  } catch (error) {
    await db.$client.end()
    throw error
  }
}

export async function checkDatabase(db?: Postgres) {
  if (db) await db.execute(sql`select 1`)
}
