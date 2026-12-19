import { detectDbDialect } from "./dialect";
import * as pgSchema from "./schema.pg";
import * as sqliteSchema from "./schema.sqlite";

/**
 * Runtime-selected schema matching `DATABASE_URL` (`sqlite` default, `pg` for PostgreSQL).
 * Both schema modules define identical tables, columns, and JS value types; exported symbols
 * share the canonical Drizzle table type so portable query builders stay strictly typed.
 */
const active = (detectDbDialect() === "pg"
  ? pgSchema
  : sqliteSchema) as unknown as typeof sqliteSchema;

export const user = active.user;
export const session = active.session;
export const account = active.account;
export const verification = active.verification;
export const twoFactor = active.twoFactor;
export const auditLog = active.auditLog;
export const userPreference = active.userPreference;
export const project = active.project;

export type UserRecord = typeof sqliteSchema.user.$inferSelect;
export type SessionRecord = typeof sqliteSchema.session.$inferSelect;
export type AuditLogRecord = typeof sqliteSchema.auditLog.$inferSelect;
export type UserPreferenceRecord = typeof sqliteSchema.userPreference.$inferSelect;
export type ProjectRecord = typeof sqliteSchema.project.$inferSelect;
