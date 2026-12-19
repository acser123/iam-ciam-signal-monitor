import {categories} from './models';
import {vendors} from './vendors';
import profiles from './vendor-profile-seeds.json';
import agentSeed from './agent-iam-seeds.json';
const categoryId=(name:string)=>categories.find(c=>c.name===name)?.id;
const vendorId=(name:string)=>'vendor-'+name;
const trendId=(category:string,index:number)=>'trend-'+categoryId(category)+'-'+index;
const status=(s:string)=>s==='Source confirmed'?'Verified':s==='Tentative'?'Tentative':'Unverified';
export function convertLegacy(data:{signals:any[];sources:any[];profiles:any[];snapshots:any[];configs:any[];coverage:any[]}){
 const snapshot=data.snapshots[0];
 const trends=(snapshot?.categories||[]).flatMap((c:any)=>c.items.map((t:any,i:number)=>({id:trendId(c.category,i),kind:'trend',category:categoryId(c.category),title:t.statement,explanation:t.explanation||t.rationale||'',implication:t.implication,evidenceIds:t.evidenceIds||[],status:'Tentative',ownerLocked:!!t.ownerEdited,lastReviewed:t.ownerEditedAt||snapshot.reviewedAt,reviewRationale:t.rationale||''})));
 const link=(l:any)=>trends.find((t:any)=>t.category===categoryId(l.category)&&t.title.normalize('NFKC').trim().toLowerCase()===l.statement.normalize('NFKC').trim().toLowerCase())?.id;
 const signals=data.signals.map(r=>({...r,id:r.id,kind:'announcement',vendorId:vendorId(r.vendor),categories:[...new Set([categoryId(r.area),...(agentSeed.evidenceIds.includes(r.id)?[categoryId('IAM for AI agents')]:[])].filter(Boolean))],summary:r.what||'',url:r.source||'',changeType:({'Deprecation':'Availability / lifecycle','Corporate development':'Acquisition / integration','Security / reliability':'New capability'} as Record<string,string>)[r.type]||r.type,status:status(r.status),datePrecision:r.date?'day':'unknown',duplicate:r.flag==='Duplicate',marketing:r.flag==='Routine marketing',notes:[r.availability,r.checked?'Reviewed '+r.checked:''].filter(Boolean).join('\n'),trendLinks:(r.trendLinks||[]).map(link).filter(Boolean),...(r.customerEvidence?{customerEvidence:{...r.customerEvidence,scores:Object.fromEntries((r.customerEvidence.scores||[]).map((s:any)=>[link(s),s.points]).filter(([id]:any)=>id))}}:{})}));
 const profileMap=new Map(data.profiles.map(p=>[p.vendor,p]));
 const vendorRecords=vendors.map(name=>{const p:any={...profiles.find(p=>p.vendor===name),...profileMap.get(name)};return {...p,id:vendorId(name),kind:'vendor',name,scope:'IAM & CIAM',product:p.product||'',overview:p.overview||'',differentiators:p.strengths||'',considerations:[p.fit,p.questions].filter(Boolean).join('\n\n'),deploymentNote:p.deployment||'',pricingNote:p.commercial||'',researchGaps:p.notes||'Coverage is curated and incomplete; validate current vendor claims.',trendNotes:Object.fromEntries(Object.entries(p.trendNotes||{}).map(([key,value])=>{const i=key.lastIndexOf(':');return [trendId(key.slice(0,i),Number(key.slice(i+1))),value]}))}});
 const sources=data.sources.map(r=>({...r,kind:'source',vendorId:vendorId(r.vendor),checkStatus:r.lastStatus||'Unknown',checkNotes:r.lastNotes||r.notes||'',type:r.type||'Signals'}));
 const cfg=data.configs[0];const weights=Object.fromEntries(trends.map((t:any)=>{const index=Number(t.id.split('-').at(-1));const name=categories.find(c=>c.id===t.category)?.name;return [t.id,cfg?.trendWeights?.[name+':'+index]??100/trends.length]}));
 const weightTotal=Object.values(weights).reduce((s:any,n:any)=>s+Number(n),0) as number;
 const weightsRecord={id:'default-weights',kind:'weights',weights:Object.fromEntries(Object.entries(weights).map(([k,v])=>[k,weightTotal?Number(v)*100/weightTotal:100/trends.length]))};
 const runs=data.coverage.map(r=>({...r,id:'coverage-'+r.id,kind:'run',date:r.checked||r.updatedAt||r.date,title:r.vendor+' source coverage',summary:r.notes||r.summary||JSON.stringify(r)}));
 return [...vendorRecords,...signals,...sources,...trends,...(trends.length?[weightsRecord]:[]),...runs,{id:'monitoring-schedule',kind:'run',summary:'On-demand collection. Use Sources to check enabled feeds.'}];
}
export async function syncLegacy(db:any){
 const read=async(table:string,order='')=>(await db.prepare('SELECT payload FROM '+table+order).all()).results.map((r:any)=>JSON.parse(r.payload));
 const [signals,sources,profiles,snapshots,configs,coverage]=await Promise.all([read('records'),read('sources'),read('vendor_profiles'),read('trend_snapshots',' ORDER BY created_at DESC LIMIT 1'),read('ranking_config'),read('coverage')]);
 const incoming=convertLegacy({signals,sources,profiles,snapshots,configs,coverage});
 const old=(await db.prepare('SELECT id,body,revision FROM dashboard_records').all()).results;const map=new Map<string,any>(old.map((r:any)=>[r.id,{...JSON.parse(r.body),revision:r.revision}]));const statements=[];const now=new Date().toISOString();
 for(const record of incoming){const fingerprint=JSON.stringify(record),prior=map.get(record.id);if(prior?.deleted||prior?._legacyFingerprint===fingerprint)continue;let body:any={...record,_legacyFingerprint:fingerprint};if(prior){if(prior.ownerLocked&&record.kind==='trend')body={...body,title:prior.title,explanation:prior.explanation,implication:prior.implication,ownerLocked:true,reviewRationale:prior.reviewRationale};if(prior._ownerEdited&&record.kind==='source')body={...prior,lastStatus:record.lastStatus,lastNotes:record.lastNotes,checkStatus:record.checkStatus,checkNotes:record.checkNotes,lastChecked:record.lastChecked,_legacyFingerprint:fingerprint};else if(prior._ownerEdited&&record.kind!=='trend')continue;statements.push(db.prepare('UPDATE dashboard_records SET body=?,revision=revision+1,updated_at=? WHERE id=? AND revision=?').bind(JSON.stringify(body),now,record.id,prior.revision));}else statements.push(db.prepare('INSERT OR IGNORE INTO dashboard_records(id,kind,body,revision,updated_at) VALUES(?,?,?,1,?)').bind(record.id,record.kind,JSON.stringify(body),now));}
 for(let i=0;i<statements.length;i+=50)await db.batch(statements.slice(i,i+50));
}
export async function mirrorLegacy(db:any,r:any){
 const now=new Date().toISOString();
 const readOne=async(table:string,id:string)=>{const row=await db.prepare('SELECT payload FROM '+table+' WHERE id=?').bind(id).first();return row?JSON.parse(row.payload):{};};
 if(r.kind==='announcement'){
  const old=await readOne('records',r.id);const ts=(await db.prepare("SELECT id,body FROM dashboard_records WHERE kind='trend'").all()).results.map((x:any)=>({...JSON.parse(x.body),id:x.id}));const links=(r.trendLinks||[]).map((id:string)=>ts.find((t:any)=>t.id===id)).filter(Boolean).map((t:any)=>({category:categories.find(c=>c.id===t.category)?.name,statement:t.title}));
  const value={...old,id:r.id,vendor:r.vendorId.replace(/^vendor-/,''),title:r.title,date:r.date||'',area:categories.find(c=>c.id===r.categories?.[0])?.name||'',type:r.changeType,status:r.status==='Verified'?'Source confirmed':r.status,impact:r.impact||'Medium',what:r.summary,comparison:r.comparison||'',why:r.why||'',source:r.url||'',flag:r.deleted||r.duplicate?'Duplicate':r.marketing?'Routine marketing':'Signal',availability:old.availability||r.notes||'Unknown',checked:now.slice(0,10),trendLinks:links,...(r.customerEvidence?{customerEvidence:{...r.customerEvidence,scores:Object.entries(r.customerEvidence.scores||{}).map(([id,points])=>{const t=ts.find((t:any)=>t.id===id);return t?{category:categories.find(c=>c.id===t.category)?.name,statement:t.title,points}:null}).filter(Boolean)}}:{})};
  await db.prepare('INSERT INTO records(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(r.id,JSON.stringify(value)).run();
 }
 if(r.kind==='source'){
  const old=await readOne('sources',r.id);const clean=Object.fromEntries(Object.entries(r).filter(([key])=>!key.startsWith('_')&&!['revision','updatedAt'].includes(key)));const value={...old,...clean,vendor:r.vendorId.replace(/^vendor-/,''),lastStatus:r.checkStatus,lastNotes:r.checkNotes};delete value._legacyFingerprint;delete value._ownerEdited;await db.prepare('INSERT INTO sources(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(r.id,JSON.stringify(value)).run();
 }
 if(r.kind==='trend'){
  const row=await db.prepare('SELECT payload FROM trend_snapshots ORDER BY created_at DESC LIMIT 1').first();if(!row)return;const snapshot=JSON.parse(row.payload),name=categories.find(c=>c.id===r.category)?.name,index=Number(r.id.split('-').at(-1));const t=snapshot.categories.find((c:any)=>c.category===name)?.items[index];if(t){Object.assign(t,{statement:r.title,implication:r.implication,rationale:r.reviewRationale,evidenceIds:r.evidenceIds||[],ownerEdited:!!r.ownerLocked,ownerEditedAt:now});snapshot.id=now+'-'+crypto.randomUUID();snapshot.reviewedAt=now;snapshot.summary='Owner edited a trend in '+name;snapshot.changedCount=1;await db.prepare('INSERT INTO trend_snapshots(id,payload,created_at) VALUES(?,?,?)').bind(snapshot.id,JSON.stringify(snapshot),now).run();}
 }
}
