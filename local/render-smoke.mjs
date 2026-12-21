import {spawn} from 'node:child_process'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {request} from 'node:http'
import assert from 'node:assert/strict'
import {once} from 'node:events'
const password=randomUUID(),host='test.onrender.com',dir=mkdtempSync(join(tmpdir(),'render-test-'))
const server=spawn(process.execPath,['dist/server.cjs'],{env:{...process.env,PORT:'19142',MONITOR_DATA_DIR:dir,RENDER_EXTERNAL_HOSTNAME:host,ADMIN_PASSWORD:password},stdio:['ignore','pipe','inherit']})
function hit(path,body='',cookie='',origin='https://'+host,extra={}){
 return new Promise((resolve,reject)=>{
  request({hostname:'127.0.0.1',port:19142,path,method:body?'POST':'GET',headers:{host,origin,cookie,...extra}},res=>{
   let data=''
   res.on('data',chunk=>data+=chunk)
   res.on('end',()=>resolve({code:res.statusCode,cookie:res.headers['set-cookie']?.[0],data}))
  }).on('error',reject).end(body)
 })
}
try{
 await once(server.stdout,'data',{signal:AbortSignal.timeout(10000)})
 const link=path=>hit(path,'','','https://chatgpt.com',{'sec-fetch-site':'cross-site','sec-fetch-mode':'navigate'})
 assert.equal((await link('/')).code,200)
 assert.equal((await link('/?ref=chat')).code,200)
 assert.equal((await link('/api/state')).code,403)
 const records=JSON.parse((await hit('/api/state')).data).records
 assert.ok(records.some(r=>r.kind==='announcement'))
 assert.ok(records.every(r=>!['run','internal'].includes(r.kind)&&!('notes' in r)&&!('collection' in r)&&!('lastCollection' in r)))
 assert.equal((await hit('/api/collect-source','{}')).code,401)
 assert.equal((await hit('/healthz')).code,200)
 assert.equal(JSON.parse((await hit('/api/state')).data).isOwner,false)
 assert.equal((await hit('/api/record','{}')).code,401)
 assert.equal((await hit('/api/history')).code,401)
 assert.equal((await hit('/login','password=wrong')).code,401)
 assert.equal((await hit('/login','password='+password,'','https://other.example')).code,403)
 const endpoint='/api/admin/traffic'
 assert.equal((await hit(endpoint)).code,401)
 const browser={'user-agent':'Mozilla/5.0 Chrome/123.0','cf-ipcountry':'US',referer:'https://example.org/private?secret=hidden'}
 const view=await hit('/','',undefined,undefined,browser)
 const visitor=view.cookie.split(';')[0]
 await hit('/','',visitor,undefined,browser)
 await hit('/','',visitor,undefined,{...browser,dnt:'1'})
 const login=await hit('/login','password='+password)
 assert.equal(login.code,303)
 assert.match(login.cookie,/Secure; HttpOnly; SameSite=Strict/)
 const cookie=login.cookie.split(';')[0]
 assert.equal(JSON.parse((await hit('/api/state','',cookie)).data).isOwner,true)
 await hit('/','',cookie,undefined,browser)
 const site='https://identity-signal.onrender.com'
 assert.equal(JSON.parse((await hit('/public/state','',cookie,site)).data).isOwner,false)
 assert.equal((await hit(endpoint,'',cookie,site)).code,403)
 assert.equal((await hit('/public/state','','','https://other.example')).code,403)
 const report=JSON.parse((await hit(endpoint+'?days=7','',cookie)).data)
 assert.equal(report.views,2)
 assert.equal(report.sessions,1)
 assert.equal(report.active,1)
 assert.equal(report.series.length,7)
 assert.equal(report.recent[0].referrer,'example.org')
 assert.doesNotMatch(JSON.stringify(report),/hidden|session_key|Mozilla/)
 assert.equal((await hit('/logout','x',cookie)).code,303)
 assert.equal(JSON.parse((await hit('/api/state','',cookie)).data).isOwner,false)
 assert.equal((await hit(endpoint,'',cookie)).code,401)
 console.log('Render authentication and health checks passed')
}finally{
 server.kill()
 if(server.exitCode===null)await once(server,'exit')
 rmSync(dir,{recursive:true,force:true})
}
