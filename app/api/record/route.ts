import {getChatGPTUser} from '../../chatgpt-auth';
import {owner,save,get,list} from '../../../lib/store';
export const dynamic='force-dynamic';
export async function POST(request:Request){try{if(request.headers.get('origin')!==new URL(request.url).origin)return Response.json({error:'Invalid origin'},{status:403});const user=await getChatGPTUser();if(!await owner(user))return Response.json({error:'Only the site owner can edit records.'},{status:403});const r=await request.json() as any;if(r.deleted||(await get(r.id))?.deleted)throw Error('Deleted signals cannot be edited');if(r.kind==='weights'){const trends=(await list()).filter(t=>t.kind==='trend');if(trends.some(t=>!(t.id in (r.weights||{}))))throw Error('Weights must include every trend')}
if(r.kind==='announcement'){const trends=(await list()).filter(t=>t.kind==='trend');if([...(r.trendLinks||[]),...Object.keys(r.customerEvidence?.scores||{})].some(id=>!trends.some(t=>t.id===id)))throw Error('Unknown trend link');}
if(r.kind==='trend'){const all=await list();if((r.evidenceIds||[]).some((id:string)=>!all.some(a=>a.id===id&&a.kind==='announcement')))throw Error('Unknown announcement evidence');r.lastReviewed=new Date().toISOString();r.reviewRationale=r.reviewRationale||'Edited by owner';}return Response.json({record:await save(r,'owner')})}catch(e){return Response.json({error:String(e)},{status:String(e).includes('STALE')?409:400})}}

export async function DELETE(request:Request){try{
 if(request.headers.get('origin')!==new URL(request.url).origin)return Response.json({error:'Invalid origin'},{status:403});
 const user=await getChatGPTUser();if(!await owner(user))return Response.json({error:'Only the site owner can delete signals.'},{status:403});
 const input=await request.json() as any;const record=await get(input.id);
 if(!record||record.deleted)return Response.json({error:'Signal not found'},{status:404});
 if(record.kind!=='announcement')return Response.json({error:'Only signals can be deleted here.'},{status:400});
 if(input.revision!==record.revision)return Response.json({error:'This signal changed. Refresh before deleting.'},{status:409});
 await save({...record,deleted:true,deletedAt:new Date().toISOString()},'owner');
 return Response.json({deleted:record.id});
}catch(e){return Response.json({error:String(e)},{status:String(e).includes('STALE')?409:400})}}
