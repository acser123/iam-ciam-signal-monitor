import {build} from 'esbuild'
import {resolve} from 'node:path'

await build({entryPoints:['local/client.tsx'],bundle:true,loader:{'.woff2':'file'},assetNames:'fonts/[name]',jsx:'automatic',outfile:'dist/app.js',minify:true,define:{'process.env.NODE_ENV':'"production"'}})
await build({
 entryPoints:['local/server.ts'],platform:'node',target:'node22',bundle:true,
 outfile:'dist/server.cjs',packages:'external',
 plugins:[{name:'local-bindings',setup(builder){
  builder.onResolve({filter:/^cloudflare:workers$/},()=>({path:resolve('local/database.ts')}))
  builder.onResolve({filter:/^(\.\.\/\.\.\/chatgpt-auth|\.\/owner)$/},()=>({path:resolve('local/identity.ts')}))
 }}]
})
