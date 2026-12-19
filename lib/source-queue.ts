export async function runQueue<T>(sources:T[], stopped:()=>boolean, attempt:(source:T)=>Promise<any>, update:(index:number,result:any)=>void){
 let cursor=0
 async function worker(){
  while(!stopped() && cursor<sources.length){
   const index=cursor++
   const startedAt=new Date().toISOString()
   update(index,{pending:true,startedAt})
   try{
    const result=await attempt(sources[index])
    update(index,{...result,startedAt:result.startedAt||startedAt,finishedAt:result.finishedAt||new Date().toISOString()})
   }
   catch(e){update(index,{status:'Failed',startedAt,finishedAt:new Date().toISOString(),errors:[e instanceof Error?e.message:String(e)]})}
  }
 }
 await Promise.all([worker(),worker()])
}
