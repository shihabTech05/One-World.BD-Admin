import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEV_STAFF_SYNTHETIC_PASSWORDS,
  getDevLoginProfileOptions,
} from '../features/authentication/devLoginProfiles';
import { getConnectedStaffDirectoryOptions } from '../features/authentication/connectedStaffDirectory';
import {
  applyDevProfileSelection,
  applyManualEmailEdit,
  applyManualPasswordEdit,
  filterDevLoginOptions,
  sortStaffProfilesByWorkflow,
} from '../features/authentication/loginSelection';
import { adminApi } from '../api/endpoints/adminApi';
import { OwbdApiError } from '../api/client/apiClient';
import { resolveAppEnvironment, setRuntimeEnvironmentOverrideForTests } from '../app/configuration/env';
import { EN_TRANSLATIONS } from '../localization/locales/en';
import { BN_BD_TRANSLATIONS } from '../localization/locales/bn-BD';
import { SR_CYRL_RS_TRANSLATIONS } from '../localization/locales/sr-Cyrl-RS';
import { formatStatusLabel } from '../utilities/formatters';
import { resolveSafeLoginReturnPath } from '../features/authentication/sessionSecurity';

const ROOT = process.cwd();

test('post-login return paths stay inside the newly authenticated staff member workspace', () => {
  assert.equal(
    resolveSafeLoginReturnPath('/bangladesh/cases/CASE-1?locale=EN', '/serbia', ['serbia']),
    '/serbia',
  );
  assert.equal(
    resolveSafeLoginReturnPath('/serbia/employers?search=Demo#row-1', '/serbia', ['serbia']),
    '/serbia/employers?search=Demo#row-1',
  );
  assert.equal(
    resolveSafeLoginReturnPath('/administration/staff', '/administration', ['administration']),
    '/administration/staff',
  );
});

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('V2.3 P02: dev login dropdown options filter by name, email, and localized role, replace password on switch, and clear synthetic password on manual email edit', () => {
  const options = getDevLoginProfileOptions();
  // Superseded by OW14 Execution Master: 4 baseline dev profiles + 4 OW14 role profiles (RS_LEGAL, RS_FINAL, BD_TRANSLATOR, BD_GOV_RECORDER)
  assert.equal(options.length, 8);

  // Empty query returns all 8 staff profiles
  const allOnEmpty = filterDevLoginOptions(options, '', null, (r) => formatStatusLabel(r, 'en'));
  assert.equal(allOnEmpty.length, 8);

  // Filter by name, email, and localized role across EN, BN, SR Cyrillic
  assert.deepEqual(
    filterDevLoginOptions(options, 'marko', null, (r) => formatStatusLabel(r, 'en')).map((o) => o.staffId),
    ['stf-rs-insp-03'],
  );
  assert.deepEqual(
    filterDevLoginOptions(options, 'nusrat.admin', null, (r) => formatStatusLabel(r, 'en')).map((o) => o.staffId),
    ['stf-admin-04'],
  );
  assert.deepEqual(
    filterDevLoginOptions(options, 'intake', null, (r) => formatStatusLabel(r, 'en')).map((o) => o.staffId),
    ['stf-bd-intake-02'],
  );
  assert.equal(
    filterDevLoginOptions(options, 'অ্যাডমিন', null, (r) => formatStatusLabel(r, 'bn-BD')).some(
      (o) => o.staffId === 'stf-admin-04',
    ),
    true,
  );
  assert.equal(
    filterDevLoginOptions(options, 'инспектор', null, (r) => formatStatusLabel(r, 'sr-Cyrl-RS')).some(
      (o) => o.staffId === 'stf-rs-insp-03',
    ),
    true,
  );

  // Selecting profile 1 fills email and synthetic password
  const farhana = options[0];
  const marko = options[2];
  const selected1 = applyDevProfileSelection(farhana);
  assert.equal(selected1.email, farhana.email);
  assert.equal(selected1.password, DEV_STAFF_SYNTHETIC_PASSWORDS[farhana.staffId]);
  assert.equal(selected1.isSyntheticPasswordAutofill, true);

  // Re-opening dropdown when selected email matches shows all 8 profiles so switching is seamless
  assert.equal(
    filterDevLoginOptions(options, selected1.email, selected1.selectedEmail, (r) => formatStatusLabel(r, 'en')).length,
    8,
  );

  // Switching to profile 2 replaces synthetic password cleanly
  const selected2 = applyDevProfileSelection(marko);
  assert.equal(selected2.email, marko.email);
  assert.equal(selected2.password, DEV_STAFF_SYNTHETIC_PASSWORDS[marko.staffId]);
  assert.notEqual(selected2.password, selected1.password);

  // Manually editing email clears stale synthetic password
  const editedAfterSelect = applyManualEmailEdit(selected2, 'other.staff@oneworldbd.org');
  assert.equal(editedAfterSelect.email, 'other.staff@oneworldbd.org');
  assert.equal(editedAfterSelect.password, '');
  assert.equal(editedAfterSelect.isSyntheticPasswordAutofill, false);

  // Manually typed password is preserved if user adjusts email without synthetic autofill
  const manualTyped = applyManualPasswordEdit(editedAfterSelect, 'MyCustomSecret#99');
  const editedManualEmail = applyManualEmailEdit(manualTyped, 'fixed.staff@oneworldbd.org');
  assert.equal(editedManualEmail.password, 'MyCustomSecret#99');
});

