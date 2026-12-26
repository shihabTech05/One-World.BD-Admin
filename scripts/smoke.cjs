const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const args = process.argv.slice(2);
const devLoginMode = args.includes('--dev-login');
const urlArg = args.find((a) => !a.startsWith('--'));
const base =
  urlArg ||
  (devLoginMode
    ? 'http://127.0.0.1:3000/'
    : 'http://127.0.0.1:4173/One-World.BD-Admin/');
const artifactDir = process.env.SMOKE_ARTIFACT_DIR || '';

async function captureFailureDiagnostics(page, tag, errors) {
  try {
    const currentUrl = page ? page.url() : '(no page)';
    console.error(`[SMOKE DIAGNOSTICS:${tag}] Failing URL: ${currentUrl}`);
    if (errors && errors.length > 0) {
      console.error(`[SMOKE DIAGNOSTICS:${tag}] Console/page errors:\n - ${errors.join('\n - ')}`);
    }
    if (page && artifactDir) {
      fs.mkdirSync(artifactDir, { recursive: true });
      const screenshotPath = path.join(artifactDir, `${tag}-failure.png`);
      await page.screenshot({ path: screenshotPath, fullPage: true });
      console.error(`[SMOKE DIAGNOSTICS:${tag}] Saved screenshot: ${screenshotPath}`);
    }
  } catch (diagErr) {
    console.error(`[SMOKE DIAGNOSTICS:${tag}] Unable to capture diagnostics:`, diagErr);
  }
}

async function switchLoginLanguage(page, locale) {
  await page.getByTestId('language-selector').click();
  const menu = page.getByRole('menu');
  await menu.waitFor({ timeout: 10000 });
  assert.equal(await menu.getByRole('menuitem').count(), 3);
  await menu.getByTestId(`language-option-${locale}`).click();
  await page.waitForFunction((v) => document.documentElement.lang === v, locale);
}

