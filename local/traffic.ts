import {randomBytes,createHash} from 'node:crypto'
import type {IncomingMessage,ServerResponse} from 'node:http'
import {sqlite} from './database'

const minute=60000,day=1440*minute
function prune(){sqlite.prepare('DELETE FROM visits WHERE at_ms < ?').run(Date.now()-30*day)}
export function startRetention(){
 prune()
 setInterval(()=>{try{prune()}catch{console.warn('Traffic retention cleanup failed')}},60*minute).unref()
}

export function recordView(req:IncomingMessage,res:ServerResponse,site?:{token:string,ref:string}){
 const h=req.headers
 if(h.dnt==='1'||h['sec-gpc']==='1'||/prefetch|prerender/i.test(String(h['sec-purpose']||h.purpose)))return
 const ua=h['user-agent']||''
 const bot=/bot|spider|crawler|preview|headless|curl|wget|python|uptime|lighthouse|monitoring/i.test(ua)||!ua
 const device=/ipad|tablet|android(?!.*mobile)/i.test(ua)?'Tablet':/mobile|iphone/i.test(ua)?'Mobile':'Desktop / other'
 const browser=/edg/i.test(ua)?'Edge':/firefox|fxios/i.test(ua)?'Firefox':/opr\//i.test(ua)?'Opera':/chrome|crios/i.test(ua)?'Chrome':/safari/i.test(ua)?'Safari':'Other'
 let referrer='Direct / unknown'
 try{
  const u=new URL(site?site.ref:h.referer||'')
  if(['https:','http:'].includes(u.protocol))referrer=u.host===(site?'identity-signal.onrender.com':h.host)?'Internal':u.hostname.slice(0,160)
 }catch{}
 const code=String(h['cf-ipcountry']||'')
 const country=/^[A-Z]{2}$/.test(code)&&code!=='XX'?code:'Unknown'
 let session=null
 if(!bot){
  const token=site?.token||h.cookie?.match(/(?:^|;\s*)__Host-visit=([a-f0-9]{32})(?:;|$)/)?.[1]||randomBytes(16).toString('hex')
  if(!site)res.setHeader('Set-Cookie','__Host-visit='+token+'; Path=/; Max-Age=1800; Secure; HttpOnly; SameSite=Lax')
  session=createHash('sha256').update(token).digest('hex')
 }
 sqlite.prepare('INSERT INTO visits VALUES(?,?,?,?,?,?,?)').run(Date.now(),session,device,browser,referrer,country,Number(bot))
}

export function traffic(days:number){
 if(![1,7,30].includes(days))days=1
 const now=Date.now(),since=now-days*day,step=days===1?60*minute:day
 const summary=sqlite.prepare(`SELECT count(*) views,count(distinct session_key) sessions,
 count(distinct CASE WHEN at_ms>=? THEN session_key END) active
 FROM visits WHERE at_ms>=? AND bot=0`).get(now-5*minute,since)
 const bots=sqlite.prepare('SELECT count(*) n FROM visits WHERE at_ms>=? AND bot=1').get(since)?.n
 const groups=Object.fromEntries(['browser','device','referrer','country'].map(key=>[key,
  sqlite.prepare('SELECT '+key+' label,count(*) n FROM visits WHERE at_ms>=? AND bot=0 GROUP BY 1 ORDER BY 2 DESC,1 LIMIT 8').all(since)]))
 const counts=sqlite.prepare('SELECT CAST((at_ms-?)/? AS INTEGER) bucket,count(*) n FROM visits WHERE at_ms>=? AND bot=0 GROUP BY 1').all(since,step,since)
 const series=Array.from({length:days===1?24:days},(_,i)=>({at:since+i*step,n:counts.find(x=>x.bucket===i)?.n||0}))
 const recent=sqlite.prepare('SELECT at_ms,device,browser,referrer,country FROM visits WHERE at_ms>=? AND bot=0 ORDER BY at_ms DESC LIMIT 25').all(since)
 return {now,days,...summary,bots,series,groups,recent}
}
