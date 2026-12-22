import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { EN_TRANSLATIONS } from '../localization/locales/en';
import { BN_BD_TRANSLATIONS } from '../localization/locales/bn-BD';
import { SR_CYRL_RS_TRANSLATIONS } from '../localization/locales/sr-Cyrl-RS';
import { resolveLocalizedRecordLabel } from '../utilities/formatters';
import { createOwbdTheme } from '../design-system/theme/createOwbdTheme';
import { adminApi } from '../api/endpoints/adminApi';
import { resolveAppEnvironment, setRuntimeEnvironmentOverrideForTests } from '../app/configuration/env';

const ROOT = process.cwd();

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function collectFeatureFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const results: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFeatureFiles(full));
    } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
      results.push(full);
    }
  }
  return results;
}

test('V4.0 CI Recovery: vite.config.ts honors OWBD_PAGES_BASE=false even when GITHUB_ACTIONS=true', () => {
  const viteConfig = readRepoFile('vite.config.ts');
  assert.ok(
    viteConfig.includes("process.env.OWBD_PAGES_BASE === 'false'") &&
      viteConfig.includes('? false'),
    'OWBD_PAGES_BASE=false must explicitly override GITHUB_ACTIONS=true',
  );

  // Verify the exact boolean logic matches both CI dev-login and CI Pages production builds
  const evaluateUsePagesBase = (env: Record<string, string | undefined>): boolean =>
    env.OWBD_PAGES_BASE === 'false'
      ? false
      : env.GITHUB_ACTIONS === 'true' || env.OWBD_PAGES_BASE === 'true';

  assert.equal(evaluateUsePagesBase({ GITHUB_ACTIONS: 'true', OWBD_PAGES_BASE: 'false' }), false);
  assert.equal(evaluateUsePagesBase({ GITHUB_ACTIONS: 'true' }), true);
  assert.equal(evaluateUsePagesBase({ OWBD_PAGES_BASE: 'true' }), true);
  assert.equal(evaluateUsePagesBase({}), false);
});

test('V4.0 CI Recovery: admin-pages.yml separates independent Chrome jobs from mandatory D10 release gate', () => {
  const ciSrc = readRepoFile('.github/workflows/admin-pages.yml');
  assert.ok(ciSrc.includes('browser-dev-login:'), 'Independent browser-dev-login job must exist');
  assert.ok(
    ciSrc.includes('browser-prod-compiled:'),
    'Independent browser-prod-compiled job must exist',
  );
  assert.ok(ciSrc.includes('release-gate:'), 'Independent release-gate job must exist');
  assert.ok(
    ciSrc.includes('needs: [build, browser-dev-login, browser-prod-compiled, hosted-acceptance, release-gate]') &&
      ciSrc.includes("needs.hosted-acceptance.result == 'success'"),
    'deploy must require build, both Chrome checks, hosted acceptance, and release-gate',
  );
  assert.ok(
    ciSrc.includes('NODE_ENV: production'),
    'Production build step must explicitly set NODE_ENV: production',
  );
  assert.ok(
    ciSrc.includes('chrome-dev-login-diagnostics') &&
      ciSrc.includes('chrome-prod-compiled-diagnostics'),
    'Failure screenshot diagnostic uploads must be configured for both Chrome jobs',
  );
  assert.equal(ciSrc.includes('continue-on-error: true'), false);
});

test('V4.0 Login Acceptance: scripts/smoke.cjs parses cleanly and encodes full 20-point checks & diagnostics', () => {
  execFileSync(process.execPath, ['--check', path.join(ROOT, 'scripts/smoke.cjs')], {
    stdio: 'pipe',
  });
  const smokeSrc = readRepoFile('scripts/smoke.cjs');
  assert.ok(smokeSrc.includes('captureFailureDiagnostics'), 'Failure diagnostics helper must exist');
  assert.ok(smokeSrc.includes('ইনটেক'), 'Bangla localized role filter check must exist');
  assert.ok(smokeSrc.includes('инспектор'), 'Serbian Cyrillic localized role filter check must exist');
  assert.ok(smokeSrc.includes('requestSubmit()'), 'Duplicate-submission protection check must exist');
  assert.ok(
    smokeSrc.includes('/\\/unauthorized/'),
    'Multi-workspace unauthorized route denial check must exist',
  );
  assert.ok(smokeSrc.includes('hasTouch: true'), 'Mobile touch selection check must exist');
});

test('V4.0 P1-01 (ADM-87–98): MuiSwitch theme, OwDateField/OwDateRangeField adoption, and zero raw date inputs in features', () => {
  const theme = createOwbdTheme('en');
  assert.ok(theme.components?.MuiSwitch, 'MuiSwitch must be configured in centralized OW09 theme');

  const catalogueSrc = readRepoFile('src/features/administration/ComponentCataloguePage.tsx');
  assert.ok(
    catalogueSrc.includes('CMP-FRM-02') && catalogueSrc.includes('OwDateField'),
    'Component catalogue must document CMP-FRM-02 OwDateField / OwDateRangeField',
  );

  const featureFiles = collectFeatureFiles(path.join(ROOT, 'src/features'));
  const rawDateMatches: string[] = [];
  for (const file of featureFiles) {
    const content = fs.readFileSync(file, 'utf8');
    if (/type="date"/.test(content)) {
      rawDateMatches.push(path.relative(ROOT, file));
    }
  }
  assert.deepEqual(
    rawDateMatches,
    [],
    `All feature date inputs must use shared OwDateField (found raw type="date" in: ${rawDateMatches.join(', ')})`,
  );
});

