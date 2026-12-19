import {trustedDestination} from './redirects'
import {alternate404,preferredUrl,fallbackEndpoints,sitemapDiscovery} from './source-discovery';
import {documentChunks} from './document-chunks';
import {collectionSettings} from './collection-settings';
import {parseDocument,publicHttps,canonical,type Entry} from './manual-collection';
export type Task={url:string;depth:number;kind:'archive'|'article'};
export type Candidate=Entry&{kind?:'metadata'|'document';id:string;dateEvidence:string;retrievedFrom:string};
export type Job={id:string;sourceId:string;sourceUrl:string;scheduledFor:string;coverageStart:string;coverageEnd:string;coverageLabel:string;queue:Task[];visited:string[];pending:Candidate[];pendingCount?:number;heldCount?:number;reviewedBase?:number;candidateStorage?:'table';held?:(Candidate&{reason:string;heldAt:string})[];gaps:{url:string;reason:string}[];pages:number;requests:number;bytes:number;reviewed:number;chunks:number;state:'pending'|'awaiting_review'|'finished'|'blocked'|'deferred';updatedAt:string;fallbackQueued?:boolean};
export function newJob(source:any,plan:any):Job{return {id:source.id+':'+plan.scheduledFor,sourceId:source.id,sourceUrl:source.url,scheduledFor:plan.scheduledFor,coverageStart:plan.coverageStart,coverageEnd:plan.coverageEnd,coverageLabel:plan.coverageLabel,queue:[...(new URL(source.url).hostname==='www.ory.com'&&new URL(source.url).pathname.replace(/\/$/,'')==='/blog/category/company-news'?[{url:'https://www.ory.com/blog',depth:0,kind:'archive' as const}]:[]),...(new URL(source.url).hostname==='fusionauth.io'&&new URL(source.url).pathname==='/docs/release-notes'?[{url:'https://fusionauth.io/docs/releases.xml',depth:0,kind:'archive' as const}]:[]),{url:source.url,depth:0,kind:'archive'}],visited:[],pending:[],gaps:[],pages:0,requests:0,bytes:0,reviewed:0,chunks:0,state:'pending',updatedAt:new Date().toISOString()}}
export function jobState(job:Job){job.state=job.queue.length?'pending':(job.pendingCount??job.pending.length)?'awaiting_review':(job.gaps.length||(job.heldCount??job.held?.length))?'blocked':'finished';return job}
export function acknowledge(job:Job,ids:string[]){const reviewed=new Set(ids);job.reviewed+=job.pending.filter(x=>reviewed.has(x.id)).length;job.pending=job.pending.filter(x=>!reviewed.has(x.id));return jobState(job)}
// Preserve unresolved candidates as explicit research gaps; never mark them reviewed.
export function holdCandidates(job:Job,ids:string[],reason:string){
 const selected=new Set(ids);job.held ||= [];
 for(const c of job.pending.filter(c=>selected.has(c.id))){job.held.push({...c,reason,heldAt:new Date().toISOString()});job.gaps.push({url:c.url,reason:'Candidate '+c.id+' requires research: '+reason});}
 job.pending=job.pending.filter(c=>!selected.has(c.id));return jobState(job);
}
export function restoreCandidates(job:Job,ids:string[]){
 const selected=new Set(ids);const held=(job.held||[]).filter(c=>selected.has(c.id));
 for(const {reason,heldAt,...c} of held)if(!job.pending.some(p=>p.id===c.id))job.pending.push(c);
 job.held=(job.held||[]).filter(c=>!selected.has(c.id));
 job.gaps=job.gaps.filter(g=>!held.some(c=>g.reason.startsWith('Candidate '+c.id+' requires research:')));return jobState(job);
}
const allowed=(url:string,source:any,settings:ReturnType<typeof collectionSettings>)=>{try{const u=new URL(url);return publicHttps(url)&&trustedDestination(source.url,u,settings.redirectHost)&&(!settings.includePath||u.pathname.includes(settings.includePath))&&(!settings.excludePath||!u.pathname.includes(settings.excludePath))}catch{return false}};
async function entryId(e:Entry){const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(e.url+'|'+e.title+'|'+e.date));return Array.from(new Uint8Array(digest)).map(x=>x.toString(16).padStart(2,'0')).join('').slice(0,32)}
// Date-only publisher metadata belongs to a calendar day in the supplied Eastern interval.
export function inWindow(date:string,job:Job,publishedAt?:string){if(publishedAt&&/T\d{2}:/.test(publishedAt)&&/(?:Z|[+-]\d{2}:?\d{2})$/i.test(publishedAt)){const instant=Date.parse(publishedAt);if(Number.isFinite(instant))return instant>=Date.parse(job.coverageStart)&&instant<Date.parse(job.coverageEnd)}const easternDay=(value:string)=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value));return date>=easternDay(job.coverageStart)&&date<easternDay(job.coverageEnd)}
export async function collectChunk(source:any,original:Job,fetcher:typeof fetch=fetch){
 const job:Job=structuredClone(original),settings=collectionSettings(source);
 // Retrieval continues independently of unreviewed candidates.
 // Recover old checkpoints created before fallback discovery existed.
 if(!job.queue.length&&job.gaps.length&&!job.fallbackQueued)job.queue=fallbackEndpoints(source.url).map(url=>({url,depth:0,kind:'archive' as const}));
 const deadline=Date.now()+Math.min(15,settings.budgetSeconds)*1000;
 const limitPages=Math.min(3,settings.maxPages),limitRequests=Math.min(8,settings.maxRequests);
 const limitBytes=Math.min(8000000,settings.totalSizeMB*1000000),pageBytes=settings.pageSizeMB*1000000;
 let pages=0,requests=0,bytes=0;
 async function read(task:Task){let url=task.url, triedAlternate=false;
  for(let redirects=0;redirects<=settings.maxRedirects;redirects++){
   const preferred=preferredUrl(url);
   if(preferred!==url&&allowed(preferred,source,settings)){url=preferred;}
   if(!allowed(url,source,settings))throw Error('URL is outside the configured source scope');
   if(requests>=limitRequests||Date.now()>=deadline)throw Error('Chunk budget reached');
   requests++;job.requests++;
   const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),Math.max(1,Math.min(settings.requestSeconds*1000,deadline-Date.now())));
   let response:Response|undefined;
   try{
    response=await fetcher(url,{redirect:'manual',signal:controller.signal,headers:{Accept:'application/rss+xml,application/atom+xml,text/html,application/xml','User-Agent':'IdentitySignalMonitor/2.0 (+public vendor announcement research)'}});
    if(response.status>=300&&response.status<400){const location=response.headers.get('location');if(!location||redirects===settings.maxRedirects)throw Error('Redirect limit or missing destination');url=new URL(location,url).href;continue}
    if(response.status===404&&!triedAlternate&&requests<limitRequests&&Date.now()<deadline){
     const alternate=alternate404(url);
     if(alternate&&allowed(alternate,source,settings)){
      triedAlternate=true;url=alternate;
      redirects--; // A separate request, but not a redirect.
      continue;
     }
    }
    if(!response.ok)throw Error('HTTP '+response.status);
    const length=Number(response.headers.get('content-length')||0);// Oversized pages are read only to the page cap for feed/archive discovery.

    if(Math.min(length,pageBytes)>limitBytes-bytes)throw Error('Chunk data budget reached');
    const reader=response.body?.getReader();if(!reader)throw Error('Empty response');
    const parts:Uint8Array[]=[];let count=0,truncated=false;
    try{while(true){if(Date.now()>=deadline)throw Error('Chunk budget reached');const {value,done}=await reader.read();if(done)break;bytes+=value.length;job.bytes+=value.length;if(bytes>limitBytes)throw Error('Chunk data budget reached');const part=value.slice(0,Math.max(0,Math.floor(pageBytes-count)));parts.push(part);count+=part.length;if(part.length<value.length||count>=pageBytes){truncated=true;break}}}finally{await reader.cancel().catch(()=>{})}
    const body=new Uint8Array(count);let offset=0;for(const part of parts){body.set(part,offset);offset+=part.length}
    const html=new TextDecoder().decode(body);if(/<title[^>]*>[^<]*(?:access denied|just a moment|attention required|robot check)/i.test(html)||/id=[\"'](?:challenge-form|cf-challenge)/i.test(html))throw Error('Publisher challenge page returned HTTP 200; no usable content');pages++;job.pages++;return {page:parseDocument(html,url,settings),url,truncated,text:documentChunks(html).filter(x=>x.length>100),sitemap:!truncated?sitemapDiscovery(html,source.url):null};
   }finally{clearTimeout(timer);await response?.body?.cancel().catch(()=>{})}
  }throw Error('Redirect limit reached');
 }
 const visited=new Set(job.visited);
 function queueFallbacks(){if(job.fallbackQueued)return;job.fallbackQueued=true;for(const url of fallbackEndpoints(source.url))enqueue({url,depth:0,kind:'archive'});}

 const enqueue=(task:Task)=>{const url=canonical(task.url);if(visited.has(url)||job.queue.some(x=>canonical(x.url)===url))return;if(!allowed(url,source,settings))return;if(job.queue.length+visited.size>=5000){if(!job.gaps.some(x=>x.reason==='Discovery safety limit reached'))job.gaps.push({url:task.url,reason:'Discovery safety limit reached'});return}job.queue.push({...task,url})};
 while(job.queue.length&&pages<limitPages&&requests<limitRequests&&Date.now()<deadline&&bytes<limitBytes){
  const task=job.queue[0],url=canonical(task.url);
  if(visited.has(url)){job.queue.shift();continue}
  try{
   let result:Awaited<ReturnType<typeof read>>|undefined;for(let attempt=0;attempt<=settings.retries;attempt++){try{result=await read(task);break}catch(e){if(attempt===settings.retries||!/HTTP (?:408|429|5\d\d)|timeout|abort|network|fetch failed/i.test(String(e)))throw e}}if(!result)throw Error('Retrieval failed');const page=result.page;
   if(result.truncated)job.gaps.push({url:task.url,reason:'Page exceeds configured page size; partial prefix used only to discover smaller feeds/archive pages'});
   // Persist each entry before advancing the page cursor. Research/acknowledgment is a separate step.
   for(const entry of result.truncated?[]:page.entries){if(!allowed(entry.url,source,settings))continue;if(entry.date&&!inWindow(entry.date,job,entry.publishedAt))continue;if(!entry.date&&!settings.includeUndated){const id=await entryId(entry);job.held ||= [];if(!job.held.some(c=>c.id===id))job.held.push({...entry,id,kind:'metadata',dateEvidence:'Unknown',retrievedFrom:result.url,reason:'Publication date unknown',heldAt:new Date().toISOString()});job.gaps.push({url:entry.url,reason:'Publication date unknown'});continue}const id=await entryId(entry);if(!job.pending.some(x=>x.id===id))job.pending.push({...entry,id,dateEvidence:entry.date?'Publisher feed or article metadata; researcher must verify':'Unknown',retrievedFrom:result.url})}
   // Rolling changelogs often have dated headings but no Article metadata. Return small text
   // sections for research instead of dropping the page or dumping its entire HTML.
   if(!result.truncated&&!result.sitemap&&!page.feed&&!page.entries.length&&(!page.links.length||task.kind==='article')){for(const [index,summary] of result.text.entries()){
    const entry={title:'Source text section '+(index+1)+' of '+result.text.length,url:result.url,date:'',summary};
    job.pending.push({...entry,id:await entryId(entry),kind:'document',dateEvidence:'Mixed or unknown dates: verify each release date in text; do not save this section as a signal',retrievedFrom:result.url});
   }}
   job.queue.shift();visited.add(url);
   if(result.sitemap){for(const index of result.sitemap.indexes)enqueue({url:index,depth:0,kind:'archive'});for(const article of result.sitemap.articles)enqueue({url:article,depth:0,kind:'article'});if(result.sitemap.limited)job.gaps.push({url:task.url,reason:'Sitemap discovery capped; remaining URLs require targeted research'});}

   // Pagination does not consume article-link depth. Feed discovery is cheap and prioritized.
   for(const feed of settings.parseFeeds?page.feeds:[])enqueue({url:feed,depth:task.depth,kind:'archive'});
   for(const next of page.pagination)enqueue({url:next,depth:task.depth,kind:'archive'});
   if(result.truncated)queueFallbacks();
   if(task.kind==='archive'&&!page.feed&&settings.followArticleLinks&&task.depth<settings.maxDepth){for(const link of page.links)if(!page.entries.some(x=>canonical(x.url)===canonical(link)))enqueue({url:link,depth:task.depth+1,kind:'article'});}
   else if(task.kind==='archive'&&!page.feed&&settings.followArticleLinks&&page.links.length)job.gaps.push({url:task.url,reason:'Article discovery depth limit reached'});
   if(!result.sitemap&&!page.entries.length&&!page.links.length&&!page.pagination.length&&!page.feeds.length&&!result.text.length)job.gaps.push({url:task.url,reason:'No extractable entries or archive links; dynamic content may require targeted research'});
  }catch(e){const reason=String(e instanceof Error?e.message:e);if(/Chunk .*budget reached/.test(reason))break;job.queue.shift();visited.add(url);job.gaps.push({url:task.url,reason});if(task.url===source.url&&/HTTP|timeout|abort/i.test(reason))queueFallbacks();}
 }
 job.visited=[...visited];job.chunks++;job.updatedAt=new Date().toISOString();return jobState(job);
}
export function jobSummary(job:Job){return {id:job.id,sourceId:job.sourceId,scheduledFor:job.scheduledFor,coverageStart:job.coverageStart,coverageEnd:job.coverageEnd,coverageLabel:job.coverageLabel,state:job.state,pendingPages:job.queue.length,pendingReview:job.pendingCount??job.pending.length,heldCandidates:job.heldCount??job.held?.length??0,retrievalComplete:job.queue.length===0,pagesRead:job.pages,requestsMade:job.requests,bytesRead:job.bytes,reviewed:job.reviewed,chunks:job.chunks,gaps:job.gaps.slice(0,20),gapCount:job.gaps.length,coverage:'Discoverable feed, archive and article metadata only; exhaustive coverage is not established',updatedAt:job.updatedAt}}
