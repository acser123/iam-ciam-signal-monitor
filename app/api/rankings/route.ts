import {ensureAgentIam} from '../../../lib/agent-iam';
import {getDb} from '../../../db';
import {rankingConfig,records,trendSnapshots} from '../../../db/schema';
import {eq,and,desc} from 'drizzle-orm';
import {isOwner,sameOrigin} from '../../../lib/access';
import {equalWeights,validWeights,normalizePercentages,percentagesComplete} from '../../../lib/rankings';
const json=(v:unknown,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store'}});
const initial=()=>({revision:null,updatedAt:null,format:'percentages',...equalWeights()});
export async function GET(){try{await ensureAgentIam(getDb());const db=getDb();const [saved,ts,rs]=await Promise.all([db.select().from(rankingConfig).where(eq(rankingConfig.id,'contributions')),db.select().from(trendSnapshots).orderBy(desc(trendSnapshots.createdAt)).limit(1),db.select().from(records)]);return json({config:saved.length?(()=>{const c=JSON.parse(saved[0].payload);return c.format==='percentages'&&validWeights(c)?c:{...c,...(Object.values(c.areaWeights||{}).every((n:any)=>Math.abs(n-10)<0.01)?equalWeights():normalizePercentages(c)),format:'percentages'}})():initial(),snapshot:ts.length?JSON.parse(ts[0].payload):null,records:rs.map(r=>JSON.parse(r.payload))})}catch{return json({error:'Trend contribution rankings could not be loaded'},500)}}
export async function PUT(req:Request){try{
 if(!isOwner(req)||!sameOrigin(req))return json({error:'Only the owner can save default contribution weights'},403);
 const r:any=await req.json();if(!r||JSON.stringify(r).length>15000||!validWeights(r)||!percentagesComplete(r))return json({error:'Trend percentages must total 100%, with matching functionality subtotals. Use non-negative percentages.'},400);
 const db=getDb(),rows=await db.select().from(rankingConfig).where(eq(rankingConfig.id,'contributions'));const previous=rows.length?JSON.parse(rows[0].payload):initial();
 if(((r as any).revision||null)!==previous.revision)return json({error:'Default weights changed in another session. Reload before saving.'},409);
 const now=new Date().toISOString(),config={format:'percentages',areaWeights:r.areaWeights,trendWeights:r.trendWeights,revision:crypto.randomUUID(),updatedAt:now},payload=JSON.stringify(config);
 const saved=rows.length?await db.update(rankingConfig).set({payload,updatedAt:now}).where(and(eq(rankingConfig.id,'contributions'),eq(rankingConfig.payload,rows[0].payload))).returning({id:rankingConfig.id}):await db.insert(rankingConfig).values({id:'contributions',payload,updatedAt:now}).onConflictDoNothing().returning({id:rankingConfig.id});
 if(!saved.length)return json({error:'Weights changed while saving. Reload before saving.'},409);return json(config);
 }catch{return json({error:'Contribution weights could not be saved'},500)}}
