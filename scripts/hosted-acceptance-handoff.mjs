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

const FORBIDDEN_VERSION_VALUES =
  /^(unknown|tbd|todo|none|n\/a|placeholder|mock|fixture|manual|test-only|unconfirmed.*|pending.*)$/i;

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

function isStructuredErrorEnvelope(raw, expectedCode) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const err = raw.error;
  return Boolean(
    err &&
      typeof err === 'object' &&
      typeof err.code === 'string' &&
      err.code.trim().length > 0 &&
      (!expectedCode || err.code === expectedCode),
  );
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STAFF_SCOPE = Object.freeze({
  BD: ['BD_INTAKE', 'BD_REVIEWER', 'BD_LEAD'],
  RS: ['RS_INTAKE', 'RS_LEAD', 'RS_INSPECTOR', 'RS_DECIDER', 'RS_RELEASER'],
  ADMIN: ['SUPER_ADMIN'],
});
const QUEUE_ROUTES = Object.freeze({bd:'/bd/queue?locale=EN',rs:'/rs/queue?locale=EN',admin:'/admin/config/settings?locale=EN'});
function validateStaffAccessProjection(json, expected) {
  if (!isCanonicalApiEnvelope(json)) return {ok:false,reason:'non-canonical A78 envelope'};
  const d = json.data;
  // R3 A78 returns AccessView, NOT the frontend StaffSession view model.
  // Bind its authoritative subject to the managed provider response; never infer roles
  // from an email address, a client-selected role, or user-editable metadata.
  if (!UUID.test(d.subjectId ?? '') || d.subjectId !== expected.subjectId) return {ok:false,reason:'A78 subject does not match managed identity'};
  if (!Array.isArray(d.activeRoles) || d.activeRoles.length === 0 || !d.activeRoles.every(r => STAFF_SCOPE[expected.workspace].includes(r))) return {ok:false,reason:'unexpected or non-staff A78 active roles'};
  if (!Array.isArray(d.officeIds) || d.officeIds.length !== 1 || !UUID.test(d.officeIds[0])) return {ok:false,reason:'missing or ambiguous A78 office scope'};
  if (!Array.isArray(d.allowedWorkspaces) || d.allowedWorkspaces.length !== 1 || d.allowedWorkspaces[0] !== expected.workspace) return {ok:false,reason:'unexpected A78 workspace scope'};
  if (d.assurance !== 'AAL1' || d.deviceVerified !== false || d.networkVerified !== false || !Array.isArray(d.allowedActions) || !d.allowedActions.includes('A78') || !d.allowedActions.includes('A77')) return {ok:false,reason:'incomplete canonical A78 managed access projection'};
  if (d.effectiveContext !== undefined && d.effectiveContext !== 'INDIVIDUAL') return {ok:false,reason:'non-staff A78 context'};
  if (d.allowedContexts !== undefined && (!Array.isArray(d.allowedContexts) || d.allowedContexts.length !== 1 || d.allowedContexts[0] !== 'INDIVIDUAL')) return {ok:false,reason:'unexpected staff context entitlement'};
  return {ok:true, officeId:d.officeIds[0], activeRoles:d.activeRoles, requestId:json.meta.requestId};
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
            frontendVersion: String(env.OWBD_FRONTEND_VERSION ?? 'v4.8.0').trim(),
            backendVersion: String(env.OWBD_BACKEND_VERSION ?? '').trim(),
            testFileId: String(env.OWBD_TEST_FILE_ID ?? '').trim(),
            testFilePurpose: String(env.OWBD_TEST_FILE_PURPOSE ?? 'INTAKE').trim(),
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
    return {
      ok: true,
      results: options.supplementalJourneyResults,
      metadata: null,
    };
  }
  if (options.supplementalEvidenceBundle !== undefined) {
    const bundle = options.supplementalEvidenceBundle;
    if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle)) {
      return {
        ok: false,
        error: 'SUPPLEMENTAL_EVIDENCE_INVALID_FORMAT: supplementalEvidenceBundle must be a JSON object.',
      };
    }
    return {
      ok: true,
      results: Array.isArray(bundle.testResults) ? bundle.testResults : null,
      metadata: bundle,
    };
  }
  const filePath = String(env.OWBD_SUPPLEMENTAL_JOURNEY_EVIDENCE_PATH ?? '').trim();
  if (!filePath) {
    return { ok: true, results: [], metadata: null };
  }
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile() || fs.statSync(resolved).size === 0) {
    return {
      ok: false,
      error: `SUPPLEMENTAL_EVIDENCE_FILE_MISSING: Configured OWBD_SUPPLEMENTAL_JOURNEY_EVIDENCE_PATH does not exist or is empty (${filePath}).`,
    };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(resolved, 'utf8'));
    if (Array.isArray(parsed)) {
      return { ok: true, results: parsed, metadata: null };
    }
    if (parsed && typeof parsed === 'object') {
      return {
        ok: true,
        results: Array.isArray(parsed.testResults) ? parsed.testResults : null,
        metadata: parsed,
      };
    }
    return {
      ok: false,
      error: 'SUPPLEMENTAL_EVIDENCE_INVALID_FORMAT: Supplemental evidence file must contain a JSON array or bound evidence bundle object.',
    };
  } catch {
    return {
      ok: false,
      error: `SUPPLEMENTAL_EVIDENCE_INVALID_JSON: Malformed JSON in OWBD_SUPPLEMENTAL_JOURNEY_EVIDENCE_PATH (${filePath}).`,
    };
  }
}

