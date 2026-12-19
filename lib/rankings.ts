import {linkedSignalIds} from './signal-trends';
import {vendors as trackedVendors} from './vendors';
import {CUSTOMER_EVIDENCE, CUSTOMER_POINTS_CAP, DEFAULT_CUSTOMER_WEIGHT, evidenceTextKey, validCustomerEvidence} from './customer-evidence';
import {criteria} from './criteria';
export type Weights=Record<string,number>;
export type WeightConfig={areaWeights:Weights;trendWeights:Weights};
export type Trend={key:string;category:string;index:number;statement:string;implication:string;evidenceIds:string[]};
export function trendList(snapshot:any):Trend[]{return (snapshot?.categories||[]).flatMap((c:any)=>c.items.map((t:any,index:number)=>({key:c.category+':'+index,category:c.category,index,statement:t.statement,implication:t.implication,evidenceIds:t.evidenceIds||[]})))}
export function weightsFromTrendPercentages(trendWeights:Weights):WeightConfig{return {trendWeights,areaWeights:Object.fromEntries(criteria.map(c=>[c,Math.round([0,1,2].reduce((sum,i)=>sum+(trendWeights[c+':'+i]||0),0)*100)/100]))}}
export const equalWeights=():WeightConfig=>{const count=criteria.length*3,base=Math.floor(10000/count),extra=10000-base*count;return weightsFromTrendPercentages(Object.fromEntries(criteria.flatMap((c,n)=>[0,1,2].map(i=>[c+':'+i,(base+(n*3+i<extra?1:0))/100]))))};
export function percentageTotal(w:WeightConfig){return Math.round(Object.values(w.trendWeights).reduce((sum,n)=>sum+n,0)*100)/100}
export function percentagesComplete(w:WeightConfig){return validWeights(w)&&Math.abs(percentageTotal(w)-100)<0.005&&criteria.every(c=>Math.abs(w.areaWeights[c]-[0,1,2].reduce((sum,i)=>sum+w.trendWeights[c+':'+i],0))<0.005)}
export function normalizePercentages(w:WeightConfig):WeightConfig{
 const raw=criteria.flatMap(c=>{const sum=[0,1,2].reduce((n,i)=>n+(w.trendWeights[c+':'+i]||0),0);return [0,1,2].map(i=>({key:c+':'+i,value:sum>0?(w.areaWeights[c]||0)*(w.trendWeights[c+':'+i]||0)/sum:0}))});const total=raw.reduce((n,r)=>n+r.value,0);if(!total)return equalWeights();
 const values=raw.map(r=>({...r,exact:r.value/total*10000,units:Math.floor(r.value/total*10000)}));let remaining=10000-values.reduce((n,r)=>n+r.units,0);for(const r of [...values].sort((a,b)=>(b.exact-b.units)-(a.exact-a.units))){if(remaining--<=0)break;r.units++}return weightsFromTrendPercentages(Object.fromEntries(values.map(r=>[r.key,r.units/100])));
}
export function changePercentage(w:WeightConfig,group:'areaWeights'|'trendWeights',key:string,value:number):WeightConfig{
 if(group==='trendWeights')return weightsFromTrendPercentages({...w.trendWeights,[key]:value});
 const sum=[0,1,2].reduce((n,i)=>n+w.trendWeights[key+':'+i],0);const parts=[0,1,2].map(i=>i<2?Math.round(value*(sum?w.trendWeights[key+':'+i]/sum:1/3)*100)/100:0);parts[2]=Math.round((value-parts[0]-parts[1])*100)/100;return weightsFromTrendPercentages({...w.trendWeights,...Object.fromEntries(parts.map((n,i)=>[key+':'+i,n]))});
}
export function validWeights(w:unknown):w is WeightConfig {
 if(!w||typeof w!=='object'||Array.isArray(w))return false;const input=w as WeightConfig,defaults=equalWeights();
 for(const group of ['areaWeights','trendWeights'] as const){if(!input[group]||typeof input[group]!=='object'||Array.isArray(input[group])||Object.keys(input[group]).length!==Object.keys(defaults[group]).length||Object.keys(defaults[group]).some(k=>!Number.isFinite(input[group][k])||input[group][k]<0||input[group][k]>1000))return false;}
 return criteria.some(c=>input.areaWeights[c]>0&&[0,1,2].some(i=>input.trendWeights[c+':'+i]>0));
}
function ranks(values:Record<string,number|null>){const entries=Object.values(values).filter((n):n is number=>n!==null&&n>0);return Object.fromEntries(Object.entries(values).map(([v,n])=>[v,n===null||n<=0?null:1+entries.filter(x=>x>n+1e-9).length])) as Record<string,number|null>}
export function calculateContributions(selected:string[],snapshot:any,records:any[],weights:WeightConfig,confirmedOnly=false,customerWeight=DEFAULT_CUSTOMER_WEIGHT){
 const vendors=[...new Set(selected)],trends=trendList(snapshot);
 const eligible=records.filter(r=>r.flag==='Signal'&&(!confirmedOnly||r.status==='Source confirmed'));
 const byId=new Map(eligible.filter(r=>r.type!==CUSTOMER_EVIDENCE).map(r=>[r.id,r]));
 const cases=eligible.filter(r=>r.type===CUSTOMER_EVIDENCE&&r.status==='Source confirmed'&&r.source&&validCustomerEvidence(r.customerEvidence));
 const allVendors=[...new Set([...trackedVendors,...vendors])];
 const evidence:Record<string,Record<string,any[]>>={};
 const customerEvidence:Record<string,Record<string,{record:any;points:number}[]>>={};
 let maxProductCount=1;
 for(const t of trends){
  const linked=linkedSignalIds(eligible,t.category,t.statement,t.evidenceIds).map(id=>byId.get(id)).filter(Boolean);
  const productByVendor=new Map<string,Map<string,any>>();
  for(const r of linked){
   if(!productByVendor.has(r.vendor))productByVendor.set(r.vendor,new Map());
   const group=productByVendor.get(r.vendor)!;
   const key=evidenceTextKey(r.title||r.id);
   if(!group.has(key))group.set(key,r);
  }
  for(const vendor of allVendors)maxProductCount=Math.max(maxProductCount,productByVendor.get(vendor)?.size??0);
  evidence[t.key]=Object.fromEntries(vendors.map(v=>[v,[...(productByVendor.get(v)?.values()??[])]]));
  customerEvidence[t.key]=Object.fromEntries(vendors.map(v=>{
   const deployments=new Map<string,{record:any;points:number}>();
   for(const record of cases){
    if(record.vendor!==v)continue;
    const entry=record.customerEvidence;
    const points=Math.max(0,...entry.scores.filter((s:any)=>s.category===t.category&&evidenceTextKey(s.statement)===evidenceTextKey(t.statement)).map((s:any)=>s.points));
    if(!points)continue;
    const key=JSON.stringify([evidenceTextKey(entry.customer),evidenceTextKey(entry.deployment)]);
    if(points>(deployments.get(key)?.points??0))deployments.set(key,{record,points});
   }
   return [v,[...deployments.values()]];
  }));
 }
 const available=criteria.every(c=>trends.filter(t=>t.category===c).length===3),valid=validWeights(weights);
 const trendCounts=Object.fromEntries(trends.map(t=>[t.key,Object.fromEntries(vendors.map(v=>[v,evidence[t.key][v].length]))]));
 const productScores=Object.fromEntries(trends.map(t=>[t.key,Object.fromEntries(vendors.map(v=>[v,100*trendCounts[t.key][v]/maxProductCount]))]));
 const customerScores=Object.fromEntries(trends.map(t=>[t.key,Object.fromEntries(vendors.map(v=>[v,100*Math.min(CUSTOMER_POINTS_CAP,customerEvidence[t.key][v].reduce((sum,r)=>sum+r.points,0))/CUSTOMER_POINTS_CAP]))]));
 const trendScores=Object.fromEntries(trends.map(t=>[t.key,Object.fromEntries(vendors.map(v=>[v,((100-customerWeight)*productScores[t.key][v]+customerWeight*customerScores[t.key][v])/100]))]));
 const productTrendRanks=Object.fromEntries(trends.map(t=>[t.key,ranks(productScores[t.key])]));
 const trendRanks=Object.fromEntries(trends.map(t=>[t.key,ranks(trendScores[t.key])]));
 const active=available&&valid?criteria.filter(c=>weights.areaWeights[c]>0&&trends.some(t=>t.category===c&&weights.trendWeights[t.key]>0)):[];
 const areaWeightTotal=active.reduce((s,c)=>s+weights.areaWeights[c],0);
 function aggregate(scores:typeof trendScores){
  const areas:Record<string,Record<string,number|null>>={};
  for(const c of criteria){
   const ts=trends.filter(t=>t.category===c),sum=ts.reduce((s,t)=>s+(weights.trendWeights[t.key]||0),0);
   areas[c]=Object.fromEntries(vendors.map(v=>[v,available&&valid&&sum>0?ts.reduce((s,t)=>s+weights.trendWeights[t.key]*scores[t.key][v],0)/sum:null]));
  }
  const totals=Object.fromEntries(vendors.map(v=>[v,active.length?active.reduce((s,c)=>s+weights.areaWeights[c]*areas[c][v]!,0)/areaWeightTotal:null]));
  return {areas,totals};
 }
 const {areas:areaScores,totals}=aggregate(trendScores);
 const {totals:productTotals}=aggregate(productScores);
 const {totals:customerTotals}=aggregate(customerScores);
 const areaRanks=Object.fromEntries(criteria.map(c=>[c,ranks(areaScores[c])]));
 const effectiveTrendWeights=Object.fromEntries(trends.map(t=>{const sum=trends.filter(x=>x.category===t.category).reduce((s,x)=>s+(weights.trendWeights[x.key]||0),0);return [t.key,active.includes(t.category)&&sum>0?weights.areaWeights[t.category]/areaWeightTotal*weights.trendWeights[t.key]/sum:0]}));
 const uniqueRecords=Object.fromEntries(vendors.map(v=>[v,new Set(trends.filter(t=>effectiveTrendWeights[t.key]>0).flatMap(t=>evidence[t.key][v].map(r=>evidenceTextKey(r.title||r.id)))).size]));
 return {trends,evidence,customerEvidence,trendCounts,trendScores,productScores,customerScores,trendRanks,productTrendRanks,areaScores,areaRanks,totals,productTotals,customerTotals,overallRanks:ranks(totals),productOverallRanks:ranks(productTotals),effectiveTrendWeights,active,areaWeightTotal,uniqueRecords,available};
}
