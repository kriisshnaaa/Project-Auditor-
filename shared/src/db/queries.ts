import {randomUUID} from 'node:crypto';
import {normalizeDastReport} from '../scanners/dastReport.ts';
import {isReportMetadata,normalizeSiteConfig} from '../scanners/siteConfig.ts';
import { and, eq, sql, or, isNull, desc, asc, type SQL } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { scans, findings, llmUsage, llmCache, domainVerifications, oauthFlows, authSessions, scanRateLimits, scopeAuthorizations } from './schema.ts';
import {approvedScopePaths,scopeId} from '../scopePolicy.ts';
import type {HeaderFinding} from '../scanners/homepageHeaders.ts';
import {normalizeDomain} from '../verify.ts';
import {FINDING_REVIEW_STATUSES,type Finding,type Scan,type ScanReport,type ScanStatus,type FindingReviewStatus,type ReportMutationResult} from '../types.ts';

function toFinding(row: typeof findings.$inferSelect): Finding {
  const { file, line, evidence, explanation, fix, reviewStatus, ...required } = row;
  return {
    ...required,
    ...(reviewStatus!=='open'?{reviewStatus}:{}),
    ...(file !== null ? { file } : {}),
    ...(line !== null ? { line } : {}),
    ...(evidence !== null ? { evidence } : {}),
    ...(explanation !== null ? { explanation } : {}),
    ...(fix !== null ? { fix } : {}),
  };
}

// Stable public report contract: account identifiers and internal job metadata never leave the query boundary.
const scanColumns={id:scans.id,kind:scans.kind,repoUrl:scans.repoUrl,status:scans.status,cancelRequested:scans.cancelRequested,error:scans.error,createdAt:scans.createdAt,updatedAt:scans.updatedAt};
const validAccount=(accountId:string)=>typeof accountId==='string'&&accountId.length>0&&accountId.length<=128&&!/\s/.test(accountId);

