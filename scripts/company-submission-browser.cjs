const {chromium}=require('playwright');
const assert = require('node:assert/strict');
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME || undefined});const p=await b.newPage({viewport:{width:1440,height:900}});p.setDefaultTimeout(30000);
const next=()=>p.getByTestId('intake-next-step-btn').click();
const fill=async (id,v)=>{await p.locator('input#'+id).fill(v)};
try{
await p.goto('http://127.0.0.1:3000/login');await p.locator('#staff-login-email[role=combobox]').waitFor();await p.locator('#staff-login-email').fill('farhana.lead@oneworldbd.test');await p.getByTestId('dev-profile-option-BD_LEAD').click();assert.ok((await p.locator('input[type=password]').inputValue()).length >= 6);await p.locator('button[type=submit]').click();await p.getByTestId('desktop-admin-sidebar').waitFor({timeout:30000});await p.goto('http://127.0.0.1:3000/bangladesh/assisted-intake');
await p.getByTestId('apply-as-company').click();await p.waitForURL('**/bangladesh/assisted-intake/company');
await p.locator('#fm02-submitting-company').click();await p.getByRole('option').first().click();await next();
for(let i=0;i<2;i++){
for(const [id,v] of Object.entries({'fm03-given-names':['Nasrin','Awlad'][i],'fm03-surname':'Test','fm03-dob':'1994-06-15','fm03-pob':'Dhaka','fm03-passport-number':'BA889900'+i,'fm03-issue-date':'2023-02-10','fm03-expiry-date':'2033-02-09','fm03-mobile':'+880171199887'+i,'fm03-email':'test'+i+'@example.test','fm03-postal':'1213','fm03-address-line':'House 21 Dhaka'})){if(await p.locator('input#'+id).count())await fill(id,v)}
await next();
for(const [id,v] of Object.entries({'fm04-employer-name':'Dunav Build d.o.o.','fm04-reg-num':'APR-4411223','fm04-tax-id':'PIB-109988776','fm04-employer-address':'Belgrade Serbia','fm04-contact-person':'Milan','fm04-contact-phone':'+381115550101','fm04-contact-email':'hr@example.test','fm04-job-title':'Electrician','fm04-salary':'760'}))await fill(id,v);
await next();
const files=p.locator('input[type=file]');assert.ok(await files.count() >= 6);
for(let j=0;j<await files.count();j++){const f=files.nth(j);await f.setInputFiles({name:'test-'+i+'-'+j+'.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\\nsynthetic document '+i+' '+j)});await p.waitForTimeout(250)}
await p.waitForTimeout(1500);await next();

if(i===0){await p.getByTestId('company-roster-add-applicant').click();}
}
await p.getByText(/11,000\.00/).waitFor();
assert.equal(await p.locator('input[id^="company-consent-"]').count(),2);
for(const c of await p.locator('input[id^="company-consent-"]').all()) await c.check();
await p.getByRole('button',{name:'Finalize & lock application'}).click();
await p.getByRole('button',{name:'Simulate successful payment'}).click();
await p.getByText('Payment settled for every applicant.',{exact:true}).waitFor();
const result=await p.locator('body').innerText();
assert.match(result,/Nasrin Test/); assert.match(result,/Awlad Test/);
assert.match(result,/11,000\.00/);
assert.equal((result.match(/Receipt: RCPT-/g) || []).length,2);
await p.getByTestId('intake-return-to-queue').click();
for (const name of ['Nasrin Test','Awlad Test']) {
  const row=p.getByRole('row').filter({hasText:name});
  await row.waitFor();
  const text=await row.innerText();
  assert.match(text,/Paid/i);
  assert.match(text,/Pending review|In review|Ready for transfer/i);
}
console.log('PASS both paid applicants appear in the Applications queue with review status');
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