test('Connected simulated profile picker fills the shared password for all ten roles', () => {
  const testPassword = 'test-only-shared-password';
  const options = sortStaffProfilesByWorkflow(getConnectedStaffDirectoryOptions(testPassword));
  assert.equal(options.length, 10);
  assert.deepEqual(options.map((profile) => profile.activeRole), [
    'BD_INTAKE',
    'BD_LEAD',
    'RS_INTAKE',
    'RS_LEAD',
    'RS_INSPECTOR',
    'RS_LEGAL',
    'RS_RELEASER',
    'BD_TRANSLATOR',
    'BD_GOV_RECORDER',
    'SUPER_ADMIN',
  ]);
  assert.equal(options.every((profile) => profile.syntheticPassword === testPassword), true);

  const selected = applyDevProfileSelection(options[0]);
  assert.equal(selected.email, options[0].email);
  assert.equal(selected.password, testPassword);
  assert.equal(selected.isSyntheticPasswordAutofill, true);

  const selectedSecond = applyDevProfileSelection(options[1]);
  assert.equal(selectedSecond.email, options[1].email);
  assert.equal(selectedSecond.password, testPassword);
  assert.equal(selectedSecond.isSyntheticPasswordAutofill, true);
  assert.equal(applyManualEmailEdit(selectedSecond, 'unlisted@example.test').password, '');
  assert.equal(getConnectedStaffDirectoryOptions('').every((profile) => profile.syntheticPassword === ''), true);
});

