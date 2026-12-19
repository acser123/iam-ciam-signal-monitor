import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newJob,collectChunk,holdCandidates,restoreCandidates,acknowledge} from '../lib/chunked-collection';
import {fairSources,collectionHealth} from '../lib/collection-health';
import {collectionPriority} from '../lib/collection-priority';
import {parseDocument} from '../lib/manual-collection';
const source={id:'s',url:'https://vendor.example/blog/'};
const plan={scheduledFor:'2026-12-14T14:00:00Z',coverageStart:'2026-12-07T05:00:00Z',coverageEnd:'2026-12-14T05:00:00Z',coverageLabel:'December 7–13'};
const feed='<rss><item><title>New release</title><link>https://vendor.example/blog/release</link><pubDate>2026-12-10</pubDate></item></rss>';
test('least recently worked sources are selected across distinct vendors before repeats',()=>{
 const ordered=fairSources([{id:'a',vendor:'A',health:{lastProgressAt:'2026-12-01'}},{id:'a2',vendor:'A',health:{lastProgressAt:'2026-12-02'}},{id:'b',vendor:'B'},{id:'c',vendor:'C'},{id:'d',vendor:'D',health:{lastProgressAt:'2026-12-03'}}]);
 assert.deepEqual(ordered.map(s=>s.id),['b','c','a','d','a2']);
});
test('persisted progress rotates sources across short scheduled runs',()=>{
 const sources=Array.from({length:43},(_,n)=>({id:String(n).padStart(2,'0'),vendor:'Vendor '+n,health:{lastProgressAt:''}}));
 const visited=new Set<string>();for(let pass=0;pass<11;pass++)for(const s of fairSources(sources).slice(0,4)){visited.add(s.id);s.health.lastProgressAt='2026-12-19T'+String(pass).padStart(2,'0');}
 assert.equal(visited.size,43);
});
test('unknown dates can be held without being acknowledged and restored intact',async()=>{
 const job=await collectChunk(source,newJob(source,plan),(async()=>new Response(feed)) as any);
 const candidate=structuredClone(job.pending[0]);holdCandidates(job,[candidate.id],'Publication date needs publisher confirmation');
 assert.equal(job.reviewed,0);assert.equal(job.pending.length,0);assert.equal(job.held?.length,1);assert.equal(job.state,'blocked');
 assert.equal(collectionHealth(job).review,'Research required');
 restoreCandidates(job,[candidate.id]);assert.deepEqual(job.pending[0],candidate);assert.equal(job.gaps.length,0);assert.equal(job.state,'awaiting_review');
 acknowledge(job,[candidate.id]);assert.equal(job.state,'finished');assert.equal(job.reviewed,1);
});
test('holding twice is idempotent and preserves unrelated retrieval gaps',async()=>{
 const job=await collectChunk(source,newJob(source,plan),(async()=>new Response(feed)) as any);const id=job.pending[0].id;
 job.gaps.push({url:source.url,reason:'HTTP 403'});holdCandidates(job,[id],'Date uncertainty after publisher research');holdCandidates(job,[id],'Date uncertainty after publisher research');restoreCandidates(job,[id]);
 assert.equal(job.pending.length,1);assert.equal(job.gaps.length,1);assert.equal(job.gaps[0].reason,'HTTP 403');
});
test('stalled review is reported separately from active retrieval',()=>{
 const job=newJob(source,plan);job.state='awaiting_review';job.updatedAt='2026-12-07T14:00:00Z';
 job.queue=[];assert.equal(collectionHealth(job,Date.parse('2026-12-19T10:00:00Z')).stale,false);job.queue.push({url:source.url,depth:0,kind:'archive'});assert.equal(collectionHealth(job,Date.parse('2026-12-19T10:00:00Z')).stale,true);job.queue=[];
 assert.equal(collectionHealth(job).status,'Awaiting review');job.state='finished';assert.equal(collectionHealth(job).stale,false);
});
test('long-running checkpoints are still recoverable after thirty chunks',()=>{
 const old=newJob(source,{...plan,scheduledFor:'2026-12-07T14:00:00Z'});old.chunks=31;old.state='awaiting_review';const current=newJob(source,plan);current.state='finished';current.queue=[];
 assert.equal(collectionPriority([old,current],plan.scheduledFor).job?.id,old.id);
});
test('article related links do not generate false archive depth gaps',async()=>{
 const job=newJob(source,plan);job.queue=[{url:source.url+'release',depth:1,kind:'article'}];
 const collected=await collectChunk(source,job,(async()=>new Response('<meta property="article:published_time" content="2026-12-10"><meta property="og:title" content="A new release"><a href="/blog/related">A related post to read</a>')) as any);
 assert.equal(collected.pending.length,1);assert.equal(collected.gaps.length,0);assert.equal(collected.queue.length,0);
});
test('navigation links are removed before archive discovery',()=>{
 const page=parseDocument('<nav><a href="/blog/nav-post">An irrelevant navigation post</a></nav><h2><a href="/blog/release">A new release announcement</a></h2>',source.url);
 assert.deepEqual(page.links,[source.url+'release']);
});
test('HTTP 200 publisher challenge cannot become successful coverage',async()=>{
 const job=await collectChunk(source,newJob(source,plan),(async()=>new Response('<title>Just a moment...</title><form id="challenge-form">wait</form>')) as any);
 assert.equal(job.state,'blocked');assert.equal(job.pending.length,0);assert.match(job.gaps[0].reason,/challenge page/);
});
test('transient failures use saved retry count while permanent 403s do not loop',async()=>{
 let calls=0;const s={...source,collection:{retries:1,maxRequests:2}};
 const job=await collectChunk(s,newJob(s,plan),(async()=>++calls===1?new Response('Unavailable',{status:503}):new Response(feed)) as any);
 assert.equal(calls,2);assert.equal(job.pending.length,1);assert.equal(job.gaps.length,0);
 calls=0;await collectChunk({...s,collection:{retries:2,maxRequests:1}},newJob(s,plan),(async()=>{calls++;return new Response('denied',{status:403})}) as any);assert.equal(calls,1);
});
test('Ory scheduled collection starts at current publisher blog instead of stale category only',()=>{
 const job=newJob({...source,url:'https://www.ory.com/blog/category/company-news'},plan);
 assert.equal(job.queue[0].url,'https://www.ory.com/blog');
});

