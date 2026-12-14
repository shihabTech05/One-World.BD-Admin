#!/usr/bin/env node
/**
 * ADM-121 Hosted Connected Acceptance Handoff Runner (FINAL V1.3 R3 / V4.5).
 *
 * Strictly fail-closed live acceptance harness for execution ONLY after the canonical
 * production Edge Function `/functions/v1/owbd-api` is deployed and authorized synthetic
 * staff test accounts are provisioned.
 *
 * Rules enforced:
 * - Never executes against fixtures, candidate/staging/dev/test URLs, or unapproved hosts.
 * - Never embeds real or hardcoded credentials; requires authorized synthetic env vars.
 * - Never fabricates passing evidence when live endpoints return HTTP 404 or any step fails.
 * - Emits commit-bound, endpoint-bound hosted acceptance evidence compatible with
 *   `scripts/release-gate.mjs` only when live execution genuinely succeeds.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import {
  APPROVED_SUPABASE_HOST,
  isApprovedProductionOrigin,
  validateHostedAcceptanceEvidence,
} from './release-gate.mjs';

export const HOSTED_ACCEPTANCE_JOURNEYS = [
  {
    id: 'J01_MANAGED_STAFF_SIGN_IN',
    name: 'Managed staff sign-in (A74 password grant + A78 /session/access)',
    operations: ['A74', 'A78'],
    automatedByRunner: true,
  },
  {
    id: 'J02_BD_WORKSPACE_ACCESS',
    name: 'Bangladesh Office authorized workspace access',
    operations: ['A78', 'A21'],
    automatedByRunner: true,
  },
  {
    id: 'J03_RS_WORKSPACE_ACCESS',
    name: 'Serbia Office authorized workspace access',
    operations: ['A78', 'A31'],
    automatedByRunner: true,
  },
  {
    id: 'J04_SUPER_ADMIN_ACCESS',
    name: 'Super Admin authorized workspace access',
    operations: ['A78', 'A67'],
    automatedByRunner: true,
  },
  {
    id: 'J05_WRONG_OFFICE_DENIAL',
    name: 'Wrong-office workspace denial (HTTP 403 FORBIDDEN)',
    operations: ['A21', 'A31', 'A67'],
    automatedByRunner: true,
  },
  {
    id: 'J06_AUTHORITATIVE_QUEUES',
    name: 'Authoritative Bangladesh and Serbia queue retrieval',
    operations: ['A21', 'A31'],
    automatedByRunner: true,
  },
  {
    id: 'J07_ASSISTED_APPLICATION',
    name: 'Staff-created Bangladesh assisted application draft, preview, and finalize',
    operations: ['A01', 'A02', 'A07', 'A08'],
    automatedByRunner: false,
  },
  {
    id: 'J08_PRIVATE_DOCUMENT_LIFECYCLE',
    name: 'Private document binary upload (SHA-256) and opaque grant streaming',
    operations: ['A04', 'A05', 'A50', 'A71'],
    automatedByRunner: false,
  },
  {
    id: 'J09_SIMULATED_PAYMENTS',
    name: 'Approved simulated payment order, attempt, settlement, and receipt',
    operations: ['A09', 'A10', 'A12', 'A14'],
    automatedByRunner: false,
  },
  {
    id: 'J10_EVIDENCE_REQUEST_RESOLUTION',
    name: 'Structured FM15 evidence request issuance and response resolution',
    operations: ['A26', 'A28'],
    automatedByRunner: false,
  },
  {
    id: 'J11_CROSS_OFFICE_TRANSFER',
    name: 'Bangladesh-to-Serbia transfer handoff and Serbia receipt acknowledgement',
    operations: ['A29', 'A30'],
    automatedByRunner: false,
  },
  {
    id: 'J12_SERBIA_INSPECTION_DECISION',
    name: 'Serbia employer linking, 30-criterion inspection, FM19 access, lock, and decision',
    operations: ['A32', 'A34', 'A35', 'A37', 'A38', 'A40', 'A42'],
    automatedByRunner: false,
  },
  {
    id: 'J13_REPORT_RELEASE_DISTRIBUTION',
    name: 'Canonical EN/BN verification report render, preview, release, and distribution',
    operations: ['A45', 'A46', 'A47', 'A51'],
    automatedByRunner: false,
  },
  {
    id: 'J14_CITIZEN_VISIBILITY_SYNC',
    name: 'Released report visibility and withdrawal status synchronization',
    operations: ['A80', 'A48'],
    automatedByRunner: false,
  },
  {
    id: 'J15_LOGOUT_AND_GRANT_REVOCATION',
    name: 'Authoritative A77 file-grant revocation ({} -> { accepted: true }) and provider sign-out',
    operations: ['A77', 'A50', 'A71'],
    automatedByRunner: true,
  },
  {
    id: 'J16_PERSISTENT_SQL_VERIFICATION',
    name: 'Persistent PostgreSQL relational state verification for committed workflow records',
    operations: ['A60'],
    automatedByRunner: false,
  },
];

const REQUIRED_SYNTHETIC_CREDENTIAL_VARS = [
  'OWBD_TEST_BD_EMAIL',
  'OWBD_TEST_BD_PASSWORD',
  'OWBD_TEST_RS_EMAIL',
  'OWBD_TEST_RS_PASSWORD',
  'OWBD_TEST_ADMIN_EMAIL',
  'OWBD_TEST_ADMIN_PASSWORD',
];

export function validateHostedHandoffConfig(env = process.env) {
  /** @type {string[]} */
  const errors = [];

  if (String(env.VITE_OWBD_DATA_MODE ?? '').trim().toLowerCase() === 'fixtures') {
    errors.push(
      'FIXTURE_MODE_FORBIDDEN: ADM-121 hosted acceptance cannot run in fixtures mode.',
    );
  }

  const apiBaseUrl = String(env.VITE_OWBD_API_BASE_URL ?? '').trim();
  const apiOriginCheck = isApprovedProductionOrigin(apiBaseUrl, 'api');
  if (!apiOriginCheck.ok) {
    errors.push(`VITE_OWBD_API_BASE_URL invalid: ${apiOriginCheck.reason}`);
  }

  const supabaseUrlRaw = String(
    env.VITE_OWBD_SUPABASE_URL ??
      (apiOriginCheck.ok && new URL(apiOriginCheck.normalized).hostname === APPROVED_SUPABASE_HOST
        ? `https://${APPROVED_SUPABASE_HOST}`
        : ''),
  ).trim();
  const authOriginCheck = isApprovedProductionOrigin(supabaseUrlRaw, 'auth');
  if (!authOriginCheck.ok) {
    errors.push(`VITE_OWBD_SUPABASE_URL invalid: ${authOriginCheck.reason}`);
  }

  const anonKey = String(env.VITE_OWBD_SUPABASE_ANON_KEY ?? '').trim();
  if (!anonKey) {
    errors.push('VITE_OWBD_SUPABASE_ANON_KEY is required for live managed staff authentication.');
  } else if (/sb_secret_/i.test(anonKey)) {
    errors.push('VITE_OWBD_SUPABASE_ANON_KEY contains a forbidden sb_secret_ key.');
  }

  const sourceCommit = String(env.EXPECTED_SOURCE_COMMIT ?? env.GITHUB_SHA ?? '').trim();
  if (!/^[0-9a-f]{7,40}$/i.test(sourceCommit)) {
    errors.push(
      'EXPECTED_SOURCE_COMMIT (or GITHUB_SHA) must be a valid 7-40 character git commit SHA.',
    );
  }

  for (const key of REQUIRED_SYNTHETIC_CREDENTIAL_VARS) {
    if (!String(env[key] ?? '').trim()) {
      errors.push(`Missing required authorized synthetic test credential env var: ${key}.`);
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    config:
      errors.length === 0
        ? {
            apiBaseUrl: apiOriginCheck.normalized,
            supabaseUrl: authOriginCheck.normalized.replace(/\/auth\/v1$/i, ''),
            anonKey,
            sourceCommit,
            frontendVersion: String(env.OWBD_FRONTEND_VERSION ?? 'v4.5').trim(),
            backendVersion: String(env.OWBD_BACKEND_VERSION ?? 'owbd-api-live').trim(),
            credentials: {
              bd: {
                email: String(env.OWBD_TEST_BD_EMAIL).trim(),
                password: String(env.OWBD_TEST_BD_PASSWORD),
              },
              rs: {
                email: String(env.OWBD_TEST_RS_EMAIL).trim(),
                password: String(env.OWBD_TEST_RS_PASSWORD),
              },
              admin: {
                email: String(env.OWBD_TEST_ADMIN_EMAIL).trim(),
                password: String(env.OWBD_TEST_ADMIN_PASSWORD),
              },
            },
          }
        : null,
  };
}