function validateSupplementalBundleMetadata(metadata, cfg) {
  const errors = [];
  if (!metadata) return errors;

  if (
    metadata.passed === false ||
    metadata.blocked === true ||
    metadata.manualPass === true ||
    metadata.manualOverride === true ||
    (typeof metadata.status === 'string' && metadata.status.trim().toUpperCase() !== 'PASS')
  ) {
    errors.push(
      'SUPPLEMENTAL_CONTRADICTORY_STATUS: Supplemental evidence bundle contains failure, blocked, or manual-override flags.',
    );
  }

  const commit = typeof metadata.sourceCommit === 'string' ? metadata.sourceCommit.trim() : '';
  if (!commit || commit.toLowerCase() !== cfg.sourceCommit.toLowerCase()) {
    errors.push(
      `SUPPLEMENTAL_COMMIT_MISMATCH: Supplemental bundle sourceCommit (${commit || 'missing'}) does not match expected commit (${cfg.sourceCommit}).`,
    );
  }

  const endpoint =
    typeof metadata.approvedEndpoint === 'string'
      ? metadata.approvedEndpoint.trim().replace(/\/+$/, '')
      : '';
  if (!endpoint || endpoint !== cfg.apiBaseUrl) {
    errors.push(
      `SUPPLEMENTAL_ENDPOINT_MISMATCH: Supplemental bundle approvedEndpoint (${endpoint || 'missing'}) does not match ${cfg.apiBaseUrl}.`,
    );
  }

  const bundleBackendVersion =
    typeof metadata.backendVersion === 'string' ? metadata.backendVersion.trim() : '';
  if (!bundleBackendVersion || FORBIDDEN_VERSION_VALUES.test(bundleBackendVersion)) {
    errors.push(
      'SUPPLEMENTAL_BACKEND_VERSION_MISSING: Supplemental bundle must specify a valid non-placeholder backendVersion.',
    );
  } else if (cfg.backendVersion && bundleBackendVersion !== cfg.backendVersion) {
    errors.push(
      `SUPPLEMENTAL_BACKEND_VERSION_MISMATCH: Supplemental bundle backendVersion (${bundleBackendVersion}) does not match expected backendVersion (${cfg.backendVersion}).`,
    );
  }

  const executionId = typeof metadata.executionId === 'string' ? metadata.executionId.trim() : '';
  if (executionId.length < 6 || FORBIDDEN_VERSION_VALUES.test(executionId)) {
    errors.push('SUPPLEMENTAL_EXECUTION_ID_INVALID: Supplemental bundle requires a valid executionId.');
  }

  const executedAt = typeof metadata.executedAt === 'string' ? metadata.executedAt.trim() : '';
  if (!executedAt || !Number.isFinite(Date.parse(executedAt))) {
    errors.push('SUPPLEMENTAL_TIMESTAMP_INVALID: Supplemental bundle requires a valid executedAt timestamp.');
  }

  if (!Array.isArray(metadata.testResults) || metadata.testResults.length === 0) {
    errors.push('SUPPLEMENTAL_TEST_RESULTS_MISSING: Supplemental bundle object must contain a non-empty testResults array.');
  }

  return errors;
}

