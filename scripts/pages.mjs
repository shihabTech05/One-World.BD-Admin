import {readFileSync,writeFileSync,mkdirSync,readdirSync} from 'node:fs'
import assert from 'node:assert/strict'
const html=readFileSync('dist/index.html','utf8')
assert(!html.includes('/src/') && html.includes('.js"') && html.includes('.css"'))
for(const [,path] of html.matchAll(/(?:href|src)="(\/[^"]+)"/g)){
  assert(path.startsWith('/One-World.BD-Admin/'))
  assert(readFileSync('dist/'+path.slice('/One-World.BD-Admin/'.length)).length)
}
for(const file of readdirSync('dist',{recursive:true})){
  assert(!/(^|\/)(\.env|node_modules|package-lock\.json|\.playwright-cli|.*hosted-acceptance.*\.json|.*evidence.*\.json)|\.(tsx?|map|zip|bundle|bak|log)$/i.test(file), file)
  if(file.endsWith('.js'))assert(!/sb_secret_|-----BEGIN PRIVATE KEY-----/.test(readFileSync('dist/'+file,'utf8')))
}
writeFileSync('dist/404.html',html)
for(const route of ['login','unauthorized','bangladesh','bangladesh/assisted-intake','serbia','serbia/employers','serbia/escalations','administration',...['staff','corrections','policies','audit','catalogue'].map(x=>'administration/'+x)]){
  mkdirSync('dist/'+route,{recursive:true})
  writeFileSync('dist/'+route+'/index.html',html)
}
writeFileSync(
  'dist/version.json',
  JSON.stringify({
    sha: process.env.GITHUB_SHA,
    build: process.env.GITHUB_RUN_ID,
    runId: process.env.GITHUB_RUN_ID,
    workflow: process.env.GITHUB_WORKFLOW || 'Admin Pages',
    builtAt: new Date().toISOString(),
  }),
)
