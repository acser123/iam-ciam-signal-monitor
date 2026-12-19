import {test} from 'node:test'
import assert from 'node:assert/strict'
import {collectSource} from '../lib/manual-collection'
import {checkSource} from '../lib/check-source'
const source={url:'https://example.org/news',collection:{maxPages:1,followPagination:true,maxDepth:1}}
const links='<link rel="next" href="/news/2"><link rel="next" href="/news/3"><link rel="next" href="/news/2#dup">'
test('each pass advances without rediscovering duplicates',async()=>{
 const urls:string[]=[]
 const fetcher:typeof fetch=async u=>{urls.push(String(u));return new Response(links)}
 const first=await collectSource(source,[],fetcher)
 assert.equal(first.status,'Queued')
 assert.equal(first.remaining,2)
 assert.deepEqual(first.errors,[])
 const second=await collectSource(source,[],fetcher,new Date(),JSON.parse(JSON.stringify(first.checkpoint)))
 assert.equal(second.remaining,1)
 const last=await collectSource(source,[],fetcher,new Date(),second.checkpoint)
 assert.equal(last.status,'Retrieved')
 assert.equal(last.remaining,0)
 assert.deepEqual(urls,[source.url,source.url+'/2',source.url+'/3'])
})
test('settings invalidate a saved queue and request limits preserve it',async()=>{
 const first=await collectSource({...source,collection:{...source.collection,maxPages:4,maxRequests:1}},[],async()=>new Response(links))
 assert.equal(first.pauseReason,'requests')
 const next=await collectSource(source,[],async url=>{assert.equal(url,source.url);return new Response('ok')},new Date(),first.checkpoint)
 assert.equal(next.pass,1)
})
test('bulk checks combine totals and bound automatic passes',async()=>{
 let n=0
 const result=await checkSource({id:'s'},true,async()=>Response.json({result:{status:'Queued',remaining:6-++n,added:1}}))
 assert.equal(n,3)
 assert.equal(result.added,3)
 assert.equal(result.remaining,3)
})
test('stopping prevents further passes without losing the queue',async()=>{
 let n=0
 const result=await checkSource({id:'s'},true,async()=>Response.json({result:{status:'Queued',remaining:5-++n}}),1000,()=>true)
 assert.equal(n,1)
 assert.equal(result.remaining,4)
})
test('an interrupted continuation retains previously saved totals',async()=>{
 let n=0
 const result=await checkSource({id:'s'},true,async()=>{
  if(n++)throw Error('offline')
  return Response.json({result:{status:'Queued',remaining:2,added:3}})
 })
 assert.equal(result.added,3)
 assert.equal(result.status,'Partial')
 assert.match(result.errors[0],/offline/)
})
