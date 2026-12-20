import {DatabaseSync} from 'node:sqlite'
import {renameSync,copyFileSync,existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,statSync} from 'node:fs'
import {resolve} from 'node:path'
import {homedir} from 'node:os'

const source=resolve(process.env.MONITOR_DATA_DIR||'data','monitor.sqlite')
const destination=resolve(process.argv[2]||process.env.LOCALAPPDATA||homedir(),'IAM-Monitor')
const tables=db=>db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(row=>row.name)
const stamp=file=>existsSync(file)?[statSync(file).size,statSync(file).mtimeMs]:null
const files=['','-wal','-journal'].map(suffix=>source+suffix)
const state=()=>JSON.stringify(files.map(stamp))

function repair(){
 if(!existsSync(source)||!statSync(source).size)throw Error('Missing or empty database at '+source)
 mkdirSync(destination,{recursive:true,mode:0o700})
 const folder=mkdtempSync(resolve(destination,'recovery-'))
 const snapshot=resolve(folder,'snapshot.sqlite')
 console.log('Reading a copy of',source)
 const before=state()
 for(const file of files)if(existsSync(file))copyFileSync(file,snapshot+file.slice(source.length))
 if(before!==state())throw Error('Database changed during copy. Stop the monitor and retry.')
 // SQLite reconstructs the shared memory index from the copied WAL.
 const input=new DatabaseSync(snapshot)
 const output=new DatabaseSync(resolve(folder,'candidate.sqlite'))
 try{
  input.exec('PRAGMA trusted_schema=OFF; BEGIN')
  output.exec('PRAGMA synchronous=FULL; BEGIN IMMEDIATE; CREATE TABLE local_migrations(name TEXT PRIMARY KEY)')
  const applied=input.prepare('SELECT name FROM local_migrations NOT INDEXED ORDER BY name').all().map(r=>r.name)
  const known=readdirSync('drizzle').filter(name=>name.endsWith('.sql')).sort()
  if(!applied.length||applied.some((name,i)=>name!==known[i]))throw Error('Incomplete or incompatible migration history')
  for(const name of applied)output.exec(readFileSync(resolve('drizzle',name),'utf8'))
  const names=tables(output)
  if(JSON.stringify(names)!==JSON.stringify(tables(input)))throw Error('Source table list does not match the monitor schema')
  // Only use identifiers from the trusted application schema. Avoid damaged indexes.
  for(const name of names){
   const rows=input.prepare('SELECT rowid,* FROM "'+name+'" NOT INDEXED')
   rows.setReadBigInts(true)
   const columns=output.prepare('PRAGMA table_info("'+name+'")').all().map(c=>c.name)
   const keys=['rowid',...columns]
   const insert=output.prepare('INSERT INTO "'+name+'" (rowid,'+columns.map(c=>'"'+c+'"').join(',')+') VALUES ('+keys.map(()=>'?').join(',')+')')
   let count=0
   for(const row of rows.iterate()){
    insert.run(...keys.map(k=>row[k]))
    count++
   }
   console.log(name,count)
  }
  output.exec('COMMIT')
 }finally{output.close();input.close()}
 const check=new DatabaseSync(resolve(folder,'candidate.sqlite'),{readOnly:true})
 try{
  if(check.prepare('PRAGMA integrity_check').get().integrity_check!=='ok'||check.prepare('PRAGMA foreign_key_check').get())throw Error('Recovered database failed verification')
 }finally{check.close()}
 const active=resolve(folder,'verified')
 mkdirSync(active)
 renameSync(resolve(folder,'candidate.sqlite'),resolve(active,'monitor.sqlite'))
 console.log('Integrity check passed. Review the counts before switching. Original unchanged.')
 console.log('In PowerShell run these lines in the project folder:')
 console.log("$env:MONITOR_DATA_DIR = '"+active.replaceAll("'","''")+"'")
 console.log('npm start')
}
try{repair()}catch(error){
 console.error('Recovery stopped. Original unchanged. Restore a known good backup to a separate directory if recovery fails.',error.message)
 process.exitCode=1
}
