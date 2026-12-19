const localTime=new Intl.DateTimeFormat(undefined,{
 year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',timeZoneName:'short'
})
export function timestamp(value?:string){
 if(!value||!Number.isFinite(Date.parse(value)))return '—'
 if(/^\d{4}-\d{2}-\d{2}$/.test(value))return value
 return localTime.format(new Date(value))
}
export function attemptTime(result:any,fallback?:string){
 const start=timestamp(result?.startedAt)
 const end=timestamp(result?.finishedAt)
 if(result?.status==='Skipped')return 'Skipped '+timestamp(result.startedAt||fallback)
 if(start==='—')return end==='—'?timestamp(fallback):'Finished '+end
 return 'Started '+start+(end==='—'?'':' · Finished '+end)
}
