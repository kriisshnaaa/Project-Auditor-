import { sql } from 'drizzle-orm';
import type {FindingReviewStatus} from '../types.ts';
import { boolean, check, doublePrecision, foreignKey, index, integer, jsonb, pgEnum, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';

export const scanStatus = pgEnum('scan_status', ['queued', 'running', 'done', 'failed']);
export const scanKind = pgEnum('scan_kind', ['repo', 'site']);
export const severity = pgEnum('severity', ['critical', 'high', 'medium', 'low', 'info']);
export const scans = pgTable('scans', {
  id: uuid().primaryKey().defaultRandom(),
  repoUrl: text('repo_url').notNull(),
  kind: scanKind().notNull().default('repo'),
  accountId: text('account_id'),
  status: scanStatus().notNull().default('queued'),
  error: text(),
  cancelRequested: boolean('cancel_requested').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
}, (t) => [
  check('scans_site_owner_required', sql`${t.kind} = 'repo' OR ${t.accountId} IS NOT NULL`),
  check('scans_account_id_valid', sql`${t.accountId} IS NULL OR (length(${t.accountId}) BETWEEN 1 AND 128 AND ${t.accountId} !~ '[[:space:]]')`),
  index('scans_account_created_idx').on(t.accountId, t.createdAt.desc()),
]);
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
  reviewStatus: text('review_status').$type<FindingReviewStatus>().notNull().default('open'),
}, (t) => [
  index('findings_scan_id_idx').on(t.scanId),
  check('findings_review_status_valid',sql`${t.reviewStatus} in ('open','resolved','false-positive','accepted-risk')`),
  check('findings_confidence_range', sql`${t.confidence} between 0 and 1`),
  check('findings_line_positive', sql`${t.line} is null or ${t.line} > 0`),
]);

export const llmUsage=pgTable('llm_usage',{
 scope:text().primaryKey(),reservedTokens:integer('reserved_tokens').notNull(),
},t=>[check('llm_usage_nonnegative',sql`${t.reservedTokens} >= 0`)]);
export const llmCache=pgTable('llm_cache',{
 cacheKey:text('cache_key').primaryKey(),response:jsonb().notNull(),
});

export const domainVerifications=pgTable('domain_verifications',{
 accountId:text('account_id').notNull(),domain:text().notNull(),tokenHash:text('token_hash').notNull(),
 expiresAt:timestamp('expires_at',{withTimezone:true,mode:'string'}).notNull(),
},t=>[primaryKey({columns:[t.accountId,t.domain]}),check('domain_verifications_token_hash_check',sql`${t.tokenHash} ~ '^[a-f0-9]{64}$'`)]);

export const oauthFlows=pgTable('oauth_flows',{
 stateHash:text('state_hash').primaryKey(),verifierHash:text('verifier_hash').notNull(),
 expiresAt:timestamp('expires_at',{withTimezone:true,mode:'string'}).notNull(),
},t=>[index('oauth_flows_expiry_idx').on(t.expiresAt)]);
export const authSessions=pgTable('auth_sessions',{
 tokenHash:text('token_hash').primaryKey(),accountId:text('account_id').notNull(),name:text().notNull(),
 expiresAt:timestamp('expires_at',{withTimezone:true,mode:'string'}).notNull(),
},t=>[index('auth_sessions_expiry_idx').on(t.expiresAt)]);

export const scanRateLimits=pgTable('scan_rate_limits',{
 scope:text().primaryKey(),attempts:integer().notNull(),
 expiresAt:timestamp('expires_at',{withTimezone:true,mode:'string'}).notNull(),
},t=>[check('scan_rate_limits_positive',sql`${t.attempts} > 0`),index('scan_rate_limits_expiry_idx').on(t.expiresAt)]);

export const scopeAuthorizations=pgTable('scope_authorizations',{
 id:uuid().primaryKey().defaultRandom(),
 accountId:text('account_id').notNull(),
 domain:text().notNull(),
 proofHash:text('proof_hash').notNull(),
 paths:jsonb().$type<string[]>().notNull(),
 createdAt:timestamp('created_at',{withTimezone:true,mode:'string'}).notNull().defaultNow(),
 expiresAt:timestamp('expires_at',{withTimezone:true,mode:'string'}).notNull(),
 revokedAt:timestamp('revoked_at',{withTimezone:true,mode:'string'}),
},t=>[
 foreignKey({columns:[t.accountId,t.domain],foreignColumns:[domainVerifications.accountId,domainVerifications.domain]}).onDelete('cascade'),
 check('scope_proof_hash_check',sql`${t.proofHash} ~ '^[a-f0-9]{64}$'`),
 check('scope_paths_check',sql`jsonb_typeof(${t.paths}) = 'array' AND jsonb_array_length(${t.paths}) BETWEEN 1 AND 20`),
 check('scope_expiry_check',sql`${t.expiresAt} <= ${t.createdAt} + interval '1 hour'`),
 index('scope_authorizations_owner_idx').on(t.accountId,t.domain),
]);
