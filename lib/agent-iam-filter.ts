import seed from './agent-iam-seeds.json';
const ids=new Set(seed.evidenceIds);
export function inFunctionality(r:any,area:string){return r.area===area||(area==='IAM for AI agents'&&ids.has(r.id))}
