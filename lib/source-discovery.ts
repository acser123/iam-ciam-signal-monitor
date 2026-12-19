// Alternate discovery pages, never substitutes for individual article content.
const publishers:Record<string,string[]> = {

 'fusionauth.io':['/docs/releases.xml','/blog/feed.xml','/sitemap.xml'],
 'www.ory.com':['/blog','/blog/category/company-news'],
 'changelog.ory.com':['/feed.rss'],
 'www.okta.com':['/rss.xml'],
 'sec.okta.com':['/rss.xml'],
 'cpl.thalesgroup.com':['/blog/feed','/rss.xml'],
 'developer.pingidentity.com':['/blog/rss.xml'],
 'press.pingidentity.com':['/news-releases?pagetemplate=rss'],
 'www.pingidentity.com':['/sitemap.xml'],
 'www.keycloak.org':['/rss.xml'],
 'aws.amazon.com':['/about-aws/whats-new/recent/feed/'],
 'docs.aws.amazon.com':['/cognito/latest/developerguide/cognito-document-history.html','/cognito/latest/developerguide/cognito-whats-new.html'],
 'devblogs.microsoft.com':['/identity/feed/'],
 'learn.microsoft.com':['/en-us/entra/fundamentals/whats-new','/en-us/entra/fundamentals/whats-new-archive','/en-us/entra/external-id/whats-new-docs'],
 'docs.trustedauth.com':['/blog/rss.xml','/blog/atom.xml'],
 'docs.secureauth.com':['/iam/blog/rss.xml','/iam/blog/atom.xml'],
 'secureauth.com':['/sitemap.xml'],
 'statuspage.ibmcloudsecurity.com':['/history.rss','/history.atom'],
 'www.entrust.com':['/company/newsroom','/blog'],
 'www.descope.com':['/blog/company-updates','/newsroom','/blog'],
 'docs.strivacity.com':['/changelog.rss'],
 'www.strivacity.com':['/sitemap.xml'],
 'product.transmitsecurity.com':['/?page=1','/sitemap.xml'],
 'transmitsecurity.com':['/blog'],
 'www.1kosmos.com':['/resources/blog','/resources/press-center'],
 'www.microfocus.com':['/documentation/access-manager/','/documentation/access-manager/5.1/'],
 'wso2.com':['https://choreolabs.com/identity-and-access-management/changelog/'],
 'is.docs.wso2.com':['https://is.docs.choreolabs.com/en/latest/get-started/about-this-release/','https://is.docs.choreolabs.com/en/latest/'],
};

export function fallbackEndpoints(sourceUrl:string){
 const u=new URL(sourceUrl);
 // IBM publishes Verify SaaS monthly bulletins separately from its docs index.
 if(u.hostname==='www.ibm.com'&&u.pathname==='/docs/en/security-verify'&&u.searchParams.get('topic')==='verify-whats-new'){
  return ['7299378','7297500'].map(id=>u.origin+'/support/pages/node/'+id);
 }
 const repo=u.pathname.match(/^\/([^/]+\/[^/]+)\/releases\/?$/);
 const paths=u.hostname==='github.com'?(repo?['/'+repo[1]+'/releases.atom','/'+repo[1]+'/tags.atom']:[]):
  u.hostname==='www.netiq.com'?[u.pathname==='/documentation/identity-manager-4.10/'?'/documentation/identity-manager-49/':'/documentation/identity-manager-4.10/']:
  u.hostname==='auth0.com'?[u.pathname.startsWith('/blog')?'/blog/rss.xml':'/changelog/rss.xml']:
  u.hostname==='www.loginradius.com'?(u.pathname.startsWith('/press')?['/press/rss.xml']:['/docs/changelog/rss.xml','/docs/changelog/atom.xml']):
  Object.hasOwn(publishers,u.hostname)?publishers[u.hostname]:['/feed.xml','/rss.xml','/sitemap.xml'];
 return paths.map(p=>new URL(p,u.origin).href).filter(x=>x!==u.href);
}

export function preferredUrl(url:string){
 const u=new URL(url);
 if(u.hostname==='www.loginradius.com'&&u.pathname==='/docs/changelog/rss.xml/')u.pathname='/docs/changelog/rss.xml';
 if(u.hostname==='auth0.com'&&u.pathname==='/changelog/feed.xml')u.pathname='/changelog/rss.xml';
 return u.href;
}

// Only try a spelling of the same resource. Keep the query and origin intact.
export function alternate404(url:string){
 const u=new URL(url);
 if(u.pathname==='/'||/\/\/$/.test(u.pathname))return;
 if(u.pathname.endsWith('/'))u.pathname=u.pathname.slice(0,-1);
 else if(!/\.[^/]+$/.test(u.pathname))u.pathname+='/';
 else return;
 return u.href;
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
