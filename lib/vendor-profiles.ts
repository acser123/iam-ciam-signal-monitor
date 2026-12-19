import seeds from './vendor-profile-seeds.json';
export const profileSeeds = seeds;
export const profileFields = ['product','overview','fit','strengths','questions','deployment','commercial','notes'] as const;
export const profileLabels:Record<string,string> = {product:'Product scope',overview:'Vendor overview · primary-source summary',fit:'Potential fit · analyst assessment',strengths:'Notable capabilities and direction · analyst assessment',questions:'Evaluation questions and research gaps',deployment:'Deployment and operations',commercial:'Pricing and packaging',notes:'Owner notes'};
export type Profile = typeof seeds[number] & {revision?:string;updatedAt?:string};
export function trendContributions(vendor:string,snapshot:any,records:any[]){
 const byId=new Map(records.filter(r=>r.flag==='Signal'&&r.vendor===vendor).map(r=>[r.id,r]));
 return (snapshot?.categories||[]).flatMap((c:any)=>c.items.map((t:any,index:number)=>({key:c.category+':'+index,category:c.category,index,statement:t.statement,implication:t.implication,records:[...new Set<string>(t.evidenceIds||[])].filter(id=>byId.has(id)).map(id=>byId.get(id))})));
}