async function signInManagedAccount(supabaseUrl, anonKey, email, password, fetchImpl) {
  const response = await fetchImpl(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    redirect: 'error',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      apikey: anonKey,
    },
    body: JSON.stringify({ email, password }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body || typeof body.access_token !== 'string' || !body.access_token.trim()) {
    throw new Error(`Managed sign-in failed for ${email}: HTTP ${response.status}`);
  }
  return body.access_token.trim();
}

async function callApi(apiBaseUrl, anonKey, accessToken, method, route, body, fetchImpl) {
  const response = await fetchImpl(`${apiBaseUrl}${route}`, {
    method,
    redirect: 'error',
    headers: {
      Accept: 'application/json',
      apikey: anonKey,
      Authorization: `Bearer ${accessToken}`,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const json = await response.json().catch(() => null);
  return { status: response.status, json };
}

export async function runHostedAcceptanceHandoff(options = {}) {
  const env = options.env ?? process.env;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const outputPath = options.outputPath ?? env.OWBD_HOSTED_ACCEPTANCE_OUTPUT_PATH ?? '';
  const supplementalJourneyResults = Array.isArray(options.supplementalJourneyResults)
    ? options.supplementalJourneyResults
    : [];

  const validation = validateHostedHandoffConfig(env);
  if (!validation.ok || !validation.config) {
    return {
      passed: false,
      blocked: true,
      errors: validation.errors,
      evidence: null,
    };
  }

  const cfg = validation.config;
  /** @type {Map<string, { id: string; name: string; status: 'PASS' | 'FAIL' | 'BLOCKED'; detail: string }>} */
  const results = new Map(
    HOSTED_ACCEPTANCE_JOURNEYS.map((j) => [
      j.id,
      {
        id: j.id,
        name: j.name,
        status: 'BLOCKED',
        detail: j.automatedByRunner
          ? 'Not yet executed.'
          : 'Requires live workflow execution against deployed owbd-api & persistent SQL verification.',
      },
    ]),
  );

  for (const item of supplementalJourneyResults) {
    if (item && typeof item.id === 'string' && results.has(item.id)) {
      results.set(item.id, {
        id: item.id,
        name: results.get(item.id).name,
        status: item.status === 'PASS' ? 'PASS' : item.status === 'FAIL' ? 'FAIL' : 'BLOCKED',
        detail: String(item.detail ?? ''),
      });
    }
  }

  const tokens = { bd: '', rs: '', admin: '' };
  try {
    tokens.bd = await signInManagedAccount(
      cfg.supabaseUrl,
      cfg.anonKey,
      cfg.credentials.bd.email,
      cfg.credentials.bd.password,
      fetchImpl,
    );
    tokens.rs = await signInManagedAccount(
      cfg.supabaseUrl,
      cfg.anonKey,
      cfg.credentials.rs.email,
      cfg.credentials.rs.password,
      fetchImpl,
    );
    tokens.admin = await signInManagedAccount(
      cfg.supabaseUrl,
      cfg.anonKey,
      cfg.credentials.admin.email,
      cfg.credentials.admin.password,
      fetchImpl,
    );

    const [bdAccess, rsAccess, adminAccess] = await Promise.all([
      callApi(cfg.apiBaseUrl, cfg.anonKey, tokens.bd, 'GET', '/session/access', undefined, fetchImpl),
      callApi(cfg.apiBaseUrl, cfg.anonKey, tokens.rs, 'GET', '/session/access', undefined, fetchImpl),
      callApi(cfg.apiBaseUrl, cfg.anonKey, tokens.admin, 'GET', '/session/access', undefined, fetchImpl),
    ]);

    const authOk = bdAccess.status === 200 && rsAccess.status === 200 && adminAccess.status === 200;
    results.set('J01_MANAGED_STAFF_SIGN_IN', {
      id: 'J01_MANAGED_STAFF_SIGN_IN',
      name: results.get('J01_MANAGED_STAFF_SIGN_IN').name,
      status: authOk ? 'PASS' : 'FAIL',
      detail: `A78 statuses: bd=${bdAccess.status}, rs=${rsAccess.status}, admin=${adminAccess.status}`,
    });

    if (authOk) {
      const [bdQueue, rsQueue, adminConfig, wrongOfficeRs] = await Promise.all([
        callApi(cfg.apiBaseUrl, cfg.anonKey, tokens.bd, 'GET', '/bd/queue', undefined, fetchImpl),
        callApi(cfg.apiBaseUrl, cfg.anonKey, tokens.rs, 'GET', '/rs/queue', undefined, fetchImpl),
        callApi(cfg.apiBaseUrl, cfg.anonKey, tokens.admin, 'GET', '/admin/config/overview', undefined, fetchImpl),
        callApi(cfg.apiBaseUrl, cfg.anonKey, tokens.bd, 'GET', '/rs/queue', undefined, fetchImpl),
      ]);

      results.set('J02_BD_WORKSPACE_ACCESS', {
        id: 'J02_BD_WORKSPACE_ACCESS',
        name: results.get('J02_BD_WORKSPACE_ACCESS').name,
        status: bdQueue.status === 200 ? 'PASS' : 'FAIL',
        detail: `GET /bd/queue -> HTTP ${bdQueue.status}`,
      });
      results.set('J03_RS_WORKSPACE_ACCESS', {
        id: 'J03_RS_WORKSPACE_ACCESS',
        name: results.get('J03_RS_WORKSPACE_ACCESS').name,
        status: rsQueue.status === 200 ? 'PASS' : 'FAIL',
        detail: `GET /rs/queue -> HTTP ${rsQueue.status}`,
      });
      results.set('J04_SUPER_ADMIN_ACCESS', {
        id: 'J04_SUPER_ADMIN_ACCESS',
        name: results.get('J04_SUPER_ADMIN_ACCESS').name,
        status: adminConfig.status === 200 ? 'PASS' : 'FAIL',
        detail: `GET /admin/config/overview -> HTTP ${adminConfig.status}`,
      });
      results.set('J05_WRONG_OFFICE_DENIAL', {
        id: 'J05_WRONG_OFFICE_DENIAL',
        name: results.get('J05_WRONG_OFFICE_DENIAL').name,
        status: wrongOfficeRs.status === 403 ? 'PASS' : 'FAIL',
        detail: `BD actor GET /rs/queue -> HTTP ${wrongOfficeRs.status} (expected 403)`,
      });
      results.set('J06_AUTHORITATIVE_QUEUES', {
        id: 'J06_AUTHORITATIVE_QUEUES',
        name: results.get('J06_AUTHORITATIVE_QUEUES').name,
        status: bdQueue.status === 200 && rsQueue.status === 200 ? 'PASS' : 'FAIL',
        detail: `BD queue=${bdQueue.status}, RS queue=${rsQueue.status}`,
      });
    }

    // J15: Canonical A77 file-grant revocation ({} -> { accepted: true }) + provider logout
    const revokeRes = await callApi(
      cfg.apiBaseUrl,
      cfg.anonKey,
      tokens.bd,
      'POST',
      '/session/revoke-file-grants',
      {},
      fetchImpl,
    );
    const providerLogoutRes = await fetchImpl(`${cfg.supabaseUrl}/auth/v1/logout?scope=local`, {
      method: 'POST',
      redirect: 'error',
      headers: {
        apikey: cfg.anonKey,
        Authorization: `Bearer ${tokens.bd}`,
      },
    });
    const acceptedFlag = revokeRes.json?.data?.accepted === true;
    const logoutOk =
      revokeRes.status === 200 && acceptedFlag && providerLogoutRes.ok;
    results.set('J15_LOGOUT_AND_GRANT_REVOCATION', {
      id: 'J15_LOGOUT_AND_GRANT_REVOCATION',
      name: results.get('J15_LOGOUT_AND_GRANT_REVOCATION').name,
      status: logoutOk ? 'PASS' : 'FAIL',
      detail: `A77 status=${revokeRes.status}, accepted=${String(acceptedFlag)}, providerLogout=${providerLogoutRes.status}`,
    });
  } catch (err) {
    return {
      passed: false,
      blocked: true,
      errors: [err instanceof Error ? err.message : String(err)],
      evidence: null,
    };
  }

  const testResults = Array.from(results.values());
  const allPassed = testResults.every((r) => r.status === 'PASS');
  const authVerified = results.get('J01_MANAGED_STAFF_SIGN_IN')?.status === 'PASS';

  const evidence = {
    sourceCommit: cfg.sourceCommit,
    frontendVersion: cfg.frontendVersion,
    backendVersion: cfg.backendVersion,
    approvedEndpoint: cfg.apiBaseUrl,
    executionId: `adm121-${Date.now()}`,
    executedAt: new Date().toISOString(),
    authVerified,
    functionalPassed: allPassed,
    testResults,
  };

  if (allPassed && outputPath) {
    const check = validateHostedAcceptanceEvidence(evidence, cfg.apiBaseUrl, cfg.sourceCommit);
    if (!check.ok) {
      return {
        passed: false,
        blocked: true,
        errors: [check.reason ?? 'Generated evidence failed release-gate validation.'],
        evidence,
      };
    }
    fs.mkdirSync(path.dirname(path.resolve(outputPath)), { recursive: true });
    fs.writeFileSync(path.resolve(outputPath), JSON.stringify(evidence, null, 2), 'utf8');
  }

  return {
    passed: allPassed,
    blocked: !allPassed,
    errors: testResults
      .filter((r) => r.status !== 'PASS')
      .map((r) => `${r.id} [${r.status}]: ${r.detail}`),
    evidence,
  };
}

const isDirectExecution =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);

if (isDirectExecution) {
  runHostedAcceptanceHandoff()
    .then((result) => {
      if (!result.passed) {
        console.error('ADM-121 Hosted Acceptance BLOCKED/FAILED:');
        for (const err of result.errors) {
          console.error(`  - ${err}`);
        }
        process.exit(1);
      }
      console.log('ADM-121 Hosted Acceptance PASSED (16/16 journeys verified live).');
    })
    .catch((err) => {
      console.error(`ADM-121 Hosted Acceptance crashed: ${err instanceof Error ? err.message : String(err)}`);
      process.exit(1);
    });
}
