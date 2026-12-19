import {collectionSettings} from './collection-settings'

export function outcome(r:any){
 if(!r)return 'Not checked'
 if(r.status==='Failed'||r.pagesRead===0)return 'Failed'
 if(!(r.pagesRead>0))return r.status||'Unknown'
 if(r.remaining>0)return 'Queued'
 if(r.errors?.length||r.limited>0||r.previousIssues>0)return 'Partial'
 return 'Retrieved'
}

export function manualHealth(source:any,now=Date.now()){
 const result=source.lastCollection
 const changed=!!result?.sourceUrl&&result.sourceUrl!==source.url
 const start=Date.parse(source.collectionStartedAt)
 const active=Number.isFinite(start)&&(!result?.finishedAt||start>Date.parse(result.finishedAt))
 const interrupted=active&&now-start>=(collectionSettings(source).budgetSeconds+45)*1000
 const status=active?(interrupted?'Interrupted':'Checking'):changed?'URL changed':outcome(result)
 return {status,startedAt:active?source.collectionStartedAt:null,
  last:!result||changed?null:{startedAt:result.startedAt,status:outcome(result),finishedAt:result.finishedAt,pages:result.pagesRead,added:result.added,
   truncatedPages:result.truncatedPages,remaining:result.remaining,pass:result.pass,previousIssues:result.previousIssues,limited:result.limited,error:result.errors?.[0],windowStart:result.windowStart,windowEnd:result.windowEnd}}
}
