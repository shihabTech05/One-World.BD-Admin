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
 // Exercise the actual shared three-language menu, labels, reflow and persisted locale.
 const loginEmail=page.locator('input[type=email]')
 const password=page.locator('input[type=password]')
 await loginEmail.fill('locale-check@example.invalid')
 const languages=[['bn-BD','স্টাফ সাইন ইন'],['sr-Cyrl-RS','Пријава особља'],['en','Staff sign in']]
 for(const [locale,title] of languages){
   await page.getByTestId('language-selector').click()
   const menu=page.getByRole('menu')
   await menu.waitFor({timeout:10000})
   assert.equal(await menu.getByRole('menuitem').count(),3)
   await menu.getByTestId('language-option-'+locale).click()
   await page.waitForFunction(v=>document.documentElement.lang===v,locale)
   await page.getByRole('heading',{name:title,exact:true}).waitFor({timeout:10000})
   assert.equal(await loginEmail.inputValue(),'locale-check@example.invalid')
   assert.equal(await password.inputValue(),'')
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+1)
   assert.equal(overflow,false,'mobile layout overflows for '+locale)
   await page.reload()
   await password.waitFor({timeout:10000})
   await page.waitForFunction(v=>document.documentElement.lang===v,locale)
   await page.getByRole('heading',{name:title,exact:true}).waitFor({timeout:10000})
   await loginEmail.fill('locale-check@example.invalid')
   console.log('PASS language switch and reload',locale)
 }
 assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
