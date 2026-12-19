import {jobState,type Job,type Candidate} from './chunked-collection';
// Candidate rows are separate from retrieval cursors. No review count or payload cap can
// stop a fetch, and reviewed rows remain as durable deduplication history.
export async function initializeReviewQueue(db:any){
 await db.prepare("CREATE TABLE IF NOT EXISTS collection_candidates(job_id TEXT NOT NULL,id TEXT NOT NULL,state TEXT NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(job_id,id))").run();
 await db.prepare('CREATE INDEX IF NOT EXISTS collection_candidates_review ON collection_candidates(job_id,state,id)').run();
}
export async function persistCandidates(db:any,job:Job){
 const rows=[...job.pending.map(c=>({c,state:'pending'})),...(job.held||[]).map(c=>({c,state:'held'}))];
 for(let i=0;i<rows.length;i+=40)await db.batch(rows.slice(i,i+40).map(({c,state})=>db.prepare('INSERT OR IGNORE INTO collection_candidates(job_id,id,state,payload) VALUES(?,?,?,?)').bind(job.id,c.id,state,JSON.stringify(c))));
}
export async function loadReviewQueue(db:any,job:Job){
 if(job.candidateStorage!=='table'){
  await persistCandidates(db,job);job.reviewedBase=job.reviewed;job.candidateStorage='table';
 }
 const counts=(await db.prepare('SELECT state,COUNT(*) AS count FROM collection_candidates WHERE job_id=? GROUP BY state').bind(job.id).all()).results;
 const count=(state:string)=>Number(counts.find((r:any)=>r.state===state)?.count||0);
 const sample=async(state:string)=>(await db.prepare('SELECT payload FROM collection_candidates WHERE job_id=? AND state=? ORDER BY id LIMIT 3').bind(job.id,state).all()).results.map((r:any)=>JSON.parse(r.payload));
 job.pending=await sample('pending');job.held=await sample('held');job.pendingCount=count('pending');job.heldCount=count('held');job.reviewed=(job.reviewedBase||0)+count('reviewed');
 return jobState(job);
}
export async function reviewCandidates(db:any,job:Job,action:'ack'|'hold'|'restore',ids:string[],reason=''){
 const expected=action==='restore'?'held':'pending';const selected:any[]=[];
 for(let i=0;i<ids.length;i+=40){const batch=ids.slice(i,i+40);if(!batch.length)continue;
  const rows=(await db.prepare('SELECT id,payload FROM collection_candidates WHERE job_id=? AND state=? AND id IN ('+batch.map(()=>'?').join(',')+')').bind(job.id,expected,...batch).all()).results;
  const updates=[];for(const row of rows){const c=JSON.parse(row.payload);selected.push(c);
   if(action==='hold'){c.reason=reason;c.heldAt=new Date().toISOString();}
   if(action==='restore'){delete c.reason;delete c.heldAt;}
   updates.push(db.prepare('UPDATE collection_candidates SET state=?,payload=? WHERE job_id=? AND id=? AND state=?').bind(action==='ack'?'reviewed':action==='hold'?'held':'pending',JSON.stringify(c),job.id,row.id,expected));
  }if(updates.length)await db.batch(updates);
 }
 if(action==='hold')for(const c of selected)job.gaps.push({url:c.url,reason:'Candidate '+c.id+' requires research: '+reason});
 if(action==='restore')job.gaps=job.gaps.filter(g=>!selected.some(c=>g.reason.startsWith('Candidate '+c.id+' requires research:')));
 return loadReviewQueue(db,job);
}
