import { bigint, bigserial, index, integer, json, pgTable, primaryKey, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core'
import type { Course, Summary } from '../studio/contract.js'

export const people = pgTable('people', {
  id: uuid().primaryKey(),
  realm: text().notNull(),
  subject: text().notNull(),
  name: text().notNull(),
  email: text(),
  theme: text().notNull().default('light')
}, t => [unique().on(t.realm, t.subject)])

const owner = () => uuid().notNull().references(() => people.id)
const millis = () => bigint({ mode: 'number' }).notNull()

export const spaces = pgTable('spaces', {
  owner: owner(),
  name: text().notNull(),
  id: uuid().notNull().unique(),
  position: bigserial({ mode: 'number' }).notNull()
}, t => [primaryKey({ columns: [t.owner, t.name] })])

export const logins = pgTable('logins', {
  digest: text().primaryKey(),
  realm: text().notNull(),
  until: millis(),
  data: text().notNull()
}, t => [index().on(t.until)])

export const sessions = pgTable('sessions', {
  digest: text().primaryKey(),
  owner: owner(),
  until: millis(),
  marker: uuid().notNull()
}, t => [index().on(t.until)])

export const agentKeys = pgTable('agent_keys', {
  id: uuid().primaryKey(),
  digest: text().notNull().unique(),
  owner: owner(),
  name: text().notNull(),
  created: millis(),
  until: millis()
}, t => [index().on(t.owner, t.created)])

export const courses = pgTable('courses', {
  workspace: text().notNull(),
  id: uuid().notNull(),
  revision: integer().notNull(),
  summary: json().$type<Summary>().notNull(),
  data: json().$type<Course>().notNull()
}, t => [primaryKey({ columns: [t.workspace, t.id] })])

export const imports = pgTable('sqlite_imports', {
  home: text().primaryKey(),
  importedAt: timestamp('imported_at', { withTimezone: true }).notNull().defaultNow()
})
