import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'

const dir=mkdtempSync(join(tmpdir(),'iam-local-'))
const port=String(20000+Math.floor(Math.random()*20000))
const origin='http://127.0.0.1:'+port
const mock=join(dir,'mock.cjs')
writeFileSync(mock,`global.fetch=async()=>new Response('<rss><item><title>Standalone smoke test lead</title><link>https://example.org/news</link><pubDate>'+new Date().toUTCString()+'</pubDate></item></rss>')`)
let child
async function start(...args){
 child=spawn(process.execPath,['--require',mock,'dist/server.cjs',...args],{env:{...process.env,PORT:port,MONITOR_DATA_DIR:dir},stdio:['ignore','pipe','inherit']})
 await once(child.stdout,'data',{signal:AbortSignal.timeout(15000)})
}
async function stop(){
 if(child?.exitCode===null&&child.signalCode===null){
  const done=once(child,'exit')
  child.kill()
  await done
 }
}
async function request(path,data,from=origin){
 return fetch(origin+path,data?{method:'POST',headers:{origin:from,'content-type':'application/json'},body:JSON.stringify(data)}:{})
}
const state=async()=> (await request('/api/state')).json()
try{
 await start()
 for(const path of ['/','/app.js','/app.css','/api/collection-plan?health=1','/api/collection-failures'])
  assert.equal((await request(path)).status,200,path)
 const css=await (await request('/app.css')).text()
 assert.doesNotMatch(css,/fonts\.(googleapis|gstatic)\.com/)
 const fonts=new Set([...css.matchAll(/url\(["']?([^"')]+\.woff2)/g)].map(m=>new URL(m[1],origin+'/app.css').href))
 assert.equal(fonts.size,8)
 for(const url of fonts){
  assert.equal(new URL(url).origin,origin)
  const font=await fetch(url)
  assert.equal(font.status,200)
  assert.equal(font.headers.get('content-type'),'font/woff2')
  assert.equal(Buffer.from(await font.arrayBuffer()).toString('ascii',0,4),'wOF2')
 }
 const first=await state()
 assert.equal(first.isOwner,true)
 const sources=first.records.filter(r=>r.kind==='source')
 assert.equal(sources.length,56)
 const edited={...sources.find(s=>s.enabled),label:'Local persistence test'}
 assert.equal((await request('/api/record',edited,'https://example.org')).status,403)
 assert.equal((await request('/api/record',edited)).status,200)
 assert.equal((await request('/api/record',edited)).status,409)
 await stop()
 const db=new DatabaseSync(join(dir,'monitor.sqlite'))
 // Only one source should be due in the isolated test database.
 db.prepare("UPDATE dashboard_records SET body=json_set(body,'$.enabled',json('false'),'$._ownerEdited',1) WHERE kind='source' AND id<>?").run(edited.id)
 db.close()
 await start('--schedule')
 for(let i=0;i<30;i++){
  const result=await state()
  const source=result.records.find(r=>r.id===edited.id)
  assert.equal(source.label,edited.label)
  if(result.records.some(r=>r.kind==='run'&&r.title?.startsWith('Background collection'))){
   const run=result.records.find(r=>r.kind==='run'&&r.title?.startsWith('Background collection'))
   assert.ok(Date.parse(run.result.startedAt)<=Date.parse(run.result.finishedAt))
   assert.equal(run.result.startedAt,source.lastCollection.startedAt)
   assert.equal(source.lastCollection.added,1)
   assert.equal(result.records.filter(r=>r.title==='Standalone smoke test lead').length,1)
   assert.equal(result.records.filter(r=>r.kind==='source').length,56)
   console.log('Verified startup, local edits, origin and revision checks, restart, and background retrieval.')
   break
  }
  assert.ok(i<29,'scheduled check did not finish')
  await new Promise(resolve=>setTimeout(resolve,200))
 }
}finally{await stop();rmSync(dir,{recursive:true,force:true})}
