import {isCollectionFailure} from '../../../lib/collection-failures';
import {getDb} from '../../../db';
import {sources,automaticCollectionFailures} from '../../../db/schema';
import {eq} from 'drizzle-orm';
import {isOwner,isCollector,sameOrigin,validUrl} from '../../../lib/access';
const json=(x:unknown,status=200)=>Response.json(x,{status,headers:{'Cache-Control':'no-store'}});
export async function GET(){try{return json((await getDb().select().from(sources)).map(r=>JSON.parse(r.payload)))}catch{return json({error:'Unable to load sources'},500)}}
export async function POST(req:Request){try{const owner=isOwner(req);if(!owner&&!isCollector(req))return json({error:'Owner access required'},403);if(!sameOrigin(req))return json({error:'Invalid origin'},403);const r:any=await req.json();if(!r.id||!r.vendor||!r.label||!validUrl(r.url)||JSON.stringify(r).length>20000)return json({error:'Vendor, label and valid URL required'},400);const db=getDb();const old=await db.select().from(sources).where(eq(sources.id,r.id));if(old.length&&!owner)return json({error:'Only owner can change source configuration'},409);const record={...r,enabled:r.enabled!==false,updated:new Date().toISOString()};await db.insert(sources).values({id:r.id,payload:JSON.stringify(record)}).onConflictDoUpdate({target:sources.id,set:{payload:JSON.stringify(record)}});return json({ok:true,record})}catch{return json({error:'Source save failed'},500)}}
export async function PATCH(req:Request){try{
 const owner=isOwner(req),collector=isCollector(req);
 if((!owner&&!collector)||!sameOrigin(req))return json({error:'Forbidden'},403);
 const r:any=await req.json();if(typeof r.id!=='string')return json({error:'Source ID required'},400);
 const db=getDb(),old=await db.select().from(sources).where(eq(sources.id,r.id));
 if(!old.length)return json({error:'Source not found'},404);
 const previous=JSON.parse(old[0].payload),attemptedAt=new Date().toISOString();
 const value={...previous,lastChecked:attemptedAt,lastStatus:String(r.lastStatus||'Unknown').slice(0,100),lastNotes:String(r.lastNotes||'').slice(0,2000)};
 const update=db.update(sources).set({payload:JSON.stringify(value)}).where(eq(sources.id,r.id));
 if(collector&&!owner&&isCollectionFailure(value.lastStatus,value.lastNotes)){
  const id=typeof r.attemptId==='string'&&/^[a-zA-Z0-9_.:-]{1,150}$/.test(r.attemptId)?r.id+':'+r.attemptId:crypto.randomUUID();
  await db.batch([update,db.insert(automaticCollectionFailures).values({id,sourceId:r.id,attemptedAt,vendor:String(previous.vendor||'Unknown vendor'),sourceLabel:String(previous.label||r.id),sourceUrl:String(previous.url||''),status:value.lastStatus,reason:value.lastNotes||value.lastStatus}).onConflictDoNothing()]);
 }else await update;
 return json({ok:true});
}catch{return json({error:'Check log failed'},500)}}