async function runCompiledProductionSmoke(browser) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('fonts.googleapis')) {
      errors.push(`console.error: ${m.text()}`);
    }
  });
  page.on('response', (r) => {
    if (r.url().startsWith(base) && r.status() >= 400 && r.request().resourceType() !== 'document') {
      errors.push(`http ${r.status()}: ${r.url()}`);
    }
  });

  try {
    for (const routePath of [
      '',
      'login/',
      'serbia/employers/',
      'administration/staff/',
      'bangladesh/cases/test?x=1#detail',
      'unknown',
    ]) {
      await page.goto(base + routePath);
      await page.locator('input[type=password]').waitFor({ timeout: 10000 });
      assert.match(page.url(), /\/login\/?$/);
      assert.equal(await page.locator('input[type=password]').inputValue(), '');
      if (!routePath) await page.setViewportSize({ width: 390, height: 844 });
      console.log('PASS', routePath || 'root');
    }

    // Detect compiled Pages staff directory mode vs strict connected production mode
    const loginEmail = page.locator('#staff-login-email');
    const password = page.locator('#staff-login-password');
    const hasStaffDirectory = (await loginEmail.getAttribute('role')) === 'combobox';
    const loginMode = await page.locator('[data-testid="admin-login-form"]').getAttribute('data-login-mode');

    if (hasStaffDirectory) {
      await loginEmail.click();
      await page.getByRole('listbox').waitFor({ timeout: 5000 });
      assert.equal(
        await page.locator('[data-testid^="dev-profile-option-"]').count(),
        8,
        'Compiled Pages staff directory must render all 8 staff profiles',
      );
      await page.getByTestId('dev-profile-option-BD_LEAD').click();
      assert.equal(await loginEmail.inputValue(), 'farhana.lead@oneworldbd.test');
      const autofilledPass = await password.inputValue();
      assert.equal(await password.getAttribute('type'), 'password');

      // Password visibility toggle in compiled build
      const toggleBtn = page.locator('button[aria-pressed]');
      assert.equal(await toggleBtn.getAttribute('aria-pressed'), 'false');
      await toggleBtn.click();
      assert.equal(await toggleBtn.getAttribute('aria-pressed'), 'true');
      assert.equal(await password.getAttribute('type'), 'text');
      await toggleBtn.click();
      assert.equal(await toggleBtn.getAttribute('aria-pressed'), 'false');
      assert.equal(await password.getAttribute('type'), 'password');

      if (loginMode === 'fixture-directory') {
        assert.ok(autofilledPass.length >= 6, 'Local fixture profile must autofill its isolated synthetic password');
        await page.locator('button[type=submit]').click();
        await page.waitForURL(/\/bangladesh/, { timeout: 10000 });
        await page.getByRole('button', { name: /open navigation menu|নেভিগেশন মেনু খুলুন|отвори мени за навигацију/i }).click();
        await page.getByRole('button', { name: /account menu|অ্যাকাউন্ট মেনু|мени налога/i }).click();
        await page.getByRole('menuitem', { name: /sign out|সাইন আউট|одјави се/i }).click();
        await page.waitForURL(/\/login/, { timeout: 10000 });
        console.log('PASS compiled Pages local fixture profile & login');
      } else {
        assert.equal(loginMode, 'connected-directory');
        assert.ok(autofilledPass.length >= 8, 'Connected demo profile must fill its approved synthetic password');
        const demoProfiles = [
          ['BD_LEAD', 'farhana.lead@oneworldbd.test', /\/bangladesh(?:\/|$)/],
          ['BD_INTAKE', 'mahmudul.intake@oneworldbd.test', /\/bangladesh(?:\/|$)/],
          ['RS_INSPECTOR', 'marko.inspector@oneworldbd.test', /\/serbia(?:\/|$)/],
          ['SUPER_ADMIN', 'nusrat.admin@oneworldbd.test', /\/administration(?:\/|$)/],
          ['RS_LEGAL', 'ana.legal@oneworldbd.test', /\/serbia(?:\/|$)/],
          ['RS_RELEASER', 'nikola.final@oneworldbd.test', /\/serbia(?:\/|$)/],
          ['BD_TRANSLATOR', 'sadia.translator@oneworldbd.test', /\/bangladesh(?:\/|$)/],
          ['BD_GOV_RECORDER', 'imran.gov@oneworldbd.test', /\/bangladesh(?:\/|$)/],
        ];
        for (const [role, email, workspace] of demoProfiles) {
          if (await loginEmail.inputValue() !== email) {
            await loginEmail.click();
            await page.getByTestId(`dev-profile-option-${role}`).click();
          }
          assert.equal(await loginEmail.inputValue(), email);
          assert.ok((await password.inputValue()).length >= 8);
          await page.locator('button[type=submit]').click();
          await page.waitForURL(workspace, { timeout: 15000 });
          // Require each workspace's initial API reads to finish while its session is active.
          // The smoke gate then verifies real landing data before it revokes the demo session.
          await page.waitForLoadState('networkidle', { timeout: 10000 });
          if (role === 'SUPER_ADMIN') {
            const overviewTable = page.getByTestId('super-admin-escalations-table');
            await overviewTable.waitFor({ state: 'visible', timeout: 10000 });
            await page.waitForFunction(() => {
              const table = document.querySelector('[data-testid="super-admin-escalations-table"]');
              return Boolean(table && !table.querySelector('.MuiSkeleton-root'));
            }, null, { timeout: 15000 });
          }
          await page.getByRole('button', { name: /account menu|অ্যাকাউন্ট মেনু|мени налога/i }).click();
          await page.getByRole('menuitem', { name: /sign out|сайн аут|одјави се/i }).click();
          await page.waitForURL(/\/login(?:\/|$)/, { timeout: 15000 });
          console.log('PASS connected demo login', role);
        }
        console.log('PASS all 8 connected production demo logins');
      }
    } else {
      assert.equal(loginMode, 'manual');
      await loginEmail.click();
      assert.equal(
        await page.locator('[data-testid^="dev-profile-option-"]').count(),
        0,
        'Production must not render dev profile options',
      );
      assert.equal(await loginEmail.getAttribute('autocomplete'), 'username');
      assert.equal(await password.getAttribute('autocomplete'), 'current-password');

      // Password visibility toggle in compiled build
      const toggleBtn = page.locator('button[aria-pressed]');
      assert.equal(await toggleBtn.getAttribute('aria-pressed'), 'false');
      await toggleBtn.click();
      assert.equal(await toggleBtn.getAttribute('aria-pressed'), 'true');
      assert.equal(await password.getAttribute('type'), 'text');
      await toggleBtn.click();
      assert.equal(await toggleBtn.getAttribute('aria-pressed'), 'false');
      assert.equal(await password.getAttribute('type'), 'password');

      // Production fail-closed guard vs configured empty-submit validation
      const submitBtn = page.locator('button[type=submit]');
      const isSubmitDisabled = await submitBtn.isDisabled();
      if (isSubmitDisabled) {
        // Unconfigured production build MUST fail closed: submit disabled + visible configuration error alert
        await page.getByRole('alert').first().waitFor({ timeout: 5000 });
        const alertText = await page.getByRole('alert').first().innerText();
        assert.ok(
          alertText.trim().length > 0,
          'Unconfigured production build must show a configuration alert',
        );
        console.log('PASS production isolation & unconfigured fail-closed guard');
      } else {
        // Configured production build: empty submit triggers localized validation error alert
        await submitBtn.click();
        await page.getByRole('alert').first().waitFor({ timeout: 5000 });
        console.log('PASS production isolation & configured validation');
      }
    }

    await page.waitForFunction(() => {
      const images = Array.from(document.querySelectorAll('[data-testid="brand-identity"] img'));
      return images.length === 2 && images.every((img) => img.complete && img.naturalWidth > 0);
    }, null, { timeout: 10000 });

    const emblemStatus = await page.evaluate(() =>
      Array.from(document.querySelectorAll('[data-testid="brand-identity"] img')).map((img) => ({
        alt: img.alt,
        ok: img.complete && img.naturalWidth > 0,
      })),
    );
    assert.equal(emblemStatus.length, 2, 'Both official emblems must render');
    assert.ok(
      emblemStatus.every((e) => e.ok),
      'Both official emblems must load cleanly',
    );

    // Zero horizontal overflow across all 7 required viewports
    for (const [width, height] of [
      [360, 800],
      [390, 844],
      [768, 900],
      [1024, 900],
      [1280, 900],
      [1440, 900],
      [1920, 1080],
    ]) {
      await page.setViewportSize({ width, height });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      assert.equal(overflow, false, 'layout overflows at ' + width + 'px');
    }
    console.log('PASS 7-viewport overflow checks');

    // Exercise the actual shared three-language menu, labels, reflow and persisted locale.
    await page.setViewportSize({ width: 390, height: 844 });
    await loginEmail.fill('locale-check@example.invalid');
    const languages = [
      ['bn-BD', 'স্টাফ সাইন ইন'],
      ['sr-Cyrl-RS', 'Пријава особља'],
      ['en', 'Staff sign in'],
    ];
    for (const [locale, title] of languages) {
      await switchLoginLanguage(page, locale);
      await page.getByRole('heading', { name: title, exact: true }).waitFor({ timeout: 10000 });
      assert.equal(await loginEmail.inputValue(), 'locale-check@example.invalid');
      assert.equal(await password.inputValue(), '');
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      assert.equal(overflow, false, 'mobile layout overflows for ' + locale);
      await page.reload();
      await password.waitFor({ timeout: 10000 });
      await page.waitForFunction((v) => document.documentElement.lang === v, locale);
      await page.getByRole('heading', { name: title, exact: true }).waitFor({ timeout: 10000 });
      await loginEmail.fill('locale-check@example.invalid');
      console.log('PASS language switch and reload', locale);
    }
    assert.deepEqual(errors, []);
  } catch (err) {
    await captureFailureDiagnostics(page, 'prod-compiled', errors);
    throw err;
  }
}

