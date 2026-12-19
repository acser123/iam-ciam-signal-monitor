import {collectionSettings} from './collection-settings'

type Source=Record<string,any>
type Finish={source:Source,result?:any,checkpoint?:any}

// All statements run in one D1 batch. The revision guard prevents a losing
// writer from moving the cursor, changing the mirror or appending history.
export async function writeCollection(db:any,id:string,finish?:Finish){
 for(let attempt=0;attempt<5;attempt++){
  const row=await db.prepare("SELECT body,revision FROM dashboard_records WHERE id=? AND kind='source'").bind(id).first()
  if(!row)return {state:'missing'}
  const current=JSON.parse(row.body)
  if(current.deleted)return {state:'missing'}
  const now=new Date().toISOString()
  if(finish){
   if(!finish.source.collectionToken||current.collectionToken!==finish.source.collectionToken)return {state:'superseded'}
  }else if(Date.parse(now)-Date.parse(current.collectionStartedAt)<(collectionSettings(current).budgetSeconds+45)*1000){
   return {state:'busy'}
  }
  const changed=finish&&(current.url!==finish.source.url||current.vendorId!==finish.source.vendorId||
   JSON.stringify(collectionSettings(current))!==JSON.stringify(collectionSettings(finish.source)))
  const result=changed?undefined:finish?.result
  const patch:any=finish?{collectionStartedAt:null,collectionToken:null}:{collectionStartedAt:now,collectionToken:crypto.randomUUID()}
  if(result)Object.assign(patch,{lastChecked:result.finishedAt,lastStatus:result.status,checkStatus:result.status,
   checkNotes:result.notes,lastNotes:result.notes,lastCollection:result})
  const body={...current,...patch,_ownerEdited:true}
  delete body._legacyFingerprint
  const guard="EXISTS(SELECT 1 FROM dashboard_records WHERE id=? AND revision=?)"
  const guarded=(sql:string,...args:any[])=>db.prepare(sql+guard).bind(...args,id,row.revision)
  const writes=[]
  if(result){
   writes.push(finish?.checkpoint?
    guarded('INSERT OR REPLACE INTO manual_cursors(source_id,payload) SELECT ?,? WHERE ',id,JSON.stringify(finish.checkpoint)):
    guarded('DELETE FROM manual_cursors WHERE source_id=? AND ',id))
  }
  // Patch only collection fields. JSON null clears a released lock.
  const fields=Object.keys(patch).map(k=>"'$."+k+"',json(?)").join(',')
  writes.push(guarded('UPDATE sources SET payload=json_set(payload,'+fields+') WHERE id=? AND ',
    ...Object.values(patch).map(value=>JSON.stringify(value)),id))
  writes.push(guarded('INSERT INTO dashboard_history(id,record_id,body,actor,created_at) SELECT ?,?,?,?,? WHERE ',
   crypto.randomUUID(),id,JSON.stringify({before:{...current,revision:row.revision},after:body}),'owner',now))
  writes.push(db.prepare('UPDATE dashboard_records SET body=?,revision=revision+1,updated_at=? WHERE id=? AND revision=?')
   .bind(JSON.stringify(body),now,id,row.revision))
  const results=await db.batch(writes)
  if(results[writes.length-1].meta.changes===1)return {state:changed?'changed':'saved',source:{...body,id,kind:'source',revision:row.revision+1}}
 }
 throw Error('Source is still being edited. Retry this source shortly.')
}

export async function insertLead(id:string,read:(id:string)=>Promise<any>,insert:()=>Promise<any>){
 if(await read(id))return false
 try{await insert();return true}
 catch(error){
  if(error instanceof Error&&error.message.startsWith('STALE:')&&(await read(id))?.kind==='announcement')return false
  throw error
 }
}
