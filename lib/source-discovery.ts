// Candidate endpoints are probed, not assumed to exist. All remain subject to source scope.
export function fallbackEndpoints(sourceUrl:string){
 const u=new URL(sourceUrl),root=u.origin;
 const paths=u.hostname==='www.ibm.com'?['/support/pages/node/7299378']:
  u.hostname==='www.netiq.com'?['/documentation/identity-manager-4.10/']:
  u.hostname==='auth0.com'?['/changelog/rss.xml','/changelog/feed.xml','/blog/rss.xml','/sitemap.xml']:
  u.hostname==='fusionauth.io'?['/docs/releases.xml','/blog/feed.xml','/sitemap.xml']:
  /(^|\.)ory\.com$/.test(u.hostname)?['/blog','/sitemap.xml']:
  ['/feed.xml','/rss.xml','/sitemap.xml'];
 return [...new Set(paths.map(p=>new URL(p,root).href))].filter(x=>x!==sourceUrl);
}
export function sitemapDiscovery(body:string,sourceUrl:string){
 const source=new URL(sourceUrl),indexes:string[]=[],articles:{url:string;modified:string}[]=[];
 const isIndex=/<sitemapindex\b/i.test(body);
 if(!isIndex&&!/<urlset\b/i.test(body))return null;
 for(const m of body.matchAll(/<(?:sitemap|url)\b[^>]*>([\s\S]*?)<\/(?:sitemap|url)>/gi)){
  const loc=m[1].match(/<loc\b[^>]*>([\s\S]*?)<\/loc>/i)?.[1]?.trim().replace(/&amp;/g,'&');
  if(!loc)continue;
  try{const u=new URL(loc);if(u.protocol!=='https:'||u.hostname!==source.hostname)continue;
   if(isIndex)indexes.push(u.href);
   else if(/\/(blog|news|newsroom|press-releases|releases?|announcements?|changelog|articles|docs)\//i.test(u.pathname))articles.push({url:u.href,modified:m[1].match(/<lastmod[^>]*>([^<]*)/i)?.[1]||''});
  }catch{}
 }
 // lastmod orders discovery only. It is never used as an announcement publication date.
 return {indexes:indexes.slice(0,20),articles:articles.sort((a,b)=>b.modified.localeCompare(a.modified)).slice(0,150).map(x=>x.url),limited:indexes.length>20||articles.length>150};
}
