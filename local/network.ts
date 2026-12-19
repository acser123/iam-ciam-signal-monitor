import {lookup} from 'node:dns'
import {Agent,setGlobalDispatcher} from 'undici'
import ipaddr from 'ipaddr.js'

export function allowAddress(address:string){
 return ipaddr.process(address).range()==='unicast'
}

// Filter the actual addresses used for the connection, including DNS aliases.
export function restrictOutbound(){
 setGlobalDispatcher(new Agent({connect:{lookup(host,options,callback:any){
  lookup(host,{all:true,family:options.family||0},(err,addresses)=>{
   if(err)return callback(err)
   const safe=addresses.filter(row=>allowAddress(row.address))
   if(!safe.length)return callback(Error('Source did not resolve to a public address'))
   if(options.all)return callback(null,safe)
   callback(null,safe[0].address,safe[0].family)
  })
 }}}))
}
