'use client';
import {attemptTime} from '../lib/attempt-time';
import {useRef,useState} from 'react';
import {RefreshCw} from 'lucide-react';
import {checkSource} from '../lib/check-source'
import {runQueue} from '../lib/source-queue';

export default function CollectAllSourcesButton({sources,onComplete}:{sources:any[];onComplete:()=>void}){
 const [running,setRunning]=useState(false),[results,setResults]=useState<any[]>([]),[total,setTotal]=useState(0),[stopped,setStopped]=useState(false)
 const stop=useRef(false),active=useRef(false)
 const enabled=sources.filter(s=>s.enabled!==false)
 const done=results.filter(r=>!r.pending),percent=total?Math.floor(done.length*100/total):0
 async function collect(queue:any[]){
  if(active.current||!queue.length)return
  active.current=true
  stop.current=false
  setStopped(false)
  setResults([])
  setRunning(true)
  setTotal(queue.length)
  try{
   await runQueue(queue,()=>stop.current,source=>checkSource(source,true,fetch,undefined,()=>stop.current),(index,result)=>setResults(old=>{
    const next=old.slice()
    next[index]={source:queue[index],...result}
    return next
   }))
  }finally{active.current=false;setRunning(false);onComplete()}
 }
 return <section className="batch-panel" aria-label="Signal collection">
  <div className="source-buttons">
   <button className="primary" disabled={running||!sources.length} onClick={()=>collect(sources)}><RefreshCw size={15}/>Collect all sources ({sources.length})</button>
   {enabled.length<sources.length&&<button disabled={running||!enabled.length} onClick={()=>collect(enabled)}>Enabled only ({enabled.length})</button>}
   {running&&<button disabled={stopped} onClick={()=>{stop.current=true;setStopped(true)}}>Stop after current requests</button>}
  </div>
  <p>Checks all vendors regardless of filters{enabled.length<sources.length?', including paused sources for this run only':''}. Each source gets up to three passes. Remaining links resume on the next check. Active checks continue separately. New signals appear as unverified leads. Keep this page open until collection finishes.</p>
  {total>0&&<>
   <div role="status"><strong>{running?(stopped?'Stopping':'Collecting'):done.length===total?'Finished':'Stopped'} · {done.length} of {total} processed · {percent}%</strong>
   <progress aria-label="Collection progress" value={done.length} max={total}/>
   {done.reduce((sum,r)=>sum+(r.added||0),0)} new signals · {done.filter(r=>r.remaining>0).length} with links queued · {done.filter(r=>r.status==='Partial').length} partial · {done.filter(r=>r.status==='Failed').length} failed · {done.filter(r=>r.status==='Skipped').length} already running{!running&&done.length<total&&' · '+(total-done.length)+' not started'}</div>
   <ol aria-label="Collection attempts">{results.slice().reverse().map(r=><li key={r.source.id}>
    <b>{r.source.vendor}</b> · <a href={r.source.url} target="_blank" rel="noreferrer">{r.source.url}</a>
    <div className="small-text muted">{attemptTime(r)}</div><div>{r.source.label} · <strong>{r.pending?'Checking…':r.status}</strong>{!!r.truncatedPages&&' · '+r.truncatedPages+' oversized pages scanned in part'}{!!r.remaining&&' · '+r.remaining+' links queued'}{r.status==='Skipped'?' · '+r.notes:!r.pending&&<> · {r.added||0} new signals · {r.duplicates||0} duplicates</>}</div>
    {!!r.errors?.length&&<div className="warning">{r.errors.join(' · ')}</div>}
   </li>)}</ol>
  </>}
 </section>
}
