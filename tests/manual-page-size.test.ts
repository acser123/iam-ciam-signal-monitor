import test from 'node:test'
import assert from 'node:assert/strict'
import {collectSource} from '../lib/manual-collection'
import {manualHealth} from '../lib/manual-health'

const url='https://example.org/news'
const source={url,collection:{pageSizeMB:0.05,retries:2}}
const now=new Date('2026-12-01T10:00:00Z')
const item='<item><title>New identity controls for applications</title><link>https://example.org/posts/new</link><pubDate>2026-12-01</pubDate></item>'
const feed='<rss>'+item+'</rss>'
const html='<link rel="alternate" type="application/rss+xml" href="/feed"><meta property="og:title" content="Incomplete news story"><meta property="article:published_time" content="2026-12-01">'
for(const declared of [true,false]){
 test('oversized HTML discovers a smaller feed with declared size '+declared,async()=>{
  const seen:string[]=[]
  const result=await collectSource(source,[],async input=>{
   seen.push(String(input))
   if(String(input).endsWith('/feed'))return new Response(feed)
   const body=new ReadableStream({start(c){
    c.enqueue(new TextEncoder().encode(html.padEnd(49999,' ')))
    c.enqueue(new Uint8Array(3000))
    c.close()
   }})
   return new Response(body,{headers:declared?{'content-length':'52999'}:{}})
  },now)
  assert.deepEqual(seen,[url,'https://example.org/feed'])
  assert.deepEqual(result.errors,[])
  assert.equal(result.bytesRead,50000+feed.length)
  assert.deepEqual(result.signals.map((s:any)=>s.title),['New identity controls for applications'])
  assert.equal(manualHealth({...source,lastCollection:result}).status,'Partial')
  assert.equal(result.truncatedPages,1)
 })
}
test('oversized feeds retain only complete entries',async()=>{
 const result=await collectSource(source,[],async()=>new Response('<rss>'+item+'<item><title>Unfinished</title><description>'+'a'.repeat(60000)),now)
 assert.equal(result.signals.length,1)
 assert.equal(result.entriesFound,1)
 assert.equal(result.status,'Partial')
 assert.equal(result.bytesRead,50000)
})
test('exact size is complete',async()=>{
 const result=await collectSource(source,[],async()=>new Response(feed.padEnd(50000)),now)
 assert.equal(result.status,'Retrieved')
 assert.equal(result.bytesRead,50000)
})
test('a partially spent total budget defers the next page to a fresh pass',async()=>{
 const s={url,collection:{pageSizeMB:0.05,totalSizeMB:0.05}}
 const fetcher:typeof fetch=async u=>new Response(String(u)===url?html.padEnd(40000):feed.padEnd(20000))
 const first=await collectSource(s,[],fetcher,now)
 assert.equal(first.status,'Queued')
 assert.equal(first.bytesRead,50000)
 const last=await collectSource(s,[],fetcher,now,first.checkpoint)
 assert.equal(last.status,'Retrieved')
 assert.equal(last.signals.length,1)
})
