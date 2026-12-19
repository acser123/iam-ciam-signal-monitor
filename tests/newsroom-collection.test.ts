import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseDocument,collectSource} from '../lib/manual-collection';
const base='https://www.okta.com/newsroom/';
const path='/newsroom/press-releases/okta-introduces-auth-for-personal-agents-to-secure-agentic-commerce-transactions/';
const title='Okta introduces Auth for Personal Agents to secure agentic commerce transactions';
const article=`<main><h1>${title}</h1><p>About the Author</p><p>23 November 2026 Time to read</p><p>Scoped consent for agents.</p></main>`;
test('short newsroom links discovered and prioritized ahead of navigation',()=>{
 const p=parseDocument(`<a href="/blog/product-innovations/releases/">Explore all product releases</a><h3>${title}</h3><a href="${path}">Read more</a>`,base);
 assert.equal(p.links[0],new URL(path,base).href);
});
test('visible article date works without structured metadata; archive is not an article',()=>{
 const p=parseDocument(article,new URL(path,base).href);assert.equal(p.entries[0].date,'2026-11-23');assert.equal(p.entries[0].title,title);
 assert.equal(parseDocument(article,base).entries.length,0);
});
test('manual collection retrieves Nov 23 announcement within nine-page budget',async()=>{
 const seen:string[]=[];const fetcher=async(u:any)=>{seen.push(String(u));return new Response(String(u)===base?`<a href="${path}">Read more</a>`:article)};
 const result=await collectSource({id:'okta',url:base,vendorId:'vendor-Okta/Auth0'},[],fetcher as any,new Date('2026-11-26T21:00:00Z'));
 assert.equal(result.signals.length,1);assert.equal(result.signals[0].date,'2026-11-23');assert.equal(result.duplicates,0);assert.equal(seen.length,2);
});
test('Ory company-news collector checks current blog and prioritizes article headings',async()=>{
 const index='https://www.ory.com/blog/category/company-news';const blog='https://www.ory.com/blog';const release=blog+'/numberline-security-and-ory';const seen:string[]=[];
 const fetcher=async(u:any)=>{u=String(u);seen.push(u);return new Response(u===index?'<h1>Company News</h1><a href="/blog/old-company-post">An old company announcement</a>':u===blog?'<nav>'+Array.from({length:12},(_,i)=>`<a href="/blog/navigation-${i}">Navigation reference ${i}</a>`).join('')+'</nav><h3><a href="/blog/numberline-security-and-ory">Numberline Security and Ory Bring Zero Trust</a></h3>':u===release?'<main><h1>Numberline Security and Ory Bring Zero Trust</h1><p>November 24, 2026</p></main>':'<main><h1>Old post</h1><p>June 09, 2026</p></main>')};
 const result=await collectSource({id:'ory',url:index,vendorId:'vendor-Ory'},[],fetcher as any,new Date('2026-11-26T21:00:00Z'));
 assert.ok(seen.indexOf(release)<9);assert.ok(result.signals.some((e:any)=>e.url===release&&e.date==='2026-11-24'));
});
