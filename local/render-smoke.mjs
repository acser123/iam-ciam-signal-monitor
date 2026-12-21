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
function hit(path,body='',cookie='',origin='https://'+host){
 return new Promise((resolve,reject)=>{
  request({hostname:'127.0.0.1',port:19142,path,method:body?'POST':'GET',headers:{host,origin,cookie}},res=>{
   res.resume()
   resolve({code:res.statusCode,cookie:res.headers['set-cookie']?.[0]})
  }).on('error',reject).end(body)
 })
}
try{
 await once(server.stdout,'data',{signal:AbortSignal.timeout(10000)})
 assert.equal((await hit('/healthz')).code,200)
 assert.equal((await hit('/api/state')).code,401)
 assert.equal((await hit('/login','password=wrong')).code,401)
 assert.equal((await hit('/login','password='+password,'','https://other.example')).code,403)
 const login=await hit('/login','password='+password)
 assert.equal(login.code,303)
 assert.match(login.cookie,/Secure; HttpOnly; SameSite=Strict/)
 const cookie=login.cookie.split(';')[0]
 assert.equal((await hit('/api/state','',cookie)).code,200)
 assert.equal((await hit('/logout','x',cookie)).code,303)
 assert.equal((await hit('/api/state','',cookie)).code,401)
 console.log('Render authentication and health checks passed')
}finally{
 server.kill()
 if(server.exitCode===null)await once(server,'exit')
 rmSync(dir,{recursive:true,force:true})
}
