import {loadReviewQueue,persistCandidates,reviewCandidates} from '../../../lib/review-queue';
import {collectionHealth} from '../../../lib/collection-health';
import {isCollectionFailure} from '../../../lib/collection-failures';
import {isOwner,isCollector,sameOrigin} from '../../../lib/access';
import {initialize,get} from '../../../lib/store';
import {sourcePolling} from '../../../lib/source-polling';
import {initializeJobs,jobDb,nextJob} from '../../../lib/collection-jobs';
import {collectionSettings} from '../../../lib/collection-settings';
import {publicHttps,canonical} from '../../../lib/manual-collection';
import {collectChunk,jobState,jobSummary,type Job} from '../../../lib/chunked-collection';
export const dynamic='force-dynamic';
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(req:Request){let lease:{id:string;revision:number}|undefined;
 try{
  if((!isOwner(req)&&!isCollector(req))||!sameOrigin(req))return json({error:'Collector access and same origin required'},403);
  const input:any=await req.json();if(typeof input.sourceId!=='string'||!['next','ack','retry','enqueue','defer','hold','restore','review'].includes(input.action||'next'))return json({error:'Source ID and valid action required'},400);
  if(input.reviewedIds!==undefined&&(!Array.isArray(input.reviewedIds)||input.reviewedIds.length>300||input.reviewedIds.some((x:any)=>typeof x!=='string'||x.length>64)))return json({error:'Invalid reviewed candidate IDs'},400);
  await initialize();await initializeJobs();const source=await get(input.sourceId);
  if(!source||source.kind!=='source'||source.deleted)return json({error:'Source not found'},404);
  if(source.enabled===false||sourcePolling(source).frequency==='manual')return json({error:'Source is paused or manual only'},409);
  const row=await nextJob(source,new Date(),input.jobId);if(!row)return json({done:true,message:'No pending source period'});
  if(input.jobId&&input.jobId!==row.job.id)return json({error:'Job changed; reload collection plan'},409);
  const lock=await jobDb().prepare('UPDATE collection_jobs SET lease_until=? WHERE id=? AND revision=? AND lease_until<?').bind(Date.now()+60000,row.job.id,row.revision,Date.now()).run();
  if(lock.meta.changes!==1)return json({error:'Chunk is already running; retry later'},409);
  lease={id:row.job.id,revision:row.revision};let job:Job=await loadReviewQueue(jobDb(),row.job);
  if(input.action==='ack')job=await reviewCandidates(jobDb(),job,'ack',input.reviewedIds||[]);
  else if(input.action==='hold'){
   if(typeof input.reason!=='string'||input.reason.trim().length<20||!input.reviewedIds?.length)return json({error:'Candidate IDs and a specific unresolved research reason required'},400);
   job=await reviewCandidates(jobDb(),job,'hold',input.reviewedIds,input.reason.trim().slice(0,1500));
  }else if(input.action==='restore'){job=await reviewCandidates(jobDb(),job,'restore',input.reviewedIds||[]);
  }else if(input.action==='retry'){
   if(job.queue.length)return json({error:'Finish queued retrieval before retrying gaps'},409);
   const retryGaps=job.gaps.filter(g=>/HTTP (?:408|429|5\d\d)|timeout|abort|network|fetch failed/i.test(g.reason));
   if(!retryGaps.length)return json({error:'No transient failures to retry; use targeted research for permanent gaps'},409);
   const retryUrls=new Set(retryGaps.map(x=>x.url));job.visited=job.visited.filter(url=>!retryUrls.has(url));job.queue=[...retryUrls].map(url=>({url,depth:0,kind:'archive' as const}));job.gaps=job.gaps.filter(g=>!retryGaps.includes(g));job.state='pending';
  }else if(input.action==='enqueue'){
   const settings=collectionSettings(source);
   if(!Array.isArray(input.urls)||input.urls.length>5||input.urls.some((url:any)=>{try{const u=new URL(url);return !publicHttps(url)||u.hostname!==new URL(source.url).hostname||(settings.includePath&&!u.pathname.includes(settings.includePath))||(settings.excludePath&&u.pathname.includes(settings.excludePath))}catch{return true}}))return json({error:'Provide up to five public same-host URLs within source path filters'},400);
   for(const url of input.urls)if(!job.queue.some(x=>x.url===canonical(url))&&!job.visited.includes(canonical(url)))job.queue.push({url:canonical(url),depth:0,kind:'archive'});
   job=jobState(job);
  }else if(input.action==='defer'){
   if(job.state!=='blocked'||job.pending.length||job.queue.length||typeof input.reason!=='string'||input.reason.length<20)return json({error:'Defer only blocked jobs after research, with a clear reason; pending work must be processed first'},400);
   job.gaps.push({url:source.url,reason:'Deferred after targeted research: '+input.reason.slice(0,1500)});job.state='deferred';
  }else if(input.action!=='review'){
   // Hydrated candidates are only a review sample. Fetch into a new buffer and spill
   // every result to the durable table before committing the retrieval cursor.
   job=await collectChunk(source,{...job,pending:[],held:[],pendingCount:0,heldCount:0});
   await persistCandidates(jobDb(),job);job=await loadReviewQueue(jobDb(),job);
  }
  job.updatedAt=new Date().toISOString();
  const update=await jobDb().prepare('UPDATE collection_jobs SET payload=?,revision=revision+1,lease_until=0 WHERE id=? AND revision=?').bind(JSON.stringify(job),job.id,row.revision).run();
  if(update.meta.changes!==1)throw Error('Checkpoint conflict; retry with current plan');lease=undefined;
  // Log progress without marking the period attempted until discovery and candidate review finish.
  const status=collectionHealth(job).status;
  const notes='scheduledFor='+job.scheduledFor+'; coverageLabel='+job.coverageLabel+'; interval=['+job.coverageStart+', '+job.coverageEnd+'). '+job.pages+' pages in '+job.chunks+' chunks; '+job.queue.length+' queued pages; '+(job.pendingCount??job.pending.length)+' awaiting review; '+job.gaps.length+' gaps. '+job.gaps.slice(0,3).map(g=>g.reason).join('; ')+'. Discoverable metadata only; no exhaustive coverage claim.';
  await jobDb().prepare("UPDATE sources SET payload=json_set(payload,'$.lastStatus',?,'$.lastNotes',?,'$.checkStatus',?,'$.checkNotes',?,'$.lastChecked',CASE WHEN ? THEN ? ELSE json_extract(payload,'$.lastChecked') END) WHERE id=?").bind(status,notes,status,notes,['finished','blocked','deferred'].includes(job.state)?1:0,job.updatedAt,source.id).run();
  if(job.state==='blocked'&&job.gaps.some(g=>isCollectionFailure('Partial',g.reason)))await jobDb().prepare('INSERT OR IGNORE INTO automatic_collection_failures(id,source_id,attempted_at,vendor,source_label,source_url,status,reason) VALUES(?,?,?,?,?,?,?,?)').bind(job.id+':'+job.chunks,source.id,job.updatedAt,source.vendor||source.vendorId,source.label,source.url,'Failed',notes.slice(0,2000)).run();
  return json({job:{...jobSummary(job),...collectionHealth(job)},candidates:job.pending.slice(0,3),heldCandidates:(job.held||[]).slice(0,3),nextAction:job.queue.length?'Call next to continue retrieval; candidate review is independent':(job.pendingCount??job.pending.length)?'Retrieval finished; review candidates separately using this jobId, save relevant signals, verify saves, then ack their IDs':['blocked','deferred'].includes(job.state)?'Use targeted primary-source research for gaps, or retry in a later run':'Period discovery and candidate review finished'});
 }catch(e){return json({error:String(e instanceof Error?e.message:e)},500)}finally{if(lease)await jobDb().prepare('UPDATE collection_jobs SET lease_until=0 WHERE id=? AND revision=?').bind(lease.id,lease.revision).run().catch(()=>{})}
}
