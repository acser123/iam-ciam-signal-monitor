import {DatabaseSync} from 'node:sqlite'
import {mkdirSync,readFileSync,readdirSync} from 'node:fs'
import {resolve} from 'node:path'

const folder=resolve(process.env.MONITOR_DATA_DIR||'data')
mkdirSync(folder,{recursive:true,mode:0o700})
export const filename=resolve(folder,'monitor.sqlite')
export const sqlite=new DatabaseSync(filename)
try {
 sqlite.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;')
 const check=sqlite.prepare('PRAGMA integrity_check(1)').get()
 if(check?.integrity_check!=='ok')throw Error(String(check?.integrity_check))
 sqlite.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;')
} catch(error) {
 sqlite.close()
 throw new Error('SQLite startup failed for '+filename+'. For corruption, stop all monitor processes and run npm run db:repair.',{cause:error})
}
function transaction<T>(work:()=>T){
 sqlite.exec('BEGIN IMMEDIATE')
 try{const result=work();sqlite.exec('COMMIT');return result}
 catch(error){sqlite.exec('ROLLBACK');throw error}
}
transaction(()=>{
 sqlite.exec('CREATE TABLE IF NOT EXISTS local_migrations(name TEXT PRIMARY KEY)')
 for(const name of readdirSync('drizzle').filter(n=>n.endsWith('.sql')).sort()){
  if(sqlite.prepare('SELECT 1 FROM local_migrations WHERE name=?').get(name))continue
  sqlite.exec(readFileSync(resolve('drizzle',name),'utf8'))
  sqlite.prepare('INSERT INTO local_migrations VALUES(?)').run(name)
 }
})

// Match the small D1 statement interface used by the dashboard and collector.
// Batches must remain synchronous inside a single SQLite transaction.
function prepare(query:string){
 const sql=sqlite.prepare(query)
 function bind(...params:any[]){
  return {bind,first:()=>sql.get(...params)??null,
   all:()=>({results:sql.all(...params)}),run:()=>({meta:sql.run(...params)})}
 }
 return bind()
}
export const env={DB:{prepare,batch:(writes:any[])=>transaction(()=>writes.map(w=>w.run()))}}
