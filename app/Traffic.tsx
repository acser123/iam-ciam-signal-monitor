import {useEffect,useState} from 'react'
import {timestamp} from '../lib/attempt-time'

export default function Traffic(){
 const [days,range]=useState(1),[data,set]=useState<any>(),[error,fail]=useState(''),[tick,refresh]=useState(0)
 useEffect(()=>{
  let stopped=false,timer:number
  const controller=new AbortController()
  async function load(){
   try{
    const response=await fetch('/api/admin/traffic?days='+days,{signal:controller.signal,cache:'no-store'})
    if(!response.ok)throw Error(response.status===401?'Sign in again to view traffic.':'Unable to load visitor data.')
    const result=await response.json()
    if(!stopped){set(result);fail('')}
   }catch(e){if(!stopped){set(null);fail(String(e))}}
   if(!stopped)timer=window.setTimeout(load,30000)
  }
  load()
  return ()=>{stopped=true;controller.abort();clearTimeout(timer)}
 },[days,tick])
 const peak=Math.max(1,...(data?.series||[]).map((x:any)=>x.n))
 return <section className="traffic">
 <div className="trange">{[1,7,30].map(n=><button key={n} aria-pressed={days===n} onClick={()=>range(n)}>{n===1?'24 hours':n+' days'}</button>)}
 <button onClick={()=>refresh(tick+1)}>Refresh</button>
 <small>{data&&'Updated '+timestamp(new Date(data.now).toISOString())}</small></div>
 {error?<p role="alert">{error}</p>:data?.days!==days?<p>Loading visitor activity…</p>:<>
 <div className="tgrid">{[['Views',data.views],['Sessions',data.sessions],['Sessions in last 5 min',data.active],['Likely bot views',data.bots]].map(([label,n])=><article key={label}>{label}<strong>{n.toLocaleString()}</strong></article>)}</div>
 <article><h2>Views per {days===1?'hour':'day'}</h2>
 <div className="tbars">{data.series.map((x:any)=>{
 const label=timestamp(new Date(x.at).toISOString())+' · '+x.n+' views'
 return <div key={x.at} title={label} aria-label={label} tabIndex={0} style={{height:Math.max(2,x.n/peak*100)+'%',background:x.n?'#087e78':'#d4e2eb'}}><span>{x.n||''}</span></div>
 })}</div>
 <div className="taxis"><span>{timestamp(new Date(data.series[0].at).toISOString())}</span><span>Now</span></div></article>
 <div className="tgrid">{Object.entries({referrer:'Referring sites',browser:'Browsers',device:'Devices',country:'Country codes'}).map(([key,title])=><article key={key}><h2>{title}</h2>
 {data.groups[key].length===0?'No visits yet':data.groups[key].map((x:any)=><div key={x.label} className="trow"><span>{x.label}</span><b>{x.n}</b><progress value={x.n} max={data.views}/></div>)}</article>)}</div>
 <article><h2>Recent public views</h2>
 {data.recent.length?<div style={{overflowX:'auto'}}><table><thead><tr>{['Local time','Referrer','Country','Device','Browser'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>
 {data.recent.map((x:any,i:number)=><tr key={i}><td>{timestamp(new Date(x.at_ms).toISOString())}</td><td>{x.referrer}</td><td>{x.country}</td><td>{x.device}</td><td>{x.browser}</td></tr>)}</tbody></table></div>:<p>No public views in this period.</p>}</article>
 </>}
 <p>Updates every 30 seconds. Views count public dashboard loads, including reloads. A session expires after 30 minutes without a new load. Sessions estimate visits, not individual people. Browser and bot labels are estimates. Country codes depend on proxy headers.</p>
 <p>Likely bots are counted separately. Signed-in admins, API calls and browsers sending DNT or GPC are excluded. Data is retained for 30 days.</p>
 </section>
}
