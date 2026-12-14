const {chromium}=require('playwright')
const assert=require('node:assert/strict')

const args=process.argv.slice(2)
const devLoginMode=args.includes('--dev-login')
const expectUnconfigured=args.includes('--expect-unconfigured')
const urlArg=args.find(a=>!a.startsWith('--'))
const base=urlArg||(devLoginMode?'http://127.0.0.1:3000/':'http://127.0.0.1:4173/One-World.BD-Admin/')

async function runCompiledProductionSmoke(browser){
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

 // Production isolation assertions: no synthetic profile picker, standard autofill attributes, emblems loaded
 const loginEmail=page.locator('input[type=email]')
 const password=page.locator('#staff-login-password')
 await loginEmail.click()
 assert.equal(await page.locator('[data-testid^="dev-profile-option-"]').count(),0,'Production must not render dev profile options')
 assert.equal(await loginEmail.getAttribute('autocomplete'),'username')
 assert.equal(await password.getAttribute('autocomplete'),'current-password')

 const emblemStatus=await page.evaluate(()=>Array.from(document.querySelectorAll('[data-testid="brand-identity"] img')).map(img=>({alt:img.alt,ok:img.complete&&img.naturalWidth>0})))
 assert.equal(emblemStatus.length,2,'Both official emblems must render')
 assert.ok(emblemStatus.every(e=>e.ok),'Both official emblems must load cleanly')

 // Password visibility toggle in compiled build
 const toggleBtn=page.locator('button[aria-pressed]')
 assert.equal(await toggleBtn.getAttribute('aria-pressed'),'false')
 await toggleBtn.click()
 assert.equal(await toggleBtn.getAttribute('aria-pressed'),'true')
 assert.equal(await password.getAttribute('type'),'text')
 await toggleBtn.click()
 assert.equal(await toggleBtn.getAttribute('aria-pressed'),'false')
 assert.equal(await password.getAttribute('type'),'password')

 // Missing production configuration must disable authentication, not bypass it.
 const submit=page.locator('button[type=submit]')
 if(expectUnconfigured){
   await page.getByRole('alert').filter({hasText:'Production API endpoint is not configured. Contact your system administrator.'}).waitFor({timeout:5000})
   assert.equal(await submit.isDisabled(),true,'Unconfigured production must fail closed')
   await loginEmail.fill('configuration-check@example.invalid')
   await password.fill('not-a-real-password')
   assert.equal(await submit.isDisabled(),true,'Credentials must not bypass missing configuration')
   await loginEmail.fill('')
   await password.fill('')
   console.log('PASS production isolation & unconfigured fail-closed behavior (not hosted acceptance)')
 }else{
   assert.equal(await submit.isEnabled(),true,'Configured production must permit validation')
   await submit.click()
   await page.getByRole('alert').first().waitFor({timeout:5000})
   console.log('PASS production isolation & validation')
 }

 // Zero horizontal overflow across all 7 required viewports
 for(const [width,height] of [[360,800],[390,844],[768,900],[1024,900],[1280,900],[1440,900],[1920,1080]]){
   await page.setViewportSize({width,height})
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+1)
   assert.equal(overflow,false,'layout overflows at '+width+'px')
 }
 console.log('PASS 7-viewport overflow checks')

 // Exercise the actual shared three-language menu, labels, reflow and persisted locale.
 await page.setViewportSize({width:390,height:844})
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
}

