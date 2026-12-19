import {test} from 'node:test'
import assert from 'node:assert/strict'
import {manualHealth,outcome} from '../lib/manual-health'
import {collectSource} from '../lib/manual-collection'

const url='https://example.org/news'
const now=Date.now()
const lastCollection={sourceUrl:url,finishedAt:new Date(now-300000).toISOString(),pagesRead:1,errors:[],limited:0,status:'Partial',added:2}
test('legacy checks reflect actual pages, limits and errors',()=>{
 assert.equal(outcome(lastCollection),'Retrieved')
 assert.equal(outcome({...lastCollection,pagesRead:0}),'Failed')
 assert.equal(outcome({...lastCollection,limited:1}),'Partial')
 assert.equal(outcome({...lastCollection,errors:['request failed']}),'Partial')
 assert.equal(outcome({...lastCollection,status:'Failed'}),'Failed')
})
test('running and interrupted checks preserve the previous result',()=>{
 const source={url,lastCollection,collectionStartedAt:new Date(now).toISOString()}
 assert.equal(manualHealth(source,now).status,'Checking')
 const stale=manualHealth(source,now+150000)
 assert.equal(stale.status,'Interrupted')
 assert.equal(stale.last?.added,2)
 assert.equal(manualHealth({...source,collectionStartedAt:null}).status,'Retrieved')
})
test('new and changed URLs do not inherit completed checks',()=>{
 assert.equal(manualHealth({url}).status,'Not checked')
 const next=manualHealth({url:url+'/feed',lastCollection})
 assert.equal(next.status,'URL changed')
 assert.equal(next.last,null)
})
test('zero signals and zero usable pages have different outcomes',async()=>{
 const ok=await collectSource({url},[],async()=>new Response('<html></html>'))
 const fail=await collectSource({url},[],async()=>new Response('Denied',{status:403}))
 assert.equal(ok.status,'Retrieved')
 assert.equal(fail.status,'Failed')
})
