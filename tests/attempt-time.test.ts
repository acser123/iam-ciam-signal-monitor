import test from 'node:test'
import assert from 'node:assert/strict'
import {attemptTime,timestamp} from '../lib/attempt-time'
import {runQueue} from '../lib/source-queue'
import {checkSource} from '../lib/check-source'

test('history retains date-only precision and shows both times for full records',()=>{
 assert.equal(attemptTime(null,'2026-03-04'),'2026-03-04')
 const startedAt='2026-03-04T14:10:00Z',finishedAt='2026-03-04T14:10:05Z'
 assert.notEqual(timestamp(startedAt),timestamp(finishedAt))
 assert.equal(attemptTime({startedAt,finishedAt}),'Started '+timestamp(startedAt)+' · Finished '+timestamp(finishedAt))
})
test('queued failures and skips retain their initial timestamp',async()=>{
 const events:any[][]=[[],[]]
 await runQueue([0,1],()=>false,async i=>{if(i)throw Error('offline');return {status:'Skipped'}},(i,r)=>events[i].push(r))
 for(const [start,end] of events){
  assert.equal(start.startedAt,end.startedAt)
  assert.ok(Date.parse(end.finishedAt)>=Date.parse(start.startedAt))
 }
})
test('multi-pass summary spans first start through last finish',async()=>{
 let pass=0
 const result=await checkSource({id:'s'},true,async()=>{
  ++pass
  return Response.json({result:{startedAt:'start'+pass,finishedAt:'end'+pass,remaining:2-pass}})
 })
 assert.equal(result.startedAt,'start1')
 assert.equal(result.finishedAt,'end2')
})