async function runDevLoginAcceptance(browser){
 const errors=[]
 const context=await browser.newContext({viewport:{width:1440,height:900}})
 const page=await context.newPage()
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('fonts.googleapis')) errors.push(m.text())})

 await page.goto(base+'login')
 const emailInput=page.locator('#staff-login-email')
 const passInput=page.locator('#staff-login-password')
 await page.locator('#staff-login-email[role="combobox"]').waitFor({timeout:10000})

 // 1-2: Empty click opens all 4 synthetic profiles
 await emailInput.click()
 const listbox=page.getByRole('listbox')
 await listbox.waitFor({timeout:5000})
 assert.equal(await page.locator('[data-testid^="dev-profile-option-"]').count(),4)

 // 3-5: Filter by name, email, and role
 await emailInput.fill('Marko')
 assert.equal(await page.locator('[data-testid^="dev-profile-option-"]').count(),1)
 await emailInput.fill('nusrat.admin@oneworldbd.test')
 assert.equal(await page.locator('[data-testid^="dev-profile-option-"]').count(),1)
 await emailInput.fill('intake')
 assert.equal(await page.locator('[data-testid^="dev-profile-option-"]').count(),1)

 // 6-9: Select Farhana (fills email + masked synthetic password without auto-login)
 await emailInput.fill('')
 await page.getByTestId('dev-profile-option-BD_LEAD').click()
 assert.equal(await emailInput.inputValue(),'farhana.lead@oneworldbd.test')
 const pass1=await passInput.inputValue()
 assert.ok(pass1.length>=6)
 assert.equal(await passInput.getAttribute('type'),'password')
 assert.match(page.url(),/\/login\/?$/)

 // 11: Switching profile replaces synthetic password
 await emailInput.click()
 await page.getByTestId('dev-profile-option-RS_INSPECTOR').click()
 assert.equal(await emailInput.inputValue(),'marko.inspector@oneworldbd.test')
 assert.notEqual(await passInput.inputValue(),pass1)

 // 12: Editing selected email clears stale synthetic autofill
 await emailInput.fill('manual.staff@oneworldbd.test')
 assert.equal(await passInput.inputValue(),'')

 // 13-14: Manual email + wrong password shows error alert
 await emailInput.fill('farhana.lead@oneworldbd.test')
 await passInput.fill('WrongSecret#99')
 await page.locator('button[type=submit]').click()
 await page.getByRole('alert').first().waitFor({timeout:5000})
 assert.match(page.url(),/\/login\/?$/)

 // 15: Password visibility toggle
 const toggleBtn=page.locator('button[aria-pressed]')
 await toggleBtn.click()
 assert.equal(await passInput.getAttribute('type'),'text')
 await toggleBtn.click()
 assert.equal(await passInput.getAttribute('type'),'password')

 // 16: Keyboard selection
 await emailInput.fill('')
 await emailInput.press('ArrowDown')
 await emailInput.press('Enter')
 assert.equal(await emailInput.inputValue(),'farhana.lead@oneworldbd.test')
 assert.equal(await passInput.inputValue(),pass1)

 // 10, 19, 20: Explicit Sign in -> /bangladesh -> reload persistence -> logout
 await page.locator('button[type=submit]').click()
 await page.waitForURL(/\/bangladesh/,{timeout:10000})
 await page.reload()
 await page.waitForURL(/\/bangladesh/,{timeout:10000})
 await page.getByRole('button',{name:/account menu|অ্যাকাউন্ট মেনু|мени налога/i}).click()
 await page.getByRole('menuitem',{name:/sign out|সাইন আউট|одјави се/i}).click()
 await page.waitForURL(/\/login/,{timeout:10000})
 await context.close()

 // 17: Touch selection on mobile 390x844
 const touchCtx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true})
 const touchPage=await touchCtx.newPage()
 touchPage.on('pageerror',e=>errors.push(e.message))
 await touchPage.goto(base+'login')
 await touchPage.locator('#staff-login-email[role="combobox"]').waitFor({timeout:10000})
 await touchPage.locator('#staff-login-email').tap()
 await touchPage.getByRole('listbox').waitFor({timeout:5000})
 await touchPage.getByTestId('dev-profile-option-SUPER_ADMIN').tap()
 assert.equal(await touchPage.locator('#staff-login-email').inputValue(),'nusrat.admin@oneworldbd.test')
 await touchPage.locator('button[type=submit]').tap()
 await touchPage.waitForURL(/\/administration/,{timeout:10000})
 await touchCtx.close()

 assert.deepEqual(errors,[])
 console.log('PASS dev login 20-point acceptance')
}

;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME})
 try{
   if(devLoginMode){
     await runDevLoginAcceptance(browser)
   }else{
     await runCompiledProductionSmoke(browser)
   }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
