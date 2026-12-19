import type {Job} from './chunked-collection';
// Only retrieval cursors determine collection work. Review backlogs never gate retrieval.
export function collectionPriority(jobs:Job[],scheduledFor?:string){
 const current=jobs.find(j=>j.scheduledFor===scheduledFor);
 if(!current)return {create:true,job:undefined};
 if(current.queue.length)return {create:false,job:current};
 return {create:false,job:jobs.filter(j=>j.queue.length&&j.state!=='deferred').sort((a,b)=>b.scheduledFor.localeCompare(a.scheduledFor))[0]};
}
