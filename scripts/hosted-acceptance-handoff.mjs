#!/usr/bin/env node
/**
 * ADM-121 Hosted Connected Acceptance Handoff Runner (FINAL V1.3 R3 / V4.6).
 *
 * Strictly fail-closed live acceptance harness for execution ONLY after the canonical
 * production Edge Function `/functions/v1/owbd-api` is deployed and authorized synthetic
 * staff test accounts are provisioned.
 *
 * Rules enforced (F02 / F03):
 * - Uses the single shared canonical 16-journey registry (`scripts/hosted-acceptance-registry.mjs`).
 * - Never executes against fixtures, candidate/staging/dev/test URLs, or unapproved hosts.
 * - Never embeds real or hardcoded credentials; requires authorized synthetic env vars.
 * - Directly executes 7 journeys (J01–J06, J15) validating canonical FINAL R3 envelopes,
 *   authoritative response DTO schemas, and exact BD/RS/SUPER_ADMIN actor scopes (not mere HTTP 200).
 * - Remaining 9 journeys (J07–J14, J16) require separately verified hosted execution evidence
 *   supplied by the backend acceptance owner; NEVER fabricates supplemental journey results.
 * - Never emits a passing evidence file unless all 16 mandatory journeys genuinely pass and
 *   satisfy `validateHostedAcceptanceEvidence(...)`.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import {
  MANDATORY_HOSTED_JOURNEYS,
} from './hosted-acceptance-registry.mjs';
import {
  APPROVED_SUPABASE_HOST,
  isApprovedProductionOrigin,
  validateHostedAcceptanceEvidence,
} from './release-gate.mjs';

export const HOSTED_ACCEPTANCE_JOURNEYS = MANDATORY_HOSTED_JOURNEYS;

const REQUIRED_SYNTHETIC_CREDENTIAL_VARS = [
  'OWBD_TEST_BD_EMAIL',
  'OWBD_TEST_BD_PASSWORD',
  'OWBD_TEST_RS_EMAIL',
  'OWBD_TEST_RS_PASSWORD',
  'OWBD_TEST_ADMIN_EMAIL',
  'OWBD_TEST_ADMIN_PASSWORD',
];

const FORBIDDEN_SUPPLEMENTAL_EVIDENCE =
  /\b(not yet executed|unexecuted|mock|fixture|placeholder|fabricated|manual pass|manual override|todo|skipped|stub|simulated offline)\b/i;

function isCanonicalApiEnvelope(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  if ('error' in raw && raw.error !== undefined) return false;
  const meta = raw.meta;
  if (
    !meta ||
    typeof meta !== 'object' ||
    Array.isArray(meta) ||
    meta.contractVersion !== '1.1' ||
    typeof meta.requestId !== 'string' ||
    meta.requestId.trim().length === 0 ||
    typeof meta.serverTime !== 'string' ||
    !Number.isFinite(Date.parse(meta.serverTime))
  ) {
    return false;
  }
  return raw.data !== null && typeof raw.data === 'object';
}

function isStructuredErrorEnvelope(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const err = raw.error;
  return Boolean(
    err &&
      typeof err === 'object' &&
      typeof err.code === 'string' &&
      err.code.trim().length > 0,
  );
}

function validateStaffAccessProjection(json, expected) {
  if (!isCanonicalApiEnvelope(json)) {
    return { ok: false, reason: 'non-canonical A78 envelope' };
  }
  const d = json.data;
  const status = String(d.status ?? '').toUpperCase();
  const accountType = String(d.accountType ?? d.actorType ?? '').toUpperCase();
  if (accountType === 'CITIZEN' || accountType === 'APPLICANT' || d.isStaff === false) {
    return { ok: false, reason: 'citizen/non-staff identity returned' };
  }
  if (status && status !== 'ACTIVE') {
    return { ok: false, reason: `inactive staff status (${status})` };
  }
  const expiresAt = typeof d.expiresAt === 'string' ? d.expiresAt : '';
  if (!expiresAt || !Number.isFinite(Date.parse(expiresAt)) || Date.parse(expiresAt) <= Date.now()) {
    return { ok: false, reason: 'missing or expired expiresAt' };
  }
  const office = String(d.office ?? '').toUpperCase();
  const activeRole = String(d.activeRole ?? d.role ?? '').toUpperCase();
  const workspaces = Array.isArray(d.authorizedWorkspaces)
    ? d.authorizedWorkspaces.map((w) => String(w).toLowerCase())
    : [];

  if (office !== expected.office) {
    return { ok: false, reason: `expected office=${expected.office}, received=${office || 'missing'}` };
  }
  if (!activeRole.startsWith(expected.rolePrefix)) {
    return { ok: false, reason: `expected role prefix ${expected.rolePrefix}, received=${activeRole || 'missing'}` };
  }
  if (!workspaces.includes(expected.workspace)) {
    return { ok: false, reason: `missing authorized workspace=${expected.workspace}` };
  }
  return { ok: true, office, activeRole, requestId: json.meta.requestId };
}

function validateQueueCollectionPayload(json) {
  if (!isCanonicalApiEnvelope(json)) {
    return { ok: false, reason: 'non-canonical queue envelope' };
  }
  const list = Array.isArray(json.data.items)
    ? json.data.items
    : Array.isArray(json.data.cases)
      ? json.data.cases
      : null;
  if (!list) {
    return { ok: false, reason: 'queue payload missing items/cases array' };
  }
  return { ok: true, count: list.length, requestId: json.meta.requestId };
}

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
            frontendVersion: String(env.OWBD_FRONTEND_VERSION ?? 'v4.6').trim(),
            backendVersion: String(env.OWBD_BACKEND_VERSION ?? '').trim(),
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
  const accessToken = typeof body?.access_token === 'string' ? body.access_token.trim() : '';
  const subjectId = typeof body?.user?.id === 'string' ? body.user.id.trim() : '';
  if (!response.ok || !accessToken || !subjectId) {
    throw new Error(`Managed sign-in failed or lacked verified subject identity for ${email}: HTTP ${response.status}`);
  }
  return { accessToken, subjectId };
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

function loadSupplementalResults(options, env) {
  if (Array.isArray(options.supplementalJourneyResults)) {
    return options.supplementalJourneyResults;
  }
  const filePath = String(env.OWBD_SUPPLEMENTAL_JOURNEY_EVIDENCE_PATH ?? '').trim();
  if (!filePath || !fs.existsSync(path.resolve(filePath))) {
    return [];
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(path.resolve(filePath), 'utf8'));
    return Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.testResults)
        ? parsed.testResults
        : [];
  } catch {
    return [];
  }
}

export async function runHostedAcceptanceHandoff(options = {}) {
  const env = options.env ?? process.env;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const outputPath = options.outputPath ?? env.OWBD_HOSTED_ACCEPTANCE_OUTPUT_PATH ?? '';
  const supplementalJourneyResults = loadSupplementalResults(options, env);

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
  const journeyMetaById = new Map(MANDATORY_HOSTED_JOURNEYS.map((j) => [j.id, j]));
  /** @type {Map<string, { id: string; name: string; status: 'PASS' | 'FAIL' | 'BLOCKED'; detail: string; executedAt?: string }>} */
  const results = new Map(
    MANDATORY_HOSTED_JOURNEYS.map((j) => [
      j.id,
      {
        id: j.id,
        name: j.name,
        status: 'BLOCKED',
        detail: j.automatedByRunner
          ? 'Not yet executed.'
          : 'Requires separately verified hosted backend acceptance evidence.',
      },
    ]),
  );

  // Accept ONLY validated non-runner supplemental evidence; never fabricate or overwrite runner-owned checks
  for (const item of supplementalJourneyResults) {
    if (!item || typeof item !== 'object' || typeof item.id !== 'string') continue;
    const meta = journeyMetaById.get(item.id);
    if (!meta || meta.automatedByRunner) continue;
    const detailText =
      typeof item.evidence === 'string' && item.evidence.trim()
        ? item.evidence.trim()
        : typeof item.detail === 'string'
          ? item.detail.trim()
          : '';
    const validTs =
      typeof item.executedAt === 'string' && Number.isFinite(Date.parse(item.executedAt));
    const validPass =
      item.status === 'PASS' &&
      item.passed !== false &&
      item.blocked !== true &&
      detailText.length >= 8 &&
      !FORBIDDEN_SUPPLEMENTAL_EVIDENCE.test(detailText) &&
      validTs;
    results.set(item.id, {
      id: item.id,
      name: meta.name,
      status: validPass ? 'PASS' : item.status === 'FAIL' ? 'FAIL' : 'BLOCKED',
      detail: validPass
        ? detailText
        : `Supplemental evidence for ${item.id} rejected (explicit PASS, real execution detail, and valid executedAt required).`,
      ...(validTs ? { executedAt: item.executedAt } : {}),
    });
  }

  const nowIso = () => new Date().toISOString();
  const tokens = { bd: '', rs: '', admin: '' };
  try {
    const bdSign = await signInManagedAccount(
      cfg.supabaseUrl,
      cfg.anonKey,
      cfg.credentials.bd.email,
      cfg.credentials.bd.password,
      fetchImpl,
    );
    const rsSign = await signInManagedAccount(
      cfg.supabaseUrl,
      cfg.anonKey,
      cfg.credentials.rs.email,
      cfg.credentials.rs.password,
      fetchImpl,
    );
    const adminSign = await signInManagedAccount(
      cfg.supabaseUrl,
      cfg.anonKey,
      cfg.credentials.admin.email,
      cfg.credentials.admin.password,
      fetchImpl,
    );
    tokens.bd = bdSign.accessToken;
    tokens.rs = rsSign.accessToken;
    tokens.admin = adminSign.accessToken;

    const [bdAccess, rsAccess, adminAccess] = await Promise.all([
      callApi(cfg.apiBaseUrl, cfg.anonKey, tokens.bd, 'GET', '/session/access', undefined, fetchImpl),
      callApi(cfg.apiBaseUrl, cfg.anonKey, tokens.rs, 'GET', '/session/access', undefined, fetchImpl),
      callApi(cfg.apiBaseUrl, cfg.anonKey, tokens.admin, 'GET', '/session/access', undefined, fetchImpl),
    ]);

    const bdScope =
      bdAccess.status === 200
        ? validateStaffAccessProjection(bdAccess.json, { office: 'BD', rolePrefix: 'BD_', workspace: 'bangladesh' })
        : { ok: false, reason: `HTTP ${bdAccess.status}` };
    const rsScope =
      rsAccess.status === 200
        ? validateStaffAccessProjection(rsAccess.json, { office: 'RS', rolePrefix: 'RS_', workspace: 'serbia' })
        : { ok: false, reason: `HTTP ${rsAccess.status}` };
    const adminScope =
      adminAccess.status === 200
        ? validateStaffAccessProjection(adminAccess.json, { office: 'GLOBAL', rolePrefix: 'SUPER_ADMIN', workspace: 'administration' })
        : { ok: false, reason: `HTTP ${adminAccess.status}` };

    const authOk = bdScope.ok && rsScope.ok && adminScope.ok;
    results.set('J01_MANAGED_STAFF_SIGN_IN', {
      id: 'J01_MANAGED_STAFF_SIGN_IN',
      name: journeyMetaById.get('J01_MANAGED_STAFF_SIGN_IN').name,
      status: authOk ? 'PASS' : 'FAIL',
      detail: authOk
        ? `Verified A74+A78 canonical envelopes and scopes: BD(${bdScope.activeRole}, req=${bdScope.requestId}), RS(${rsScope.activeRole}, req=${rsScope.requestId}), ADMIN(${adminScope.activeRole}, req=${adminScope.requestId}).`
        : `A78 validation failed: bd=${bdScope.ok ? 'ok' : bdScope.reason}; rs=${rsScope.ok ? 'ok' : rsScope.reason}; admin=${adminScope.ok ? 'ok' : adminScope.reason}.`,
      executedAt: nowIso(),
    });

    if (authOk) {
      const [bdQueue, rsQueue, adminConfig, wrongBdToRs, wrongRsToBd, wrongBdToAdmin] =
        await Promise.all([
          callApi(cfg.apiBaseUrl, cfg.anonKey, tokens.bd, 'GET', '/bd/queue', undefined, fetchImpl),
          callApi(cfg.apiBaseUrl, cfg.anonKey, tokens.rs, 'GET', '/rs/queue', undefined, fetchImpl),
          callApi(cfg.apiBaseUrl, cfg.anonKey, tokens.admin, 'GET', '/admin/config/overview', undefined, fetchImpl),
          callApi(cfg.apiBaseUrl, cfg.anonKey, tokens.bd, 'GET', '/rs/queue', undefined, fetchImpl),
          callApi(cfg.apiBaseUrl, cfg.anonKey, tokens.rs, 'GET', '/bd/queue', undefined, fetchImpl),
          callApi(cfg.apiBaseUrl, cfg.anonKey, tokens.bd, 'GET', '/admin/config/overview', undefined, fetchImpl),
        ]);

      const bdQueueCheck =
        bdQueue.status === 200
          ? validateQueueCollectionPayload(bdQueue.json)
          : { ok: false, reason: `HTTP ${bdQueue.status}` };
      const rsQueueCheck =
        rsQueue.status === 200
          ? validateQueueCollectionPayload(rsQueue.json)
          : { ok: false, reason: `HTTP ${rsQueue.status}` };
      const adminOverviewOk =
        adminConfig.status === 200 && isCanonicalApiEnvelope(adminConfig.json);

      results.set('J02_BD_WORKSPACE_ACCESS', {
        id: 'J02_BD_WORKSPACE_ACCESS',
        name: journeyMetaById.get('J02_BD_WORKSPACE_ACCESS').name,
        status: bdQueueCheck.ok ? 'PASS' : 'FAIL',
        detail: bdQueueCheck.ok
          ? `GET /bd/queue HTTP 200 canonical envelope verified (${bdQueueCheck.count} records, req=${bdQueueCheck.requestId}).`
          : `GET /bd/queue schema/status check failed (${bdQueueCheck.reason}).`,
        executedAt: nowIso(),
      });
      results.set('J03_RS_WORKSPACE_ACCESS', {
        id: 'J03_RS_WORKSPACE_ACCESS',
        name: journeyMetaById.get('J03_RS_WORKSPACE_ACCESS').name,
        status: rsQueueCheck.ok ? 'PASS' : 'FAIL',
        detail: rsQueueCheck.ok
          ? `GET /rs/queue HTTP 200 canonical envelope verified (${rsQueueCheck.count} records, req=${rsQueueCheck.requestId}).`
          : `GET /rs/queue schema/status check failed (${rsQueueCheck.reason}).`,
        executedAt: nowIso(),
      });
      results.set('J04_SUPER_ADMIN_ACCESS', {
        id: 'J04_SUPER_ADMIN_ACCESS',
        name: journeyMetaById.get('J04_SUPER_ADMIN_ACCESS').name,
        status: adminOverviewOk ? 'PASS' : 'FAIL',
        detail: adminOverviewOk
          ? `GET /admin/config/overview HTTP 200 canonical envelope verified (req=${adminConfig.json.meta.requestId}).`
          : `GET /admin/config/overview failed (HTTP ${adminConfig.status}, canonical envelope required).`,
        executedAt: nowIso(),
      });

      const denialOk =
        wrongBdToRs.status === 403 &&
        isStructuredErrorEnvelope(wrongBdToRs.json) &&
        wrongRsToBd.status === 403 &&
        isStructuredErrorEnvelope(wrongRsToBd.json) &&
        wrongBdToAdmin.status === 403 &&
        isStructuredErrorEnvelope(wrongBdToAdmin.json);
      results.set('J05_WRONG_OFFICE_DENIAL', {
        id: 'J05_WRONG_OFFICE_DENIAL',
        name: journeyMetaById.get('J05_WRONG_OFFICE_DENIAL').name,
        status: denialOk ? 'PASS' : 'FAIL',
        detail: `Cross-office denial checks: BD->RS HTTP ${wrongBdToRs.status} (${wrongBdToRs.json?.error?.code ?? 'no-code'}), RS->BD HTTP ${wrongRsToBd.status} (${wrongRsToBd.json?.error?.code ?? 'no-code'}), BD->ADMIN HTTP ${wrongBdToAdmin.status} (${wrongBdToAdmin.json?.error?.code ?? 'no-code'}).`,
        executedAt: nowIso(),
      });

      results.set('J06_AUTHORITATIVE_QUEUES', {
        id: 'J06_AUTHORITATIVE_QUEUES',
        name: journeyMetaById.get('J06_AUTHORITATIVE_QUEUES').name,
        status: bdQueueCheck.ok && rsQueueCheck.ok ? 'PASS' : 'FAIL',
        detail:
          bdQueueCheck.ok && rsQueueCheck.ok
            ? `Authoritative queues verified: BD(${bdQueueCheck.count} items), RS(${rsQueueCheck.count} items) with canonical FINAL R3 envelopes.`
            : `Queue verification failed: bd=${bdQueueCheck.ok ? 'ok' : bdQueueCheck.reason}, rs=${rsQueueCheck.ok ? 'ok' : rsQueueCheck.reason}.`,
        executedAt: nowIso(),
      });
    }

    // J15: Canonical A77 file-grant revocation ({} -> { data: { accepted: true }, meta }) + managed provider logout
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
    const a77Canonical =
      revokeRes.status === 200 &&
      isCanonicalApiEnvelope(revokeRes.json) &&
      revokeRes.json.data.accepted === true;
    const logoutOk = a77Canonical && providerLogoutRes.ok;
    results.set('J15_LOGOUT_AND_GRANT_REVOCATION', {
      id: 'J15_LOGOUT_AND_GRANT_REVOCATION',
      name: journeyMetaById.get('J15_LOGOUT_AND_GRANT_REVOCATION').name,
      status: logoutOk ? 'PASS' : 'FAIL',
      detail: `A77 POST /session/revoke-file-grants HTTP ${revokeRes.status}, canonicalAccepted=${String(a77Canonical)}, providerLogout HTTP ${providerLogoutRes.status}.`,
      executedAt: nowIso(),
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
    backendVersion: cfg.backendVersion || 'UNCONFIRMED_BACKEND_VERSION',
    approvedEndpoint: cfg.apiBaseUrl,
    executionId: `adm121-${Date.now()}`,
    executedAt: nowIso(),
    authVerified,
    functionalPassed: allPassed,
    testResults,
  };

  if (allPassed) {
    const check = validateHostedAcceptanceEvidence(evidence, cfg.apiBaseUrl, cfg.sourceCommit, {
      expectedFrontendVersion: cfg.frontendVersion,
      expectedBackendVersion: cfg.backendVersion,
    });
    if (!check.ok) {
      return {
        passed: false,
        blocked: true,
        errors: [check.reason ?? 'Generated evidence failed release-gate validation.'],
        evidence,
      };
    }
    if (outputPath) {
      fs.mkdirSync(path.dirname(path.resolve(outputPath)), { recursive: true });
      fs.writeFileSync(path.resolve(outputPath), JSON.stringify(evidence, null, 2), 'utf8');
    }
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
      console.log('ADM-121 Hosted Acceptance PASSED (16/16 mandatory journeys verified live).');
    })
    .catch((err) => {
      console.error(`ADM-121 Hosted Acceptance crashed: ${err instanceof Error ? err.message : String(err)}`);
      process.exit(1);
    });
}
