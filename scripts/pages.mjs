import {readFileSync,writeFileSync,mkdirSync,readdirSync} from 'node:fs'
import assert from 'node:assert/strict'
const html=readFileSync('dist/index.html','utf8')
assert(!html.includes('/src/') && html.includes('.js"') && html.includes('.css"'))
for(const [,path] of html.matchAll(/(?:href|src)="(\/[^"]+)"/g)){
  assert(path.startsWith('/One-World.BD-Admin/'))
  assert(readFileSync('dist/'+path.slice('/One-World.BD-Admin/'.length)).length)
}
for(const file of readdirSync('dist',{recursive:true})){
  assert(!/(^|\/)(\.env|node_modules|package-lock\.json|\.playwright-cli|aistudio(\/|$)|Paste_.*|.*hosted-acceptance.*\.json|.*evidence.*\.json)|\.(tsx?|map|zip|bundle|bak|log)$/i.test(file), file)
  if(file.endsWith('.js'))assert(!/sb_secret_|-----BEGIN PRIVATE KEY-----/.test(readFileSync('dist/'+file,'utf8')))
}
writeFileSync('dist/404.html',html)
for(const route of ['login','unauthorized','bangladesh','bangladesh/assisted-intake','serbia','serbia/employers','serbia/escalations','administration',...['staff','corrections','policies','audit','catalogue'].map(x=>'administration/'+x)]){
  mkdirSync('dist/'+route,{recursive:true})
  writeFileSync('dist/'+route+'/index.html',html)
}
const pkg = JSON.parse(readFileSync('package.json','utf8'))
const shortSha = (process.env.GITHUB_SHA || 'local').trim().slice(0, 7)
const rawFrontendVersion = (
  process.env.VITE_OWBD_FRONTEND_VERSION ||
  process.env.EXPECTED_FRONTEND_VERSION ||
  (pkg.version && pkg.version !== '0.0.0' ? pkg.version : `v4.8.0-${shortSha}`)
).trim()
assert(
  rawFrontendVersion.length > 0 &&
    !/^(unknown|tbd|todo|none|n\/a|placeholder|mock|fixture|manual|test-only|unconfirmed.*|pending.*)$/i.test(rawFrontendVersion),
  `Invalid frontendVersion for dist/version.json: ${rawFrontendVersion}`,
)
writeFileSync(
  'dist/version.json',
  JSON.stringify({
    sha: process.env.GITHUB_SHA,
    build: process.env.GITHUB_RUN_ID,
    runId: process.env.GITHUB_RUN_ID,
    frontendVersion: rawFrontendVersion,
    workflow: process.env.GITHUB_WORKFLOW || 'Admin Pages',
    builtAt: new Date().toISOString(),
  }),
)