test('Admin handoff controls use active role options, server assignment candidates, and RS_FINAL decision routing', () => {
  const staffAccessSrc = readRepoFile('src/features/administration/StaffAccessPage.tsx');
  for (const role of ['BD_TRANSLATOR', 'BD_GOV_RECORDER', 'RS_LEGAL', 'RS_DECIDER', 'RS_FINAL', 'RS_RELEASER']) {
    assert.ok(staffAccessSrc.includes(`value: '${role}'`), `Staff Access is missing ${role}`);
  }
  assert.ok(staffAccessSrc.includes('formatStatusLabel(value, locale)'), 'Staff role choices must be localized');

  const assignmentSrc = readRepoFile('src/features/office/OfficeAssignmentPanel.tsx');
  assert.ok(assignmentSrc.includes('client.assignmentDirectory(caseId,duty)'), 'Assignment candidates must come from the authorized API');
  assert.ok(assignmentSrc.includes('.sort((a,b)=>a.name.localeCompare'), 'Eligible staff choices must have stable ordering');

  const caseDetailSrc = readRepoFile('src/features/serbia/SerbiaCaseDetailPage.tsx');
  assert.ok(caseDetailSrc.includes("session?.activeRole === 'RS_FINAL'"), 'RS_FINAL must reach its decision workspace');
  assert.ok(
    /<OfficeAssignmentPanel key=\{record\.caseId\} caseId=\{record\.caseId\} country="RS"\s*\/>/.test(caseDetailSrc),
    'Connected case detail keeps the authorized assignment panel',
  );
  assert.ok(caseDetailSrc.includes('if (adminApi.isOfficeConnected()) setActiveTab(0)'));
  assert.ok(caseDetailSrc.includes('open={assignOpen && !adminApi.isOfficeConnected()}'));

  const leadCasesSrc = readRepoFile('src/features/serbia/OfficeLeadCases.tsx');
  assert.ok(
    /<OfficeAssignmentPanel key=\{selected\.caseId\} caseId=\{selected\.caseId\} country="RS"\s*\/>/.test(leadCasesSrc),
    'Serbia lead workspace exposes authorized assignment controls',
  );

  const finalReviewSrc = readRepoFile('src/features/serbia/OfficeFinalReview.tsx');
  assert.ok(finalReviewSrc.includes("role === 'RS_FINAL' && view.allowedActions.includes('A42')"));
  assert.ok(finalReviewSrc.includes("role === 'RS_FINAL' && view.allowedActions.includes('N04')"));
  assert.ok(finalReviewSrc.includes("const queueTitle = role === 'RS_FINAL' ? t('ow14FinalCheckerTitle') : t('ow14EvidenceReviewQueueTitle')"));
  assert.ok(finalReviewSrc.includes("const pageTitle = role === 'RS_FINAL' ? t('ow14FinalCheckerTitle') : t('ow14EvidenceReviewQueueTitle')"));
});

