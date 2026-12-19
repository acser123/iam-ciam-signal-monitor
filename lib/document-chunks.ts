// Retain heading/paragraph boundaries so a researcher can verify dates in rolling release notes.
export function documentChunks(html:string){
 const content=html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1]||html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1]||html;
 const text=content.replace(/<(script|style|svg|nav|footer)\b[^>]*>[\s\S]*?<\/\1>/gi,' ').replace(/<\/(?:h[1-6]|p|li|div|section|tr)>/gi,'\n').replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/&nbsp;/g,' ').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/[ \t]+/g,' ').replace(/\n\s*\n/g,'\n').trim();
 const chunks:string[]=[];for(let offset=0;offset<text.length;offset+=3700)chunks.push(text.slice(offset,offset+4000));return chunks;
}
