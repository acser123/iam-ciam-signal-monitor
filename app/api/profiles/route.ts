import {ensureAgentIam} from '../../../lib/agent-iam';
import {getDb} from '../../../db';
import {vendorProfiles,records,trendSnapshots,sources} from '../../../db/schema';
import {eq,and,desc} from 'drizzle-orm';
import {isOwner,sameOrigin,validUrl} from '../../../lib/access';
import {profileSeeds,profileFields,trendContributions} from '../../../lib/vendor-profiles';
const json=(v:unknown,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store'}});
export async function GET(){try{await ensureAgentIam(getDb());
 const db=getDb();const [saved,rs,ts,ss]=await Promise.all([db.select().from(vendorProfiles),db.select().from(records),db.select().from(trendSnapshots).orderBy(desc(trendSnapshots.createdAt)).limit(1),db.select().from(sources)]);
 const overrides=new Map(saved.map(p=>[p.id,JSON.parse(p.payload)])),allRecords=rs.map(r=>JSON.parse(r.payload)),allSources=ss.map(s=>JSON.parse(s.payload)),snapshot=ts.length?JSON.parse(ts[0].payload):null;
 return json({trendReviewedAt:snapshot?.reviewedAt||null,trendSnapshotId:snapshot?.id||null,profiles:profileSeeds.map(seed=>{
 const profile={...seed,...overrides.get(seed.vendor)},vendorRecords=allRecords.filter(r=>r.vendor===seed.vendor&&r.flag==='Signal');
 return {...profile,revision:profile.revision||null,contributions:trendContributions(seed.vendor,snapshot,allRecords),announcements:vendorRecords.sort((a,b)=>(b.date||'').localeCompare(a.date||'')),monitoredSources:allSources.filter(s=>s.vendor===seed.vendor)};
 })});
 }catch{return json({error:'Vendor profiles could not be loaded'},500)}}
export async function PUT(req:Request){try{
 if(!isOwner(req)||!sameOrigin(req))return json({error:'Only the site owner can edit profiles'},403);
 const r:any=await req.json();if(!r||JSON.stringify(r).length>100000||!profileSeeds.some(p=>p.vendor===r.vendor))return json({error:'Invalid vendor profile'},400);
 for(const k of profileFields)if(typeof r[k]!=='string'||r[k].length>12000||(k==='overview'&&!r[k].trim()))return json({error:'Enter an overview and keep each text field below 12,000 characters'},400);
 if(!['Research draft','Owner reviewed','Needs update'].includes(r.status)||!Array.isArray(r.sources)||r.sources.length>30||r.sources.some((s:any)=>!s||typeof s.label!=='string'||!s.label.trim()||s.label.length>300||!validUrl(s.url)||s.url.length>2000||typeof s.notes!=='string'||s.notes.length>4000||!['Vendor source reviewed','Unverified','Owner reviewed'].includes(s.status)))return json({error:'Check source labels, evidence status and http(s) URLs'},400);
 if(!r.trendNotes||typeof r.trendNotes!=='object'||Array.isArray(r.trendNotes)||Object.entries(r.trendNotes).some(([k,v])=>k.length>200||typeof v!=='string'||v.length>6000))return json({error:'Invalid trend notes'},400);
 const db=getDb(),old=await db.select().from(vendorProfiles).where(eq(vendorProfiles.id,r.vendor));const previous=old.length?JSON.parse(old[0].payload):null;
 if((previous?.revision||null)!==(r.revision||null))return json({error:'This profile was changed in another session. Reload profiles before saving.'},409);
 const seed=profileSeeds.find(p=>p.vendor===r.vendor)!;const now=new Date().toISOString();const value:any={...seed,vendor:r.vendor,status:r.status,sources:r.sources.map((s:any)=>({label:s.label.trim(),url:s.url,notes:s.notes,status:s.status})),trendNotes:r.trendNotes,revision:crypto.randomUUID(),updatedAt:now};for(const k of profileFields)value[k]=r[k].trim();
 const payload=JSON.stringify(value);const result=old.length?await db.update(vendorProfiles).set({payload,updatedAt:now}).where(and(eq(vendorProfiles.id,r.vendor),eq(vendorProfiles.payload,old[0].payload))).returning({id:vendorProfiles.id}):await db.insert(vendorProfiles).values({id:r.vendor,payload,updatedAt:now}).onConflictDoNothing().returning({id:vendorProfiles.id});
 if(!result.length)return json({error:'Profile changed while saving. Reload profiles before saving.'},409);
 return json({profile:value});
 }catch{return json({error:'Profile save failed'},500)}}
