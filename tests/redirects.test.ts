import {test} from 'node:test'
import assert from 'node:assert/strict'
import {collectSource} from '../lib/manual-collection'
import {validRedirectHost} from '../lib/redirects'

const url='https://wso2.com/identity-platform/changelog/'
const redirect=(location:string)=>new Response(null,{status:301,headers:{location}})
const feed='<rss><item><title>New login experience</title><link>https://choreolabs.com/news/post</link><pubDate>2026-12-01</pubDate></item></rss>'
test('publisher migration follows relative redirects and a feed on the new host',async()=>{
 const seen:string[]=[]
 const result=await collectSource({url},[],async u=>{
  seen.push(String(u))
  switch(seen.length){
   case 1:return redirect('https://choreolabs.com/identity-platform/changelog/')
   case 2:return redirect('/identity-and-access-management/changelog/')
   case 3:return new Response('<link type="application/rss+xml" href="feed.xml">')
   default:return new Response(feed)
  }
 },new Date('2026-12-01T10:00:00Z'))
 assert.equal(seen[3],'https://choreolabs.com/identity-and-access-management/changelog/feed.xml')
 assert.equal(result.signals.length,1)
 assert.equal(result.status,'Retrieved')
})
test('approved hostname changes and explicit per-source exceptions work',async()=>{
 for(const [from,to,redirectHost] of [
  ['www.example.org','example.org',''],['example.org','www.example.org',''],
  ['is.docs.wso2.com','is.docs.choreolabs.com',''],['example.org','news.publisher.com','news.publisher.com']
 ]){
  const r=await collectSource({url:'https://'+from,collection:{redirectHost}},[],async u=>new URL(String(u)).hostname===from?redirect('https://'+to):new Response('ok'))
  assert.equal(r.status,'Retrieved')
  assert.equal(r.requestsMade,2)
 }
})
test('every hop checks the original scope and refuses unsafe destinations',async()=>{
 for(const target of ['http://wso2.com','https://wso2.com.evil.example','https://127.0.0.1','https://user:pass@wso2.com','https://wso2.com:9999','https://other.example/?secret=hidden']){
  const seen:string[]=[]
  const r=await collectSource({url,collection:{maxPages:1}},[],async u=>{
   seen.push(String(u))
   return redirect(seen.length===1?'https://choreolabs.com/news':target)
  })
  assert.equal(seen.length,2)
  assert.match(r.errors[0],/Redirect blocked/)
  assert.doesNotMatch(r.errors[0],/secret|pass@/)
 }
 for(const v of ['*.vendor.com','https://vendor.com','10.0.0.1','test.local','vendor.com:80'])assert.equal(validRedirectHost(v),false)
})
test('redirect loops stop without consuming retries',async()=>{
 const r=await collectSource({url,collection:{maxPages:1,retries:2}},[],async()=>redirect(url))
 assert.equal(r.requestsMade,1)
 assert.match(r.errors[0],/loop/)
})
