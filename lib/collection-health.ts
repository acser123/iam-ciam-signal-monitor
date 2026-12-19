import type {Job} from './chunked-collection';
export function collectionHealth(job:Job,now=Date.now()){
 const unfinished=job.queue.length>0;
 const stale=unfinished&&now-Date.parse(job.updatedAt)>24*60*60*1000;
 return {retrieval:job.queue.length?'Queued':job.pages?'Downloaded':'No usable pages',
  review:(job.pendingCount??job.pending.length)?'Awaiting review':(job.heldCount??job.held?.length)?'Research required':job.state==='finished'?'Reviewed':'Incomplete',
  coverage:job.state==='finished'?'Discoverable coverage reviewed':'Incomplete',
  stale,retrievalComplete:job.queue.length===0,heldCandidates:job.heldCount??job.held?.length??0,
  status:job.state==='finished'?'Reviewed':job.state==='awaiting_review'?'Awaiting review':job.state==='pending'?'Queued':job.pages?'Partial':'Failed'};
}
// Least recently worked sources first, with one source per vendor before repeats.
export function fairSources<T extends {id:string;vendor?:string;health?:any;checkpoint?:any}>(sources:T[]):T[]{
 const time=(s:T)=>s.health?.lastProgressAt||s.checkpoint?.updatedAt||'';
 const remaining=[...sources].sort((a,b)=>time(a).localeCompare(time(b))||a.id.localeCompare(b.id));
 const result:T[]=[];
 while(remaining.length){const vendors=new Set<string>();for(let i=0;i<remaining.length;){const vendor=remaining[i].vendor||remaining[i].id;if(vendors.has(vendor)){i++;continue}vendors.add(vendor);result.push(remaining.splice(i,1)[0]);}}
 return result;
}
