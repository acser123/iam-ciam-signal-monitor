import {traffic,recordView,startRetention} from './traffic'
import {publicState} from './public'
import {loginGate} from './auth'
import {createServer} from 'node:http'
import {readFileSync,readdirSync} from 'node:fs'
import {filename,sqlite} from './database'
import {restrictOutbound} from './network'
import {schedule} from './schedule'
import {initialize} from '../lib/store'
import * as state from '../app/api/state/route'
import * as record from '../app/api/record/route'
import * as history from '../app/api/history/route'
import * as health from '../app/api/collection-plan/route'
import * as collect from '../app/api/collect-source/route'

const port=Number(process.env.PORT||4173)
if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid PORT')
const hosted=!!process.env.RENDER||!!process.env.RENDER_EXTERNAL_HOSTNAME
const host=hosted?process.env.RENDER_EXTERNAL_HOSTNAME:'127.0.0.1:'+port
if(!host)throw Error('Missing Render hostname')
const origin=(hosted?'https://':'http://')+host
const gate=hosted?loginGate(process.env.ADMIN_PASSWORD||''):null
const scheduled=process.argv.includes('--schedule')
const files=new Map<string,[string,string|Buffer]>([
 ['/', ['text/html','<!doctype html><html lang="en" data-hosted="'+(hosted?'yes':'no')+'" data-schedule="'+(scheduled?'on':'off')+'"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Identity Signal · Monitor</title><link rel="stylesheet" href="/app.css"><div id="root"></div><script src="/app.js"></script></html>']],
 ['/app.js',['text/javascript',readFileSync('dist/app.js','utf8')]],
 ['/app.css',['text/css',readFileSync('dist/app.css','utf8')]]
])
for(const file of readdirSync('dist/fonts')){
 if(file.endsWith('.woff2'))files.set('/fonts/'+file,['font/woff2',readFileSync('dist/fonts/'+file)])
}
const handlers=new Map<string,(r:Request)=>Promise<Response>>([
 ['GET /api/state',state.GET],['GET /api/history',history.GET],
 ['POST /api/record',record.POST],['DELETE /api/record',record.DELETE],
 ['GET /api/collection-plan',health.GET],['POST /api/collect-source',collect.POST],
 ['GET /api/collection-failures',async()=>Response.json({failures:sqlite.prepare(
  'SELECT id,source_id sourceId,attempted_at attemptedAt,vendor,source_label sourceLabel,source_url sourceUrl,status,reason FROM automatic_collection_failures ORDER BY attempted_at DESC LIMIT 15').all()})]
])
const server=createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store')
 res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'")
 res.setHeader('X-Content-Type-Options','nosniff')
 res.setHeader('Referrer-Policy','same-origin')
 try{
  if(req.url==='/healthz'&&req.method==='GET'){
   sqlite.prepare('SELECT 1 FROM local_migrations LIMIT 1').get()
   res.writeHead(200).end('ok');return
  }
  // The separate public origin always receives the viewer projection, even with a cookie.
  if(hosted&&req.headers.host===host&&req.headers.origin==='https://identity-signal.onrender.com'){
   res.setHeader('Access-Control-Allow-Origin','https://identity-signal.onrender.com')
   res.setHeader('Vary','Origin')
   if(req.method==='GET'&&req.url==='/public/state'){
    const data=await publicState()
    res.writeHead(200,{'Content-Type':'application/json'}).end(await data.text())
    return
   }
   if(req.method==='POST'&&req.url==='/public/view'){
    let body=''
    for await(const part of req){body+=part;if(body.length>1024){res.writeHead(413).end();return}}
    const params=new URLSearchParams(body)
    const token=params.get('token')||''
    if(/^[a-f0-9]{32}$/.test(token)){
     try{recordView(req,res,{token,ref:params.get('ref')||''})}catch{console.warn('Traffic measurement failed')}
    }
    res.writeHead(204).end();return
   }
  }
  // External links may navigate to the hosted sign-in page, never to an API.
  const landing=hosted&&req.method==='GET'&&['/','/login'].includes(req.url?.split('?')[0]||'')&&
   (!req.headers['sec-fetch-mode']||req.headers['sec-fetch-mode']==='navigate')
  const badOrigin=(req.method!=='GET'||!!req.headers.origin)&&req.headers.origin!==origin
  const external=['cross-site','same-site'].includes(req.headers['sec-fetch-site']||'')
  if(req.headers.host!==host||(!landing&&(badOrigin||external))){
   res.writeHead(403).end();return
  }
  const role=gate?await gate(req,res):"admin"
  if(!role)return
  const url=new URL(req.url||'/',origin)
  if(url.origin!==origin){res.writeHead(400).end();return}
  if(role==='viewer'&&req.method==='GET'&&url.pathname==='/'){
   try{recordView(req,res)}catch{console.warn('Traffic measurement failed')}
  }
  const file=files.get(url.pathname)
  if(file&&req.method==='GET'){res.setHeader('Content-Type',file[0]+(typeof file[1]==='string'?'; charset=utf-8':''));res.end(file[1]);return}
  if(role==='viewer'){
   if(url.pathname!=='/api/state'){res.writeHead(401).end();return}
   const data=await publicState()
   res.writeHead(200,{'Content-Type':'application/json'}).end(await data.text())
   return
  }
  if(hosted&&role==='admin'&&req.method==='GET'&&url.pathname==='/api/admin/traffic'){
   res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(traffic(Number(url.searchParams.get('days')))))
   return
  }
  const handler=handlers.get(req.method+' '+url.pathname)
  if(!handler){res.writeHead(404).end();return}
  let size=0
  const chunks=[]
  for await(const chunk of req){
   size+=chunk.length
   if(size>2_000_000){res.writeHead(413).end();return}
   chunks.push(chunk)
  }
  const response=await handler(new Request(url,{method:req.method,headers:{origin,'Content-Type':'application/json'},body:size?Buffer.concat(chunks):undefined}))
  res.writeHead(response.status,{'Content-Type':'application/json'}).end(await response.text())
 }catch(error){console.error(error);res.writeHead(500).end('{"error":"Local request failed"}')}
})
async function start(){
 restrictOutbound()
 await initialize()
 if(hosted)startRetention()
 server.listen(port,hosted?'0.0.0.0':'127.0.0.1',()=>{
  console.log('Open',origin,'\nSQLite',filename,'\nBackground collection',scheduled?'on':'off')
  if(scheduled)schedule(async (_,options)=>collect.POST(new Request(origin+'/api/collect-source',{...options,body:JSON.stringify({...JSON.parse(String(options?.body)),background:true}),headers:{origin,'Content-Type':'application/json'}})))
 })
}
start().catch(e=>{console.error(e);process.exitCode=1})
