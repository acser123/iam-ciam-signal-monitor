import {collectionSettings} from './collection-settings'

const manualChecks=new Set<string>()
export const alreadyChecking={status:'Skipped',notes:'A check is already running for this source.'}

export async function checkSource(source:any,batch:boolean,request=fetch,timeoutMs=(collectionSettings(source).budgetSeconds+15)*1000,stop=()=>false){
 if(manualChecks.has(source.id)){
  if(batch)return alreadyChecking
  throw Error(alreadyChecking.notes)
 }
 if(!batch)manualChecks.add(source.id)
 async function pass(){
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
 }
 }
 try{
  const first=await pass()
  let total=first
  for(let i=1;i<3&&total.remaining&&!stop();i++){
   let next
   try{next=await pass()}catch(error){
    return {...total,finishedAt:new Date().toISOString(),status:'Partial',remaining:undefined,errors:[...(total.errors||[]),String(error)],notes:'Continuation interrupted. Check collection health for the last saved queue.'}
   }
   if(next.status==='Skipped')break
   const combined={...next,startedAt:first.startedAt,signals:[...(total.signals||[]),...(next.signals||[])],errors:[...(total.errors||[]),...(next.errors||[])]}
   for(const key of ['truncatedPages','added','duplicates','pagesRead','requestsMade','bytesRead','limited','entriesFound','outsideWindow','undated'])
    combined[key]=(total[key]||0)+(next[key]||0)
   if(total.pagesRead&&next.status==='Failed')combined.status='Partial'
   total=combined
  }
  return total
 }finally{
  if(!batch)manualChecks.delete(source.id)
 }
}