test('documentation indexes discover same-product HTML release notes without unrelated manuals',()=>{
 const page=parseDocument('<a href="release-notes-4.10/data/release-notes.html">HTML</a><a href="setup/data/setup.html">HTML</a>','https://www.netiq.com/documentation/identity-manager-4.10/');
 assert.deepEqual(page.links,['https://www.netiq.com/documentation/identity-manager-4.10/release-notes-4.10/data/release-notes.html']);
});

test('IBM and NetIQ fallbacks use identified publisher pages rather than generic nonexistent feeds',async()=>{
 const {fallbackEndpoints}=await import('../lib/source-discovery');
 assert.deepEqual(fallbackEndpoints('https://www.ibm.com/docs/en/security-verify?topic=verify-whats-new'),['https://www.ibm.com/support/pages/node/7299378','https://www.ibm.com/support/pages/node/7297500']);
 assert.deepEqual(fallbackEndpoints('https://www.netiq.com/documentation/'),['https://www.netiq.com/documentation/identity-manager-4.10/']);
});

test('minified publisher HTML yields JSON-LD dates and RSS anchors with unquoted attributes',()=>{
 const page=parseDocument('<script type=application/ld+json>{"@type":"BlogPosting","headline":"Core API Release 38.6.4","datePublished":"2026-12-11","url":"https://www.loginradius.com/docs/changelog/2026/12/11/core-api-v38-6-4/"}</script><main><article><header><a href=/docs/changelog/rss.xml title="RSS feed">Subscribe</a></header></article></main>','https://www.loginradius.com/docs/changelog');
 assert.equal(page.entries[0].date,'2026-12-11');assert.deepEqual(page.feeds,['https://www.loginradius.com/docs/changelog/rss.xml']);
});
test('document research sections preserve the release heading and its publication date',async()=>{
 const {documentChunks}=await import('../lib/document-chunks');
 const text=documentChunks('<main><article><header><h1>Release 38.6.4</h1><time datetime=2026-12-11>December 11, 2026</time></header><p>Release content</p></article></main>');
 assert.match(text[0],/Release 38.6.4/);assert.match(text[0],/December 11, 2026/);
});

test('IBM Verify 403 retains the gap and collects dated support bulletins within the window',async()=>{
 const {collectSource}=await import('../lib/manual-collection');
 const url='https://www.ibm.com/docs/en/security-verify?topic=verify-whats-new';
 const result=await collectSource({id:'ibm',url,collection:{lookbackDays:30}},[],async input=>{
  if(String(input)===url)return new Response(null,{status:403,statusText:'Forbidden'});
  const date=String(input).endsWith('7299378')?'2026-12-04':'2026-11-19';
  return new Response(`<meta name="dcterms.date" content="${date}"><h1>What&#039;s new for IBM Verify</h1>`);
 },new Date('2026-12-30'));
 assert.match(result.errors[0],/HTTP 403 Forbidden/);
 assert.equal(result.entriesFound,2);
 assert.equal(result.signals.length,1);
 assert.equal(result.signals[0].title,"What's new for IBM Verify");
 assert.equal(result.signals[0].date,'2026-12-04');
});
