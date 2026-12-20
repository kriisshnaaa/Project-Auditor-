import { and, eq, sql } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { scans, findings, llmUsage, llmCache } from './schema.ts';
import type { Finding, ScanReport, ScanStatus } from '../types.ts';

function toFinding(row: typeof findings.$inferSelect): Finding {
  const { file, line, evidence, explanation, fix, ...required } = row;
  return {
    ...required,
    ...(file !== null ? { file } : {}),
    ...(line !== null ? { line } : {}),
    ...(evidence !== null ? { evidence } : {}),
    ...(explanation !== null ? { explanation } : {}),
    ...(fix !== null ? { fix } : {}),
  };
}

export function createQueries<T extends PgQueryResultHKT>(db: PgDatabase<T>) {
  return {
    async reserveLlmTokens(scanId:string,tokens:number,scanCap:number,dailyCap:number):Promise<boolean>{
      if(![tokens,scanCap,dailyCap].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=1_000_000_000)||!tokens||tokens>scanCap||tokens>dailyCap)return false;
      const exhausted=new Error('Budget exhausted');
      try{
        return await db.transaction(async tx=>{
          // Acquire the daily row first in every worker. Both reservations succeed or roll back together.
          const scopes=[{scope:sql<string>`'day:' || (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date::text`,cap:dailyCap},{scope:'scan:'+scanId,cap:scanCap}];
          for(const {scope,cap} of scopes){
            const [reserved]=await tx.insert(llmUsage).values({scope,reservedTokens:tokens}).onConflictDoUpdate({
              target:llmUsage.scope,set:{reservedTokens:sql`${llmUsage.reservedTokens} + ${tokens}`},
              setWhere:sql`${llmUsage.reservedTokens} <= ${cap-tokens}`,
            }).returning({scope:llmUsage.scope});
            if(!reserved)throw exhausted;
          }
          return true;
        });
      }catch(error){if(error===exhausted)return false;throw error;}
    },
    async getLlmCached(key:string):Promise<unknown>{
      const [row]=await db.select({response:llmCache.response}).from(llmCache).where(eq(llmCache.cacheKey,key));
      return row?.response;
    },
    async putLlmCached(key:string,response:unknown):Promise<void>{
      await db.insert(llmCache).values({cacheKey:key,response}).onConflictDoUpdate({target:llmCache.cacheKey,set:{response}});
    },
    async createScan(repoUrl: string): Promise<string> {
      const [scan] = await db.insert(scans).values({ repoUrl }).returning({ id: scans.id });
      if (!scan) throw new Error('Scan insert returned no row');
      return scan.id;
    },
    async getScan(id: string): Promise<ScanReport | null> {
      return db.transaction(async (tx) => {
        const [scan] = await tx.select().from(scans).where(eq(scans.id, id));
        if (!scan) return null;
        const rows = await tx.select().from(findings).where(eq(findings.scanId, id));
        return { scan, findings: rows.map(toFinding) };
      }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
    },
    async claimScan(id: string): Promise<boolean> {
      const [claimed] = await db.update(scans).set({ status: 'running', error: null, updatedAt: sql`now()` })
        .where(and(eq(scans.id, id), eq(scans.status, 'queued'))).returning({ id: scans.id });
      return Boolean(claimed);
    },
    async setStatus(id: string, status: ScanStatus, error?: string): Promise<void> {
      const [updated] = await db.update(scans).set({ status, error: error ?? null, updatedAt: sql`now()` })
        .where(eq(scans.id, id)).returning({ id: scans.id });
      if (!updated) throw new Error('Scan not found');
    },
    async updateExplanations(id:string, rows:Finding[]):Promise<void> {
      if(rows.some(row=>row.scanId!==id))throw new Error('Finding belongs to a different scan');
      if(!rows.length)return;
      await db.transaction(async tx=>{
        for(const row of rows){
          const [updated]=await tx.update(findings).set({explanation:row.explanation??null,fix:row.fix??null})
            .where(and(eq(findings.id,row.id),eq(findings.scanId,id))).returning({id:findings.id});
          if(!updated)throw new Error('Finding not found in scan');
        }
      });
    },
    async addFindings(id: string, rows: Finding[]): Promise<void> {
      if (rows.some((row) => row.scanId !== id)) throw new Error('Finding belongs to a different scan');
      if (rows.length) await db.insert(findings).values(rows);
    },
  };
}
export type ScanQueries = ReturnType<typeof createQueries>;
