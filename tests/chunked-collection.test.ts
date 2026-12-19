import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newJob,collectChunk,acknowledge,inWindow} from '../lib/chunked-collection';
import {parseDocument} from '../lib/manual-collection';
const source={id:'s',url:'https://vendor.example/blog/',collection:{maxDepth:0,followArticleLinks:false}};
const plan={scheduledFor:'2026-11-23T14:00:00Z',coverageStart:'2026-11-16T05:00:00Z',coverageEnd:'2026-11-23T05:00:00Z',coverageLabel:'2026-11-16 through 2026-11-22'};
const entry=(n:number)=>`<item><title>Release ${n}</title><link>https://vendor.example/blog/release-${n}</link><pubDate>2026-11-20</pubDate></item>`;
test('pagination continues across checkpoints at article depth zero, ignoring disabled manual pagination',async()=>{
 let calls=0;const fetcher=async(url:any)=>{calls++;const n=Number(new URL(url).searchParams.get('page')||1);return new Response(n<6?`<a rel="next" href="?page=${n+1}">Next</a>`:`<rss>${entry(n)}</rss>`)};
 const first=await collectChunk(source,newJob(source,plan),fetcher as any);assert.equal(first.pages,3);assert.equal(first.queue.length,1);assert.equal(first.state,'pending');
 const second=await collectChunk(source,JSON.parse(JSON.stringify(first)),fetcher as any);assert.equal(calls,6);assert.equal(second.pending.length,1);assert.equal(second.state,'awaiting_review');assert.equal(acknowledge(second,[second.pending[0].id]).state,'finished');
});
test('completed traversal makes no further requests and repeated acknowledgments are harmless',async()=>{
 let calls=0;const fetcher=async()=>{calls++;return new Response(`<rss>${entry(1)}</rss>`)};
 const job=await collectChunk(source,newJob(source,plan),fetcher as any);await collectChunk(source,job,fetcher as any);assert.equal(calls,1);assert.equal(job.pending.length,1);const ids=job.pending.map(x=>x.id);acknowledge(job,ids);acknowledge(job,ids);assert.equal(job.reviewed,1);
});
test('Eastern interval is inclusive/exclusive for date-only and timestamp metadata',()=>{
 const job=newJob(source,plan);assert.equal(inWindow('2026-11-16',job),true);assert.equal(inWindow('2026-11-23',job),false);assert.equal(inWindow('2026-11-23',job,'2026-11-23T04:59:59Z'),true);assert.equal(inWindow('2026-11-23',job,'2026-11-23T05:00:00Z'),false);
});
test('oversized and blocked pages leave explicit resumable gaps without claiming success',async()=>{
 const job=await collectChunk(source,newJob(source,plan),(async()=>new Response('big',{headers:{'content-length':'9000000'}})) as any);assert.equal(job.state,'blocked');
 const blocked=await collectChunk(source,newJob(source,plan),(async()=>new Response('denied',{status:403})) as any);assert.equal(blocked.state,'blocked');assert.match(blocked.gaps[0].reason,/403/);
});
test('feeds and next-page text discovered; cross-host redirects rejected before fetching destination',async()=>{
 const parsed=parseDocument('<link rel="alternate" type="application/rss+xml" href="/feed"><a href="?page=2">Older posts</a>',source.url);assert.deepEqual(parsed.feeds,['https://vendor.example/feed']);assert.equal(parsed.pagination.length,1);
 const seen:string[]=[];const job=await collectChunk(source,newJob(source,plan),(async(url:any)=>{seen.push(url);return new Response(null,{status:302,headers:{location:'https://evil.example/blog/'}})}) as any);assert.equal(seen.length,1);assert.equal(job.state,'blocked');assert.match(job.gaps[0].reason,/scope/);
});
test('one permitted HTTP request can read its body completely',async()=>{
 const job=await collectChunk({...source,collection:{...source.collection,maxRequests:1}},newJob(source,plan),(async()=>new Response(`<rss>${entry(1)}</rss>`)) as any);assert.equal(job.pages,1);assert.equal(job.pending.length,1);
});