async function runDevLoginAcceptance(browser) {
  const errors = [];
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('fonts.googleapis')) {
      errors.push(`console.error: ${m.text()}`);
    }
  });

  try {
    await page.goto(base + 'login');
    const emailInput = page.locator('#staff-login-email');
    const passInput = page.locator('#staff-login-password');
    await page.locator('#staff-login-email[role="combobox"]').waitFor({ timeout: 10000 });

    // Checks 1-2: Empty click opens all 8 synthetic profiles (4 baseline + 4 OW14 roles)
    await emailInput.click();
    const listbox = page.getByRole('listbox');
    await listbox.waitFor({ timeout: 5000 });
    assert.equal(await page.locator('[data-testid^="dev-profile-option-"]').count(), 8);
    for (const role of [
      'BD_LEAD',
      'BD_INTAKE',
      'RS_INSPECTOR',
      'SUPER_ADMIN',
      'RS_LEGAL',
      'RS_FINAL',
      'BD_TRANSLATOR',
      'BD_GOV_RECORDER',
    ]) {
      assert.equal(await page.getByTestId(`dev-profile-option-${role}`).count(), 1);
    }

    // Checks 3-4: Filter by name and email
    await emailInput.fill('Marko');
    assert.equal(await page.locator('[data-testid^="dev-profile-option-"]').count(), 1);
    await emailInput.fill('nusrat.admin@oneworldbd.test');
    assert.equal(await page.locator('[data-testid^="dev-profile-option-"]').count(), 1);

    // Check 5: Filter by localized role across all 3 languages (EN, BN, SR Cyrillic)
    await emailInput.fill('intake');
    assert.equal(await page.locator('[data-testid^="dev-profile-option-"]').count(), 1);
    assert.equal(await page.getByTestId('dev-profile-option-BD_INTAKE').count(), 1);

    await switchLoginLanguage(page, 'bn-BD');
    await emailInput.click();
    await emailInput.fill('ইনটেক');
    assert.equal(await page.locator('[data-testid^="dev-profile-option-"]').count(), 1);
    assert.equal(await page.getByTestId('dev-profile-option-BD_INTAKE').count(), 1);

    await switchLoginLanguage(page, 'sr-Cyrl-RS');
    await emailInput.click();
    await emailInput.fill('инспектор');
    assert.equal(await page.locator('[data-testid^="dev-profile-option-"]').count(), 1);
    assert.equal(await page.getByTestId('dev-profile-option-RS_INSPECTOR').count(), 1);

    await switchLoginLanguage(page, 'en');

    // Checks 6-9: Select the first workflow stage (fills email + masked synthetic password without auto-login)
    await emailInput.click();
    await emailInput.fill('');
    await page.getByTestId('dev-profile-option-BD_INTAKE').click();
    assert.equal(await emailInput.inputValue(), 'mahmudul.intake@oneworldbd.test');
    const pass1 = await passInput.inputValue();
    assert.ok(pass1.length >= 6);
    assert.equal(await passInput.getAttribute('type'), 'password');
    assert.match(page.url(), /\/login\/?$/);

    // Check 11: Switching profile replaces synthetic password
    await emailInput.click();
    await page.getByTestId('dev-profile-option-RS_INSPECTOR').click();
    assert.equal(await emailInput.inputValue(), 'marko.inspector@oneworldbd.test');
    const pass2 = await passInput.inputValue();
    assert.notEqual(pass2, pass1);

    // Check 12: Editing selected email clears stale synthetic autofill
    await emailInput.fill('manual.staff@oneworldbd.test');
    assert.equal(await passInput.inputValue(), '');

    // Check 14: Manual email + invalid password shows error alert and stays on /login
    await emailInput.fill('farhana.lead@oneworldbd.test');
    await passInput.fill('WrongSecret#99');
    await page.locator('button[type=submit]').click();
    await page.getByRole('alert').first().waitFor({ timeout: 5000 });
    assert.match(page.url(), /\/login\/?$/);

    // Check 15: Password visibility toggle
    const toggleBtn = page.locator('button[aria-pressed]');
    await toggleBtn.click();
    assert.equal(await passInput.getAttribute('type'), 'text');
    await toggleBtn.click();
    assert.equal(await passInput.getAttribute('type'), 'password');

    // Check 13: Manual valid credential submission (typed manually, not selected from listbox)
    await emailInput.fill('marko.inspector@oneworldbd.test');
    await passInput.fill(pass2);
    await page.locator('button[type=submit]').click();
    await page.waitForURL(/\/serbia/, { timeout: 10000 });

    // Check 19 (Serbia Inspector workspace boundary): unauthorized Bangladesh route denied
    await page.goto(base + 'bangladesh');
    await page.waitForURL(/\/unauthorized/, { timeout: 10000 });
    await page.getByRole('button', { name: /sign out|সাইন আউট|одјави се/i }).click();
    await page.waitForURL(/\/login/, { timeout: 10000 });

    // Check 16: Keyboard navigation (ArrowDown + Enter)
    await page.locator('#staff-login-email[role="combobox"]').waitFor({ timeout: 10000 });
    await emailInput.click();
    await emailInput.fill('');
    await emailInput.press('ArrowDown');
    await emailInput.press('Enter');
    assert.equal(await emailInput.inputValue(), 'mahmudul.intake@oneworldbd.test');
    assert.equal(await passInput.inputValue(), pass1);

    // Check 18 + 10 + 19 + 20: Duplicate-submit protection, authorized workspace, reload persistence, logout
    await page.evaluate(() => {
      const form = document.querySelector('form');
      if (form) {
        form.requestSubmit();
        form.requestSubmit();
      }
    });
    await page.waitForURL(/\/bangladesh/, { timeout: 10000 });
    await page.reload();
    await page.waitForURL(/\/bangladesh/, { timeout: 10000 });

    await page.getByRole('button', { name: /account menu|অ্যাকাউন্ট মেনু|мени налога/i }).click();
    await page.getByRole('menuitem', { name: /sign out|সাইন আউট|одјави се/i }).click();
    await page.waitForURL(/\/login/, { timeout: 10000 });

    // Check 19 (Bangladesh Intake single-office boundary): unauthorized Administration route denied
    await emailInput.click();
    await page.getByTestId('dev-profile-option-BD_INTAKE').click();
    await page.locator('button[type=submit]').click();
    await page.waitForURL(/\/bangladesh/, { timeout: 10000 });
    await page.goto(base + 'administration');
    await page.waitForURL(/\/unauthorized/, { timeout: 10000 });
    await page.getByRole('button', { name: /sign out|সাইন আউট|одјави се/i }).click();
    await page.waitForURL(/\/login/, { timeout: 10000 });
    await context.close();
  } catch (err) {
    await captureFailureDiagnostics(page, 'dev-login-desktop', errors);
    await context.close().catch(() => {});
    throw err;
  }

  // Check 17: Touch selection on mobile 390x844
  const touchCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const touchPage = await touchCtx.newPage();
  touchPage.on('pageerror', (e) => errors.push(`mobile pageerror: ${e.message}`));
  touchPage.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('fonts.googleapis')) {
      errors.push(`mobile console.error: ${m.text()}`);
    }
  });

  try {
    await touchPage.goto(base + 'login');
    await touchPage.locator('#staff-login-email[role="combobox"]').waitFor({ timeout: 10000 });
    await touchPage.locator('#staff-login-email').tap();
    await touchPage.getByRole('listbox').waitFor({ timeout: 5000 });
    await touchPage.getByTestId('dev-profile-option-SUPER_ADMIN').tap();
    assert.equal(
      await touchPage.locator('#staff-login-email').inputValue(),
      'nusrat.admin@oneworldbd.test',
    );
    await touchPage.locator('button[type=submit]').tap();
    await touchPage.waitForURL(/\/administration/, { timeout: 10000 });
    await touchCtx.close();
  } catch (err) {
    await captureFailureDiagnostics(touchPage, 'dev-login-mobile', errors);
    await touchCtx.close().catch(() => {});
    throw err;
  }

  assert.deepEqual(errors, []);
  console.log('PASS dev login 20-point acceptance');
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME });
  try {
    if (devLoginMode) {
      await runDevLoginAcceptance(browser);
    } else {
      await runCompiledProductionSmoke(browser);
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
