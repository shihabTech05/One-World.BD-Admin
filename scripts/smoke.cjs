const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const base=process.argv[2]||'http://127.0.0.1:4173/One-World.BD-Admin/'
;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME})
 try{
 const page=await browser.newPage()
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('fonts.googleapis')) errors.push(m.text())})
 page.on('response',r=>{if(r.url().startsWith(base)&&r.status()>=400&&r.request().resourceType()!=='document')errors.push(r.url())})
 for(const path of ['','login/','serbia/employers/','administration/staff/','bangladesh/cases/test?x=1#detail','unknown']){
   await page.goto(base+path)
   await page.locator('input[type=password]').waitFor({timeout:10000})
   assert.match(page.url(),/\/login\/?$/)
   assert.equal(await page.locator('input[type=password]').inputValue(),'')
   if(!path)await page.setViewportSize({width:390,height:844})
   console.log('PASS',path||'root')
 }
 await page.getByRole("button",{name:"Language"}).click()
 await page.getByRole("button",{name:"ভাষা"}).click()
 await page.reload()
 await page.locator('input[type=password]').waitFor({timeout:10000})
 assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
