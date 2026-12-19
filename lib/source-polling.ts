export const pollingFrequencies=['daily','weekly','fortnightly','monthly','manual'] as const;
export type Polling={frequency:typeof pollingFrequencies[number];weekday:number};
export const defaultPolling:Polling={frequency:'weekly',weekday:1};
export const weekdays=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
export function validPolling(value:any):value is Polling{return !!value&&pollingFrequencies.includes(value.frequency)&&Number.isInteger(value.weekday)&&value.weekday>=0&&value.weekday<=6}
export function sourcePolling(source:any):Polling{return validPolling(source.polling)?source.polling:defaultPolling}
export function pollingLabel(source:any){const p=sourcePolling(source);return p.frequency==='manual'?'Manual only':p.frequency==='daily'?'Daily · 9 AM Eastern':p.frequency==='monthly'?'Monthly · 1st · 9 AM Eastern':(p.frequency==='weekly'?'Weekly':'Every 2 weeks')+' · '+weekdays[p.weekday]+' · 9 AM Eastern'}
const day=86400000;
function easternDate(now:Date){const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'}).formatToParts(now);const get=(type:string)=>Number(parts.find(p=>p.type===type)!.value);return {date:new Date(Date.UTC(get('year'),get('month')-1,get('day'))),hour:get('hour')}}
function easternInstant(date:Date,hour=0){const utc=Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate(),hour);const provisional=new Date(utc);const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',timeZoneName:'shortOffset'}).formatToParts(provisional);const offset=parts.find(p=>p.type==='timeZoneName')!.value;const m=offset.match(/GMT([+-])(\d+)(?::(\d+))?/);const minutes=m?(m[1]==='-'?-1:1)*(Number(m[2])*60+Number(m[3]||0)):0;return new Date(utc-minutes*60000).toISOString()}
export function pollingPlan(source:any,now=new Date()){
 const p=sourcePolling(source);if(source.enabled===false||p.frequency==='manual')return {due:false,reason:source.enabled===false?'Paused':'Manual only',label:pollingLabel(source),polling:p};
 const local=easternDate(now);let slot=new Date(local.date);if(local.hour<9)slot=new Date(+slot-day);
 if(p.frequency==='weekly'||p.frequency==='fortnightly'){
  slot=new Date(+slot-((slot.getUTCDay()-p.weekday+7)%7)*day);
  if(p.frequency==='fortnightly'){const anchor=Date.UTC(2026,10,16)+((p.weekday-1+7)%7)*day;if(Math.floor((+slot-anchor)/(7*day))%2!==0)slot=new Date(+slot-7*day);}
 }
 if(p.frequency==='monthly')slot=new Date(Date.UTC(slot.getUTCFullYear(),slot.getUTCMonth(),1));
 const end=new Date(slot),start=p.frequency==='monthly'?new Date(Date.UTC(slot.getUTCFullYear(),slot.getUTCMonth()-1,1)):new Date(+slot-(p.frequency==='daily'?1:p.frequency==='weekly'?7:14)*day);
 const scheduledFor=easternInstant(slot,9),checked=Date.parse(source.lastChecked||'');const due=!Number.isFinite(checked)||checked<Date.parse(scheduledFor);
 return {due,reason:due?'Due':'Already checked for this period',label:pollingLabel(source),polling:p,scheduledFor,coverageStart:easternInstant(start),coverageEnd:easternInstant(end),coverageLabel:start.toISOString().slice(0,10)+' through '+new Date(+end-day).toISOString().slice(0,10),timezone:'America/New_York'};
}
