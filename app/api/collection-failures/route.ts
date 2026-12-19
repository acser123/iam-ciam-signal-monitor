import {getDb} from '../../../db';
import {automaticCollectionFailures} from '../../../db/schema';
import {desc} from 'drizzle-orm';
export const dynamic='force-dynamic';
export async function GET(){try{const failures=await getDb().select().from(automaticCollectionFailures).orderBy(desc(automaticCollectionFailures.attemptedAt),desc(automaticCollectionFailures.id)).limit(15);return Response.json({failures},{headers:{'Cache-Control':'no-store'}})}catch{return Response.json({error:'Could not load automatic collection failures'},{status:500})}}
