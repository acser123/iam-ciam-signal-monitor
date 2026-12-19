import {getHistory} from '../../../lib/store';
export const dynamic='force-dynamic';
export async function GET(request:Request){return Response.json({history:await getHistory(new URL(request.url).searchParams.get('id')||'')},{headers:{'Cache-Control':'no-store'}})}
