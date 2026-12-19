import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {collectChunk,newJob,type Job} from '../lib/chunked-collection';
import {initializeReviewQueue,loadReviewQueue,persistCandidates,reviewCandidates} from '../lib/review-queue';
import {collectionPriority} from '../lib/collection-priority';
class D1 {
 sqlite=new DatabaseSync(':memory:');
 prepare(sql:string){const db=this.sqlite;const statement=(args:any[]=[])=>({bind(...values:any[]){return statement(values)},run(){const r=db.prepare(sql).run(...args);return {meta:{changes:Number(r.changes)}}},all(){return {results:db.prepare(sql).all(...args)}}});return statement();}
 async batch(statements:any[]){return statements.map(s=>s.run())}
}
const source={id:'s',url:'https://vendor.example/blog/',collection:{maxPages:1}};
const plan={scheduledFor:'2026-12-14T14:00:00Z',coverageStart:'2026-12-07T05:00:00Z',coverageEnd:'2026-12-14T05:00:00Z',coverageLabel:'December 7–13'};
const entry=(n:number)=>`<item><title>Release ${n}</title><link>https://vendor.example/blog/release-${n}</link><pubDate>2026-12-10</pubDate></item>`;
test('pending reviews never stop pagination and retrieval can finish without a single acknowledgment',async()=>{
 let calls=0;const fetcher=async(url:any)=>{calls++;const n=Number(new URL(url).searchParams.get('page')||1);return new Response(`<rss>${entry(n)}</rss>`+(n<3?`<link rel="next" href="?page=${n+1}">`:''));};
 let job=newJob(source,plan);
 for(let page=0;page<3;page++)job=await collectChunk(source,job,fetcher as any);
 assert.equal(calls,3);assert.equal(job.queue.length,0);assert.equal(job.pending.length,3);assert.equal(job.reviewed,0);assert.equal(job.state,'awaiting_review');
});
test('review-only current periods do not mask older retrieval queues or prevent future periods',()=>{
 const current=newJob(source,plan);current.queue=[];current.state='awaiting_review';current.pendingCount=1000;
 const old=newJob(source,{...plan,scheduledFor:'2026-12-07T14:00:00Z'});old.state='awaiting_review';
 assert.equal(collectionPriority([old,current],plan.scheduledFor).job?.id,old.id);
 old.queue=[];assert.equal(collectionPriority([old,current],plan.scheduledFor).job,undefined);
 assert.equal(collectionPriority([old,current],'2026-12-21T14:00:00Z').create,true);
});
test('more than 300 candidates persist separately while the next page is still collected',async()=>{
 const db=new D1();await initializeReviewQueue(db);let job=newJob(source,plan);await loadReviewQueue(db,job);
 const fetcher=async(url:any)=>new Response(new URL(url).searchParams.has('page')?`<rss>${entry(999)}</rss>`:`<rss>${Array.from({length:450},(_,i)=>entry(i)).join('')}</rss><link rel="next" href="?page=2">`);
 const next=async()=>{job=await collectChunk(source,{...job,pending:[],held:[],pendingCount:0,heldCount:0},fetcher as any);await persistCandidates(db,job);job=await loadReviewQueue(db,job);};
 await next();assert.equal(job.pendingCount,450);assert.equal(job.pending.length,3);assert.equal(job.queue.length,1);
 await next();assert.equal(job.pendingCount,451);assert.equal(job.queue.length,0);assert.equal(job.reviewed,0);
 const persisted=JSON.parse(JSON.stringify(job)) as Job;assert.ok(JSON.stringify(persisted).length<5000);await loadReviewQueue(db,persisted);assert.equal(persisted.pendingCount,451);
});
test('legacy queues migrate idempotently; reviewed candidates never resurrect from repeated retrieval',async()=>{
 const db=new D1();await initializeReviewQueue(db);const legacy=await collectChunk(source,newJob(source,plan),(async()=>new Response(`<rss>${entry(1)}</rss>`)) as any);legacy.reviewed=7;
 const stale=structuredClone(legacy);let job=await loadReviewQueue(db,legacy);const id=job.pending[0].id;
 await reviewCandidates(db,job,'ack',[id]);assert.equal(job.reviewed,8);assert.equal(job.pendingCount,0);
 await loadReviewQueue(db,stale);assert.equal(stale.pendingCount,0);assert.equal(stale.reviewed,8);
 await reviewCandidates(db,job,'ack',[id]);assert.equal(job.reviewed,8);
});
test('held candidates and pending counts survive reload and can be restored without blocking pages',async()=>{
 const db=new D1();await initializeReviewQueue(db);let job=await collectChunk(source,newJob(source,plan),(async()=>new Response(`<rss>${entry(1)}</rss>`)) as any);job=await loadReviewQueue(db,job);const id=job.pending[0].id;
 job.queue.push({url:source.url+'?page=2',depth:0,kind:'archive'});
 await reviewCandidates(db,job,'hold',[id],'Publisher date needs independent confirmation');assert.equal(job.heldCount,1);assert.equal(job.state,'pending');
 const reloaded=JSON.parse(JSON.stringify(job));await loadReviewQueue(db,reloaded);assert.equal(reloaded.heldCount,1);assert.equal(reloaded.held[0].reason,'Publisher date needs independent confirmation');
 await reviewCandidates(db,reloaded,'restore',[id]);assert.equal(reloaded.pendingCount,1);assert.equal(reloaded.heldCount,0);assert.equal(reloaded.state,'pending');
});
