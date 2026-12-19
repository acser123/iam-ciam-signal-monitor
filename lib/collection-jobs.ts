import {initializeReviewQueue} from './review-queue';
import {collectionPriority} from './collection-priority';
import {env} from 'cloudflare:workers';
import {pollingPlan,sourcePolling} from './source-polling';
import {newJob,type Job} from './chunked-collection';
export const jobDb=()=>env.DB!;
export async function initializeJobs(){await jobDb().prepare('CREATE TABLE IF NOT EXISTS collection_jobs(id TEXT PRIMARY KEY,source_id TEXT NOT NULL,payload TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 1,lease_until INTEGER NOT NULL DEFAULT 0)').run();await initializeReviewQueue(jobDb())}
export async function sourceJobs(sourceId:string){const rows=await jobDb().prepare('SELECT id,payload,revision,lease_until FROM collection_jobs WHERE source_id=? ORDER BY id DESC').bind(sourceId).all<any>();return rows.results.map(r=>({job:JSON.parse(r.payload) as Job,revision:r.revision,leaseUntil:r.lease_until}))}
export function recoveryPlan(source:any,now=new Date()){
 const scheduled=String(source.lastNotes||source.checkNotes||'').match(/scheduledFor=([^;\s]+)/)?.[1];
 const when=scheduled&&Number.isFinite(Date.parse(scheduled))?new Date(scheduled):now;
 return pollingPlan({...source,lastChecked:''},when);
}
export function needsRecovery(source:any){return source.enabled!==false&&sourcePolling(source).frequency!=='manual'&&/partial|failed|blocked|timeout|unavailable|http error/i.test(source.lastStatus||source.checkStatus||'')}
// Current coverage takes priority; blocked historical work remains visible but cannot starve it.
export async function nextJob(source:any,now=new Date(),requestedId?:string){
 const rows=await sourceJobs(source.id);
 if(requestedId)return rows.find(r=>r.job.id===requestedId)||null;
 const plan=pollingPlan({...source,lastChecked:''},now);
 const priority=collectionPriority(rows.map(r=>r.job),plan.scheduledFor);
 if(priority.job)return rows.find(r=>r.job.id===priority.job!.id)!;
 if(priority.create&&plan.scheduledFor){
  const job=newJob(source,plan);
  await jobDb().prepare('INSERT OR IGNORE INTO collection_jobs(id,source_id,payload) VALUES(?,?,?)').bind(job.id,source.id,JSON.stringify(job)).run();
  return (await sourceJobs(source.id)).find(r=>r.job.id===job.id)!;
 }
 return null;
}
