import {env} from 'cloudflare:workers';
export function isOwner(req:Request){return req.headers.get('oai-authenticated-user-email')==='acser@yahoo.com'}
export function isCollector(req:Request){const token=(env as any).COLLECTION_WRITE_TOKEN;return !!token&&req.headers.get('X-Collection-Authorization')===token}
export function sameOrigin(req:Request){return req.headers.get('origin')===new URL(req.url).origin}
export function validUrl(url:unknown){try{const u=new URL(String(url));return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password}catch{return false}}
