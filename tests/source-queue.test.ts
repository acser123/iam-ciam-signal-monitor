import test from 'node:test'
import assert from 'node:assert/strict'
import {runQueue} from '../lib/source-queue'
test('every source starts and finishes once, even after errors',async()=>{
 const starts:number[]=[],results:any[]=[]
 await runQueue(Array.from({length:56},(_,i)=>i),()=>false,async i=>{
  if(i===2)throw Error('offline')
  return {status:i===3?'Failed':'Partial',added:1}
 },(i,r)=>{if(r.pending)starts.push(i);else results[i]=r})
 assert.equal(new Set(starts).size,56)
 assert.equal(starts.length,56)
 assert.equal(results.filter(Boolean).length,56)
 assert.deepEqual(results[2].errors,['offline'])
 assert.equal(results.filter(r=>r.status==='Failed').length,2)
})
test('stop drains only requests in progress',async()=>{
 let stop=false
 const done:number[]=[]
 await runQueue([1,2,3,4],()=>stop,async()=>{await Promise.resolve();stop=true;return {status:'Partial'}},(i,r)=>{if(!r.pending)done.push(i)})
 assert.deepEqual(done,[0,1])
})

import {checkSource} from '../lib/check-source'
test('batch completes while a manual request is pending and still checks unreviewed sources',async()=>{
 let finish!:(response:Response)=>void
 const manual=checkSource({id:'busy'},false,()=>new Promise<Response>(resolve=>{finish=resolve}),1000)
 const calls:string[]=[],results:any[]=[]
 const request:typeof fetch=async(_,options)=>{
  calls.push(JSON.parse(String(options?.body)).sourceId)
  return Response.json({result:{status:'Partial'}})
 }
 await runQueue([{id:'busy'},{id:'review',pendingReview:10},{id:'next'}],()=>false,s=>checkSource(s,true,request),(i,r)=>results[i]=r)
 assert.deepEqual(calls,['review','next'])
 assert.equal(results[0].status,'Skipped')
 finish(Response.json({result:{status:'Partial'}}))
 await manual
 assert.equal((await checkSource({id:'busy'},true,request)).status,'Partial')
})
test('two stalled requests release both workers and do not block later sources',async()=>{
 const results:any[]=[]
 await runQueue([1,2,3,4],()=>false,id=>checkSource({id},true,async()=>id<3?new Promise<Response>(()=>{}):Response.json({result:{status:'Partial'}}),25),(i,r)=>results[i]=r)
 assert.deepEqual(results.map(r=>r.status),['Failed','Failed','Partial','Partial'])
 assert.match(results[0].errors[0],/timed out/)
})
