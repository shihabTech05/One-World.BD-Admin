const {chromium} = require('playwright');
const assert = require('node:assert/strict');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME||undefined});
  const page=await browser.newPage();
  try {
    await page.goto('http://127.0.0.1:3000/login');
    await page.locator('#staff-login-email').waitFor();
    await page.evaluate(async()=>{await import('/scripts/fixtures/intake-attachment.tsx');});
    const choose=async(label,name,mimeType)=>{
      const chooser=page.waitForEvent('filechooser');
      await page.getByRole('button',{name:label,exact:true}).click();
      await (await chooser).setFiles({name,mimeType,buffer:Buffer.from('synthetic file')});
    };
    await choose('Attach file for Passport scan','passport.pdf','application/pdf');
    await page.getByText('passport.pdf',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Download',exact:true}).click();
    assert.equal(await page.locator('#download').textContent(),'passport.pdf');
    await choose('Replace file for Passport scan','replacement.png','image/png');
    await page.getByText('replacement.png',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Remove',exact:true}).click();
    await page.getByRole('button',{name:'Attach file for Passport scan'}).waitFor();
    await choose('Attach file for Passport scan','invalid.txt','text/plain');
    await page.getByRole('alert').getByText('Invalid file').waitFor();
    await page.getByRole('button',{name:'Toggle busy'}).click();
    assert.equal(await page.getByRole('button',{name:'Attach file for Passport scan'}).isDisabled(),true);
    console.log('PASS assisted attachment picker, replace, download, remove, validation and busy state');
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
