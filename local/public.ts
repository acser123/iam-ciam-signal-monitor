import {list} from '../lib/store'

const fields:Record<string,string>={
 vendor:'commercial considerations deployment deploymentNote differentiators fit name overview pricingNote product questions researchGaps researchedAt scope sources status strengths vendor',
 announcement:'area availability categories changeType checked comparison date datePrecision duplicate flag impact marketing source status summary title trendLinks type url vendor vendorId what why',
 source:'enabled label type url vendor vendorId',
 trend:'category evidenceIds explanation implication lastReviewed status title',
 weights:'weights'
}
export async function publicState(){
 const records=(await list()).filter(r=>Object.hasOwn(fields,r.kind)).map(r=>{
  const keys=['id','kind','updatedAt',...fields[r.kind].split(' ')]
  return Object.fromEntries(keys.map(key=>[key,r[key]]))
 })
 return Response.json({records,isOwner:false,user:null})
}
