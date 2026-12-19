import {manualHealth} from '../../../lib/manual-health';
import {collectionHealth,fairSources} from '../../../lib/collection-health';
import {collectionPriority} from '../../../lib/collection-priority';
import {collectionSettings} from '../../../lib/collection-settings';
import {initialize,list} from '../../../lib/store';
import {pollingPlan,sourcePolling} from '../../../lib/source-polling';
import {initializeJobs,jobDb} from '../../../lib/collection-jobs';
import {jobSummary,type Job} from '../../../lib/chunked-collection';
export const dynamic='force-dynamic';
export async function GET(request:Request){try{
 const healthOnly=new URL(request.url).searchParams.has('health')
 if(!healthOnly)await initialize()
 await initializeJobs();const now=new Date();
 const rows=(await jobDb().prepare('SELECT payload FROM collection_jobs').all<any>()).results.map(r=>JSON.parse(r.payload) as Job);
 const records:any[]=healthOnly?(await jobDb().prepare("SELECT id,body FROM dashboard_records WHERE kind='source'").all<any>()).results.map(r=>({...JSON.parse(r.body),id:r.id,kind:'source'})).filter(r=>!r.deleted):await list()
 const sources=records.filter(r=>r.kind==='source').map(source=>{
  const {label:scheduleLabel,...current}=pollingPlan({...source,lastChecked:''},now);
  const jobs=rows.filter(j=>j.sourceId===source.id);
  const currentJob=jobs.find(j=>j.scheduledFor===current.scheduledFor);
  const priority=collectionPriority(jobs,current.scheduledFor),pending=priority.job;
  const enabled=source.enabled!==false&&sourcePolling(source).frequency!=='manual';
  const fresh=enabled&&priority.create;
  const plan=fresh?{...current,due:true,reason:'Collect current period before backlog'}:
   pending?{...current,scheduledFor:pending.scheduledFor,coverageStart:pending.coverageStart,coverageEnd:pending.coverageEnd,coverageLabel:pending.coverageLabel,due:enabled,reason:'Resume recoverable collection'}:
   {...current,due:false,reason:currentJob?.pending.length?'Retrieval complete; reviews remain queued independently':currentJob?.state==='finished'?'Current period reviewed':'Retrieval complete; unresolved gaps remain for research'};
  const checkpoint=fresh?undefined:pending||currentJob;
  const reviewCheckpoints=jobs.filter(j=>(j.pendingCount??j.pending.length)>0).sort((a,b)=>a.updatedAt.localeCompare(b.updatedAt)).map(jobSummary);
  const completed=jobs.filter(j=>j.state==='finished').sort((a,b)=>b.coverageEnd.localeCompare(a.coverageEnd))[0];
  const latest=jobs.slice().sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))[0];
  const health={manual:manualHealth(source,+now),periodLabel:current.coverageLabel,reviewCheckpoints,lastAttempt:source.lastChecked||null,lastProgressAt:latest?.updatedAt||null,...(currentJob?collectionHealth(currentJob):{}),lastSuccessfulCoverageEnd:completed?.coverageEnd||null,
   currentPeriodState:currentJob?.state||'not_started',gapCount:jobs.reduce((n,j)=>n+j.gaps.length,0),
   backlog:jobs.filter(j=>j.state!=='finished').map(jobSummary)};
  return {id:source.id,vendorId:source.vendorId,vendor:source.vendor||source.vendorId.replace(/^vendor-/,''),url:source.url,label:source.label,enabled:source.enabled,scheduleLabel,collection:collectionSettings(source),...plan,health,...(checkpoint?{checkpoint:jobSummary(checkpoint)}:{}),retrieval:{endpoint:'/api/collection-chunk',method:'POST',maxPagesPerChunk:3,maxSecondsPerChunk:15,candidateBatchSize:3,pagination:'Follow discovered next pages independently of article depth; retain cursors across runs'}};
 });
 if(healthOnly)return Response.json({generatedAt:now.toISOString(),sources:sources.map(({id,vendor,url,label,enabled,health,scheduleLabel,polling})=>({id,vendor,url,label,enabled,health,scheduleLabel,polling}))},{headers:{'Cache-Control':'no-store'}})
 return Response.json({generatedAt:now.toISOString(),timezone:'America/New_York',mechanism:'independent-retrieval-v4',sources,dueSources:fairSources(sources.filter(s=>s.due)),retrievalSources:fairSources(sources.filter(s=>s.due&&(!s.checkpoint||s.checkpoint.pendingPages>0))),reviewSources:fairSources(sources.filter(s=>s.enabled!==false&&s.polling.frequency!=='manual'&&s.health.reviewCheckpoints.length>0).map(s=>({...s,checkpoint:s.health.reviewCheckpoints[0]}))),researchSources:fairSources(sources.filter(s=>s.enabled!==false&&s.polling.frequency!=='manual'&&s.health.backlog.some(j=>j.gapCount>0||j.heldCandidates>0)))},{headers:{'Cache-Control':'no-store'}});
}catch{return Response.json({error:'Could not load source collection plan'},{status:500})}}
