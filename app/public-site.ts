const api='https://iam-ciam-signal-monitor-tngd.onrender.com'
export const publicSite=document.documentElement.dataset.public==='yes'
export const signIn=publicSite?api+'/login':'/login'
let recorded=false
export function loadState(){
 if(!publicSite)return fetch('/api/state')
 if(!recorded){
  recorded=true
  if(navigator.doNotTrack!=='1'&&!(navigator as any).globalPrivacyControl){
   try{
    const previous=JSON.parse(localStorage.getItem('visit')||'null')
    const token=previous?.expires>Date.now()?previous.token:crypto.randomUUID().replaceAll('-','')
    localStorage.setItem('visit',JSON.stringify({token,expires:Date.now()+1800000}))
    const ref=document.referrer?new URL(document.referrer).origin:''
    fetch(api+'/public/view',{method:'POST',credentials:'omit',body:new URLSearchParams({token,ref})}).catch(()=>{})
   }catch{}
  }
 }
 return fetch(api+'/public/state',{credentials:'omit',cache:'no-store'})
}
