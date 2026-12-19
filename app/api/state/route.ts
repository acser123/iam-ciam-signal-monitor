import {getChatGPTUser} from '../../chatgpt-auth';
import {initialize,list,owner} from '../../../lib/store';
export const dynamic='force-dynamic';
export async function GET(){try{await initialize();const user=await getChatGPTUser();return Response.json({records:(await list()).filter(r=>r.kind!=='internal'),isOwner:await owner(user),user:user?.displayName||null},{headers:{'Cache-Control':'no-store'}})}catch(e){return Response.json({error:String(e)},{status:500})}}
