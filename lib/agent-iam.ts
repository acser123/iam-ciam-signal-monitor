import seed from './agent-iam-seeds.json';
import {records,trendSnapshots} from '../db/schema';
import {desc} from 'drizzle-orm';
// Additive, repeat-safe content upgrade: never overwrite an announcement or owner wording.
export async function ensureAgentIam(db:any){
 for(const r of seed.records)await db.insert(records).values({id:r.id,payload:JSON.stringify(r)}).onConflictDoNothing();
 const prior=await db.select().from(trendSnapshots).orderBy(desc(trendSnapshots.createdAt)).limit(1);
 if(!prior.length)return;
 const previous=JSON.parse(prior[0].payload);if(previous.categories.some((c:any)=>c.category===seed.category.category))return;
 const now=new Date().toISOString(),id=previous.id+'-agent-iam-v1';
 const snapshot={...previous,id,reviewedAt:now,changedCount:3,summary:'Added IAM for AI agents: three evidence-linked trends from a curated 2023-11-18–2026-11-18 announcement review. Direct agent evidence clusters in 2025–2026; earlier categories and owner edits preserved. Coverage is incomplete; no market adoption or independently tested capability is inferred.',categories:[...previous.categories,seed.category]};
 await db.insert(trendSnapshots).values({id,payload:JSON.stringify(snapshot),createdAt:now}).onConflictDoNothing();
}