test('rolling changelog text is returned in short reviewable sections, not an undated signal',async()=>{
 const job=await collectChunk(source,newJob(source,plan),(async()=>new Response('<main><h2>November 20, 2026</h2><p>Release details '+ 'useful text '.repeat(1000)+'</p></main>')) as any);assert.ok(job.pending.length>1);assert.ok(job.pending.every(x=>x.kind==='document'&&x.summary.length<=4000));assert.equal(job.state,'awaiting_review');
});
test('oversized HTML can discover a smaller feed without accepting incomplete article metadata',async()=>{
 const small={...source,collection:{...source.collection,pageSizeMB:0.05}};const html='<link rel="alternate" type="application/rss+xml" href="/feed">'+ 'x'.repeat(70000);const job=await collectChunk(small,newJob(small,plan),(async(url:any)=>new Response(String(url).endsWith('/feed')?'<rss>'+entry(1)+'</rss>':html)) as any);assert.ok(job.gaps.some(x=>/page size/.test(x.reason)));assert.ok(job.pending.some(x=>x.title==='Release 1'));assert.ok(job.pages>=2);
});

test('403 fallback feed yields candidates while original access gap remains visible',async()=>{
 const seen:string[]=[];const job=await collectChunk(source,newJob(source,plan),(async(url:any)=>{seen.push(String(url));return String(url).endsWith('/feed.xml')?new Response('<rss>'+entry(7)+'</rss>'):new Response('Forbidden',{status:403})}) as any);
 assert.ok(job.pending.some(x=>x.title==='Release 7'));assert.ok(job.gaps.some(x=>x.reason==='HTTP 403'));assert.ok(seen.every(x=>new URL(x).hostname==='vendor.example'));
});
test('sitemap modification dates order discovery but never become publication evidence',async()=>{
 const {sitemapDiscovery}=await import('../lib/source-discovery');
 const result=sitemapDiscovery('<urlset><url><loc>https://vendor.example/blog/new</loc><lastmod>2026-11-20</lastmod></url><url><loc>https://evil.example/blog/no</loc></url></urlset>',source.url)!;
 assert.deepEqual(result.articles,['https://vendor.example/blog/new']);assert.equal(parseDocument('<urlset><url><loc>https://vendor.example/blog/new</loc><lastmod>2026-11-20</lastmod></url></urlset>',source.url).entries.length,0);
});
test('default 5 MB page budget processes large HTML metadata instead of dropping the page',async()=>{
 const html='<script>'+ 'x'.repeat(1600000)+'</script><meta property="article:published_time" content="2026-11-20"><meta property="og:title" content="Large page release">';
 const job=await collectChunk(source,newJob(source,plan),(async()=>new Response(html)) as any);assert.equal(job.pending[0].title,'Large page release');assert.equal(job.gaps.length,0);
});

test('blocked or unfinished November jobs cannot starve December collection',async()=>{
 const {collectionPriority}=await import('../lib/collection-priority');
 const old=newJob(source,plan);old.state='blocked';const next='2026-12-07T14:00:00Z';
 assert.equal(collectionPriority([old],next).create,true);old.state='awaiting_review';assert.equal(collectionPriority([old],next).create,true);
 const current=newJob(source,{...plan,scheduledFor:next});assert.equal(collectionPriority([old,current],next).job?.id,current.id);
 current.state='finished';current.queue=[];assert.equal(collectionPriority([old,current],next).job?.id,old.id);
 old.state='blocked';old.queue=[];assert.equal(collectionPriority([old,current],next).job,undefined);
});

test('Auth0 release cards yield individually dated candidates despite unrelated navigation links',async()=>{
 const source={id:'auth0',url:'https://auth0.com/changelog'};
 const html='<article class="oktave-changelog-entry" id="x"><p>December 4, 2026</p><h2><button>Teams SSO Early Access</button></h2><div><p>Enterprise Plan only; SAML and OIDC.</p></div></article><a href="/blog/unrelated-article">Unrelated navigation article</a>';
 const plan={scheduledFor:'2026-12-07T14:00:00Z',coverageStart:'2026-11-30T05:00:00Z',coverageEnd:'2026-12-07T05:00:00Z',coverageLabel:'Nov 30–Dec 6'};
 const job=await collectChunk({...source,collection:{maxPages:1}},newJob(source,plan),(async()=>new Response(html)) as any);
 assert.equal(job.pending[0].date,'2026-12-04');assert.equal(job.pending[0].title,'Teams SSO Early Access');assert.match(job.pending[0].summary,/Enterprise Plan/);
});
