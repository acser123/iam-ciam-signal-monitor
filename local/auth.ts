import {randomBytes,timingSafeEqual,createHash} from 'node:crypto'
import type {IncomingMessage,ServerResponse} from 'node:http'

const form=`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sign in · Identity Signal</title>
<style>body{display:grid;place-items:center;min-height:95vh;background:#f5f7fa;color:#172d42;font:16px system-ui}form{background:white;border:1px solid #dae2eb;padding:2rem;border-radius:16px;width:min(75vw,320px)}span{color:#007b72}input,button{box-sizing:border-box;width:100%;margin:12px 0;padding:12px;border:1px solid #bacbd8;border-radius:6px;font:inherit}button{background:#007b72;color:white;cursor:pointer}</style>
<form method="post" action="/login"><h1>identity<span>signal</span></h1><label>Administrator password<input type="password" name="password" required autocomplete="current-password"></label><button>Sign in</button></form>`
const hash=(value:string)=>createHash('sha256').update(value).digest()
const cookie='__Host-monitor'
const sessions=new Map<string,number>()
let failures:number[]=[]
export function loginGate(password:string){
 if(!password||password.length<20)throw Error('Set ADMIN_PASSWORD to a strong generated value of at least 20 characters')
 const digest=hash(password)
 return async(req:IncomingMessage,res:ServerResponse)=>{
  const now=Date.now()
  for(const [key,expiry] of sessions)if(expiry<=now)sessions.delete(key)
  const id=req.headers.cookie?.split(/;\s*/).find(x=>x.startsWith(cookie+'='))?.slice(cookie.length+1)||''
  function redirect(token:string){
   sessions.delete(id)
   if(token)sessions.set(token,now+8*3600000)
   res.writeHead(303,{'Set-Cookie':cookie+'='+token+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+(token?28800:0),Location:'/'}).end()
   return false
  }
  if(req.method==='POST'&&req.url==='/logout')return redirect('')
  if(req.method==='POST'&&req.url==='/login'){
   failures=failures.filter(t=>now-t<60000)
   if(failures.length>=20){res.writeHead(429,{'Retry-After':'60'}).end('Please retry in one minute.');return false}
   let body=''
   for await(const part of req){body+=part;if(body.length>4096){res.writeHead(413).end();return false}}
   if(timingSafeEqual(digest,hash(new URLSearchParams(body).get('password')||'')))return redirect(randomBytes(32).toString('hex'))
   failures.push(now)
   res.writeHead(401,{'Content-Type':'text/html'}).end(form+'<p>Incorrect password</p>')
   return false
  }

  if(req.method==='GET'&&req.url?.split('?')[0]==='/login')res.writeHead(200,{'Content-Type':'text/html'}).end(form)
  else if(sessions.has(id))return 'admin'
  else if(req.method==='GET')return 'viewer'
  else res.writeHead(401,{'Content-Type':'application/json'}).end('{"error":"Sign in required"}')
  return false
 }
}
