import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { and, eq } from 'drizzle-orm'
import { expandHome, findWorkspace, loadConfig, resolveInWorkspace, vulcainHome, type WorkspaceConfig } from '../config.js'
import { sqliteFiles, type Postgres } from '../db/connection.js'
import { courses } from '../db/schema.js'
import { annotate, reference, type Fields } from '../logging.js'
import type { Copies, Course, Documents, Input, Summary } from './contract.js'
import { docKinds, firstSchoolYear, gradeName, languagesFor } from './curriculum.js'
import { copyName } from './documents.js'
import { wordDocument } from './docx.js'

export class StudioError extends Error {
  constructor(readonly statusCode: number, message: string, readonly reason?: Fields['reason']) {
    super(message)
  }
}

const conflict = () => new StudioError(409, 'Cette séquence a été modifiée ailleurs. Rouvrez-la pour charger la dernière version.', 'revision_conflict')

export function validateProfile({ grade, year, language }: Course['profile']) {
  if (!languagesFor(grade).includes(language)) throw new StudioError(400, 'Au collège, choisissez LVA ou LVB. La LVC concerne le lycée.')
  const start = firstSchoolYear(grade)
  if (year < start) throw new StudioError(400, `Le programme de ${gradeName[grade].toLowerCase()} présenté ici s’applique à partir de la rentrée ${start}.`)
}

const fileTitle = (title: string) => title.replace(/[^\p{Letter}\p{Number} -]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 48)

export function exportDocuments(db: CourseStore, workspace: string, course: Course, format: Input<'export_documents'>['format'] = 'markdown'): Copies {
  const { documents } = course
  if (!documents || course.outdated) throw new StudioError(409, 'Construisez des fiches à jour avant de les copier.')
  const ws = { name: workspace, root: db.root(workspace) }
  const title = fileTitle(course.title)
  const copies = docKinds.map(kind => ({
    kind, filename: copyName(kind, format === 'docx' ? 'docx' : 'md'),
    data: format === 'docx' ? wordDocument(documents[kind], kind) : documents[kind]
  }))
  const folder = fs.mkdtempSync(resolveInWorkspace(ws, `Cours - ${title || 'Anglais'} - `))
  const files: Documents = { teacher: '', student: '', assessment: '' }
  for (const { kind, filename, data } of copies) {
    fs.writeFileSync(path.join(folder, filename), data, { flag: 'wx', mode: 0o600 })
    files[kind] = `${path.basename(folder)}/${filename}`
  }
  annotate({ bytes: copies.reduce((total, copy) => total + Buffer.byteLength(copy.data), 0) })
  return { folder: path.basename(folder), files }
}

export function summary(course: Course): Summary {
  const { id, revision, title, profile, archived, updated, outdated, plan, documents } = course
  return {
    id, revision, title, profile, archived, updated, outdated,
    axes: plan?.angles.map(a => a.axis) ?? [],
    stage: documents && !outdated ? 'Cours' : plan ? 'Plan' : 'Discussion'
  }
}

export async function savePdf(root: string, workspace: string, title: string, file: Buffer) {
  const filename = `${fileTitle(title) || 'Document'} - ${randomUUID()}.pdf`
  const target = resolveInWorkspace({ root, name: workspace, private: true }, filename)
  await fs.promises.writeFile(target, file, { flag: 'wx', mode: 0o600 })
  annotate({ bytes: file.length, format: 'pdf', file_ref: reference(target) })
  return filename
}

export class CourseStore {
  private db: DatabaseSync | Postgres

  constructor(db?: Postgres | DatabaseSync, private config?: WorkspaceConfig) {
    if (db) {
      this.db = db
      return
    }
    fs.mkdirSync(vulcainHome(), { recursive: true })
    this.db = new DatabaseSync(sqliteFiles().studio)
    this.db.exec(`
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS courses (
        workspace TEXT NOT NULL, id TEXT NOT NULL, revision INTEGER NOT NULL,
        summary TEXT NOT NULL, data TEXT NOT NULL,
        PRIMARY KEY (workspace, id)
      )`)
  }

