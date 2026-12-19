'use client';
import {useEffect,useState} from 'react';
export default function CollectionHealth(){
 const [data,setData]=useState<any>(null),[error,setError]=useState('');
 async function load(){setError('');try{const r=await fetch('/api/collection-plan',{cache:'no-store'});if(!r.ok)throw Error('Collection health unavailable');setData(await r.json())}catch(e){setError(String(e))}}
 useEffect(()=>{load()},[]);
 return <section aria-label="Collection health"><div className="section-title"><h2>Collection health</h2><button onClick={load}>Refresh coverage</button></div>
 <p className="source-intro">Collection continues independently of manual review. Unreviewed candidates are saved in a separate queue. A successful download is not completed coverage. Current periods take priority; unresolved historical gaps remain visible. Coverage ends are exclusive, in Eastern Time.</p>
 {error&&<p role="alert" className="warning">{error}</p>}
 {data&&<><p className="warning">{data.sources.filter((s:any)=>s.enabled!==false&&s.health?.currentPeriodState!=='finished').length} enabled sources have incomplete current coverage. Vendor rankings may reflect unequal collection coverage.</p>
 <div className="failure-table-wrap"><table><thead><tr><th>Vendor / source</th><th>Current period</th><th>Retrieval / review</th><th>Last reviewed coverage end</th><th>Unresolved work</th></tr></thead><tbody>{data.sources.map((s:any)=><tr key={s.id}><td><b>{s.vendor}</b><br/><a href={s.url} target="_blank" rel="noreferrer">{s.label}</a>{s.enabled===false&&' · Paused'}</td><td>{s.health.currentPeriodState.replaceAll('_',' ')}<br/>{s.coverageLabel}</td><td>{s.health.retrieval||'Not started'}<br/>{s.health.review||'Not reviewed'}{s.health.stale&&<strong> · Stalled; resumable</strong>}</td><td>{s.health.lastSuccessfulCoverageEnd?.slice(0,10)||'No completed period recorded'}</td><td>{s.health.gapCount} gaps · {s.health.backlog.length} unfinished periods{s.health.backlog.length>0&&<details><summary>Show coverage gaps</summary>{s.health.backlog.map((j:any)=><p key={j.id}>{j.coverageLabel}: {j.state}; {j.pendingReview} awaiting review, {j.heldCandidates||0} held for research, {j.pendingPages} queued. {j.gaps.slice(0,3).map((g:any)=>g.reason).join('; ')}</p>)}</details>}</td></tr>)}</tbody></table></div></>}
 </section>;
}
