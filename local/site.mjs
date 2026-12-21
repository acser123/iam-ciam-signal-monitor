import {mkdirSync,cpSync,writeFileSync} from 'node:fs'
const root='dist/public-site'
mkdirSync(root+'/login',{recursive:true})
for(const file of ['app.js','app.css','fonts'])cpSync('dist/'+file,root+'/'+file,{recursive:true})
writeFileSync(root+'/index.html',`<!doctype html><html lang="en" data-hosted="yes" data-schedule="on" data-public="yes">
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; connect-src https://iam-ciam-signal-monitor-tngd.onrender.com; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'">
<title>Identity Signal · IAM &amp; CIAM Monitor</title><link rel="stylesheet" href="/app.css">
<div id="root"></div><script src="/app.js"></script></html>`)
writeFileSync(root+'/login/index.html','<meta http-equiv="refresh" content="0;url=https://iam-ciam-signal-monitor-tngd.onrender.com/login"><a href="https://iam-ciam-signal-monitor-tngd.onrender.com/login">Admin sign in</a>')
