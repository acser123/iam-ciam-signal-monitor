import {validRedirectHost} from './redirects'
export const collectionNumberFields=[
 ['pageSizeMB','Maximum page size (MB)',0.05,5,0.05],
 ['totalSizeMB','Total downloaded data (MB)',0.05,25,0.5],
 ['budgetSeconds','Collection time budget (seconds)',5,90,1],
 ['requestSeconds','Individual request timeout (seconds)',1,30,1],
 ['maxPages','Maximum pages (including source page)',1,25,1],
 ['maxRequests','Maximum HTTP requests (including retries and redirects)',1,100,1],
 ['maxDepth','Maximum link depth',0,3,1],
 ['maxSignals','Maximum new signals per attempt',1,50,1],
 ['lookbackDays','Collect now lookback (days)',1,365,1],
 ['retries','Retries per failed page',0,2,1],
 ['maxRedirects','Maximum redirects',0,5,1],
 ['summaryCharacters','Maximum summary length (characters)',100,3000,100],
] as const;
export const collectionBooleanFields=[['followArticleLinks','Follow article links'],['followPagination','Follow discoverable pagination links'],['parseFeeds','Read RSS and Atom entries'],['parseStructuredData','Read structured article data (JSON-LD)'],['parseMetaTags','Read article metadata tags'],['includeUndated','Save undated entries as unverified leads']] as const;
export const defaultCollection={pageSizeMB:5,totalSizeMB:15,budgetSeconds:45,requestSeconds:9,maxPages:9,maxRequests:40,maxDepth:1,maxSignals:20,lookbackDays:7,retries:0,maxRedirects:3,summaryCharacters:3000,followArticleLinks:true,followPagination:false,parseFeeds:true,parseStructuredData:true,parseMetaTags:true,includeUndated:false,includePath:'',excludePath:''};
export type CollectionSettings=typeof defaultCollection & {redirectHost?:string};
export function validCollectionSettings(value:any):value is CollectionSettings{
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 if(!collectionNumberFields.every(([key,,min,max,step])=>typeof value[key]==='number'&&Number.isFinite(value[key])&&value[key]>=min&&value[key]<=max&&(step!==1||Number.isInteger(value[key]))))return false;
 if(value.redirectHost!==undefined&&value.redirectHost!==''&&!validRedirectHost(value.redirectHost))return false
 return collectionBooleanFields.every(([key])=>typeof value[key]==='boolean')&&['includePath','excludePath'].every(key=>typeof value[key]==='string'&&value[key].length<=500)&&value.requestSeconds<=value.budgetSeconds&&value.totalSizeMB>=value.pageSizeMB&&(value.parseFeeds||value.parseStructuredData||value.parseMetaTags);
}
export function collectionSettings(source:any):CollectionSettings{const value={...defaultCollection,...source.collection};return validCollectionSettings(value)?value:{...defaultCollection}}