export async function runHostedAcceptanceHandoff(options = {}) {
  const env = options.env ?? process.env;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const outputPath = options.outputPath ?? env.OWBD_HOSTED_ACCEPTANCE_OUTPUT_PATH ?? '';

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
  const loadedSupplemental = loadSupplementalResults(options, env);
  if (!loadedSupplemental.ok) {
    return {
      passed: false,
      blocked: true,
      errors: [loadedSupplemental.error],
      evidence: null,
    };
  }

  const bundleErrors = validateSupplementalBundleMetadata(loadedSupplemental.metadata, cfg);
  if (bundleErrors.length > 0) {
    return {
      passed: false,
      blocked: true,
      errors: bundleErrors,
      evidence: null,
    };
  }

  const supplementalJourneyResults = loadedSupplemental.results ?? [];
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

  // Accept ONLY validated non-runner supplemental evidence; reject duplicates, unknown IDs, or runner overrides
  const seenSupplementalIds = new Set();
  const supplementalItemErrors = [];
  for (const item of supplementalJourneyResults) {
    if (!item || typeof item !== 'object' || Array.isArray(item) || typeof item.id !== 'string') {
      supplementalItemErrors.push(
        'SUPPLEMENTAL_INVALID_ENTRY: Every supplemental journey entry must be an object with a string id.',
      );
      continue;
    }
    const id = item.id.trim();
    const meta = journeyMetaById.get(id);
    if (!meta) {
      supplementalItemErrors.push(
        `SUPPLEMENTAL_UNKNOWN_JOURNEY_ID: Supplemental evidence references unknown journey ID (${id || 'missing'}).`,
      );
      continue;
    }
    if (meta.automatedByRunner) {
      supplementalItemErrors.push(
        `SUPPLEMENTAL_RUNNER_JOURNEY_FORBIDDEN: Runner-owned journey ${id} cannot be supplied via supplemental evidence.`,
      );
      continue;
    }
    if (seenSupplementalIds.has(id)) {
      supplementalItemErrors.push(
        `SUPPLEMENTAL_DUPLICATE_JOURNEY_ID: Duplicate supplemental journey ID (${id}) rejected.`,
      );
      results.set(id, {
        id,
        name: meta.name,
        status: 'FAIL',
        detail: `Duplicate supplemental evidence entry detected for ${id}.`,
      });
      continue;
    }
    seenSupplementalIds.add(id);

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
    results.set(id, {
      id,
      name: meta.name,
      status: validPass ? 'PASS' : item.status === 'FAIL' ? 'FAIL' : 'BLOCKED',
      detail: validPass
        ? detailText
        : `Supplemental evidence for ${id} rejected (explicit PASS, real execution detail, and valid executedAt required).`,
      ...(validTs ? { executedAt: item.executedAt } : {}),
    });
  }

  if (supplementalItemErrors.length > 0) {
    return {
      passed: false,
      blocked: true,
      errors: supplementalItemErrors,
      evidence: null,
    };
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
        ? validateStaffAccessProjection(bdAccess.json, { subjectId: bdSign.subjectId, workspace: 'BD' })
        : { ok: false, reason: `HTTP ${bdAccess.status}` };
    const rsScope =
      rsAccess.status === 200
        ? validateStaffAccessProjection(rsAccess.json, { subjectId: rsSign.subjectId, workspace: 'RS' })
        : { ok: false, reason: `HTTP ${rsAccess.status}` };
    const adminScope =
      adminAccess.status === 200
        ? validateStaffAccessProjection(adminAccess.json, { subjectId: adminSign.subjectId, workspace: 'ADMIN' })
        : { ok: false, reason: `HTTP ${adminAccess.status}` };

    const authOk = bdScope.ok && rsScope.ok && adminScope.ok && new Set([bdScope.officeId, rsScope.officeId, adminScope.officeId]).size === 3 && new Set([bdSign.subjectId, rsSign.subjectId, adminSign.subjectId]).size === 3;
    results.set('J01_MANAGED_STAFF_SIGN_IN', {
      id: 'J01_MANAGED_STAFF_SIGN_IN',
      name: journeyMetaById.get('J01_MANAGED_STAFF_SIGN_IN').name,
      status: authOk ? 'PASS' : 'FAIL',
      detail: authOk
        ? `Verified A74+A78 canonical envelopes and scopes: BD(${bdScope.activeRoles.join(',')}, req=${bdScope.requestId}), RS(${rsScope.activeRoles.join(',')}, req=${rsScope.requestId}), ADMIN(${adminScope.activeRoles.join(',')}, req=${adminScope.requestId}).`
        : `A78 validation failed: bd=${bdScope.ok ? 'ok' : bdScope.reason}; rs=${rsScope.ok ? 'ok' : rsScope.reason}; admin=${adminScope.ok ? 'ok' : adminScope.reason}.`,
      executedAt: nowIso(),
    });

    if (authOk) {
      const [bdQueue, rsQueue, adminConfig, wrongBdToRs, wrongRsToBd, wrongBdToAdmin] =
        await Promise.all([
          callApi(cfg.apiBaseUrl, cfg.anonKey, tokens.bd, 'GET', QUEUE_ROUTES.bd, undefined, fetchImpl),
          callApi(cfg.apiBaseUrl, cfg.anonKey, tokens.rs, 'GET', QUEUE_ROUTES.rs, undefined, fetchImpl),
          callApi(cfg.apiBaseUrl, cfg.anonKey, tokens.admin, 'GET', QUEUE_ROUTES.admin, undefined, fetchImpl),
          callApi(cfg.apiBaseUrl, cfg.anonKey, tokens.bd, 'GET', QUEUE_ROUTES.rs, undefined, fetchImpl),
          callApi(cfg.apiBaseUrl, cfg.anonKey, tokens.rs, 'GET', QUEUE_ROUTES.bd, undefined, fetchImpl),
          callApi(cfg.apiBaseUrl, cfg.anonKey, tokens.bd, 'GET', QUEUE_ROUTES.admin, undefined, fetchImpl),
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
        adminConfig.status === 200 && validateQueueCollectionPayload(adminConfig.json).ok;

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
          ? `GET /admin/config/settings?locale=EN HTTP 200 canonical envelope verified (req=${adminConfig.json.meta.requestId}).`
          : `GET /admin/config/settings?locale=EN failed (HTTP ${adminConfig.status}, canonical envelope required).`,
        executedAt: nowIso(),
      });

      const denialOk =
        wrongBdToRs.status === 403 &&
        isStructuredErrorEnvelope(wrongBdToRs.json, 'FORBIDDEN') &&
        wrongRsToBd.status === 403 &&
        isStructuredErrorEnvelope(wrongRsToBd.json, 'FORBIDDEN') &&
        wrongBdToAdmin.status === 403 &&
        isStructuredErrorEnvelope(wrongBdToAdmin.json, 'FORBIDDEN');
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

    // J15: Exercise the SAME real, previously readable A50/A71 grant before A77,
    // after A77 while the session is still valid, and after provider sign-out.
    // No test file or a failed initial stream can never certify revocation.
    let issuedGrantRoute = '';
    let preRevokeGrantOk = false;
    let preRevokeGrantStatus = 'not-configured';
    let preRevokeBytes = 0;
    if (UUID.test(cfg.testFileId) && ['INTAKE','REVIEW','REPORT'].includes(cfg.testFilePurpose)) {
      try {
        const grantRes = await callApi(cfg.apiBaseUrl, cfg.anonKey, tokens.bd, 'POST',
          `/files/${encodeURIComponent(cfg.testFileId)}/grant`,
          {purpose:cfg.testFilePurpose, requestKey:crypto.randomUUID()}, fetchImpl);
        const d = grantRes.json?.data;
        const api = new URL(cfg.apiBaseUrl);
        if (grantRes.status === 200 && isCanonicalApiEnvelope(grantRes.json) && d.fileId === cfg.testFileId &&
            typeof d.filename === 'string' && d.filename.length > 0 && ['application/pdf','image/jpeg','image/png'].includes(d.mimeType) &&
            typeof d.expiresAt === 'string' && Date.parse(d.expiresAt) > Date.now() && typeof d.grantUrl === 'string') {
          const grant = new URL(d.grantUrl);
          const prefix = api.pathname.replace(/\/+$/, '') + '/files/grants/';
          if (grant.origin === api.origin && !grant.username && !grant.password && !grant.search && !grant.hash && grant.pathname.startsWith(prefix) && /^[a-f0-9]{64}$/.test(grant.pathname.slice(prefix.length))) {
            issuedGrantRoute = '/files/grants/' + grant.pathname.slice(prefix.length);
            const pre = await fetchImpl(cfg.apiBaseUrl + issuedGrantRoute, {method:'GET',redirect:'error',headers:{apikey:cfg.anonKey,Authorization:`Bearer ${tokens.bd}`}});
            preRevokeGrantStatus = String(pre.status);
            if (pre.status === 200 && !pre.redirected && pre.headers.get('content-type')?.split(';')[0].trim() === d.mimeType && pre.body) {
              const reader = pre.body.getReader();
              try {
                while (true) { const part = await reader.read(); if (part.done) break; preRevokeBytes += part.value.byteLength; if (preRevokeBytes > 10*1024*1024) { await reader.cancel(); break; } }
              } finally {reader.releaseLock();}
              preRevokeGrantOk = preRevokeBytes > 0 && preRevokeBytes <= 10*1024*1024;
            }
          }
        }
      } catch { preRevokeGrantStatus = 'grant-check-error'; } // never log opaque URL/token
    }
    const revokeRes = await callApi(cfg.apiBaseUrl, cfg.anonKey, tokens.bd, 'POST', '/session/revoke-file-grants', {}, fetchImpl);
    const a77Canonical = revokeRes.status === 200 && isCanonicalApiEnvelope(revokeRes.json) && revokeRes.json.data.accepted === true;
    const liveSessionRes = await callApi(cfg.apiBaseUrl, cfg.anonKey, tokens.bd, 'GET', '/session/access', undefined, fetchImpl);
    const sessionStillActive = liveSessionRes.status === 200 && validateStaffAccessProjection(liveSessionRes.json, {subjectId:bdSign.subjectId,workspace:'BD'}).ok;
    async function deniedGrant(afterLogout) {
      if (!issuedGrantRoute) return {status:'not-configured',denied:false};
      try {
        const r = await callApi(cfg.apiBaseUrl, cfg.anonKey, tokens.bd, 'GET', issuedGrantRoute, undefined, fetchImpl);
        return {status:String(r.status),denied:(afterLogout?[401,403,404,410]:[403,404,410]).includes(r.status) && isStructuredErrorEnvelope(r.json)};
      } catch { return {status:'grant-check-error',denied:false}; }
    }
    const afterA77 = await deniedGrant(false);
    const providerLogoutRes = await fetchImpl(`${cfg.supabaseUrl}/auth/v1/logout?scope=local`, {method:'POST',redirect:'error',headers:{apikey:cfg.anonKey,Authorization:`Bearer ${tokens.bd}`}});
    const postRevokeSessionRes = await callApi(cfg.apiBaseUrl,cfg.anonKey,tokens.bd,'GET','/session/access',undefined,fetchImpl);
    const postRevokeSessionDenied = [401,403].includes(postRevokeSessionRes.status) && isStructuredErrorEnvelope(postRevokeSessionRes.json);
    const afterLogout = await deniedGrant(true);
    const logoutOk = preRevokeGrantOk && a77Canonical && sessionStillActive && afterA77.denied && providerLogoutRes.ok && postRevokeSessionDenied && afterLogout.denied;
    results.set('J15_LOGOUT_AND_GRANT_REVOCATION', {
      id: 'J15_LOGOUT_AND_GRANT_REVOCATION',
      name: journeyMetaById.get('J15_LOGOUT_AND_GRANT_REVOCATION').name,
      status: logoutOk ? 'PASS' : 'FAIL',
      detail: `A50/A71 initial grant HTTP ${preRevokeGrantStatus}, bytes=${preRevokeBytes}; A77 HTTP ${revokeRes.status}, canonicalAccepted=${String(a77Canonical)}; pre-logout A78 active=${String(sessionStillActive)}, same A71 HTTP ${afterA77.status} denied=${String(afterA77.denied)}; providerLogout HTTP ${providerLogoutRes.status}, post-logout A78 HTTP ${postRevokeSessionRes.status} denied=${String(postRevokeSessionDenied)}, same A71 HTTP ${afterLogout.status} denied=${String(afterLogout.denied)}.`,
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
