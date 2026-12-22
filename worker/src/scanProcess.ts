import {parseGithubUrl} from '@auditor/shared';
import {openDatabase} from '@auditor/shared/db';
import {makeClaimedScan} from './runScan.ts';
import {makeScanners} from './registry.ts';
import {withRepository} from './fetchRepo.ts';
import {watchParentDisconnect} from './parentWatch.ts';
import {makeWorkerComplete} from './ai.ts';

async function main(){
 const [scanId,repoUrl]=process.argv.slice(2);
 if(process.env.AUDITOR_SCAN_PROCESS!=='1'||!process.send||!scanId||!repoUrl)throw new Error('Invalid coordinator invocation');
 const disarm=watchParentDisconnect();
 const database=openDatabase(process.env.DATABASE_URL??'');
 try{
  const run=makeClaimedScan({addFindings:database.queries.addRunningRepoFindings,updateExplanations:database.queries.updateRunningRepoExplanations},makeScanners(makeWorkerComplete(database.queries,process.env,undefined,'authz')),async(id,url,use)=>{
   const repo=parseGithubUrl(url);
   if(!repo)throw new Error('Invalid repository');
   await withRepository(repo.owner,repo.repo,({dir})=>use({scanId:id,...repo,repoDir:dir}));
  },makeWorkerComplete(database.queries,process.env));
  const result=await run(scanId,repoUrl);
  await database.close();
  process.send(result,error=>{
   if(error){process.kill(-process.pid,'SIGKILL');return;}
   disarm();process.disconnect?.();
  });
 }catch(error){
  await database.close().catch(()=>undefined);
  throw error;
 }
}
main().catch(()=>{process.exitCode=1;process.disconnect?.();});
