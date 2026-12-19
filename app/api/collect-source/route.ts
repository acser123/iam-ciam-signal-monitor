import {jobDb} from '../../../lib/collection-jobs';
import {outcome} from '../../../lib/manual-health';
import {alreadyChecking} from '../../../lib/check-source';
import {collectionSettings} from '../../../lib/collection-settings';
import {getChatGPTUser} from '../../chatgpt-auth';
import {initialize,get,list,owner,save} from '../../../lib/store';
import {collectSource} from '../../../lib/manual-collection';
export const dynamic='force-dynamic';
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(request:Request){try{
 if(request.headers.get('origin')!==new URL(request.url).origin)return json({error:'Invalid origin'},403);
 if(!owner(await getChatGPTUser()))return json({error:'Only the owner can collect a source'},403);
 const input:any=await request.json();if(typeof input.sourceId!=='string')return json({error:'Source ID required'},400);
 await initialize();let source=await get(input.sourceId);if(!source||source.kind!=='source'||source.deleted)return json({error:'Source not found'},404);
 const now=Date.now();if(source.collectionStartedAt&&now-Date.parse(source.collectionStartedAt)<(collectionSettings(source).budgetSeconds+45)*1000)return input.batch===true?json({result:alreadyChecking}):json({error:alreadyChecking.notes},409);
 source=await save({...source,collectionStartedAt:new Date(now).toISOString()},'owner');
 const db=jobDb()
 const saved=await db.prepare('SELECT payload FROM manual_cursors WHERE source_id=?').bind(source.id).first<{payload:string}>()
 const records=await list(),result=await collectSource(source,records,fetch,new Date(),saved?JSON.parse(saved.payload):undefined)
 const checkpoint=result.checkpoint
 delete result.checkpoint
 const errorsBeforeSave=result.errors.length
 const entries=result.signals;result.signals=[];
 for(const entry of entries){try{const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(source.vendorId+'|'+entry.title.toLowerCase()+'|'+entry.date));const id='manual-'+Array.from(new Uint8Array(digest)).map(b=>b.toString(16).padStart(2,'0')).join('').slice(0,32);if(await get(id)){result.duplicates++;continue}await save({id,kind:'announcement',vendorId:source.vendorId,title:entry.title,date:entry.date,datePrecision:'day',categories:[],changeType:'Collected lead',status:'Unverified',url:entry.url,summary:entry.summary||'Primary-source article discovered during manual collection. Researcher review required.',why:'Not yet assessed.',comparison:'Not yet assessed.',notes:'Manual metadata extraction; confirm relevance and affected criteria, then link supporting trends. Source: '+source.label,marketing:false,duplicate:false,trendLinks:[],collectionSourceId:source.id},'owner');result.added++;result.signals.push({title:entry.title,url:entry.url,date:entry.date,id,outcome:'Added as an unverified lead; category and trend review required'})}catch(e){result.errors.push('Could not save '+entry.title+': '+String(e));result.signals.push({title:entry.title,url:entry.url,date:entry.date,outcome:'Save failed'})}}
 result.status=outcome(result)
 result.finishedAt=new Date().toISOString()
 const persisted={...result,signals:result.signals.slice(0,10).map((s:any)=>({...s,title:s.title.slice(0,200),url:s.url.slice(0,1000)})),signalsOmitted:Math.max(0,result.signals.length-10)};const latest=await get(source.id);
 if(latest?.collectionStartedAt!==source.collectionStartedAt||latest.deleted)throw Error('STALE: Source changed during collection')
 if(checkpoint&&latest.url===source.url){
  checkpoint.issues+=result.errors.length-errorsBeforeSave
  await db.prepare('INSERT OR REPLACE INTO manual_cursors(source_id,payload) VALUES(?,?)').bind(source.id,JSON.stringify(checkpoint)).run()
 }else await db.prepare('DELETE FROM manual_cursors WHERE source_id=?').bind(source.id).run()
 await save({...latest,collectionStartedAt:null,...(latest.url===source.url?{lastChecked:result.finishedAt,lastStatus:result.status,checkStatus:result.status,checkNotes:result.notes,lastCollection:persisted}:{})},'owner');
 await save({id:'manual-run-'+crypto.randomUUID(),kind:'run',date:result.finishedAt,vendor:source.vendor||source.vendorId.replace(/^vendor-/,''),sourceUrl:source.url,title:'Manual collection · '+source.label,summary:result.status+': '+result.added+' new signals, '+result.duplicates+' duplicates. '+result.notes,sourceId:source.id,result:persisted},'owner');
 return json({result});
}catch(e){return json({error:String(e instanceof Error?e.message:e)},String(e).includes('STALE')?409:500)}}