  scoped(config: WorkspaceConfig) {
    return new CourseStore(this.db, config)
  }

  workspaces() {
    return (this.config ?? loadConfig()).workspaces.map(w => w.name).filter(name => name !== '__config__')
  }

  root(workspace: string) {
    const config = this.config ?? loadConfig()
    const ws = findWorkspace(config, workspace)
    if (!ws || ws.name === '__config__' || (config.configWorkspace && path.resolve(ws.root) === path.resolve(expandHome(config.configWorkspace)))) {
      throw new StudioError(404, 'Espace de travail introuvable.')
    }
    const root = path.resolve(ws.root)
    annotate({ workspace_ref: reference(root) })
    return root
  }

  async list(workspace: string): Promise<Summary[]> {
    const root = this.root(workspace)
    const summaries = this.db instanceof DatabaseSync
      ? this.db.prepare('SELECT summary FROM courses WHERE workspace = ?').all(root).map(row => JSON.parse(String(row.summary)) as Summary)
      : (await this.db.select({ summary: courses.summary }).from(courses).where(eq(courses.workspace, root))).map(row => row.summary)
    return summaries.sort((a, b) => b.updated.localeCompare(a.updated))
  }

  async get({ workspace, id, revision }: { workspace: string; id: string; revision?: number }): Promise<Course> {
    const root = this.root(workspace)
    const row = this.db instanceof DatabaseSync
      ? this.db.prepare('SELECT revision, data FROM courses WHERE workspace = ? AND id = ?').get(root, id) as { revision: number; data: string } | undefined
      : (await this.db.select({ revision: courses.revision, data: courses.data }).from(courses)
        .where(and(eq(courses.workspace, root), eq(courses.id, id))))[0]
    if (!row) throw new StudioError(404, 'Séquence introuvable.')
    if (revision !== undefined && row.revision !== revision) {
      annotate({ revision: Number(row.revision) })
      throw conflict()
    }
    return typeof row.data === 'string' ? JSON.parse(row.data) : row.data
  }

  async create(workspace: string, fields: Pick<Course, 'title' | 'brief' | 'profile' | 'supports'>) {
    validateProfile(fields.profile)
    const course: Course = {
      ...fields, id: randomUUID(), revision: 1, updated: new Date().toISOString(), archived: false, messages: []
    }
    const root = this.root(workspace)
    if (this.db instanceof DatabaseSync) {
      this.db.prepare('INSERT INTO courses (workspace, id, revision, summary, data) VALUES (?, ?, ?, ?, ?)')
        .run(root, course.id, course.revision, JSON.stringify(summary(course)), JSON.stringify(course))
    } else {
      await this.db.insert(courses).values({ workspace: root, id: course.id, revision: course.revision, summary: summary(course), data: course })
    }
    return course
  }

  async save(workspace: string, previous: Course, fields: Partial<Course>) {
    const course = { ...previous, ...fields, revision: previous.revision + 1, updated: new Date().toISOString() }
    validateProfile(course.profile)
    const root = this.root(workspace)
    const changed = this.db instanceof DatabaseSync
      ? this.db.prepare('UPDATE courses SET revision = ?, summary = ?, data = ? WHERE workspace = ? AND id = ? AND revision = ?')
        .run(course.revision, JSON.stringify(summary(course)), JSON.stringify(course), root, previous.id, previous.revision).changes
      : (await this.db.update(courses).set({ revision: course.revision, summary: summary(course), data: course })
        .where(and(eq(courses.workspace, root), eq(courses.id, previous.id), eq(courses.revision, previous.revision)))).rowCount
    if (!changed) throw conflict()
    return course
  }

  close() {
    if (this.db instanceof DatabaseSync) this.db.close()
  }
}
