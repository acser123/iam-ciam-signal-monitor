export async function runQueue<T>(sources:T[], stopped:()=>boolean, attempt:(source:T)=>Promise<any>, update:(index:number,result:any)=>void){
 let cursor=0
 async function worker(){
  while(!stopped() && cursor<sources.length){
   const index=cursor++
   update(index,{pending:true})
   try{update(index,await attempt(sources[index]))}
   catch(e){update(index,{status:'Failed',errors:[e instanceof Error?e.message:String(e)]})}
  }
 }
 await Promise.all([worker(),worker()])
}
