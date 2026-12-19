import {pollingPlan} from '../lib/source-polling'
import {checkSource} from '../lib/check-source'
import {runQueue} from '../lib/source-queue'
import {list} from '../lib/store'
import {sqlite} from './database'

export function schedule(invoke:typeof fetch){
 let busy=false
 async function tick(){
  if(busy)return
  busy=true
  try{
   const sources=(await list()).filter(s=>s.kind==='source'&&pollingPlan(s).due)
   await runQueue(sources,()=>false,s=>checkSource(s,true,invoke),(i,result)=>{
    if(result.pending)return
    const s=sources[i]
    const vendor=s.vendor||s.vendorId.replace(/^vendor-/,'')
    console.log(vendor,s.url,result.startedAt,result.status,result.added||0,'new signals')
    if(result.status==='Failed'||result.errors?.length){
     sqlite.prepare('INSERT INTO automatic_collection_failures(id,source_id,attempted_at,vendor,source_label,source_url,status,reason) VALUES(?,?,?,?,?,?,?,?)')
      .run(crypto.randomUUID(),s.id,result.startedAt,vendor,s.label||s.url,s.url,result.status,result.errors?.join(' · ')||result.notes||'Check failed')
    }
   })
  }catch(error){console.error('Scheduled check failed',error)}
  finally{busy=false}
 }
 void tick()
 setInterval(tick,15*60*1000)
}
