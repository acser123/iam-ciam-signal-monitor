'use client'
import {useEffect,useState} from 'react'

import {timestamp as time,attemptTime} from '../lib/attempt-time'
export default function CollectionHealth({sources}:{sources:any[]}){
 const [data,setData]=useState<any>(null),[error,setError]=useState(''),[revision,refresh]=useState(0)
 useEffect(()=>{
  let disposed=false,busy=false
  const controller=new AbortController()
  async function load(){
   if(busy||document.hidden)return
   busy=true
   try{
    const response=await fetch('/api/collection-plan?health=1',{cache:'no-store',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(12000)])})
    if(!response.ok)throw Error()
    const next=await response.json()
    if(!disposed){setData(next);setError('')}
   }catch{if(!disposed)setError('Refresh failed. Any displayed records are from the last successful refresh.')}
   finally{busy=false}
  }
  load()
  const timer=setInterval(load,10000)
  document.addEventListener('visibilitychange',load)
  return ()=>{disposed=true;controller.abort();clearInterval(timer);document.removeEventListener('visibilitychange',load)}
 },[sources,revision])
 const rows:any[]=data?.sources||[]
 const running=document.documentElement.dataset.schedule==='on'
 return <section aria-label="Collection health">
  <div className="section-title"><h2>Collection health</h2><button onClick={()=>refresh(n=>n+1)}>Refresh health</button></div>
  <p className="source-intro">{data?'Last refreshed '+time(data.generatedAt):'Loading health records…'} · Updates every 10 seconds while visible. Retrieved means the check finished within its limits. New leads still require manual review.</p>
  {error&&<p role="alert" className="warning">{error}</p>}
  {data&&<>
   <p className="source-intro"><b>{rows.length} sources</b> · {['Checking','Queued','Retrieved','Partial','Failed','Interrupted','Not checked','URL changed','Unknown'].map(status=>{
    const count=rows.filter(s=>s.health.manual.status===status).length
    return count?count+' '+status.toLowerCase():''
   }).filter(Boolean).join(' · ')}</p>
   <p>Background collection is {running?'on. The server checks for due sources every 15 minutes.':'off. Start with npm run start:scheduled to enable it.'} Refresh the dashboard to load new leads.</p>
   <div className="failure-table-wrap"><table><thead><tr><th>Vendor / source</th><th>Latest check</th><th>Last result</th><th>Local schedule</th><th>Pending links</th></tr></thead>
   <tbody>{rows.map(s=>{
    const h=s.health,m=h.manual,r=m.last
    return <tr key={s.id}>
     <td style={{overflowWrap:'anywhere'}}><b>{s.vendor}</b><br/><a href={s.url} target="_blank" rel="noreferrer">{s.url}</a><br/>{s.label}</td>
     <td><b>{m.status}</b><br/>{m.startedAt?'Started '+time(m.startedAt):attemptTime(r)}</td>
     <td>{r?<>{m.startedAt&&<div>Previous · {r.status} · {time(r.finishedAt)}</div>}{r.pages} pages · {r.added} new signals<br/>{r.windowStart} – {r.windowEnd}
      {r.pass>1&&<div>Pass {r.pass}</div>}{r.remaining>0&&<div>{r.remaining} links queued for next pass</div>}{r.previousIssues>0&&<div>{r.previousIssues} earlier issues or limits</div>}{r.truncatedPages>0&&<div>{r.truncatedPages} oversized · partial page scan</div>}{r.limited>0&&<div>{r.limited} limited</div>}{r.error&&<details><summary>Check error</summary><p style={{overflowWrap:'anywhere'}}>{r.error}</p></details>}</>:'No result for this URL'}</td>
     <td>{s.enabled===false?'Paused':s.scheduleLabel}</td>
     <td>{r?.remaining||0}</td>
    </tr>
   })}</tbody></table></div>
  </>}
 </section>
}
