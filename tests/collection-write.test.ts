import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {insertLead,writeCollection} from '../lib/collection-write'

function fixture(){
 const sql=new DatabaseSync(':memory:')
 sql.exec(`CREATE TABLE dashboard_records(id TEXT PRIMARY KEY,kind TEXT,body TEXT,revision INTEGER,updated_at TEXT);
 CREATE TABLE dashboard_history(id TEXT PRIMARY KEY,record_id TEXT,body TEXT,actor TEXT,created_at TEXT);
 CREATE TABLE sources(id TEXT PRIMARY KEY,payload TEXT);
 CREATE TABLE manual_cursors(source_id TEXT PRIMARY KEY,payload TEXT);
 INSERT INTO dashboard_records VALUES('s','source','{"url":"https://example.org/","vendorId":"vendor-x"}',1,'');
 INSERT INTO sources VALUES('s','{}');`)
 const db={
  before:null as null|(()=>void),
  prepare(query:string){
   const statement=sql.prepare(query)
   return {bind:(...args:any[])=>({first:()=>statement.get(...args),run:()=>({meta:statement.run(...args)})})}
  },
  batch(writes:any[]){
   db.before?.()
   db.before=null
   sql.exec('BEGIN')
   try{const results=writes.map(w=>w.run());sql.exec('COMMIT');return results}
   catch(e){sql.exec('ROLLBACK');throw e}
  }
 }
 const current=()=>JSON.parse(String(sql.prepare('SELECT body FROM dashboard_records').get()!.body))
 const count=(table:string)=>sql.prepare('SELECT count(*) n FROM '+table).get()!.n
 return {db,sql,current,count}
}
const result={status:'Retrieved',finishedAt:new Date().toISOString(),notes:'Test'}
test('two simultaneous starts yield a single claim and one history row',async()=>{
 const {db,count}=fixture()
 const states=await Promise.all([writeCollection(db,'s'),writeCollection(db,'s')])
 assert.deepEqual(states.map(x=>x.state).sort(),['busy','saved'])
 assert.equal(count('dashboard_history'),1)
})
test('concurrent revision changes preserve edits and write one checkpoint',async()=>{
 const {db,sql,current,count}=fixture()
 const {source}=await writeCollection(db,'s')
 db.before=()=>sql.exec("UPDATE dashboard_records SET revision=revision+1,body=json_set(body,'$.label','Edited')")
 const done=await writeCollection(db,'s',{source:source!,result,checkpoint:{pass:1}})
 assert.equal(done.state,'saved')
 assert.equal(current().label,'Edited')
 assert.equal(current().collectionStartedAt,null)
 assert.deepEqual(current().lastCollection,result)
 assert.equal(count('dashboard_history'),2)
 assert.equal(count('manual_cursors'),1)
})
test('expired writer cannot clear a newer lock or move its checkpoint',async()=>{
 const {db,sql,current,count}=fixture()
 const first=await writeCollection(db,'s')
 sql.exec("UPDATE dashboard_records SET body=json_set(body,'$.collectionStartedAt','2000-01-01')")
 const second=await writeCollection(db,'s')
 const stale=await writeCollection(db,'s',{source:first.source!,result,checkpoint:{pass:3}})
 assert.equal(stale.state,'superseded')
 assert.equal(current().collectionToken,second.source!.collectionToken)
 assert.equal(count('manual_cursors'),0)
})
test('changing URL during completion prevents attaching old results',async()=>{
 const {db,sql,current,count}=fixture()
 const {source}=await writeCollection(db,'s')
 db.before=()=>sql.exec("UPDATE dashboard_records SET revision=revision+1,body=json_set(body,'$.url','https://example.org/new')")
 assert.equal((await writeCollection(db,'s',{source:source!,result,checkpoint:{}})).state,'changed')
 assert.equal(current().lastCollection,undefined)
 assert.equal(current().collectionToken,null)
 assert.equal(count('manual_cursors'),0)
})
test('only confirmed competing announcement inserts are duplicates',async()=>{
 let reads=0
 const conflict=async()=>{throw Error('STALE: Record changed during saving. Refresh before saving.')}
 assert.equal(await insertLead('id',async()=>reads++?{kind:'announcement'}:null,conflict),false)
 await assert.rejects(insertLead('id',async()=>null,conflict),/STALE/)
})
