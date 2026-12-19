import {GET as plan} from '../collection-plan/route';
import {POST as chunk} from '../collection-chunk/route';
import {isOwner,isCollector,sameOrigin} from '../../../lib/access';
export const dynamic='force-dynamic';
// Fetch only. Editorial review and record insertion remain separate, explicit operations.
export async function POST(req:Request){
 if((!isOwner(req)&&!isCollector(req))||!sameOrigin(req))return Response.json({error:'Collector access and same origin required'},{status:403});
 const response=await plan();if(!response.ok)return response;const data:any=await response.json();
 const selected=data.retrievalSources.slice(0,4);
 const fetchOne=async(s:any)=>{try{
  const r=await chunk(new Request(new URL('/api/collection-chunk',req.url),{method:'POST',headers:req.headers,body:JSON.stringify({sourceId:s.id,action:'next'})}));
  const body:any=await r.json();return {sourceId:s.id,vendor:s.vendor,status:r.status,...body};
 }catch(e){return {sourceId:s.id,vendor:s.vendor,error:String(e)}}};
 // Keep peak Worker memory bounded while still advancing four sources per call.
 const results:any[]=[];for(let i=0;i<selected.length;i+=2)results.push(...await Promise.all(selected.slice(i,i+2).map(fetchOne)));

 return Response.json({attempted:results.length,results,remainingRetrievalSources:Math.max(0,data.retrievalSources.length-selected.length),note:'Candidates require review; no signals were inserted or acknowledged.'},{headers:{'Cache-Control':'no-store'}});
}
