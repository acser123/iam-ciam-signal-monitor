// Approve specific publisher moves only. A shared suffix alone is not trust.
const moves=new Map([
 ['wso2.com','choreolabs.com'],
 ['www.wso2.com','choreolabs.com'],
 ['is.docs.wso2.com','is.docs.choreolabs.com']
])
export function validRedirectHost(value:unknown){
 return typeof value==='string'&&value.length<=253&&
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(value)&&
  !/\.(?:local|internal|localhost|test|invalid)$/i.test(value)
}
export function trustedDestination(source:string,target:URL,extra?:string){
 const original=new URL(source)
 if(target.protocol!=='https:'||target.username||target.password||target.port!==original.port)return false
 const from=original.hostname,to=target.hostname
 if(from===to)return true
 if(target.port)return false
 if(to==='www.'+from||from==='www.'+to)return true
 return moves.get(from)===to||!!(extra&&validRedirectHost(extra)&&to===extra.toLowerCase())
}