test('V2.3 P01/P02: LoginPage keeps fixture auth isolated and loads the connected simulated picker', async () => {
  const loginSrc = readRepoFile('src/features/authentication/LoginPage.tsx');
  assert.equal(loginSrc.includes('DEV_STAFF_PROFILES'), false, 'LoginPage must not statically import DEV_STAFF_PROFILES');
  assert.equal(loginSrc.includes('loginDevProfileTitle'), false, 'Visible synthetic profile card heading must be removed');
  assert.equal(loginSrc.includes('handleQuickProfile'), false, 'Instant quick-profile login bypass must be removed');
  assert.ok(
    loginSrc.includes('(import.meta.env.DEV || env.enableStaffDirectory) && showDevFixtures'),
    'Dev profile loader must be gated behind import.meta.env.DEV or explicit enableStaffDirectory opt-in',
  );
  assert.ok(loginSrc.includes('env.isProductionBuild && env.dataMode === \'connected\' && Boolean(env.enableStaffDirectory)'));
  assert.ok(loginSrc.includes("import('./connectedStaffDirectory')"));
  assert.ok(loginSrc.includes("data-login-mode={showConnectedStaffDirectory ? 'connected-directory'"));
  assert.ok(loginSrc.includes("showPasswordLabel={t('showPassword')}"));
  assert.ok(loginSrc.includes("hidePasswordLabel={t('hidePassword')}"));

  const workflowSrc = readRepoFile('.github/workflows/admin-pages.yml');
  assert.ok(workflowSrc.includes('VITE_OWBD_DATA_MODE: connected'));
  assert.ok(workflowSrc.includes("VITE_OWBD_ENABLE_STAFF_DIRECTORY: 'true'"));

  const viteSrc = readRepoFile('vite.config.ts');
  assert.ok(viteSrc.includes('exclude-dev-login-profiles-in-prod'));
  assert.ok(viteSrc.includes('Local fixture passwords never belong in any production bundle.'));
  assert.equal(viteSrc.includes('!enableStaffDirectory'), false);

  const previewProdEnv = resolveAppEnvironment({
    PROD: true,
    VITE_OWBD_DATA_MODE: 'fixtures',
    VITE_OWBD_ENABLE_STAFF_DIRECTORY: 'true',
    VITE_OWBD_API_BASE_URL: 'https://kxnwyeqyutuedowmrjll.supabase.co/functions/v1/owbd-api',
    VITE_OWBD_SUPABASE_PROJECT_REF: 'kxnwyeqyutuedowmrjll',
    VITE_OWBD_SUPABASE_URL: 'https://kxnwyeqyutuedowmrjll.supabase.co',
    VITE_OWBD_SUPABASE_ANON_KEY: 'sb_publishable_unit-test',
  });
  assert.equal(previewProdEnv.dataMode, 'connected');
  assert.equal(previewProdEnv.enableStaffDirectory, false);
  assert.equal(previewProdEnv.configurationError, null);

  const connectedProdEnv = resolveAppEnvironment({
    PROD: true,
    VITE_OWBD_DATA_MODE: 'connected',
    VITE_OWBD_ENABLE_STAFF_DIRECTORY: 'true',
    VITE_OWBD_API_BASE_URL: 'https://kxnwyeqyutuedowmrjll.supabase.co/functions/v1/owbd-api',
    VITE_OWBD_SUPABASE_PROJECT_REF: 'kxnwyeqyutuedowmrjll',
    VITE_OWBD_SUPABASE_URL: 'https://kxnwyeqyutuedowmrjll.supabase.co',
    VITE_OWBD_SUPABASE_ANON_KEY: 'sb_publishable_unit-test',
  });
  assert.equal(connectedProdEnv.dataMode, 'connected');
  assert.equal(connectedProdEnv.enableStaffDirectory, true);
  assert.equal(connectedProdEnv.simulationMode, false);

  // Fixture loginStaff validates synthetic dev passwords and rejects wrong passwords
  try {
    setRuntimeEnvironmentOverrideForTests(
      resolveAppEnvironment({
        PROD: false,
        VITE_OWBD_DATA_MODE: 'fixtures',
      }),
    );
    const options = getDevLoginProfileOptions();
    for (const opt of options) {
      const okRes = await adminApi.loginStaff(opt.email, opt.syntheticPassword);
      assert.equal(okRes.ok, true);
      assert.equal(okRes.data?.email, opt.email);
    }
    await assert.rejects(
      () => adminApi.loginStaff(options[0].email, 'WrongPassword#123'),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'INVALID_CREDENTIALS',
    );
  } finally {
    setRuntimeEnvironmentOverrideForTests(null);
  }

  // Verify 3-locale translations for all V2.3 redesign keys
  const newKeys = [
    'loginBrandHeading',
    'loginBrandSubtitle',
    'loginHighlightBdDesc',
    'loginHighlightRsDesc',
    'loginHighlightAdminDesc',
    'loginPreviewLabel',
    'loginDevAccountPlaceholder',
    'loginDevAccountHint',
  ] as const;

  for (const key of newKeys) {
    assert.ok(EN_TRANSLATIONS[key].trim().length > 0, `Missing EN key ${key}`);
    assert.match(BN_BD_TRANSLATIONS[key], /[\u0980-\u09FF]/, `Missing Bangla script on ${key}`);
    assert.match(SR_CYRL_RS_TRANSLATIONS[key], /[\u0400-\u04FF]/, `Missing Cyrillic script on ${key}`);
  }
});

test('V2.3 P04: env.ts rejects uppercase/lowercase sb_secret_ keys without emitting contiguous sb_secret_ marker in source or compiled bundle', () => {
  const envSrc = readRepoFile('src/app/configuration/env.ts');
  assert.equal(/sb_secret_/i.test(envSrc), false, 'env.ts must not contain contiguous sb_secret_ string that triggers pages.mjs');

  for (const badKey of ['sb_secret_abc123456', 'SB_SECRET_ABC123456', '  Sb_Secret_mixed  ']) {
    const res = resolveAppEnvironment({
      PROD: true,
      VITE_OWBD_API_BASE_URL: 'https://kxnwyeqyutuedowmrjll.supabase.co/functions/v1/owbd-api',
      VITE_OWBD_SUPABASE_ANON_KEY: badKey,
    });
    assert.equal(res.configurationErrorCode, 'FORBIDDEN_PRIVATE_KEY');
    assert.equal(res.supabaseAnonKey, '');
  }
});
