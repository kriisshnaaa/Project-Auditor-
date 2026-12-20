import { sql } from 'drizzle-orm';
import { check, doublePrecision, index, integer, jsonb, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

export const scanStatus = pgEnum('scan_status', ['queued', 'running', 'done', 'failed']);
export const severity = pgEnum('severity', ['critical', 'high', 'medium', 'low', 'info']);
export const scans = pgTable('scans', {
  id: uuid().primaryKey().defaultRandom(),
  repoUrl: text('repo_url').notNull(),
  status: scanStatus().notNull().default('queued'),
  error: text(),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
});
export const findings = pgTable('findings', {
  id: uuid().primaryKey().defaultRandom(),
  scanId: uuid('scan_id').notNull().references(() => scans.id, { onDelete: 'cascade' }),
  scanner: text().notNull(),
  ruleId: text('rule_id').notNull(),
  severity: severity().notNull(),
  title: text().notNull(),
  file: text(),
  line: integer(),
  evidence: text(),
  explanation: text(),
  fix: text(),
  confidence: doublePrecision().notNull(),
}, (t) => [
  index('findings_scan_id_idx').on(t.scanId),
  check('findings_confidence_range', sql`${t.confidence} between 0 and 1`),
  check('findings_line_positive', sql`${t.line} is null or ${t.line} > 0`),
]);

export const llmUsage=pgTable('llm_usage',{
 scope:text().primaryKey(),reservedTokens:integer('reserved_tokens').notNull(),
},t=>[check('llm_usage_nonnegative',sql`${t.reservedTokens} >= 0`)]);
export const llmCache=pgTable('llm_cache',{
 cacheKey:text('cache_key').primaryKey(),response:jsonb().notNull(),
});
