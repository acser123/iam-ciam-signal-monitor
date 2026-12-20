import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync,readFileSync,writeFileSync,readdirSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {resolve} from 'node:path'
import {spawnSync} from 'node:child_process'

for(const damage of ['index','table','wal']){
 test('offline recovery with '+damage,t=>{
  const dir=mkdtempSync(resolve(tmpdir(),'monitor-test-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=resolve(dir,'monitor.sqlite')
  const db=new DatabaseSync(file)
  db.exec('CREATE TABLE local_migrations(name TEXT PRIMARY KEY)')
  for(const name of readdirSync('drizzle').filter(n=>n.endsWith('.sql')).sort()){
   db.exec(readFileSync(resolve('drizzle',name),'utf8'))
   db.prepare('INSERT INTO local_migrations VALUES(?)').run(name)
  }
  if(damage==='wal')db.exec('PRAGMA journal_mode=WAL')
  db.exec("INSERT INTO records VALUES('saved','{}')")
  const page=Number(db.prepare("SELECT rootpage FROM sqlite_schema WHERE tbl_name='records' AND type=?").get(damage==='index'?'index':'table')!.rootpage)
  const size=Number(db.prepare('PRAGMA page_size').get()!.page_size)
  if(damage!=='wal'){
   db.close()
   const bytes=readFileSync(file)
   bytes[(page-1)*size]=0xff
   writeFileSync(file,bytes)
  }
  const original=readFileSync(file)
  const result=spawnSync(process.execPath,['local/repair.mjs',dir],{env:{...process.env,MONITOR_DATA_DIR:dir},encoding:'utf8'})
  assert.deepEqual(readFileSync(file),original)
  if(damage==='wal')db.close()
  const root=resolve(dir,'IAM-Monitor')
  const verified=resolve(root,readdirSync(root)[0],'verified')
  if(damage==='table'){
   assert.equal(result.status,1)
   assert.doesNotMatch(result.stdout,/npm start/)
   return
  }
  assert.equal(result.status,0,result.stderr)
  const fixed=new DatabaseSync(resolve(verified,'monitor.sqlite'),{readOnly:true})
  assert.equal(fixed.prepare('SELECT payload FROM records WHERE id=?').get('saved')?.payload,'{}')
  fixed.close()
 })
}
