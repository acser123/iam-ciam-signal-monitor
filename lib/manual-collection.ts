import {trustedDestination} from './redirects'
import {outcome} from './manual-health';
import {alternate404,preferredUrl,fallbackEndpoints} from './source-discovery';
import {collectionSettings,defaultCollection,type CollectionSettings} from './collection-settings';
export type Entry={title:string;url:string;date:string;summary:string;publishedAt?:string};
const decode=(s:string)=>s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#0*39;|&apos;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&#x([0-9a-f]+);/gi,(_,n)=>String.fromCodePoint(parseInt(n,16))).replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n))).replace(/\s+/g,' ').trim();
export function publicHttps(value:string){try{const u=new URL(value),host=u.hostname.toLowerCase();return u.protocol==='https:'&&!u.username&&!u.password&&!host.includes(':')&&!/^\d+(\.\d+)*$/.test(host)&&host.includes('.')&&!/(^|\.)(localhost|local|internal|test|invalid)$/.test(host)&&!host.endsWith('.local')&&!host.endsWith('.internal')}catch{return false}}
export const canonical=(value:string)=>{try{const u=new URL(value);u.hash='';for(const key of [...u.searchParams.keys()])if(/^utm_|^fbclid$|^gclid$/.test(key))u.searchParams.delete(key);return u.href}catch{return value}};
const dateText=(value:string)=>{if(!value)return '';const d=new Date(value);return Number.isFinite(+d)?d.toISOString().slice(0,10):''};
const meta=(html:string,names:string[])=>{for(const tag of html.match(/<meta\b[^>]*>/gi)||[]){const props=Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*["']([^"']*)["']/g)].map(m=>[m[1].toLowerCase(),m[2]]));if(names.includes(props.property||props.name||props.itemprop))return decode(props.content||'')}return ''};
export function parseDocument(body:string,url:string,settings:CollectionSettings=defaultCollection){
 // HTML permits unquoted attributes; publishers commonly minify feeds and JSON-LD tags this way.
 body=body.replace(/<(?:a|link|meta|script|time|article)\b[^>]*>/gi,tag=>tag.replace(/(\s[\w:-]+)\s*=\s*([^\s"'=<>`]+)/g,'$1="$2"'));

 const entries:Entry[]=[];const links:string[]=[];const add=(title:string,link:string,date:string,summary:string)=>{try{const u=new URL(link||url,url);if(title&&publicHttps(u.href))entries.push({title:decode(title).slice(0,500),url:canonical(u.href),date:dateText(date),publishedAt:date,summary:decode(summary).slice(0,settings.summaryCharacters)})}catch{}};
 // Auth0 publishes release cards with visible dates rather than Article JSON-LD.
 // Parse each complete card independently; never infer dates from sitemap modifications.
 if(new URL(url).hostname==='auth0.com'&&new URL(url).pathname.replace(/\/$/,'')==='/changelog'&&settings.parseStructuredData){
  for(const card of body.matchAll(/<article\b[^>]*class=["'][^"']*oktave-changelog-entry[^"']*["'][^>]*>([\s\S]*?)<\/article>/gi)){
   const content=card[1],heading=content.match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/i);
   const published=decode(content.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i)?.[1]||'');
   if(heading&&/^(January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2}, 20\d{2}$/.test(published)){
    const text=content.slice(heading.index!+heading[0].length).replace(/<(script|style|svg)\b[^>]*>[\s\S]*?<\/\1>/gi,' ');
    add(heading[1],url,published,text);
   }
  }
 }
 const blocks=[...body.matchAll(/<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi)];
 for(const block of settings.parseFeeds?blocks:[]){const text=block[2],field=(tag:string)=>text.match(new RegExp('<'+tag+'(?:\\s[^>]*)?>([\\s\\S]*?)<\\/'+tag+'>','i'))?.[1]||'';const link=field('link')||text.match(/<link\b[^>]*href=["']([^"']+)/i)?.[1]||'';add(field('title'),decode(link),field('pubDate')||field('published')||field('updated')||field('dc:date'),field('description')||field('summary')||field('content'));}
 function walk(x:any){if(!x||typeof x!=='object')return;if(Array.isArray(x)){x.forEach(walk);return}const type=[x['@type']].flat();if(type.some((t:any)=>['Article','BlogPosting','NewsArticle','TechArticle','SocialMediaPosting'].includes(t)))add(x.headline||x.name,x.url||(typeof x.mainEntityOfPage==='string'?x.mainEntityOfPage:x.mainEntityOfPage?.['@id'])||url,x.datePublished||'',x.description||x.abstract||'');if(x['@graph'])walk(x['@graph']);if(x.itemListElement)for(const item of x.itemListElement){if(typeof item.url==='string')links.push(item.url);if(item.item?.url)links.push(item.item.url);walk(item.item)}}
 for(const script of settings.parseStructuredData?body.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi):[])try{walk(JSON.parse(script[1]))}catch{}
 const ibmBulletin=/^https:\/\/www\.ibm\.com\/support\/pages\//.test(url);
 const published=meta(body,['article:published_time','datePublished','date','pubdate'])||
  (ibmBulletin?meta(body,['dcterms.date']):'');
 if(settings.parseMetaTags&&published){const title=meta(body,['og:title'])||decode(body.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]||'');add(title,url,published,meta(body,['description','og:description']));}
 // Fall back to the article's own heading and visible publication date, never archive cards.
 const articlePath=/\/(?:newsroom\/(?:press-releases|articles)|blog|news|releases?|announcements?|articles)\/[^/]+\/?$/.test(new URL(url).pathname);
 if(settings.parseMetaTags&&articlePath&&!entries.length){
  const content=body.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1]||body;
  const heading=content.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  if(heading){const tail=content.slice(heading.index!+heading[0].length);
   const time=tail.match(/<time\b[^>]*datetime=["']([^"']+)["']/i)?.[1];
   const visible=decode(tail.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'')).slice(0,6000);
   const date=published||time||visible.match(/\b\d{1,2}\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+20\d{2}\b/i)?.[0]||visible.match(/\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},?\s+20\d{2}\b/i)?.[0];
   if(date)add(heading[1],url,date,meta(body,['description','og:description'])||visible);
  }
 }
 const discoveryBody=body;
 // Exclude site navigation from article discovery; keep content and archive cards.
 body=body.replace(/<(nav|header|footer)\b[^>]*>[\s\S]*?<\/\1>/gi,' ');
 const headingLinks=new Set<string>();
 for(const heading of body.matchAll(/<h[2-4]\b[^>]*>([\s\S]*?)<\/h[2-4]>/gi))for(const a of heading[1].matchAll(/<a\b[^>]*href=["']([^"'#]+)["']/gi))try{headingLinks.add(canonical(new URL(a[1],url).href))}catch{}
 const origin=new URL(url);for(const a of body.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)){try{const u=new URL(a[1],url),title=decode(a[2]);if(u.hostname===origin.hostname&&u.pathname!==origin.pathname&&/\/(blog|news|newsroom|press-releases|releases?|announcements?|changelog|articles)\//i.test(u.pathname)&&u.pathname.split('/').filter(Boolean).length>=2&&(title.length>15||(/^(read more|learn more|details)$/i.test(title)&&/\/(?:newsroom\/(?:press-releases|articles)|blog|news|releases?|announcements?|articles)\/[^/]+\/?$/.test(u.pathname)))&&!/\/(tags?|authors?|categories?|topics?|page)\//i.test(u.pathname))links.push(u.href)}catch{}}
 // Product documentation indexes link release notes without blog-style paths.
 if(/\/documentation\//.test(origin.pathname))for(const a of body.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi))try{
  const u=new URL(a[1],url);if(u.hostname===origin.hostname&&u.pathname.startsWith(origin.pathname.replace(/\/[^/]*\.html?$/,''))&&/release[-_]?notes?|readme/i.test(u.pathname)&&/\.html?$/i.test(u.pathname))links.push(u.href);
 }catch{}
 const feeds:string[]=[];for(const a of discoveryBody.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>/gi))try{const u=new URL(a[1],url);if(/\/(?:rss|atom|feed)(?:\.xml)?\/?$/i.test(u.pathname))feeds.push(u.href)}catch{}for(const tag of discoveryBody.match(/<link\b[^>]*>/gi)||[]){const href=tag.match(/href=["']([^"']+)/i)?.[1];if(href&&/application\/(rss|atom)\+xml/i.test(tag))try{feeds.push(new URL(href,url).href)}catch{}}
 const pagination:string[]=[];for(const tag of body.match(/<(?:a|link)\b[^>]*>/gi)||[]){const href=tag.match(/href=["']([^"']+)/i)?.[1];const rel=tag.match(/rel=["']([^"']+)/i)?.[1];if(href&&rel?.split(/\s+/).includes('next'))try{pagination.push(new URL(href,url).href)}catch{}}
 for(const a of body.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)){if(/^(next(?: page)?|older(?: posts| entries)?|load more|[›»→])$/i.test(decode(a[2])))try{pagination.push(new URL(a[1],url).href)}catch{}}
 return {entries,feeds:feeds.filter(publicHttps),pagination:[...new Set(pagination.filter(publicHttps).map(canonical))],links:[...new Set(links.filter(publicHttps).map(canonical))].sort((a,b)=>Number(!headingLinks.has(a))-Number(!headingLinks.has(b))||Number(!/\/newsroom\/(press-releases|articles)\//.test(a))-Number(!/\/newsroom\/(press-releases|articles)\//.test(b))),feed:blocks.length>0||(entries.length>0&&origin.hostname==='auth0.com'&&origin.pathname.replace(/\/$/,'')==='/changelog')};
}
type PageTask={url:string,depth:number}
export type Cursor={key:string,queue:PageTask[],visited:string[],pass:number,windowStart:string,windowEnd:string,issues:number}
export async function collectSource(source:any,existing:any[],fetcher:typeof fetch=fetch,now=new Date(),saved?:Cursor){
 const settings=collectionSettings(source),startedAt=now.toISOString(),cutoff=new Date(+now-settings.lookbackDays*86400000).toISOString().slice(0,10),end=now.toISOString().slice(0,10);
 const result:any={startedAt,finishedAt:'',status:'Partial',sourceId:source.id,sourceUrl:source.url,windowStart:cutoff,windowEnd:end,settings,pagesRead:0,requestsMade:0,bytesRead:0,entriesFound:0,added:0,duplicates:0,outsideWindow:0,undated:0,limited:0,errors:[] as string[],signals:[] as any[],notes:''};
 const key=JSON.stringify([source.url,source.vendorId,settings])
 const resume=saved?.key===key?saved:undefined
 result.pass=(resume?.pass||0)+1
 if(resume){result.windowStart=resume.windowStart;result.windowEnd=resume.windowEnd}
 const candidates:Entry[]=[];const visited=new Set<string>(resume?.visited);const deadline=Date.now()+settings.budgetSeconds*1000,byteLimit=Math.floor(settings.pageSizeMB*1000000),totalLimit=Math.floor(settings.totalSizeMB*1000000);
 const remaining=()=>deadline-Date.now();
 async function readOnce(url:string){
  if(!publicHttps(url))throw Error('Only public HTTPS source URLs are supported');let current=url, triedAlternate=false;
  const chain=new Set([new URL(current).href])
  for(let redirects=0;redirects<=settings.maxRedirects;redirects++){
   const preferred=preferredUrl(current);
   if(preferred!==current&&allowed(preferred)){current=preferred;chain.add(current);}
   if(remaining()<=0)throw Error('Collection time budget reached');if(result.requestsMade>=settings.maxRequests)throw Error('HTTP request count limit reached');
   if(result.bytesRead>=totalLimit)throw Error('Total data budget reached');
   result.requestsMade++;const response=await fetcher(current,{redirect:'manual',signal:AbortSignal.timeout(Math.max(1,Math.floor(Math.min(settings.requestSeconds*1000,remaining())))),headers:{Accept:'text/html,application/rss+xml,application/atom+xml,application/xml'}});
   if(response.status>=300&&response.status<400){
    const location=response.headers.get('location')
    await response.body?.cancel()
    if(!location)throw Error('Redirect has no destination')
    if(redirects===settings.maxRedirects)throw Error('Redirect limit reached')
    let next:URL
    try{next=new URL(location,current)}catch{throw Error('Redirect has an invalid destination')}
    next.hash=''
    if(!publicHttps(next.href)||next.port!==new URL(source.url).port)
     throw Error('Redirect blocked. A public HTTPS destination without credentials or port changes is required.')
    if(!trustedDestination(source.url,next,settings.redirectHost))
     throw Error('Redirect blocked from '+new URL(current).hostname+' to '+next.hostname+'. Verify the publisher before adding its hostname in source settings.')
    if(chain.has(next.href))throw Error('Redirect loop at '+next.hostname)
    chain.add(next.href)
    current=next.href
    continue
   }
   if(response.status===404&&!triedAlternate&&result.requestsMade<settings.maxRequests&&remaining()>0){
     const alternate=alternate404(current);
     if(alternate&&allowed(alternate)&&!chain.has(alternate)){
      await response.body?.cancel();chain.add(alternate);
      triedAlternate=true;current=alternate;
      redirects--; // A separate request, but not a redirect.
      continue;
     }
    }
    if(!response.ok){await response.body?.cancel();throw Error('HTTP '+response.status+' '+response.statusText)}
   // Count decoded bytes. Content-Length may be missing or describe compressed data.
   const available=totalLimit-result.bytesRead
   const capacity=Math.min(byteLimit,available)
   const reader=response.body?.getReader()
   if(!reader)throw Error('Empty response')
   const decoder=new TextDecoder()
   let bytes=0,body='',truncated=false
   try{
    while(true){
     if(remaining()<=0)throw Error('Collection time budget reached')
     const {done,value}=await reader.read()
     if(done)break
     const take=Math.min(value.byteLength,capacity-bytes)
     body+=decoder.decode(value.subarray(0,take),{stream:true})
     bytes+=take
     result.bytesRead+=take
     // Look for actual overflow so an exact fit remains a complete page.
     if(take<value.byteLength){truncated=true;break}
    }
   }finally{await reader.cancel().catch(()=>{})}
   if(!truncated)body+=decoder.decode()
   if(truncated&&capacity<byteLimit)throw Error('Total data budget reached')
   if(!bytes)throw Error('Empty response')
   // A cut-off HTML article is useful for discovery only. The feed parser
   // accepts only closed item/entry elements. Never infer metadata from a prefix.
   const page=parseDocument(body,current,truncated?{...settings,parseStructuredData:false,parseMetaTags:false}:settings)
   if(truncated){
    if(!/^\s*(?:<\?xml[^>]*>\s*)?<(?:rss|feed|rdf:RDF)\b/i.test(body))page.entries=[]
    result.truncatedPages=(result.truncatedPages||0)+1
    result.limited++
   }
   result.pagesRead++
   return {...page,truncated,finalUrl:current}
  }throw Error('Redirect limit reached');
 }
 async function read(url:string){let failure:unknown;for(let attempt=0;attempt<=settings.retries;attempt++){try{return await readOnce(url)}catch(e){failure=e;if(remaining()<=0||result.bytesRead>=totalLimit||result.requestsMade>=settings.maxRequests||/HTTP 4|size limit|Redirect|unsupported/.test(String(e)))break}}throw failure}
 const allowed=(url:string)=>{try{const u=new URL(url);return publicHttps(url)&&trustedDestination(source.url,u,settings.redirectHost)&&(!settings.includePath||u.pathname.includes(settings.includePath))&&(!settings.excludePath||!u.pathname.includes(settings.excludePath))}catch{return false}};
 try{
  // Ory's legacy company-news category omits newer Press Release posts.
  // Traverse the publisher's main blog as an additional discovery index.
  const queue=[...(new URL(source.url).hostname==='fusionauth.io'&&new URL(source.url).pathname==='/docs/release-notes'?[{url:'https://fusionauth.io/docs/releases.xml',depth:0}]:[]),{url:source.url,depth:0}];
  if(new URL(source.url).hostname==='www.ory.com'&&new URL(source.url).pathname.replace(/\/$/,'')==='/blog/category/company-news')queue.push({url:'https://www.ory.com/blog',depth:0});
  if(resume)queue.splice(0,queue.length,...resume.queue)
  const pending=new Set(queue.map(x=>canonical(x.url)))
  function enqueue(url:string,depth:number,first=false){
   const id=canonical(url)
   if(!allowed(url)||visited.has(id)||pending.has(id))return
   if(pending.size+visited.size>=500||url.length>2048){result.omitted=(result.omitted||0)+1;return}
   pending.add(id)
   if(first)queue.unshift({url,depth});else queue.push({url,depth})
  }
  let attempted=0;
  while(queue.length&&attempted<settings.maxPages){
   if(remaining()<=0||result.bytesRead>=totalLimit||result.requestsMade>=settings.maxRequests){break}
   const item=queue.shift()!;pending.delete(canonical(item.url));if(visited.has(canonical(item.url)))continue;visited.add(canonical(item.url));attempted++;
   const before=result.bytesRead,requests=result.requestsMade
   try{
    const page=await read(item.url)
    visited.add(canonical(page.finalUrl))
    candidates.push(...page.entries)
    if(settings.parseFeeds)for(const feed of page.feeds)enqueue(feed,item.depth,true)
    if(page.truncated&&item.depth===0&&settings.parseFeeds&&!page.feeds.some(allowed)&&!page.entries.length){
     for(const url of fallbackEndpoints(source.url).filter(allowed))enqueue(url,0)
    }
    if(item.depth<settings.maxDepth){
     const known=new Set(page.entries.map(e=>canonical(e.url)))
     const found=[...(settings.followPagination?page.pagination:[]),...(settings.followArticleLinks?page.links:[])]
     for(const url of found)if(!known.has(canonical(url)))enqueue(url,item.depth+1)
    }
   }catch(e){
    const reason=String(e instanceof Error?e.message:e)
    // Retry an interrupted page once it can use a full pass. A page that
    // fails with a fresh budget is recorded and cannot stall the queue.
    if(attempted>1&&((before>0&&/total data|total size/i.test(reason))||(requests>0&&/request count limit/i.test(reason))||remaining()<=0)){
     visited.delete(canonical(item.url));queue.unshift(item);break
    }
    result.errors.push(item.url.slice(0,500)+': '+reason.slice(0,500))
    if(item.url===source.url||(!resume&&attempted===1))for(const url of fallbackEndpoints(source.url))enqueue(url,0)
   }
  }
  if(result.omitted)result.errors.push(result.omitted+' links exceeded the crawl size or URL length limit')
  for(let i=queue.length-1;i>=0;i--)if(visited.has(canonical(queue[i].url)))queue.splice(i,1)
  result.remaining=queue.length
  result.previousIssues=resume?.issues||0
  if(queue.length){
   result.checkpoint={key,queue,visited:[...visited],pass:result.pass,windowStart:result.windowStart,windowEnd:result.windowEnd,issues:result.previousIssues}
   result.pauseReason=remaining()<=0?'time':result.requestsMade>=settings.maxRequests?'requests':attempted>=settings.maxPages?'pages':'data'
  }
  const seen=new Set<string>();for(const entry of candidates){const key=entry.url+'|'+entry.title.toLowerCase();if(seen.has(key))continue;seen.add(key);result.entriesFound++;if(!entry.date){result.undated++;if(!settings.includeUndated)continue}else if(entry.date<result.windowStart||entry.date>result.windowEnd){result.outsideWindow++;continue}if(existing.some(r=>r.vendorId===source.vendorId&&(canonical(r.url||r.source||'')===entry.url&&String(r.title).toLowerCase()===entry.title.toLowerCase()||String(r.title).toLowerCase()===entry.title.toLowerCase()&&r.date===entry.date))){result.duplicates++;continue}if(result.signals.length>=settings.maxSignals){result.limited++;continue}result.signals.push(entry)}
  result.notes='Fetched '+result.pagesRead+' page(s), '+result.bytesRead+' bytes, using the saved per-source limits. Findings are unverified leads. '+(settings.includeUndated?'Undated leads have unknown coverage-window membership. ':'')+'Only discoverable links and enabled RSS/Atom, JSON-LD and metadata extraction methods were checked. JavaScript-only content, unstructured releases and undiscovered archive pages are not exhaustively covered.';
  if(result.truncatedPages)result.notes+=' '+result.truncatedPages+' oversized page(s) read up to '+settings.pageSizeMB+' MB each. Only discovered links and complete feed entries were used. Coverage is partial.'
  if(!result.entriesFound)result.notes+=' No extractable entries were found; this does not establish that there were no changes.';
 }catch(e){result.status='Failed';result.errors.push(String(e instanceof Error?e.message:e).slice(0,1000));result.notes='The source could not be collected. No complete-coverage claim is made.'}
 if(result.checkpoint){
  result.checkpoint.issues+=result.errors.length+result.limited
  result.notes+=' '+result.remaining+' links queued for the next pass.'
 }
 result.status=outcome(result);result.finishedAt=new Date().toISOString();return result;
}
