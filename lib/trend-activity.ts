export function relevantSignals(records:any[],ids:string[]){
 const linked=new Set(ids),seen=new Set<string>();
 return records.filter(r=>{if(r.flag!=='Signal'||!linked.has(r.id)||seen.has(r.id))return false;seen.add(r.id);return true});
}
export function activityOrder(groups:any[],records:any[],category:string){
 const trends=groups.filter(([c])=>category==='All categories'||c===category).flatMap(([c,items])=>items.map((item:any[],index:number)=>({category:c,item,index,count:relevantSignals(records,item[2]).length})));
 trends.sort((a,b)=>b.count-a.count);
 return trends.map((t,i)=>({...t,rank:1+trends.filter(x=>x.count>t.count).length,position:i}));
}