export function createQueries<T extends PgQueryResultHKT>(db: PgDatabase<T>) {
  async function readReport(predicate:SQL):Promise<ScanReport|null>{
    return db.transaction(async tx=>{
      const [scan]=await tx.select(scanColumns).from(scans).where(predicate);
      if(!scan)return null;
      const rows=await tx.select().from(findings).where(eq(findings.scanId,scan.id));
      const {cancelRequested,...publicScan}=scan;
      return {scan:{...publicScan,...(cancelRequested?{cancelRequested:true}:{})},findings:rows.map(toFinding)};
    },{isolationLevel:'repeatable read',accessMode:'read only'});
  }
  const runningRepo=(id:string)=>and(eq(scans.id,id),eq(scans.status,'running'),eq(scans.kind,'repo'))!;
  const staleQueued=and(eq(scans.status,'queued'),eq(scans.kind,'repo'),sql`${scans.updatedAt} < CURRENT_TIMESTAMP - interval '10 minutes'`)!;
  async function lockRunning(tx:PgDatabase<T>,id:string){
    const [row]=await tx.select({id:scans.id}).from(scans).where(and(runningRepo(id),eq(scans.cancelRequested,false))).for('update');
    if(!row)throw new Error('Scan is no longer running');
  }
  async function writeExplanations(tx:PgDatabase<T>,id:string,rows:Finding[]){
    for(const row of rows){
      const [updated]=await tx.update(findings).set({explanation:row.explanation??null,fix:row.fix??null})
        .where(and(eq(findings.id,row.id),eq(findings.scanId,id))).returning({id:findings.id});
      if(!updated)throw new Error('Finding not found in scan');
    }
  }
  async function importOwnedSiteReport(accountId:string,sourceId:string,raw:string,format:'dast'|'configuration'):Promise<{status:'created';id:string}|{status:'not-found'|'invalid'}>{
      if(!validAccount(accountId)||!scopeId(sourceId))return {status:'not-found'};
      return db.transaction(async tx=>{
        const [source]=await tx.select({repoUrl:scans.repoUrl}).from(scans)
          .where(and(eq(scans.id,sourceId),eq(scans.accountId,accountId),eq(scans.kind,'site'),eq(scans.status,'done'))).for('update');
        if(!source)return {status:'not-found'};
        const domain=source.repoUrl.slice('https://'.length);
        if(source.repoUrl!=='https://'+domain||normalizeDomain(domain)!==domain)return {status:'not-found'};
        const id=randomUUID();
        let rows:Finding[];
        try{rows=format==='configuration'?normalizeSiteConfig(raw,{scanId:id,domain}):normalizeDastReport(raw,{scanId:id,domain});}
        catch{return {status:'invalid'};}
        await tx.insert(scans).values({id,repoUrl:source.repoUrl,kind:'site',accountId,status:'done'});
        await tx.insert(findings).values(format==='configuration'?rows:[{scanId:id,scanner:'dast',ruleId:'dast.imported',title:'External ZAP report imported',severity:'info',confidence:1},...rows]);
        return {status:'created',id};
      });
  }
  return {
    async consumeScanQuota(principal:string):Promise<boolean>{
      if(!/^(?:anon|account):[^\s]{1,160}$/.test(principal))return false;
      const exhausted=new Error('Scan quota exhausted');
      const expired=sql`${scanRateLimits.expiresAt} <= CURRENT_TIMESTAMP`;
      try{
        return await db.transaction(async tx=>{
          const expiresAt=sql`CURRENT_TIMESTAMP + interval '1 hour'`;
          // Global first: all writers lock the same row in the same order.
          for(const {scope,cap} of [{scope:'global',cap:60},{scope:principal,cap:principal.startsWith('anon:')?5:10}]){
            const [row]=await tx.insert(scanRateLimits).values({scope,attempts:1,expiresAt}).onConflictDoUpdate({
              target:scanRateLimits.scope,
              set:{attempts:sql`CASE WHEN ${expired} THEN 1 ELSE ${scanRateLimits.attempts}+1 END`,expiresAt:sql`CASE WHEN ${expired} THEN ${expiresAt} ELSE ${scanRateLimits.expiresAt} END`},
              setWhere:sql`${expired} OR ${scanRateLimits.attempts} < ${cap}`
            }).returning({scope:scanRateLimits.scope});
            if(!row)throw exhausted;
          }
          await tx.delete(scanRateLimits).where(expired);
          return true;
        });
      }catch(error){if(error===exhausted)return false;throw error;}
    },
    async consumeOAuthStartQuota():Promise<boolean>{
      // Separate from scan quotas; bound unauthenticated flow creation across web instances.
      const expired=sql`${scanRateLimits.expiresAt} <= CURRENT_TIMESTAMP`;
      const expiresAt=sql`CURRENT_TIMESTAMP + interval '10 minutes'`;
      const [row]=await db.insert(scanRateLimits).values({scope:'oauth:start',attempts:1,expiresAt}).onConflictDoUpdate({
        target:scanRateLimits.scope,
        set:{attempts:sql`CASE WHEN ${expired} THEN 1 ELSE ${scanRateLimits.attempts}+1 END`,expiresAt:sql`CASE WHEN ${expired} THEN ${expiresAt} ELSE ${scanRateLimits.expiresAt} END`},
        setWhere:sql`${expired} OR ${scanRateLimits.attempts}<120`,
      }).returning({scope:scanRateLimits.scope});
      return Boolean(row);
    },
    async saveOAuthFlow(stateHash:string,verifierHash:string){
      await db.delete(oauthFlows).where(sql`${oauthFlows.expiresAt} <= CURRENT_TIMESTAMP`);
      await db.insert(oauthFlows).values({stateHash,verifierHash,expiresAt:sql`CURRENT_TIMESTAMP + interval '10 minutes'`});
    },
    async consumeOAuthFlow(stateHash:string,verifierHash:string){
      const [row]=await db.delete(oauthFlows).where(and(eq(oauthFlows.stateHash,stateHash),eq(oauthFlows.verifierHash,verifierHash),sql`${oauthFlows.expiresAt} > CURRENT_TIMESTAMP`)).returning({stateHash:oauthFlows.stateHash});
      return Boolean(row);
    },
    async saveSession(tokenHash:string,user:{accountId:string;name:string}){
      await db.delete(authSessions).where(sql`${authSessions.expiresAt} <= CURRENT_TIMESTAMP`);
      await db.insert(authSessions).values({tokenHash,...user,expiresAt:sql`CURRENT_TIMESTAMP + interval '7 days'`});
    },
    async getSession(tokenHash:string){
      const [row]=await db.select({accountId:authSessions.accountId,name:authSessions.name}).from(authSessions)
        .where(and(eq(authSessions.tokenHash,tokenHash),sql`${authSessions.expiresAt} > CURRENT_TIMESTAMP`));
      return row;
    },
    async revokeSession(tokenHash:string){await db.delete(authSessions).where(eq(authSessions.tokenHash,tokenHash));},
    async revokeAccountSessions(accountId:string):Promise<void>{
      if(!validAccount(accountId))throw new Error('Invalid account');
      await db.delete(authSessions).where(eq(authSessions.accountId,accountId));
    },
    async revokeAllWebsiteAccess(accountId:string):Promise<void>{
      if(!validAccount(accountId))throw new Error('Invalid account');
      // Removing proof records atomically cascades to their scope grants.
      // Reports have no dependency on proof records and remain private and intact.
      await db.delete(domainVerifications).where(eq(domainVerifications.accountId,accountId));
    },
    async putDomainVerification(accountId:string,domain:string,tokenHash:string){
      const expiresAt=sql`CURRENT_TIMESTAMP + interval '24 hours'`;
      const [row]=await db.insert(domainVerifications).values({accountId,domain,tokenHash,expiresAt})
        .onConflictDoUpdate({target:[domainVerifications.accountId,domainVerifications.domain],set:{tokenHash,expiresAt}})
        .returning({expiresAt:domainVerifications.expiresAt});
      if(!row)throw new Error('Verification challenge not saved');
      return row.expiresAt;
    },
    async getDomainVerification(accountId:string,domain:string){
      const [row]=await db.select({tokenHash:domainVerifications.tokenHash,expiresAt:domainVerifications.expiresAt}).from(domainVerifications)
        .where(and(eq(domainVerifications.accountId,accountId),eq(domainVerifications.domain,domain),sql`${domainVerifications.expiresAt} > CURRENT_TIMESTAMP`));
      return row;
    },
    async createScopeAuthorization(accountId:string,domain:string,paths:string[],proofHash:string){
      if(!validAccount(accountId)||normalizeDomain(domain)!==domain||!approvedScopePaths(paths)||! /^[a-f0-9]{64}$/.test(proofHash))return null;
      return db.transaction(async tx=>{
        const [proof]=await tx.select({expiresAt:domainVerifications.expiresAt}).from(domainVerifications)
          .where(and(eq(domainVerifications.accountId,accountId),eq(domainVerifications.domain,domain),eq(domainVerifications.tokenHash,proofHash),sql`${domainVerifications.expiresAt}>CURRENT_TIMESTAMP`)).for('update');
        if(!proof)return null;
        const [grant]=await tx.insert(scopeAuthorizations).values({accountId,domain,paths,proofHash,expiresAt:sql`least(${proof.expiresAt}::timestamptz,CURRENT_TIMESTAMP+interval '1 hour')`})
          .returning({id:scopeAuthorizations.id,domain:scopeAuthorizations.domain,paths:scopeAuthorizations.paths,expiresAt:scopeAuthorizations.expiresAt});
        return grant??null;
      });
    },
    async getScopeAuthorization(accountId:string,id:string){
      if(!validAccount(accountId)||!scopeId(id))return null;
      const [grant]=await db.select({domain:scopeAuthorizations.domain,paths:scopeAuthorizations.paths,proofHash:scopeAuthorizations.proofHash}).from(scopeAuthorizations)
        .innerJoin(domainVerifications,and(eq(scopeAuthorizations.accountId,domainVerifications.accountId),eq(scopeAuthorizations.domain,domainVerifications.domain),eq(scopeAuthorizations.proofHash,domainVerifications.tokenHash)))
        .where(and(eq(scopeAuthorizations.id,id),eq(scopeAuthorizations.accountId,accountId),isNull(scopeAuthorizations.revokedAt),sql`${scopeAuthorizations.expiresAt}>CURRENT_TIMESTAMP AND ${domainVerifications.expiresAt}>CURRENT_TIMESTAMP`));
      return grant??null;
    },
    async revokeScopeAuthorization(accountId:string,id:string):Promise<boolean>{
      if(!validAccount(accountId)||!scopeId(id))return false;
      const [row]=await db.update(scopeAuthorizations).set({revokedAt:sql`now()`})
        .where(and(eq(scopeAuthorizations.id,id),eq(scopeAuthorizations.accountId,accountId),isNull(scopeAuthorizations.revokedAt))).returning({id:scopeAuthorizations.id});
      return Boolean(row);
    },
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
    async saveSiteReview(accountId:string,grantId:string,domain:string,proofHash:string,issues:HeaderFinding[],error?:string):Promise<string|null>{
      if(!validAccount(accountId)||!scopeId(grantId)||normalizeDomain(domain)!==domain)return null;
      return db.transaction(async tx=>{
        // Lock the proof before the grant (same order as scope creation), then verify both at DB time.
        const [proof]=await tx.select({domain:domainVerifications.domain}).from(domainVerifications)
          .where(and(eq(domainVerifications.accountId,accountId),eq(domainVerifications.domain,domain),eq(domainVerifications.tokenHash,proofHash),sql`${domainVerifications.expiresAt}>CURRENT_TIMESTAMP`)).for('update');
        if(!proof)return null;
        const [grant]=await tx.select({paths:scopeAuthorizations.paths}).from(scopeAuthorizations)
          .where(and(eq(scopeAuthorizations.id,grantId),eq(scopeAuthorizations.accountId,accountId),eq(scopeAuthorizations.domain,domain),eq(scopeAuthorizations.proofHash,proofHash),isNull(scopeAuthorizations.revokedAt),sql`${scopeAuthorizations.expiresAt}>CURRENT_TIMESTAMP`)).for('update');
        if(!grant?.paths.includes('/'))return null;
        const [scan]=await tx.insert(scans).values({repoUrl:'https://'+domain,kind:'site',accountId,status:error?'failed':'done',error:error??null}).returning({id:scans.id});
        if(!scan)throw new Error('Site report insert failed');
        if(issues.length)await tx.insert(findings).values(issues.map(issue=>({...issue,scanId:scan.id,scanner:'live',file:'/'})));
        return scan.id;
      });
    },
    importDastReport:(accountId:string,sourceId:string,raw:string)=>importOwnedSiteReport(accountId,sourceId,raw,'dast'),
    importSiteConfig:(accountId:string,sourceId:string,raw:string)=>importOwnedSiteReport(accountId,sourceId,raw,'configuration'),
    async createScan(repoUrl: string, options:{kind?:'repo'|'site';accountId?:string}={}): Promise<string> {
      const [scan] = await db.insert(scans).values({ repoUrl,kind:options.kind??'repo',accountId:options.accountId??null }).returning({ id: scans.id });
      if (!scan) throw new Error('Scan insert returned no row');
      return scan.id;
    },
    // Internal worker only; never use for a client-facing report.
    async getScan(id: string): Promise<ScanReport | null> {
      return readReport(eq(scans.id,id));
    },
    async getVisibleScan(id:string,accountId?:string):Promise<ScanReport|null>{
      if(accountId!==undefined&&!validAccount(accountId))return null;
      const anonymousRepo=and(eq(scans.kind,'repo'),isNull(scans.accountId))!;
      const visible=accountId===undefined?anonymousRepo:or(anonymousRepo,eq(scans.accountId,accountId))!;
      return readReport(and(eq(scans.id,id),visible)!);
    },
    async getOwnedScan(id:string,accountId:string):Promise<ScanReport|null>{
      if(!validAccount(accountId))return null;
      return readReport(and(eq(scans.id,id),eq(scans.accountId,accountId))!);
    },
    async listOwnedScans(accountId:string):Promise<Scan[]>{
      if(!validAccount(accountId))return [];
      return db.select(scanColumns).from(scans).where(eq(scans.accountId,accountId)).orderBy(desc(scans.createdAt),desc(scans.id)).limit(50);
    },
    async setOwnedFindingReview(accountId:string,id:string,findingId:string,reviewStatus:FindingReviewStatus):Promise<ReportMutationResult>{
      if(!validAccount(accountId)||!scopeId(id)||!scopeId(findingId)||!FINDING_REVIEW_STATUSES.includes(reviewStatus))return 'not-found';
      return db.transaction(async tx=>{
        const [scan]=await tx.select({status:scans.status}).from(scans).where(and(eq(scans.id,id),eq(scans.accountId,accountId))).for('update');
        if(!scan)return 'not-found';
        if(scan.status!=='done'&&scan.status!=='failed')return 'conflict';
        const [finding]=await tx.select({ruleId:findings.ruleId}).from(findings).where(and(eq(findings.id,findingId),eq(findings.scanId,id)));
        if(!finding||isReportMetadata(finding.ruleId))return 'not-found';
        await tx.update(findings).set({reviewStatus}).where(and(eq(findings.id,findingId),eq(findings.scanId,id)));
        return 'updated';
      });
    },
    async deleteOwnedReport(accountId:string,id:string):Promise<ReportMutationResult>{
      if(!validAccount(accountId)||!scopeId(id))return 'not-found';
      return db.transaction(async tx=>{
        const [scan]=await tx.select({status:scans.status}).from(scans).where(and(eq(scans.id,id),eq(scans.accountId,accountId))).for('update');
        if(!scan)return 'not-found';
        if(scan.status!=='done'&&scan.status!=='failed')return 'conflict';
        await tx.delete(scans).where(and(eq(scans.id,id),eq(scans.accountId,accountId)));
        return 'updated';
      });
    },
    async requestOwnedCancellation(accountId:string,id:string):Promise<ReportMutationResult>{
      if(!validAccount(accountId)||!scopeId(id))return 'not-found';
      return db.transaction(async tx=>{
        const [scan]=await tx.select({status:scans.status,kind:scans.kind}).from(scans).where(and(eq(scans.id,id),eq(scans.accountId,accountId))).for('update');
        if(!scan)return 'not-found';
        if(scan.kind!=='repo'||(scan.status!=='queued'&&scan.status!=='running'))return 'conflict';
        await tx.update(scans).set(scan.status==='queued'?{cancelRequested:true,status:'failed',error:'Cancelled by owner',updatedAt:sql`now()`}:{cancelRequested:true}).where(eq(scans.id,id));
        return 'updated';
      });
    },
    async isRepoCancellationRequested(id:string):Promise<boolean>{
      const [row]=await db.select({requested:scans.cancelRequested}).from(scans).where(runningRepo(id));
      return !row||row.requested;
    },
    async claimScan(id: string): Promise<boolean> {
      const [claimed] = await db.update(scans).set({ status: 'running', error: null, updatedAt: sql`now()` })
        .where(and(eq(scans.id, id), eq(scans.status, 'queued'), eq(scans.kind,'repo'),eq(scans.cancelRequested,false))).returning({ id: scans.id });
      return Boolean(claimed);
    },
    async recoverExpiredRepoScans():Promise<number>{
      const rows=await db.update(scans).set({status:'failed',error:'Scan interrupted or deadline exceeded',updatedAt:sql`now()`})
        .where(and(eq(scans.kind,'repo'),eq(scans.status,'running'),sql`${scans.updatedAt} < CURRENT_TIMESTAMP - interval '330 seconds'`)).returning({id:scans.id});
      return rows.length;
    },
    async listStaleQueuedRepoScans():Promise<string[]>{
      const rows=await db.select({id:scans.id}).from(scans).where(staleQueued).orderBy(asc(scans.updatedAt),asc(scans.id)).limit(100);
      return rows.map(row=>row.id);
    },
    async failQueuedRepoScan(id:string):Promise<boolean>{
      const [row]=await db.update(scans).set({status:'failed',error:'Queued scan interrupted or expired',updatedAt:sql`now()`})
        .where(and(eq(scans.id,id),staleQueued)).returning({id:scans.id});
      return Boolean(row);
    },
    async finishRunningRepoScan(id:string,status:'done'|'failed',error?:string):Promise<boolean>{
      const [row]=await db.update(scans).set({status:sql`case when ${scans.cancelRequested} then 'failed'::scan_status else ${status}::scan_status end`,error:sql`case when ${scans.cancelRequested} then 'Cancelled by owner' else ${error??null}::text end`,updatedAt:sql`now()`}).where(runningRepo(id)).returning({id:scans.id});
      return Boolean(row);
    },
    async addRunningRepoFindings(id:string,rows:Finding[]):Promise<void>{
      if(rows.some(row=>row.scanId!==id))throw new Error('Finding belongs to a different scan');
      await db.transaction(async tx=>{
        await lockRunning(tx,id);
        if(rows.length)await tx.insert(findings).values(rows);
      });
    },
    async updateRunningRepoExplanations(id:string,rows:Finding[]):Promise<void>{
      if(rows.some(row=>row.scanId!==id))throw new Error('Finding belongs to a different scan');
      await db.transaction(async tx=>{await lockRunning(tx,id);await writeExplanations(tx,id,rows);});
    },
    async setStatus(id: string, status: ScanStatus, error?: string): Promise<void> {
      const [updated] = await db.update(scans).set({ status, error: error ?? null, updatedAt: sql`now()` })
        .where(eq(scans.id, id)).returning({ id: scans.id });
      if (!updated) throw new Error('Scan not found');
    },
    async updateExplanations(id:string, rows:Finding[]):Promise<void> {
      if(rows.some(row=>row.scanId!==id))throw new Error('Finding belongs to a different scan');
      if(!rows.length)return;
      await db.transaction(tx=>writeExplanations(tx,id,rows));
    },
    async addFindings(id: string, rows: Finding[]): Promise<void> {
      if (rows.some((row) => row.scanId !== id)) throw new Error('Finding belongs to a different scan');
      if (rows.length) await db.insert(findings).values(rows);
    },
  };
}
export type ScanQueries = ReturnType<typeof createQueries>;
