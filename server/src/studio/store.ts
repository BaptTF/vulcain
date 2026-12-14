import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expandHome, findWorkspace, loadConfig, resolveInWorkspace, vulcainHome, type WorkspaceConfig } from '../config.js'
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

export function exportDocuments(db: CourseStore, workspace: string, course: Course, format: Input<'export_documents'>['format'] = 'markdown'): Copies {
  const { documents } = course
  if (!documents || course.outdated) throw new StudioError(409, 'Construisez des fiches à jour avant de les copier.')
  const ws = { name: workspace, root: db.root(workspace) }
  const title = course.title.replace(/[^\p{Letter}\p{Number} -]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 48)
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

export class CourseStore {
  private db: DatabaseSync

  constructor(private config?: WorkspaceConfig, db?: DatabaseSync) {
    if (db) {
      this.db = db
      return
    }
    fs.mkdirSync(vulcainHome(), { recursive: true })
    this.db = new DatabaseSync(path.join(vulcainHome(), 'studio.sqlite'))
    this.db.exec(`
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS courses (
        workspace TEXT NOT NULL, id TEXT NOT NULL, revision INTEGER NOT NULL,
        summary TEXT NOT NULL, data TEXT NOT NULL,
        PRIMARY KEY (workspace, id)
      )`)
  }

  scoped(config: WorkspaceConfig) {
    return new CourseStore(config, this.db)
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

  list(workspace: string): Summary[] {
    const rows = this.db.prepare('SELECT summary FROM courses WHERE workspace = ?').all(this.root(workspace))
    return rows.map(row => JSON.parse(String(row.summary)) as Summary).sort((a, b) => b.updated.localeCompare(a.updated))
  }

  get({ workspace, id, revision }: { workspace: string; id: string; revision?: number }): Course {
    const row = this.db.prepare('SELECT revision, data FROM courses WHERE workspace = ? AND id = ?').get(this.root(workspace), id)
    if (!row) throw new StudioError(404, 'Séquence introuvable.')
    if (revision !== undefined && row.revision !== revision) {
      annotate({ revision: Number(row.revision) })
      throw conflict()
    }
    return JSON.parse(String(row.data))
  }

  create(workspace: string, fields: Pick<Course, 'title' | 'brief' | 'profile' | 'supports'>) {
    validateProfile(fields.profile)
    const course: Course = {
      ...fields, id: randomUUID(), revision: 1, updated: new Date().toISOString(), archived: false, messages: []
    }
    this.db.prepare('INSERT INTO courses (workspace, id, revision, summary, data) VALUES (?, ?, ?, ?, ?)')
      .run(this.root(workspace), course.id, course.revision, JSON.stringify(summary(course)), JSON.stringify(course))
    return course
  }

  save(workspace: string, previous: Course, fields: Partial<Course>) {
    const course = { ...previous, ...fields, revision: previous.revision + 1, updated: new Date().toISOString() }
    validateProfile(course.profile)
    const result = this.db.prepare('UPDATE courses SET revision = ?, summary = ?, data = ? WHERE workspace = ? AND id = ? AND revision = ?')
      .run(course.revision, JSON.stringify(summary(course)), JSON.stringify(course), this.root(workspace), previous.id, previous.revision)
    if (!result.changes) throw conflict()
    return course
  }

  close() {
    this.db.close()
  }
}
