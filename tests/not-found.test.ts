import {test} from 'node:test';
import assert from 'node:assert/strict';
import {collectSource} from '../lib/manual-collection';
import {newJob,collectChunk} from '../lib/chunked-collection';
import {fallbackEndpoints} from '../lib/source-discovery';

const source={id:'s',url:'https://vendor.example/blog?tag=iam'};
const plan={scheduledFor:'2026-12-14T14:00:00Z',coverageStart:'2026-12-07T05:00:00Z',coverageEnd:'2026-12-14T05:00:00Z',coverageLabel:'December 7–13'};
const ok=()=>new Response('<html><title>Announcements</title></html>');
const missing=()=>new Response(null,{status:404,statusText:'Not Found'});

test('both collectors try the same path with a slash and preserve filters',async()=>{
 for(const chunked of [true,false]){
  const calls:string[]=[];
  const fetcher:typeof fetch=async url=>{
   calls.push(String(url));
   return String(url)===source.url?missing():ok();
  };
  if(chunked)await collectChunk(source,newJob(source,plan),fetcher);
  else {
   const result=await collectSource(source,[],fetcher);
   assert.equal(result.requestsMade,2);
   assert.deepEqual(result.errors,[]);
  }
  assert.deepEqual(calls,[source.url,'https://vendor.example/blog/?tag=iam']);
 }
});

test('broken LoginRadius feed discovered on a publisher page is corrected before fetching',async()=>{
 const url='https://www.loginradius.com/docs/changelog';
 const calls:string[]=[];
 await collectSource({...source,url},[],async input=>{
  calls.push(String(input));
  return String(input)===url?new Response('<link rel="alternate" type="application/rss+xml" href="/docs/changelog/rss.xml/">'):ok();
 });
 assert.deepEqual(calls,[url,url+'/rss.xml']);
});

test('failed alternatives leave a visible error and respect request limits',async()=>{
 for(const maxRequests of [1,2]){
  let count=0;
  const result=await collectSource({...source,collection:{maxRequests}},[],async()=>{count++;return missing()});
  assert.equal(count,maxRequests);
  assert.match(JSON.stringify(result.errors),/404/);
 }
});

test('release feeds stay within the configured GitHub project',()=>{
 assert.deepEqual(fallbackEndpoints('https://github.com/keycloak/keycloak/releases'),
 ['https://github.com/keycloak/keycloak/releases.atom','https://github.com/keycloak/keycloak/tags.atom']);
});
