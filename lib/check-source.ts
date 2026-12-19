import {collectionSettings} from './collection-settings'

const manualChecks=new Set<string>()
export const alreadyChecking={status:'Skipped',notes:'A check is already running for this source.'}

export async function checkSource(source:any,batch:boolean,request=fetch,timeoutMs=(collectionSettings(source).budgetSeconds+15)*1000){
 if(manualChecks.has(source.id)){
  if(batch)return alreadyChecking
  throw Error(alreadyChecking.notes)
 }
 if(!batch)manualChecks.add(source.id)
 const controller=new AbortController()
 let timer:ReturnType<typeof setTimeout>|undefined
 try{
  const deadline=new Promise<never>((_,reject)=>{
   timer=setTimeout(()=>{
    reject(Error('Response timed out. Check source history before retrying.'))
    controller.abort()
   },timeoutMs)
  })
  async function send(){
   const response=await request('/api/collect-source',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sourceId:source.id,batch}),signal:controller.signal})
   const data:any=await response.json()
   if(!response.ok||!data.result)throw Error(data.error||'Collection failed')
   return data.result
  }
  return await Promise.race([send(),deadline])
 }finally{
  clearTimeout(timer)
  if(!batch)manualChecks.delete(source.id)
 }
}