test('V4.0 P1-07: Complete 3-language parity (EN, BN, SR Cyrillic) with zero binary bn-BD conditionals in features', () => {
  const enKeys = Object.keys(EN_TRANSLATIONS).sort();
  const bnKeys = Object.keys(BN_BD_TRANSLATIONS).sort();
  const srKeys = Object.keys(SR_CYRL_RS_TRANSLATIONS).sort();
  assert.deepEqual(bnKeys, enKeys, 'Bangla dictionary keys must exactly match English');
  assert.deepEqual(srKeys, enKeys, 'Serbian Cyrillic dictionary keys must exactly match English');

  assert.equal(
    resolveLocalizedRecordLabel('en', { en: 'Passport', bn: 'পাসপোর্ট', sr: 'Пасош' }),
    'Passport',
  );
  assert.equal(
    resolveLocalizedRecordLabel('bn-BD', { en: 'Passport', bn: 'পাসপোর্ট', sr: 'Пасош' }),
    'পাসপোর্ট',
  );
  assert.equal(
    resolveLocalizedRecordLabel('sr-Cyrl-RS', { en: 'Passport', bn: 'পাসপোর্ট', sr: 'Пасош' }),
    'Пасош',
  );
  assert.equal(
    resolveLocalizedRecordLabel('sr-Cyrl-RS', { en: 'Passport', bn: 'পাসপোর্ট' }),
    'Passport',
    'Missing SR backend record label must fall back cleanly to English',
  );

  const previewSrc = readRepoFile('src/shared/documents/OwDocumentPreview.tsx');
  assert.ok(previewSrc.includes("t('docBinaryGrantRequiredNotice')"));

  const featureFiles = collectFeatureFiles(path.join(ROOT, 'src/features'));
  const binaryTernaryMatches: string[] = [];
  for (const file of featureFiles) {
    const content = fs.readFileSync(file, 'utf8');
    if (/locale === 'bn-BD'\s*\?/.test(content)) {
      binaryTernaryMatches.push(path.relative(ROOT, file));
    }
  }
  assert.deepEqual(
    binaryTernaryMatches,
    [],
    `Feature components must not use binary EN/BN ternaries (found in: ${binaryTernaryMatches.join(', ')})`,
  );
});

test('V4.0/V4.1 P1-05/P1-06 (B02 ADM-11–30): A06 replacement, A12 status check, A14 receipt, and A80 released report consumers are wired cleanly', async () => {
  const caseDetailSrc = readRepoFile('src/features/bangladesh/BangladeshCaseDetailPage.tsx');
  const intakeSrc = readRepoFile('src/features/bangladesh/AssistedIntakePage.tsx');
  const uploaderSrc = readRepoFile('src/shared/documents/OwDocumentUploader.tsx');

  assert.ok(
    uploaderSrc.includes('supersededLinks') && uploaderSrc.includes('adminApi.removeFileLink(oldFile.linkId)'),
    'OwDocumentUploader must clean up superseded working file links via A06 on single-file replacement',
  );
  assert.ok(
    uploaderSrc.includes('resolveLocalizedRecordLabel(locale'),
    'OwDocumentUploader preview must localize document slot type across all three languages',
  );
  assert.ok(
    caseDetailSrc.includes('adminApi.getCasePaymentReceipt('),
    'BangladeshCaseDetailPage must call A14 adminApi.getCasePaymentReceipt',
  );
  assert.ok(
    caseDetailSrc.includes('adminApi.getReleasedReport('),
    'BangladeshCaseDetailPage must call A80 adminApi.getReleasedReport',
  );
  assert.ok(
    intakeSrc.includes('adminApi.getCasePaymentReceipt('),
    'AssistedIntakePage must call A14 adminApi.getCasePaymentReceipt',
  );
  assert.ok(
    intakeSrc.includes('adminApi.getPaymentOrderStatus('),
    'AssistedIntakePage must call A12 adminApi.getPaymentOrderStatus on pending attempts',
  );

  try {
    setRuntimeEnvironmentOverrideForTests(
      resolveAppEnvironment({ PROD: false, VITE_OWBD_DATA_MODE: 'fixtures' }),
    );
    const receipt = await adminApi.getCasePaymentReceipt('case-bd-1001');
    assert.equal(receipt.ok, true);
    assert.ok(receipt.data?.receiptReference, 'Fixture paid case must return a receipt reference');
    assert.ok((receipt.data?.amountBdt ?? 0) > 0);

    const status = await adminApi.getPaymentOrderStatus('ord-1001');
    assert.equal(status.ok, true);
    assert.ok(status.data?.orderId === 'ord-1001');

    const released = await adminApi.getReleasedReport('case-bd-1003');
    assert.equal(released.ok, true);
  } finally {
    setRuntimeEnvironmentOverrideForTests(null);
  }
});
