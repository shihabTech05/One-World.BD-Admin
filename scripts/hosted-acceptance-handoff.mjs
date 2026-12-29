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
 * - Directly executes all 16 journeys against canonical production API contracts, including actual
 *   private file bytes, synthetic payment flow, cross-office routing, and API read-back/audit checks.
 * - Supplemental results cannot override runner-owned journeys; local test fixtures never become hosted evidence.
 * - Never emits a passing evidence file unless all 16 mandatory journeys genuinely pass and
 *   satisfy `validateHostedAcceptanceEvidence(...)`.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { createHash, randomUUID } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { validateOfficeAccess, checkOfficeWorkspaces, checkOfficeGrantRevocation } from './office-hosted-workspaces.mjs';
import { exerciseOfficeIntake, exerciseCompanySubmission } from './office-hosted-intake.mjs';
import { exerciseOfficeTransfer } from './office-hosted-transfer.mjs';
import { exerciseOfficeEvidence } from './office-hosted-evidence.mjs';
import { exerciseOfficeDecision, checkOfficePersistence } from './office-hosted-decision.mjs';
import { OFFICE_ACCEPTANCE_ROLES, openOfficeSessions } from './office-hosted-sessions.mjs';
import {
  MANDATORY_HOSTED_JOURNEYS,
} from './hosted-acceptance-registry.mjs';
import {
  APPROVED_PRODUCTION_HOSTS,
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

const FULL_OFFICE_ACCEPTANCE_BACKEND_VERSIONS = new Set([
  'owbd-api-office-v3',
  'owbd-api-login-v4',
  'owbd-api-manual-handoff-v1',
]);

export function usesFullOfficeWorkflowAcceptance(backendVersion) {
  return FULL_OFFICE_ACCEPTANCE_BACKEND_VERSIONS.has(String(backendVersion ?? '').trim());
}

const RUNNER_OWNED_JOURNEY_IDS = new Set(MANDATORY_HOSTED_JOURNEYS.map((journey) => journey.id));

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

  const requiredCredentials = [...REQUIRED_SYNTHETIC_CREDENTIAL_VARS];
  if (usesFullOfficeWorkflowAcceptance(env.OWBD_BACKEND_VERSION)) {
    requiredCredentials.push('OWBD_TEST_RS_INTAKE_EMAIL', 'OWBD_TEST_RS_INTAKE_PASSWORD',
      ...OFFICE_ACCEPTANCE_ROLES.flatMap(([name])=>['EMAIL','PASSWORD'].map(k=>'OWBD_TEST_'+name+'_'+k)));
  }
  for (const key of requiredCredentials) {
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
            corsSafeHeaders: String(env.VITE_OWBD_CORS_SAFE_HEADERS ?? '').trim().toLowerCase() === 'true',
            syntheticEmployerId: String(env.OWBD_TEST_EMPLOYER_ID ?? '').trim(),
            syntheticEmployerLegalName: String(env.OWBD_TEST_EMPLOYER_LEGAL_NAME ?? '').trim(),
            testFileId: String(env.OWBD_TEST_FILE_ID ?? '').trim(),
            testFilePurpose: String(env.OWBD_TEST_FILE_PURPOSE ?? 'INTAKE').trim(),
            testFileSha256: String(env.OWBD_TEST_FILE_SHA256 ?? '').trim().toLowerCase(),
            testFileSize: Number(env.OWBD_TEST_FILE_SIZE_BYTES ?? 0),
            testFileMime: String(env.OWBD_TEST_FILE_MIME_TYPE ?? '').trim(),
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
              rsIntake: {
                email: String(env.OWBD_TEST_RS_INTAKE_EMAIL ?? '').trim(),
                password: String(env.OWBD_TEST_RS_INTAKE_PASSWORD ?? ''),
              },
            },
          }
        : null,
  };
}

export async function signInManagedAccount(supabaseUrl, anonKey, email, password, fetchImpl) {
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
    throw new Error(`Managed sign-in failed or lacked verified subject identity: HTTP ${response.status}`);
  }
  return { accessToken, subjectId, synthetic: body?.user?.app_metadata?.owbd_synthetic === true && body?.user?.app_metadata?.owbd_acceptance === true };
}

export async function callApi(apiBaseUrl, anonKey, accessToken, method, route, body, fetchImpl) {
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

export async function activateHostedSyntheticApplicant({cfg,intakeToken,state,marker,fetchImpl=fetch}) {
  const caseId=state?.caseId;
  const phone=state?.applicantMobile;
  if(!UUID.test(caseId??'')||typeof phone!=='string'||!phone.trim()||!/^[A-F0-9]{12}$/.test(marker??'')) {
    throw new Error('The synthetic intake applicant phone or case identity is unavailable.');
  }
  const manual=cfg.backendVersion==='owbd-api-manual-handoff-v1';
  const issued=await callApi(cfg.apiBaseUrl,cfg.anonKey,intakeToken,'POST',
    '/office/cases/'+encodeURIComponent(caseId)+(manual?'/manual-access':'/simulated-access'),
    {requestKey:randomUUID()},fetchImpl);
  const code=issued.json?.data?.loginCode;
  if(issued.status!==200||issued.json?.meta?.contractVersion!=='1.1'||
    (!manual&&issued.json?.data?.state!=='ISSUED')||issued.json.data?.caseId!==caseId||
    !/^[0-9]{6}$/.test(code??'')||!Number.isFinite(Date.parse(issued.json.data.expiresAt))) {
    throw new Error('The authorized synthetic activation code was not issued.');
  }
  const first=await callApi(cfg.apiBaseUrl,cfg.anonKey,'','POST','/account/simulation/first-time',
    {phone,code},fetchImpl);
  const setupToken=first.json?.data?.setupToken;
  if(first.status!==200||first.json?.meta?.contractVersion!=='1.1'||
    first.json?.data?.next!=='CREATE_PASSWORD'||typeof setupToken!=='string'||setupToken.length!==64) {
    throw new Error('The synthetic applicant first-time activation did not reach password setup.');
  }
  const password='OWBD-Acceptance#'+marker;
  const activated=await callApi(cfg.apiBaseUrl,cfg.anonKey,'','POST','/account/simulation/set-password',
    {setupToken,password,confirmPassword:password},fetchImpl);
  const accessToken=activated.json?.data?.session?.access_token;
  if(activated.status!==200||activated.json?.meta?.contractVersion!=='1.1'||
    activated.json?.data?.next!=='PROFILE'||typeof accessToken!=='string'||!accessToken.trim()) {
    throw new Error('The synthetic applicant password activation did not return a managed session.');
  }
  const ownedCase=await callApi(cfg.apiBaseUrl,cfg.anonKey,accessToken,'GET',
    '/cases/'+encodeURIComponent(caseId)+'?locale=EN',undefined,fetchImpl);
  if(ownedCase.status!==200||ownedCase.json?.meta?.contractVersion!=='1.1'||
    ownedCase.json?.data?.caseId!==caseId) {
    throw new Error('Activated synthetic applicant could not read its own case.');
  }
  const verifyMyApplications=async token=>{
    const response=await callApi(cfg.apiBaseUrl,cfg.anonKey,token,'GET',
      '/me/cases?locale=EN&limit=50',undefined,fetchImpl);
    const page=response.json?.data;
    if(response.status!==200||response.json?.meta?.contractVersion!=='1.1'||
      !Array.isArray(page?.items)||!Number.isSafeInteger(page.total)||page.total<page.items.length||
      !page.items.some(item=>item?.caseId===caseId)) {
      throw new Error('Activated synthetic applicant could not find the paid case in My applications.');
    }
  };
  await verifyMyApplications(accessToken);
  if(manual){
    const login=await callApi(cfg.apiBaseUrl,cfg.anonKey,'','POST','/account/simulation/login',
      {phone,password},fetchImpl);
    const returningToken=login.json?.data?.session?.access_token;
    if(login.status!==200||login.json?.data?.next!=='PROFILE'||typeof returningToken!=='string'||!returningToken){
      throw new Error('The paid applicant could not sign in with the configured password.');
    }
    const own=await callApi(cfg.apiBaseUrl,cfg.anonKey,returningToken,'GET',
      '/cases/'+encodeURIComponent(caseId)+'?locale=EN',undefined,fetchImpl);
    if(own.status!==200||own.json?.data?.caseId!==caseId)throw new Error('Returning applicant could not read the case.');
    await verifyMyApplications(returningToken);
  }
  return accessToken;
}

function appendOperationQuery(route, operationId, expectedRevision, idempotencyKey) {
  const url = new URL(route, 'https://runner.invalid');
  url.searchParams.set('_op', operationId);
  if (typeof expectedRevision === 'number') url.searchParams.set('_rev', String(expectedRevision));
  if (idempotencyKey) url.searchParams.set('_idem', idempotencyKey);
  return `${url.pathname}${url.search}`;
}

async function callOperation(cfg, anonKey, accessToken, operation, fetchImpl) {
  const {
    operationId,
    workspace,
    method,
    route,
    body,
    expectedRevision,
    idempotencyKey,
  } = operation;
  const headers = {
    Accept: 'application/json',
    apikey: anonKey,
    Authorization: `Bearer ${accessToken}`,
    'x-client-info': 'owbd-admin-web/2.0',
    'X-OWBD-Context': `admin:${workspace}`,
  };
  let path = route;
  let requestBody = body;
  if (cfg.corsSafeHeaders) {
    if (requestBody && typeof requestBody === 'object' && !Array.isArray(requestBody)) {
      requestBody = {
        ...requestBody,
        _meta: {
          operationId,
          ...(typeof expectedRevision === 'number' ? { expectedRevision } : {}),
          ...(idempotencyKey ? { idempotencyKey } : {}),
        },
      };
    } else if (method === 'GET' || requestBody === undefined) {
      path = appendOperationQuery(path, operationId, expectedRevision, idempotencyKey);
    }
  } else {
    headers['X-OWBD-Operation-Id'] = operationId;
    if (typeof expectedRevision === 'number') {
      headers['X-OWBD-Expected-Revision'] = String(expectedRevision);
    }
    if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
  }
  if (requestBody !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetchImpl(`${cfg.apiBaseUrl}${path}`, {
    method,
    redirect: 'error',
    headers,
    ...(requestBody !== undefined ? { body: JSON.stringify(requestBody) } : {}),
  });
  const json = await response.json().catch(() => null);
  return { status: response.status, json };
}

function requireOperationData(result, operationId, predicate, requirement) {
  if (result.status < 200 || result.status >= 300 || !isCanonicalApiEnvelope(result.json)) {
    const code = typeof result.json?.error?.code === 'string' ? ` ${result.json.error.code}` : '';
    throw new Error(`${operationId} did not return a canonical success envelope (HTTP ${result.status}${code}).`);
  }
  const data = result.json.data;
  if (predicate && !predicate(data)) {
    throw new Error(`${operationId} response did not satisfy the required ${requirement ?? 'record contract'}.`);
  }
  return { data, requestId: result.json.meta.requestId };
}

export function makeSyntheticApplicationSnapshot(runMarker, employerName) {
  const marker = runMarker.replace(/-/g, '').slice(0, 10).toUpperCase();
  const employerMarker = runMarker.replace(/-/g, '').slice(0, 12).toUpperCase();
  return {
    destinationCountry: 'Serbia',
    serviceType: 'Serbia Employment Verification',
    employmentBasis: 'Direct Employer Contract',
    givenNames: 'Synthetic',
    surname: marker,
    surnameAtBirth: '',
    nameInBangla: '',
    dateOfBirth: '1990-01-01',
    placeOfBirth: 'Dhaka',
    countryOfBirth: 'Bangladesh',
    currentNationalities: 'Bangladeshi',
    nationalityAtBirth: 'Bangladeshi',
    passportType: 'ORDINARY',
    otherPassportType: '',
    passportNumber: `SYNTH-${marker}`,
    passportIssuingCountry: 'Bangladesh',
    passportIssuingAuthority: 'DIP Dhaka',
    placeOfPassportIssue: 'Dhaka',
    passportIssueDate: '2024-01-01',
    passportExpiryDate: '2034-01-01',
    contactRoute: 'EMAIL',
    applicantMobile: '+8801700000000',
    applicantEmail: `owbd-${marker.toLowerCase()}@example.invalid`,
    addressType: 'PERMANENT',
    addressCountry: 'Bangladesh',
    division: 'PBD-D03',
    district: 'PBD-D03-01',
    postalCode: '1205',
    addressLine: `Synthetic Acceptance Desk ${marker}`,
    employerLegalName: employerName || 'One World BD Synthetic Test Employer',
    employerRegistrationNumber: `SYNTH-REG-${employerMarker}`,
    employerTaxIdentifier: `SYNTH-TAX-${employerMarker}`,
    employerRegisteredAddress: 'Synthetic Acceptance District, Belgrade, Serbia',
    employerContactPerson: 'Synthetic Test Officer',
    employerContactPhone: '+381600000000',
    employerContactEmail: `employer-${marker.toLowerCase()}@example.invalid`,
    jobTitle: 'Synthetic Acceptance Technician',
    monthlySalary: '1000',
    salaryCurrency: 'EUR',
    representativeActing: false,
    applicationComments: `Authorized synthetic ADM-121 acceptance record ${marker}; no real applicant data.`,
  };
}

export function canonicalAssistedDraftForms(snapshot) {
  const text = (value) => String(value ?? '').trim() || null;
  const countryCode = (value) => ({ Bangladesh: 'BD', Bangladeshi: 'BD', Serbia: 'RS' }[value] ?? text(value));
  return [
    {
      formId: 'FM03',
      contactRoute: snapshot.contactRoute,
      fields: {
        'F-0005': text(snapshot.givenNames), 'F-0003': text(snapshot.surname),
        'F-0004': text(snapshot.surnameAtBirth), 'F-0710': text(snapshot.nameInBangla),
        'F-0006': text(snapshot.dateOfBirth), 'F-0008': text(snapshot.placeOfBirth),
        'F-0009': countryCode(snapshot.countryOfBirth), 'F-0011': countryCode(snapshot.nationalityAtBirth),
        'F-0010': [countryCode(snapshot.currentNationalities)], 'F-0016': snapshot.passportType,
        'F-0017': text(snapshot.otherPassportType), 'F-0018': text(snapshot.passportNumber),
        'F-0217': countryCode(snapshot.passportIssuingCountry), 'F-0019': text(snapshot.passportIssuingAuthority),
        'F-0107': text(snapshot.placeOfPassportIssue), 'F-0020': text(snapshot.passportIssueDate),
        'F-0021': text(snapshot.passportExpiryDate), 'F-0068': text(snapshot.applicantMobile),
        'F-0069': text(snapshot.applicantEmail), 'F-0336': 'BD', 'F-0330': 'PBD-D03',
        'F-0331': 'PBD-D03-01', 'F-0334': text(snapshot.postalCode), 'F-0335': text(snapshot.addressLine),
      },
    },
    {
      formId: 'FM04',
      fields: {
        'F-0091': text(snapshot.employerLegalName), 'F-0122': text(snapshot.employerRegistrationNumber),
        'F-0244': text(snapshot.employerTaxIdentifier), 'F-0123': text(snapshot.employerRegisteredAddress),
        'F-0137': text(snapshot.employerContactPerson), 'F-0139': text(snapshot.employerContactPhone),
        'F-0140': text(snapshot.employerContactEmail), 'F-0110': text(snapshot.jobTitle),
        'F-0111': text(snapshot.monthlySalary), 'F-0799': text(snapshot.salaryCurrency),
      },
    },
    { formId: 'FM05', fields: { 'F-0267': text(snapshot.applicationComments) } },
  ];
}

function escapePdfText(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

export function makeSyntheticPdf(lines) {
  const content = [
    'BT',
    '/F1 13 Tf',
    '50 790 Td',
    ...lines.flatMap((line, index) => [index ? '0 -20 Td' : '', `(${escapePdfText(line).slice(0, 110)}) Tj`]).filter(Boolean),
    'ET',
  ].join('\n');
  const contentLength = Buffer.byteLength(content, 'ascii');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${contentLength} >>\nstream\n${content}\nendstream`,
  ];
  let pdf = '%PDF-1.4\n%OWBD-SYNTHETIC\n';
  const offsets = [0];
  for (let index = 0; index < objects.length; index += 1) {
    offsets.push(Buffer.byteLength(pdf, 'ascii'));
    pdf += `${index + 1} 0 obj\n${objects[index]}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(pdf, 'ascii');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(pdf, 'ascii'));
}

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const value of bytes) {
    crc ^= value;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function makeSyntheticSitePng(kind) {
  const width = 320;
  const height = 200;
  const pixels = Buffer.alloc(width * height * 3);
  const colors = kind === 'workplace'
    ? { sky: [195, 226, 238], ground: [109, 158, 105], wall: [197, 190, 168], roof: [134, 78, 61], window: [111, 177, 196], door: [88, 78, 65] }
    : { sky: [202, 232, 240], ground: [129, 166, 119], wall: [221, 201, 162], roof: [115, 87, 67], window: [116, 178, 196], door: [126, 91, 64] };
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let color = y > 148 ? colors.ground : colors.sky;
      if (x >= 84 && x <= 236 && y >= 78 && y <= 158) color = colors.wall;
      const roofY = 42 + Math.max(0, Math.abs(x - 160) - 7) * 0.52;
      if (x >= 70 && x <= 250 && y >= roofY && y <= 83) color = colors.roof;
      if ((x >= 105 && x <= 135 || x >= 185 && x <= 215) && y >= 98 && y <= 124) color = colors.window;
      if (x >= 148 && x <= 173 && y >= 118 && y <= 158) color = colors.door;
      const index = (y * width + x) * 3;
      pixels[index] = color[0]; pixels[index + 1] = color[1]; pixels[index + 2] = color[2];
    }
  }
  const scanlines = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y += 1) pixels.copy(scanlines, y * (width * 3 + 1) + 1, y * width * 3, (y + 1) * width * 3);
  const chunk = (type, data) => {
    const typeBytes = Buffer.from(type, 'ascii');
    const size = Buffer.alloc(4); size.writeUInt32BE(data.length);
    const checksum = Buffer.alloc(4); checksum.writeUInt32BE(crc32(Buffer.concat([typeBytes, data])));
    return Buffer.concat([size, typeBytes, data, checksum]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 2;
  return new Uint8Array(Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(scanlines)), chunk('IEND', Buffer.alloc(0)),
  ]));
}

function sha256Hex(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function approvedStorageUrl(rawUrl, apiBaseUrl) {
  try {
    const api = new URL(apiBaseUrl);
    const target = new URL(rawUrl, apiBaseUrl);
    if (target.username || target.password || target.protocol !== 'https:' || (target.port && target.port !== '443')) return null;
    if (target.origin === api.origin) return target;
    if (!APPROVED_PRODUCTION_HOSTS.includes(target.hostname.toLowerCase())) return null;
    if (target.hostname.toLowerCase() === APPROVED_SUPABASE_HOST && !target.pathname.startsWith('/storage/v1/')) return null;
    return target;
  } catch {
    return null;
  }
}

async function uploadSyntheticDocument(cfg, anonKey, accessToken, fetchImpl, options) {
  const {
    workspace, caseId, parentType = 'CASE', parentId = caseId, fieldId,
    fileName, mimeType, bytes, expectedRevision,
  } = options;
  if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0 || bytes.byteLength > 10 * 1024 * 1024) {
    throw new Error(`A04 ${fieldId} synthetic test bytes are empty or exceed the 10 MiB limit.`);
  }
  const digest = sha256Hex(bytes);
  const requestKey = randomUUID();
  const stageResult = await callOperation(cfg, anonKey, accessToken, {
    operationId: 'A04', workspace, method: 'POST', route: '/uploads/stage', expectedRevision,
    idempotencyKey: requestKey,
    body: {
      parentType, parentId, fieldId, filename: fileName, fileName, mimeType,
      sizeBytes: bytes.byteLength, sha256: digest, expectedVersion: expectedRevision, requestKey,
    },
  }, fetchImpl);
  const stage = requireOperationData(stageResult, 'A04', (data) =>
    typeof data.stageId === 'string' && data.stageId.trim() && typeof (data.uploadUrl ?? data.signedUploadUrl) === 'string',
  'authorized stageId and uploadUrl').data;
  if (typeof stage.maxSizeBytes === 'number' && bytes.byteLength > stage.maxSizeBytes) {
    throw new Error(`A04 ${fieldId} staged upload limit is smaller than the synthetic document.`);
  }
  if (Array.isArray(stage.allowedMimeTypes) && !stage.allowedMimeTypes.map((value) => String(value).toLowerCase()).includes(mimeType)) {
    throw new Error(`A04 ${fieldId} staged upload does not allow ${mimeType}.`);
  }
  const stageUploadRaw = stage.uploadUrl ?? stage.signedUploadUrl;
  const uploadTarget = typeof stageUploadRaw === 'string' && stageUploadRaw.startsWith('/')
    ? `${cfg.apiBaseUrl}${stageUploadRaw}`
    : stageUploadRaw;
  const uploadUrl = approvedStorageUrl(uploadTarget, cfg.apiBaseUrl);
  if (!uploadUrl) throw new Error(`A04 ${fieldId} refused an unapproved or insecure binary upload origin.`);
  const upload = await fetchImpl(uploadUrl, {
    method: stage.uploadMethod ?? 'PUT',
    redirect: 'error',
    headers: { 'Content-Type': mimeType, ...(stage.uploadHeaders ?? {}) },
    body: Buffer.from(bytes),
  });
  if (upload.redirected || upload.status < 200 || upload.status >= 300 || (upload.url && new URL(upload.url).origin !== uploadUrl.origin)) {
    throw new Error(`A04 ${fieldId} binary transfer failed or redirected (HTTP ${upload.status}).`);
  }
  const attachKey = randomUUID();
  const attachResult = await callOperation(cfg, anonKey, accessToken, {
    operationId: 'A05', workspace, method: 'POST', route: `/uploads/${encodeURIComponent(stage.stageId)}/attach`,
    expectedRevision, idempotencyKey: attachKey,
    body: {
      stageId: stage.stageId, parentType, parentId, caseId, fieldId,
      sha256: digest, sizeBytes: bytes.byteLength, expectedVersion: expectedRevision, requestKey: attachKey,
    },
  }, fetchImpl);
  const file = requireOperationData(attachResult, 'A05', (data) =>
    typeof data.fileId === 'string' && typeof data.linkId === 'string' && data.fieldId === fieldId &&
    data.fileName === fileName && data.mimeType === mimeType && data.sizeBytes === bytes.byteLength &&
    String(data.sha256).replace(/^sha256:/i, '').toLowerCase() === digest && data.status === 'ATTACHED',
  'attached file slot metadata, digest, and byte length').data;
  return { file, bytes, digest };
}

async function streamFileGrant(cfg, anonKey, accessToken, fetchImpl, file, bytes, workspace) {
  const response = await callOperation(cfg, anonKey, accessToken, {
    operationId: 'A50', workspace, method: 'POST', route: `/files/${encodeURIComponent(file.fileId)}/grant`,
  }, fetchImpl);
  const grant = requireOperationData(response, 'A50', (data) =>
    (typeof data.opaqueToken === 'string' && data.opaqueToken.length >= 32 || typeof data.grantUrl === 'string' || typeof data.redeemUrl === 'string') &&
    typeof data.expiresAt === 'string' && Date.parse(data.expiresAt) > Date.now() &&
    (!data.fileId || data.fileId === file.fileId),
  'current file ID and unexpired opaque grant').data;
  let redeemRaw = grant.redeemPath ?? grant.grantUrl ?? grant.redeemUrl ?? `/files/grants/${grant.opaqueToken}`;
  if (typeof redeemRaw === 'string' && redeemRaw.startsWith('/files/grants/')) {
    redeemRaw = `${cfg.apiBaseUrl}${redeemRaw}`;
  }
  const redeemUrl = approvedStorageUrl(redeemRaw, cfg.apiBaseUrl);
  const apiOrigin = new URL(cfg.apiBaseUrl).origin;
  const prefix = new URL(cfg.apiBaseUrl).pathname.replace(/\/+$/, '') + '/files/grants/';
  if (!redeemUrl || redeemUrl.origin !== apiOrigin || !redeemUrl.pathname.startsWith(prefix) || redeemUrl.search || redeemUrl.hash) {
    throw new Error('A50 returned a grant outside the exact approved API file-grant route.');
  }
  const grantToken = redeemUrl.pathname.slice(prefix.length);
  if (!/^[a-f0-9]{64}$/i.test(grantToken) || (grant.opaqueToken && grant.opaqueToken !== grantToken)) {
    throw new Error('A50 returned a malformed opaque grant token.');
  }
  const downloadHeaders = {
    Accept: file.mimeType, apikey: anonKey, Authorization: `Bearer ${accessToken}`,
    'x-client-info': 'owbd-admin-web/2.0', 'X-OWBD-Context': `admin:${workspace}`,
  };
  let downloadTarget = new URL(redeemUrl);
  if (cfg.corsSafeHeaders) {
    downloadTarget.searchParams.set('_op', 'A71');
  } else {
    downloadHeaders['X-OWBD-Operation-Id'] = 'A71';
  }
  const download = await fetchImpl(downloadTarget, {
    method: 'GET', redirect: 'error', headers: downloadHeaders,
  });
  if (download.redirected || download.status !== 200 || (download.url && new URL(download.url).origin !== apiOrigin)) {
    throw new Error(`A71 failed to stream the real attached bytes (HTTP ${download.status}).`);
  }
  const contentType = download.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  const received = new Uint8Array(await download.arrayBuffer());
  if (contentType !== file.mimeType || received.byteLength !== bytes.byteLength || sha256Hex(received) !== sha256Hex(bytes)) {
    throw new Error('A71 streamed content-type, byte length, or SHA-256 does not match the uploaded document.');
  }
  return { grant, bytes: received };
}

function loadSupplementalResults(options) {
  if (Array.isArray(options.supplementalJourneyResults)) {
    return { ok: true, results: options.supplementalJourneyResults };
  }
  if (options.supplementalEvidenceBundle !== undefined) {
    const bundle = options.supplementalEvidenceBundle;
    if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle) || !Array.isArray(bundle.testResults)) {
      return {
        ok: false,
        error: 'SUPPLEMENTAL_EVIDENCE_INVALID_FORMAT: supplementalEvidenceBundle must be an object with a testResults array.',
      };
    }
    return { ok: true, results: bundle.testResults };
  }
  // Stale supplemental paths are intentionally ignored. Hosted evidence comes only
  // from the direct API journeys performed in this process.
  return { ok: true, results: [] };
}

function setJourney(results, metadataById, id, status, detail, nowIso) {
  const metadata = metadataById.get(id);
  results.set(id, {
    id,
    name: metadata?.name ?? id,
    status,
    detail,
    executedAt: nowIso(),
  });
}

function asRecord(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${label} is not an object record.`);
  return value;
}

function hasRevision(value) {
  return Number.isInteger(value?.revision) && value.revision >= 0;
}

function blockJourneys(results, metadataById, ids, reason, nowIso) {
  for (const id of ids) {
    if (results.get(id)?.status === 'BLOCKED') setJourney(results, metadataById, id, 'BLOCKED', reason, nowIso);
  }
}

async function executeAdminAcceptanceJourneys(cfg, tokens, anonKey, fetchImpl, results, metadataById, nowIso) {
  const runId = randomUUID();
  const marker = runId.replace(/-/g, '').slice(0, 12).toUpperCase();
  const state = { runId, marker };
  const bd = (operation) => callOperation(cfg, anonKey, tokens.bd, { workspace: 'bangladesh', ...operation }, fetchImpl);
  const rs = (operation) => callOperation(cfg, anonKey, tokens.rs, { workspace: 'serbia', ...operation }, fetchImpl);
  const admin = (operation) => callOperation(cfg, anonKey, tokens.admin, { workspace: 'administration', ...operation }, fetchImpl);
  const getBdCase = async (operationId = 'A17') => {
    const route = operationId === 'A07' ? `/cases/${encodeURIComponent(state.caseId)}/preview` : `/cases/${encodeURIComponent(state.caseId)}`;
    return requireOperationData(await bd({ operationId, method: 'GET', route }), operationId,
      (data) => data?.caseId === state.caseId && hasRevision(data) && Array.isArray(data.documents), 'authoritative Bangladesh case record');
  };
  const getRsCase = async () => requireOperationData(await rs({
    operationId: 'A79', method: 'GET', route: `/cases/${encodeURIComponent(state.caseId)}/inspection`,
  }), 'A79', (data) => data?.caseId === state.caseId && hasRevision(data), 'authoritative Serbia case record');
  const makeCall = async (call, operationId, predicate, requirement) =>
    requireOperationData(await call, operationId, predicate, requirement);

  // J07 creates the authoritative draft and performs A02 with the canonical FM03/FM04/FM05 field map.
  let draftCreated = false;
  try {
    const snapshot = makeSyntheticApplicationSnapshot(runId, cfg.syntheticEmployerLegalName);
    state.snapshot = snapshot;
    const a01 = await bd({
      operationId: 'A01', workspace: 'bangladesh', method: 'POST', route: '/cases', idempotencyKey: randomUUID(),
      body: { snapshot, documents: [], source: 'BD_ASSISTED' },
    });
    const draft = requireOperationData(a01, 'A01', (data) =>
      typeof data?.caseId === 'string' && data.caseId.trim() && hasRevision(data) && Array.isArray(data.documents),
    'created Bangladesh application with revision and documents array').data;
    state.caseId = draft.caseId;
    state.reference = String(draft.reference ?? draft.referenceNumber ?? '');
    state.bdRevision = draft.revision;
    if (!state.reference) throw new Error('A01 did not return the created application reference.');

    for (const form of canonicalAssistedDraftForms(snapshot)) {
      const requestKey = randomUUID();
      const saved = requireOperationData(await bd({
        operationId: 'A02', method: 'PATCH', route: `/cases/${encodeURIComponent(state.caseId)}/draft`,
        expectedRevision: state.bdRevision, idempotencyKey: requestKey,
        body: { expectedVersion: state.bdRevision, requestKey, formId: form.formId, fields: form.fields,
          ...(form.contactRoute ? { contactRoute: form.contactRoute } : {}) },
      }), 'A02', (data) => data?.caseId === state.caseId && hasRevision(data) && data.revision > state.bdRevision,
      `${form.formId} canonical-field save advancing the authoritative revision`).data;
      state.bdRevision = saved.revision;
    }
    const preview = requireOperationData(await bd({
      operationId: 'A07', method: 'GET', route: `/cases/${encodeURIComponent(state.caseId)}/preview`,
    }), 'A07', (data) => data?.caseId === state.caseId && hasRevision(data) && Array.isArray(data.documents),
    'read-only assisted application preview').data;
    state.bdRevision = preview.revision;
    draftCreated = true;
  } catch (error) {
    setJourney(results, metadataById, 'J07_ASSISTED_APPLICATION', 'FAIL', `A01/A02/A07 hosted write/read failed: ${error instanceof Error ? error.message : String(error)}`, nowIso);
  }

  if (draftCreated) {
    try {
      const passportBytes = makeSyntheticPdf([
        'SYNTHETIC ACCEPTANCE DOCUMENT — NOT AN OFFICIAL PASSPORT',
        `Synthetic test record ${marker}`,
        'No real person, identity document, or government record is represented.',
      ]);
      const offerBytes = makeSyntheticPdf([
        'SYNTHETIC ACCEPTANCE DOCUMENT — NOT AN OFFICIAL EMPLOYMENT OFFER',
        `Synthetic test record ${marker}`,
        'This generated file exists only to exercise private upload and grant storage.',
      ]);
      state.passportUpload = await uploadSyntheticDocument(cfg, anonKey, tokens.bd, fetchImpl, {
        workspace: 'bangladesh', caseId: state.caseId, fieldId: 'F-0260', fileName: `synthetic-passport-${marker}.pdf`,
        mimeType: 'application/pdf', bytes: passportBytes, expectedRevision: state.bdRevision,
      });
      state.bdRevision = (await getBdCase('A07')).data.revision;
      state.offerUpload = await uploadSyntheticDocument(cfg, anonKey, tokens.bd, fetchImpl, {
        workspace: 'bangladesh', caseId: state.caseId, fieldId: 'F-0263', fileName: `synthetic-offer-${marker}.pdf`,
        mimeType: 'application/pdf', bytes: offerBytes, expectedRevision: state.bdRevision,
      });
      const uploadedPreview = (await getBdCase('A07')).data;
      state.bdRevision = uploadedPreview.revision;
      const attachedIds = new Set((uploadedPreview.documents ?? []).filter((doc) => doc?.status === 'ATTACHED').map((doc) => doc.fileId));
      if (!attachedIds.has(state.passportUpload.file.fileId) || !attachedIds.has(state.offerUpload.file.fileId)) {
        throw new Error('A07 did not read back both attached synthetic document IDs.');
      }
      const streamed = await streamFileGrant(cfg, anonKey, tokens.bd, fetchImpl,
        state.passportUpload.file, state.passportUpload.bytes, 'bangladesh');
      state.privateGrantSha256 = sha256Hex(streamed.bytes);
      state.privateGrantBytes = streamed.bytes.byteLength;
      setJourney(results, metadataById, 'J08_PRIVATE_DOCUMENT_LIFECYCLE', 'PASS',
        `Hosted A04/A05 attached two generated synthetic PDF files to ${state.caseId}; A50/A71 issued an opaque grant and streamed the passport file with matching MIME, ${streamed.bytes.byteLength} bytes, and SHA-256.`, nowIso);
    } catch (error) {
      setJourney(results, metadataById, 'J08_PRIVATE_DOCUMENT_LIFECYCLE', 'FAIL', `A04/A05/A50/A71 hosted document lifecycle failed: ${error instanceof Error ? error.message : String(error)}`, nowIso);
    }
  }

  if (draftCreated && state.offerUpload && state.passportUpload) {
    try {
      const finalized = requireOperationData(await bd({
        operationId: 'A08', method: 'POST', route: `/cases/${encodeURIComponent(state.caseId)}/finalize`,
        expectedRevision: state.bdRevision, idempotencyKey: randomUUID(),
        body: { consentAccepted: true, snapshot: state.snapshot },
      }), 'A08', (data) => data?.caseId === state.caseId && hasRevision(data) && data.revision > state.bdRevision &&
        data.locked === true && (data.reviewStatus === 'AWAITING_PAYMENT' || data.status === 'AWAITING_PAYMENT'),
      'consented, locked, authoritative application finalize').data;
      state.bdRevision = finalized.revision;
      setJourney(results, metadataById, 'J07_ASSISTED_APPLICATION', 'PASS',
        `Hosted A01 created ${state.caseId}; all three canonical A02 FM03/FM04/FM05 saves advanced revisions; A07 read the draft; A08 accepted consent and read back locked AWAITING_PAYMENT revision ${finalized.revision}.`, nowIso);
    } catch (error) {
      setJourney(results, metadataById, 'J07_ASSISTED_APPLICATION', 'FAIL', `A08 hosted finalize failed: ${error instanceof Error ? error.message : String(error)}`, nowIso);
    }
  } else if (draftCreated) {
    setJourney(results, metadataById, 'J07_ASSISTED_APPLICATION', 'FAIL', 'A08 was not attempted because both required synthetic document attachments were not verified.', nowIso);
  }

  if (!state.caseId || results.get('J07_ASSISTED_APPLICATION')?.status !== 'PASS' || results.get('J08_PRIVATE_DOCUMENT_LIFECYCLE')?.status !== 'PASS') {
    blockJourneys(results, metadataById, [
      'J09_SIMULATED_PAYMENTS', 'J10_EVIDENCE_REQUEST_RESOLUTION', 'J11_CROSS_OFFICE_TRANSFER',
      'J12_SERBIA_INSPECTION_DECISION', 'J13_REPORT_RELEASE_DISTRIBUTION',
      'J14_CITIZEN_VISIBILITY_SYNC', 'J16_PERSISTENT_SQL_VERIFICATION',
    ], 'Depends on the hosted synthetic application, private attachments, and finalize journey.', nowIso);
    return state;
  }

  // J10 uses A26/A28 before payment so the released request is resolved before transfer eligibility is evaluated.
  try {
    const dueAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const issued = requireOperationData(await bd({
      operationId: 'A26', method: 'POST', route: `/reviews/${encodeURIComponent(state.caseId)}/requests`,
      body: {
        requestType: 'DOCUMENT_CLARIFICATION', category: 'IDENTITY_DOCUMENT', dueAt,
        note: `Authorized synthetic acceptance request ${marker}: confirm the generated passport attachment.`,
      },
    }), 'A26', (data) => data?.caseId === state.caseId && Array.isArray(data.evidenceRequests),
    'structured FM15 evidence request record').data;
    const request = issued.evidenceRequests.find((item) => item?.status === 'OPEN' && item?.category === 'IDENTITY_DOCUMENT');
    if (!request?.requestId) throw new Error('A26 response omitted the newly issued open evidence request ID.');
    state.evidenceRequestId = request.requestId;
    const resolved = await bd({
      operationId: 'A28', method: 'POST', route: `/requests/${encodeURIComponent(request.requestId)}/resolve`,
      body: { disposition: 'ACCEPTED', reason: `Reviewed the authorized synthetic response for ${marker}; the attached synthetic PDF is present.` },
    });
    requireOperationData(resolved, 'A28', (data) => data?.caseId === state.caseId && Array.isArray(data.evidenceRequests), 'resolved FM15 request');
    const requestList = requireOperationData(await bd({
      operationId: 'A70', method: 'GET', route: `/cases/${encodeURIComponent(state.caseId)}/requests`,
    }), 'A70', (data) => Array.isArray(data) || Array.isArray(data?.items), 'authoritative evidence-request read-back').data;
    const requests = Array.isArray(requestList) ? requestList : requestList.items;
    const resolvedRequest = requests.find((item) => item?.requestId === request.requestId);
    if (resolvedRequest?.status !== 'RESOLVED' || resolvedRequest?.resolutionDisposition !== 'ACCEPTED') {
      throw new Error('A70 did not read back the A26 request as accepted and resolved after A28.');
    }
    setJourney(results, metadataById, 'J10_EVIDENCE_REQUEST_RESOLUTION', 'PASS',
      `Hosted A26 issued ${request.requestId}; A28 resolved the authorized synthetic response; A70 read back RESOLVED/ACCEPTED for ${state.caseId}.`, nowIso);
  } catch (error) {
    setJourney(results, metadataById, 'J10_EVIDENCE_REQUEST_RESOLUTION', 'FAIL', `A26/A28 hosted evidence-request lifecycle failed: ${error instanceof Error ? error.message : String(error)}`, nowIso);
  }

  // J09 creates and settles only the API's explicitly simulated payment method, then reads the receipt back.
  try {
    const order = requireOperationData(await bd({
      operationId: 'A09', method: 'POST', route: `/payments/${encodeURIComponent(state.caseId)}/order`,
      idempotencyKey: randomUUID(), body: { channel: 'ONLINE' },
    }), 'A09', (data) => typeof data?.orderId === 'string' || typeof data?.paymentId === 'string', 'created simulated payment order').data;
    state.orderId = String(order.orderId ?? order.paymentId);
    const settled = requireOperationData(await bd({
      operationId: 'A10', method: 'POST', route: `/orders/${encodeURIComponent(state.orderId)}/simulate`,
      idempotencyKey: randomUUID(),
      body: { channel: 'ONLINE', methodGroup: 'MOBILE_BANKING', selectedMethod: 'bKash (Simulated)', outcome: 'PAID' },
    }), 'A10', (data) => data?.caseId === state.caseId && hasRevision(data) &&
      (data.paidStatus === 'PAID' || data.paymentStatus === 'PAID'), 'paid synthetic application record').data;
    state.bdRevision = settled.revision;
    const paymentStatus = requireOperationData(await bd({
      operationId: 'A12', method: 'GET', route: `/orders/${encodeURIComponent(state.orderId)}/status`,
    }), 'A12', (data) => data?.orderId === state.orderId && data?.status === 'PAID', 'settled authoritative payment status').data;
    const receipt = requireOperationData(await bd({
      operationId: 'A14', method: 'GET', route: `/cases/${encodeURIComponent(state.caseId)}/receipt`,
    }), 'A14', (data) => data?.caseId === state.caseId && typeof data.receiptId === 'string' &&
      typeof data.receiptNumber === 'string' && data.receiptNumber.length > 0 &&
      Number.isFinite(data.amountBdt) && typeof data.issuedAt === 'string' && Number.isFinite(Date.parse(data.issuedAt)),
    'committed receipt ID, case parent, amount, and issued timestamp').data;
    if (!(Number(receipt.amountBdt) > 0)) throw new Error('A14 receipt amount was not positive.');
    state.receiptId = receipt.receiptId;
    state.receiptNumber = receipt.receiptNumber;
    setJourney(results, metadataById, 'J09_SIMULATED_PAYMENTS', 'PASS',
      `Hosted A09 created order ${state.orderId}; A10 recorded explicit ONLINE/bKash simulated PAID; A12 read PAID and A14 read receipt ${receipt.receiptNumber} for ${state.caseId}.`, nowIso);
    state.paymentStatus = paymentStatus.status;
  } catch (error) {
    setJourney(results, metadataById, 'J09_SIMULATED_PAYMENTS', 'FAIL', `A09/A10/A12/A14 hosted simulated-payment lifecycle failed: ${error instanceof Error ? error.message : String(error)}`, nowIso);
  }

  if (results.get('J10_EVIDENCE_REQUEST_RESOLUTION')?.status !== 'PASS' || results.get('J09_SIMULATED_PAYMENTS')?.status !== 'PASS') {
    blockJourneys(results, metadataById, ['J11_CROSS_OFFICE_TRANSFER', 'J12_SERBIA_INSPECTION_DECISION',
      'J13_REPORT_RELEASE_DISTRIBUTION', 'J14_CITIZEN_VISIBILITY_SYNC', 'J16_PERSISTENT_SQL_VERIFICATION'],
    'Depends on a resolved A26/A28 evidence request and A09/A10 committed simulated payment.', nowIso);
    return state;
  }

  // J11 moves the exact paid Bangladesh case and receives that same transfer in the Serbia queue.
  try {
    const currentBd = (await getBdCase('A17')).data;
    const transfer = requireOperationData(await bd({
      operationId: 'A29', method: 'POST', route: `/handoff/${encodeURIComponent(state.caseId)}`,
      expectedRevision: currentBd.revision, idempotencyKey: `transfer-${state.caseId}-rev-${currentBd.revision}`,
      body: { reason: `Authorized synthetic ADM-121 direct paid case ${marker}; all requests resolved.` },
    }), 'A29', (data) => data?.caseId === state.caseId && hasRevision(data) &&
      typeof data.transferId === 'string' && typeof data.transferReference === 'string', 'committed cross-office transfer').data;
    state.transferId = transfer.transferId;
    state.transferReference = transfer.transferReference;
    const received = requireOperationData(await rs({
      operationId: 'A30', method: 'POST', route: `/handoff/${encodeURIComponent(state.transferId)}/receive`,
      expectedRevision: transfer.revision, idempotencyKey: randomUUID(),
    }), 'A30', (data) => data?.caseId === state.caseId && data?.transferId === state.transferId &&
      data.transferReceived === true && hasRevision(data), 'Serbia acknowledgement of the same transfer ID').data;
    state.rsRevision = received.revision;
    state.rsCaseId = received.caseId;
    setJourney(results, metadataById, 'J11_CROSS_OFFICE_TRANSFER', 'PASS',
      `Hosted A29 committed ${state.transferId} (${state.transferReference}) for ${state.caseId}; A30 read back transferReceived=true on the same Serbia case ID.`, nowIso);
  } catch (error) {
    setJourney(results, metadataById, 'J11_CROSS_OFFICE_TRANSFER', 'FAIL', `A29/A30 hosted transfer lifecycle failed: ${error instanceof Error ? error.message : String(error)}`, nowIso);
  }

  if (results.get('J11_CROSS_OFFICE_TRANSFER')?.status !== 'PASS') {
    blockJourneys(results, metadataById, ['J12_SERBIA_INSPECTION_DECISION', 'J13_REPORT_RELEASE_DISTRIBUTION',
      'J14_CITIZEN_VISIBILITY_SYNC', 'J16_PERSISTENT_SQL_VERIFICATION'], 'Depends on the committed and Serbia-received transfer.', nowIso);
    return state;
  }

  // J12 runs a complete synthetic Serbia employer/site inspection and decision with real private evidence bytes.
  try {
    if (!cfg.syntheticEmployerId) throw new Error('OWBD_TEST_EMPLOYER_ID must identify an authorized synthetic verified employer for J12.');
    const queue = requireOperationData(await rs({
      operationId: 'A31', method: 'GET', route: '/rs/queue?page=0&pageSize=100',
    }), 'A31', (data) => Array.isArray(data?.employers), 'verified Serbia employer registry collection').data;
    const employer = queue.employers.find((item) => item?.employerId === cfg.syntheticEmployerId);
    if (!employer || !employer.legalName || !employer.registryAuthority || !employer.registryCode || !employer.verifiedAt) {
      throw new Error('A31 did not find the configured synthetic employer as an authoritative verified employer record.');
    }
    const linked = requireOperationData(await rs({
      operationId: 'A32', method: 'POST', route: `/rs/cases/${encodeURIComponent(state.caseId)}/link-employer`,
      expectedRevision: state.rsRevision,
      body: { employerId: employer.employerId, employerCheckId: `synthetic-employer-check-${marker}`,
        registryAuthority: employer.registryAuthority, registryCode: employer.registryCode },
    }), 'A32', (data) => data?.caseId === state.caseId && hasRevision(data) &&
      data.verifiedEmployerId === employer.employerId && data.verifiedEmployerRegistryCode === employer.registryCode,
    'verified employer link bound to the selected registry record').data;
    state.rsRevision = linked.revision;
    const started = requireOperationData(await rs({
      operationId: 'A34', method: 'POST', route: `/rs/cases/${encodeURIComponent(state.caseId)}/start`,
      expectedRevision: state.rsRevision,
    }), 'A34', (data) => data?.caseId === state.caseId && hasRevision(data) &&
      typeof data.inspectionAttemptId === 'string' && Array.isArray(data.inspectionCriteria),
    'started inspection attempt with canonical pinned criteria').data;
    state.rsRevision = started.revision;
    state.attemptId = started.inspectionAttemptId;
    if (started.inspectionCriteria.length !== 30 || new Set(started.inspectionCriteria.map((item) => item.criterionId)).size !== 30) {
      throw new Error(`A34 returned ${started.inspectionCriteria.length} unique inspection criteria; exactly 30 are required.`);
    }

    let rsRecord = started;
    const addSite = async (siteType, address, capacityCount) => {
      const result = requireOperationData(await rs({
        operationId: 'A35', method: 'POST', route: `/rs/cases/${encodeURIComponent(state.caseId)}/sites`,
        expectedRevision: rsRecord.revision,
        body: { siteType, address, municipality: 'Belgrade', capacityCount,
          provenance: `Synthetic ADM-121 test site ${marker}; no real site is represented.`, accessStatus: 'CONFIRMED' },
      }), 'A35', (data) => data?.caseId === state.caseId && hasRevision(data) && Array.isArray(data.sites),
      'versioned synthetic site record').data;
      rsRecord = result;
      const site = result.sites.find((item) => item?.siteType === siteType && item?.address === address);
      if (!site?.siteId) throw new Error(`A35 did not return the new ${siteType} site ID.`);
      return site;
    };
    const workplace = await addSite('WORKPLACE', `Synthetic Acceptance Workplace ${marker}`, 20);
    const accommodation = await addSite('ACCOMMODATION', `Synthetic Acceptance Accommodation ${marker}`, 20);
    state.siteIds = [workplace.siteId, accommodation.siteId];

    const employerEvidence = makeSyntheticPdf([
      'SYNTHETIC ACCEPTANCE EMPLOYER EVIDENCE — NOT AN OFFICIAL REGISTRY EXTRACT',
      `Synthetic test marker: ${marker}`,
      `Verified employer ID: ${employer.employerId}`,
      `Registry authority/code: ${employer.registryAuthority} / ${employer.registryCode}`,
      'This file is generated only to exercise private acceptance evidence storage.',
    ]);
    const workplaceEvidence = makeSyntheticSitePng('workplace');
    const accommodationEvidence = makeSyntheticSitePng('accommodation');
    const reportEvidence = makeSyntheticPdf([
      'SYNTHETIC ACCEPTANCE FIELD REPORT — NOT AN OFFICIAL INSPECTION',
      `Synthetic test marker: ${marker}`,
      'Observations are generated synthetic data used only to exercise ADM-121.',
    ]);
    const uploadInspection = async (fieldId, fileName, mimeType, bytes) => {
      const record = (await getRsCase()).data;
      rsRecord = record;
      const upload = await uploadSyntheticDocument(cfg, anonKey, tokens.rs, fetchImpl, {
        workspace: 'serbia', caseId: state.caseId, parentType: 'INSPECTION', parentId: state.attemptId,
        fieldId, fileName, mimeType, bytes, expectedRevision: record.revision,
      });
      rsRecord = (await getRsCase()).data;
      return upload.file;
    };
    const employerFile = await uploadInspection('F-0281', `synthetic-employer-${marker}.pdf`, 'application/pdf', employerEvidence);
    const workplaceFile = await uploadInspection('F-0276', `synthetic-workplace-${marker}.png`, 'image/png', workplaceEvidence);
    const accommodationFile = await uploadInspection('F-0277', `synthetic-accommodation-${marker}.png`, 'image/png', accommodationEvidence);
    const inspectionReportFile = await uploadInspection('F-0279', `synthetic-inspection-report-${marker}.pdf`, 'application/pdf', reportEvidence);
    const evidenceByArea = { EMPLOYER: employerFile, WORKPLACE: workplaceFile, ACCOMMODATION: accommodationFile };
    const criteria = started.inspectionCriteria.map((item) => {
      const file = evidenceByArea[item.area];
      if (!file || !item.criterionId || !item.labelEn || !item.labelBn) throw new Error('A34 criterion omitted its canonical area or bilingual labels.');
      return {
        ...item,
        outcome: 'SATISFACTORY',
        observation: `Synthetic acceptance evidence ${file.fileName} attached for test criterion ${item.criterionId}.`,
        reason: '', naTrigger: '', evidenceAttached: true, evidenceFileName: file.fileName,
      };
    });
    const header = {
      workplaceSiteId: workplace.siteId,
      accommodationSiteId: accommodation.siteId,
      inspectionDate: new Date().toISOString().slice(0, 10),
      locationSummary: `${workplace.address}; ${accommodation.address}; Belgrade (synthetic acceptance test)`,
      employerCheckId: String(rsRecord.employerCheckId ?? linked.employerCheckId ?? `synthetic-employer-check-${marker}`),
    };
    const evidence = {
      workplacePhotos: [workplaceFile], accommodationPhotos: [accommodationFile],
      findingsSummary: `Synthetic acceptance test ${marker}: generated worksite and accommodation evidence attached.`,
      reportFile: inspectionReportFile,
      inspectionComments: `This is an authorized synthetic acceptance journey; no real site visit or inspection finding is represented.`,
      attachment1: employerFile, attachment2: null,
    };
    rsRecord = requireOperationData(await rs({
      operationId: 'A37', method: 'PATCH', route: `/inspections/${encodeURIComponent(state.attemptId)}`,
      expectedRevision: rsRecord.revision, body: { header, criteria, evidence },
    }), 'A37', (data) => data?.caseId === state.caseId && hasRevision(data) &&
      data.inspectionCriteria?.length === 30 && data.inspectionEvidence?.reportFile?.fileId === inspectionReportFile.fileId,
    'saved 30 criteria, header, and attached inspection evidence').data;
    const recordedAt = new Date().toISOString();
    for (const area of ['EMPLOYER', 'WORKPLACE', 'ACCOMMODATION']) {
      rsRecord = requireOperationData(await rs({
        operationId: 'A38', method: 'POST', route: `/inspections/${encodeURIComponent(state.attemptId)}/access`,
        expectedRevision: rsRecord.revision,
        body: { area, result: 'GRANTED', actualVisitAt: recordedAt,
          note: `Synthetic ADM-121 acceptance access simulation for ${area}; no real site visit is claimed.` },
      }), 'A38', (data) => data?.caseId === state.caseId && hasRevision(data) &&
        data.inspectionAccessEvents?.some((event) => event.area === area && event.result === 'GRANTED' && event.actualVisitAt),
      `FM19 ${area} synthetic access event`).data;
    }
    const attemptPreview = requireOperationData(await rs({
      operationId: 'A39', method: 'GET', route: `/inspections/${encodeURIComponent(state.attemptId)}/preview`,
    }), 'A39', (data) => data?.attemptId === state.attemptId && data.canLock === true, 'server-derived lock readiness').data;
    state.canLock = attemptPreview.canLock;
    const locked = requireOperationData(await rs({
      operationId: 'A40', method: 'POST', route: `/inspections/${encodeURIComponent(state.attemptId)}/lock`,
      expectedRevision: rsRecord.revision, idempotencyKey: randomUUID(),
    }), 'A40', (data) => data?.caseId === state.caseId && data.inspectionLocked === true && hasRevision(data) &&
      data.inspectionCriteria?.length === 30,
    'locked 30-criterion inspection attempt').data;
    state.rsRevision = locked.revision;
    const decision = requireOperationData(await rs({
      operationId: 'A42', method: 'POST', route: '/decisions', expectedRevision: locked.revision,
      idempotencyKey: randomUUID(),
      body: { caseId: state.caseId, expectedRevision: locked.revision, outcome: 'APPROVED',
        reason: `Authorized synthetic ADM-121 acceptance decision ${marker}; based on generated evidence only.`,
        explanationEn: 'Approved for the synthetic acceptance journey only; no real applicant or employer finding is made.',
        explanationBn: 'শুধু সিন্থেটিক গ্রহণযোগ্যতা পরীক্ষার জন্য অনুমোদিত; কোনো বাস্তব আবেদনকারী বা নিয়োগকর্তা সম্পর্কে সিদ্ধান্ত নয়।' },
    }), 'A42', (data) => data?.caseId === state.caseId && data.inspectionLocked === true &&
      data.decisionOutcome === 'APPROVED' && hasRevision(data), 'decision committed against locked synthetic inspection').data;
    state.rsRevision = decision.revision;
    state.decisionOutcome = decision.decisionOutcome;
    setJourney(results, metadataById, 'J12_SERBIA_INSPECTION_DECISION', 'PASS',
      `Hosted A32 linked verified employer ${employer.employerId}; A34 initialized attempt ${state.attemptId}; A35 wrote two synthetic sites; A04/A05 attached four real synthetic evidence files; A37 saved 30 bilingual criteria; A38 recorded 3 marked-synthetic access events; A40 locked and A42 committed the test decision.`, nowIso);
  } catch (error) {
    setJourney(results, metadataById, 'J12_SERBIA_INSPECTION_DECISION', 'FAIL', `A32/A34/A35/A37/A38/A40/A42 hosted Serbia inspection lifecycle failed: ${error instanceof Error ? error.message : String(error)}`, nowIso);
  }

  if (results.get('J12_SERBIA_INSPECTION_DECISION')?.status !== 'PASS') {
    blockJourneys(results, metadataById, ['J13_REPORT_RELEASE_DISTRIBUTION', 'J14_CITIZEN_VISIBILITY_SYNC',
      'J16_PERSISTENT_SQL_VERIFICATION'], 'Depends on a locked and decided Serbia inspection record.', nowIso);
    return state;
  }

  // J13 renders, previews, releases and reads the six-category simulated distribution ledger.
  try {
    const rendered = requireOperationData(await rs({
      operationId: 'A45', method: 'POST', route: '/reports/render',
      expectedRevision: state.rsRevision, idempotencyKey: randomUUID(), body: { caseId: state.caseId },
    }), 'A45', (data) => data?.caseId === state.caseId && hasRevision(data) &&
      typeof data.reportId === 'string' && data.reportRendered === true && typeof data.reportContentHash === 'string',
    'canonical bilingual report render').data;
    state.rsRevision = rendered.revision;
    state.reportId = rendered.reportId;
    state.reportReference = rendered.reportReference;
    const preview = requireOperationData(await rs({
      operationId: 'A46', method: 'GET', route: `/reports/${encodeURIComponent(state.reportId)}/preview`,
    }), 'A46', (data) => data?.reportId === state.reportId && data.reportReference === state.reportReference,
    'report preview bound to the rendered report ID').data;
    const context = requireOperationData(await rs({
      operationId: 'A86', method: 'GET', route: `/cases/${encodeURIComponent(state.caseId)}/report-preview-context`,
    }), 'A86', (data) => typeof data?.explanationEn === 'string' && data.explanationEn.trim().length >= 10 &&
      typeof data?.explanationBn === 'string' && data.explanationBn.trim().length >= 10,
    'non-empty English and Bengali report content').data;
    state.bilingualReport = Boolean(context.explanationEn && context.explanationBn && preview.reportId);
    const released = requireOperationData(await rs({
      operationId: 'A47', method: 'POST', route: `/reports/${encodeURIComponent(state.reportId)}/release`,
      expectedRevision: state.rsRevision, idempotencyKey: `release-${state.reportId}-rev-${state.rsRevision}`,
      body: { reason: `Authorized synthetic ADM-121 release ${marker}; simulated distribution only.` },
    }), 'A47', (data) => data?.caseId === state.caseId && data.reportId === state.reportId &&
      data.reportReleased === true && hasRevision(data), 'released canonical bilingual report').data;
    state.rsRevision = released.revision;
    const distribution = requireOperationData(await rs({
      operationId: 'A51', method: 'GET', route: `/cases/${encodeURIComponent(state.caseId)}/distribution`,
    }), 'A51', (data) => Array.isArray(data) && data.length === 6, 'six-category report distribution ledger').data;
    const categories = new Set(distribution.map((item) => item?.recipientCategory));
    if (['CLIENT', 'MINISTRY', 'BMET', 'EMBASSY_ROME', 'BANGLADESH_OFFICE', 'SERBIA_OFFICE'].some((category) => !categories.has(category)) ||
      distribution.some((item) => item.reportVersion !== released.reportVersion || item.status !== 'DELIVERED_SIMULATED')) {
      throw new Error('A51 did not read back all six current-version simulated distribution deliveries.');
    }
    setJourney(results, metadataById, 'J13_REPORT_RELEASE_DISTRIBUTION', 'PASS',
      `Hosted A45 rendered ${state.reportId}; A46 previewed it; A86 verified English and Bengali text; A47 released version ${released.reportVersion}; A51 read all six simulated delivery categories.`, nowIso);
  } catch (error) {
    setJourney(results, metadataById, 'J13_REPORT_RELEASE_DISTRIBUTION', 'FAIL', `A45/A46/A47/A51 hosted report lifecycle failed: ${error instanceof Error ? error.message : String(error)}`, nowIso);
  }

  if (results.get('J13_REPORT_RELEASE_DISTRIBUTION')?.status !== 'PASS') {
    blockJourneys(results, metadataById, ['J14_CITIZEN_VISIBILITY_SYNC', 'J16_PERSISTENT_SQL_VERIFICATION'],
      'Depends on the released bilingual verification report.', nowIso);
    return state;
  }

  // J14 proves the report projection changes immediately after an authorized withdrawal.
  try {
    const before = requireOperationData(await rs({
      operationId: 'A80', method: 'GET', route: `/cases/${encodeURIComponent(state.caseId)}/released-report`,
    }), 'A80', (data) => data?.reportId === state.reportId && data.withdrawn === false &&
      typeof data.explanationEn === 'string' && typeof data.explanationBn === 'string',
    'released report projection visible to the authorized RS actor').data;
    const latestRs = (await getRsCase()).data;
    if (latestRs.reportId !== state.reportId || latestRs.revision < state.rsRevision) throw new Error('A79 case revision/report ID drifted before withdrawal.');
    const reason = `Authorized synthetic ADM-121 withdrawal ${marker}; no citizen report should remain current.`;
    const withdrawn = requireOperationData(await rs({
      operationId: 'A48', method: 'POST', route: `/reports/${encodeURIComponent(state.reportId)}/withdraw`,
      expectedRevision: latestRs.revision, body: { reason },
    }), 'A48', (data) => data?.caseId === state.caseId && data.reportId === state.reportId &&
      data.reportWithdrawn === true && data.reportWithdrawalReason === reason && hasRevision(data),
    'withdrawal with persisted reason').data;
    const after = requireOperationData(await rs({
      operationId: 'A80', method: 'GET', route: `/cases/${encodeURIComponent(state.caseId)}/released-report`,
    }), 'A80', (data) => data?.reportId === state.reportId && data.withdrawn === true &&
      data.withdrawalReason === reason,
    'immediately synchronized withdrawn citizen-facing report projection').data;
    state.rsRevision = withdrawn.revision;
    state.withdrawalReason = after.withdrawalReason;
    setJourney(results, metadataById, 'J14_CITIZEN_VISIBILITY_SYNC', 'PASS',
      `Hosted A80 read released report ${before.reportId}; A48 persisted withdrawal; a second A80 read immediately returned withdrawn=true and the matching reason.`, nowIso);
  } catch (error) {
    setJourney(results, metadataById, 'J14_CITIZEN_VISIBILITY_SYNC', 'FAIL', `A80/A48 hosted citizen-visibility synchronization failed: ${error instanceof Error ? error.message : String(error)}`, nowIso);
  }

  // J16 verifies current-run parent IDs and revisions through canonical authoritative reads, plus A60 audit events.
  try {
    const [bdRead, paymentRows, requestRows, rsRead, releasedProjection, distributionRows] = await Promise.all([
      getBdCase('A17'),
      bd({ operationId: 'A83', method: 'GET', route: `/bd/cases/${encodeURIComponent(state.caseId)}/payments` }),
      bd({ operationId: 'A70', method: 'GET', route: `/cases/${encodeURIComponent(state.caseId)}/requests` }),
      getRsCase(),
      rs({ operationId: 'A80', method: 'GET', route: `/cases/${encodeURIComponent(state.caseId)}/released-report` }),
      rs({ operationId: 'A51', method: 'GET', route: `/cases/${encodeURIComponent(state.caseId)}/distribution` }),
    ]);
    const bdRecord = bdRead.data;
    const paymentsRaw = requireOperationData(paymentRows, 'A83', (data) => Array.isArray(data) || Array.isArray(data?.items), 'payment attempt rows').data;
    const payments = Array.isArray(paymentsRaw) ? paymentsRaw : paymentsRaw.items;
    const requestsRaw = requireOperationData(requestRows, 'A70', (data) => Array.isArray(data) || Array.isArray(data?.items), 'evidence request rows').data;
    const requests = Array.isArray(requestsRaw) ? requestsRaw : requestsRaw.items;
    const rsRecord = rsRead.data;
    const projection = requireOperationData(releasedProjection, 'A80', (data) => data?.reportId === state.reportId && data.withdrawn === true,
      'withdrawn report projection').data;
    const dist = requireOperationData(distributionRows, 'A51', (data) => Array.isArray(data) && data.length === 6,
      'withdrawn six-category distribution rows').data;
    const exactPayment = payments.find((item) => item?.paymentOrderId === state.orderId && item?.status === 'PAID');
    const exactRequest = requests.find((item) => item?.requestId === state.evidenceRequestId && item?.status === 'RESOLVED');
    const parentConsistent = bdRecord.transferId === state.transferId && bdRecord.serbiaAcknowledged === true &&
      rsRecord.caseId === state.caseId && rsRecord.transferId === state.transferId && rsRecord.transferReceived === true;
    const revisionsConsistent = bdRecord.revision >= state.bdRevision && rsRecord.revision >= state.rsRevision;
    const reportConsistent = rsRecord.reportId === state.reportId && rsRecord.reportWithdrawn === true &&
      rsRecord.reportWithdrawalReason === state.withdrawalReason && projection.reportId === state.reportId;
    if (!exactPayment || !exactRequest || !parentConsistent || !revisionsConsistent || !reportConsistent ||
      !rsRecord.inspectionLocked || rsRecord.inspectionCriteria?.length !== 30 ||
      dist.some((item) => item.status !== 'WITHDRAWN' || item.reportVersion !== rsRecord.reportVersion)) {
      throw new Error('Canonical API read-backs did not reconcile exact payment, request, transfer parent IDs, revisions, inspection, report withdrawal, and six delivery rows.');
    }

    const auditById = new Map();
    for (const search of [state.caseId, state.reference]) {
      const qs = new URLSearchParams({ locale: 'EN', purpose: 'ADMIN_ACTIVITY_REVIEW', sort: 'NEWEST', limit: '50', q: search });
      const audit = requireOperationData(await admin({
        operationId: 'A60', method: 'GET', route: `/admin/activity?${qs.toString()}`,
      }), 'A60', (data) => Array.isArray(data?.items), 'current-run redacted audit page').data;
      for (const event of audit.items) {
        if (event?.eventId && (event.entityRef === state.caseId || event.entityRef === state.reference)) {
          auditById.set(event.eventId, event);
        }
      }
    }
    if (auditById.size < 4 || !Array.from(auditById.values()).every((event) =>
      typeof event.action === 'string' && typeof event.entityType === 'string' &&
      typeof event.correlationId === 'string' && typeof event.result === 'string')) {
      throw new Error(`A60 returned ${auditById.size} current-run audit events bound to the created case ID/reference; at least four canonical events are required.`);
    }
    state.readback = {
      bdRevision: bdRecord.revision, rsRevision: rsRecord.revision, paymentOrderId: state.orderId,
      receiptId: state.receiptId, evidenceRequestId: state.evidenceRequestId, transferId: state.transferId,
      inspectionAttemptId: state.attemptId, reportId: state.reportId, auditEventCount: auditById.size,
    };
    setJourney(results, metadataById, 'J16_PERSISTENT_SQL_VERIFICATION', 'PASS',
      `Hosted canonical API read-back verified current-run Bangladesh case ${state.caseId} revision ${bdRecord.revision}, paid order ${state.orderId}, receipt ${state.receiptId}, resolved request ${state.evidenceRequestId}, same-parent transfer ${state.transferId}, Serbia revision ${rsRecord.revision}, 30 locked criteria, withdrawn report ${state.reportId}, and six withdrawn delivery rows. A60 returned ${auditById.size} matching audit events bound to the current case ID/reference. Evidence scope: hosted API read-back plus audit; this runner did not issue direct SQL.`, nowIso);
  } catch (error) {
    setJourney(results, metadataById, 'J16_PERSISTENT_SQL_VERIFICATION', 'FAIL',
      `Hosted API read-back/audit reconciliation failed: ${error instanceof Error ? error.message : String(error)}. Direct SQL was not issued by this runner.`, nowIso);
  }

  return state;
}

// Retry only transient responses for reads or commands carrying an idempotency key.
// File uploads and authentication requests are deliberately excluded.
export function retryHostedFetch(fetchImpl, sleep = ms => new Promise(resolve => setTimeout(resolve, ms))) {
  return async (url, options = {}) => {
    const target = new URL(url);
    const method = (options.method ?? 'GET').toUpperCase();
    const gateway = target.pathname.startsWith('/functions/v1/owbd-api/');
    let keyed = false;
    if (gateway && ['POST','PATCH','DELETE'].includes(method) && typeof options.body === 'string') {
      try { keyed = /^[0-9a-f-]{36}$/i.test(JSON.parse(options.body)?.requestKey ?? ''); } catch {}
    }
    const eligible = gateway && (method === 'GET' || keyed);
    for (let attempt = 0; ; attempt++) {
      const response = await fetchImpl(url, options);
      if (!eligible || ![429,502,503,504].includes(response.status) || attempt >= 3) return response;
      await response.body?.cancel().catch(() => {});
      await sleep(1000 * 2 ** attempt);
    }
  };
}

export async function runHostedAcceptanceHandoff(options = {}) {
  const env = options.env ?? process.env;
  const fetchImpl = options.fetchImpl ?? retryHostedFetch(globalThis.fetch);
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
  const fullOfficeAcceptance = usesFullOfficeWorkflowAcceptance(cfg.backendVersion);
  const officeMode = fullOfficeAcceptance || cfg.backendVersion === 'owbd-api-office-v1';
  if (officeMode && cfg.apiBaseUrl !== cfg.supabaseUrl + '/functions/v1/owbd-api') {
    return {passed:false,blocked:true,evidence:null,errors:['Office acceptance requires the canonical Supabase production gateway.']};
  }
  const loadedSupplemental = loadSupplementalResults(options);
  if (!loadedSupplemental.ok) {
    return {
      passed: false,
      blocked: true,
      errors: [loadedSupplemental.error],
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
        detail: 'Not yet executed against the approved hosted API.',
      },
    ]),
  );

  // Caller-provided outcomes cannot certify any mandatory hosted journey.
  const supplementalItemErrors = [];
  for (const item of supplementalJourneyResults) {
    if (!item || typeof item !== 'object' || Array.isArray(item) || typeof item.id !== 'string') {
      supplementalItemErrors.push(
        'SUPPLEMENTAL_INVALID_ENTRY: Every supplemental journey entry must be an object with a string id.',
      );
      continue;
    }
    const id = item.id.trim();
    if (!journeyMetaById.has(id)) {
      supplementalItemErrors.push(
        `SUPPLEMENTAL_UNKNOWN_JOURNEY_ID: Supplemental evidence references unknown journey ID (${id || 'missing'}).`,
      );
      continue;
    }
    supplementalItemErrors.push(
      `SUPPLEMENTAL_RUNNER_JOURNEY_FORBIDDEN: Runner-owned journey ${id} cannot be supplied via supplemental evidence.`,
    );
  }

  if (supplementalItemErrors.length > 0) {
    return {
      passed: false,
      blocked: true,
      errors: supplementalItemErrors,
      evidence: null,
    };
  }

  // Verify the actual hosted gateway before any authenticated synthetic mutations.
  // Environment labels alone cannot establish the backend version.
  try {
    const response = await fetchImpl(`${cfg.apiBaseUrl}/help?locale=EN`, {
      method: 'GET', redirect: 'error', headers: { Accept: 'application/json', apikey: cfg.anonKey },
    });
    const body = await response.json().catch(() => null);
    const actual = typeof body?.meta?.backendVersion === 'string' ? body.meta.backendVersion.trim() : '';
    if (response.status !== 200 || !cfg.backendVersion || actual !== cfg.backendVersion) {
      return { passed: false, blocked: true, evidence: null,
        errors: [`BACKEND_VERSION_UNVERIFIED: Expected ${cfg.backendVersion || 'a specified version'}, received ${actual || 'no version'} (HTTP ${response.status}).`] };
    }
  } catch (error) {
    return { passed: false, blocked: true, evidence: null,
      errors: [`BACKEND_VERSION_UNVERIFIED: ${error instanceof Error ? error.message : String(error)}`] };
  }

  const nowIso = () => new Date().toISOString();
  const tokens = { bd: '', rs: '', admin: '', rsIntake: '' };
  try {
    const bdSign = await signInManagedAccount(
      cfg.supabaseUrl,
      cfg.anonKey,
      cfg.credentials.bd.email,
      cfg.credentials.bd.password,
      fetchImpl,
    );
    tokens.bd = bdSign.accessToken;
    const rsSign = await signInManagedAccount(
      cfg.supabaseUrl,
      cfg.anonKey,
      cfg.credentials.rs.email,
      cfg.credentials.rs.password,
      fetchImpl,
    );
    tokens.rs = rsSign.accessToken;
    const adminSign = await signInManagedAccount(
      cfg.supabaseUrl,
      cfg.anonKey,
      cfg.credentials.admin.email,
      cfg.credentials.admin.password,
      fetchImpl,
    );
    tokens.admin = adminSign.accessToken;

    const [bdAccess, rsAccess, adminAccess] = await Promise.all([
      callApi(cfg.apiBaseUrl, cfg.anonKey, tokens.bd, 'GET', '/session/access', undefined, fetchImpl),
      callApi(cfg.apiBaseUrl, cfg.anonKey, tokens.rs, 'GET', '/session/access', undefined, fetchImpl),
      callApi(cfg.apiBaseUrl, cfg.anonKey, tokens.admin, 'GET', '/session/access', undefined, fetchImpl),
    ]);

    const bdScope =
      bdAccess.status === 200
        ? (officeMode ? validateOfficeAccess(bdAccess.json, bdSign.subjectId, 'BD') : validateStaffAccessProjection(bdAccess.json, { subjectId: bdSign.subjectId, workspace: 'BD' }))
        : { ok: false, reason: `HTTP ${bdAccess.status}` };
    const rsScope =
      rsAccess.status === 200
        ? (officeMode ? validateOfficeAccess(rsAccess.json, rsSign.subjectId, 'RS') : validateStaffAccessProjection(rsAccess.json, { subjectId: rsSign.subjectId, workspace: 'RS' }))
        : { ok: false, reason: `HTTP ${rsAccess.status}` };
    const adminScope =
      adminAccess.status === 200
        ? (officeMode ? validateOfficeAccess(adminAccess.json, adminSign.subjectId, 'ADMIN') : validateStaffAccessProjection(adminAccess.json, { subjectId: adminSign.subjectId, workspace: 'ADMIN' }))
        : { ok: false, reason: `HTTP ${adminAccess.status}` };

    let rsIntakeSign = null, rsIntakeScope = null;
    if (fullOfficeAcceptance) {
      rsIntakeSign = await signInManagedAccount(cfg.supabaseUrl,cfg.anonKey,
        cfg.credentials.rsIntake.email,cfg.credentials.rsIntake.password,fetchImpl);
      tokens.rsIntake = rsIntakeSign.accessToken;
      const access = await callApi(cfg.apiBaseUrl,cfg.anonKey,tokens.rsIntake,'GET','/session/access',undefined,fetchImpl);
      rsIntakeScope = access.status === 200 ? validateOfficeAccess(access.json,rsIntakeSign.subjectId,'RS','RS_INTAKE') : {ok:false};
    }
    const authOk = (!officeMode || (bdSign.synthetic && rsSign.synthetic && adminSign.synthetic)) &&
      bdScope.ok && rsScope.ok && adminScope.ok &&
      new Set([bdScope.officeId,rsScope.officeId,adminScope.officeId]).size === 3 &&
      new Set([bdSign.subjectId,rsSign.subjectId,adminSign.subjectId]).size === 3 &&
      (!fullOfficeAcceptance || (rsIntakeSign?.synthetic && rsIntakeScope?.ok &&
        rsIntakeScope.officeId === rsScope.officeId &&
        ![bdSign.subjectId,rsSign.subjectId,adminSign.subjectId].includes(rsIntakeSign.subjectId)));
    let dutySubjects={};
    if(fullOfficeAcceptance&&authOk){
      const call=(token,method,route,body)=>callApi(cfg.apiBaseUrl,cfg.anonKey,token,method,route,body,fetchImpl);
      const duty=await openOfficeSessions({env,origin:cfg.supabaseUrl,base:cfg.apiBaseUrl,anonKey:cfg.anonKey,
       fetchImpl,signIn:signInManagedAccount,call,
       existingSubjects:[bdSign.subjectId,rsSign.subjectId,adminSign.subjectId,rsIntakeSign.subjectId]});
      Object.assign(tokens,duty.tokens);dutySubjects=duty.subjects;
    }
    results.set('J01_MANAGED_STAFF_SIGN_IN', {
      id: 'J01_MANAGED_STAFF_SIGN_IN',
      name: journeyMetaById.get('J01_MANAGED_STAFF_SIGN_IN').name,
      status: authOk ? 'PASS' : 'FAIL',
      detail: authOk
        ? `Verified A74+A78 canonical envelopes and scopes: BD(${bdScope.activeRoles.join(',')}, req=${bdScope.requestId}), RS(${rsScope.activeRoles.join(',')}, req=${rsScope.requestId}), ADMIN(${adminScope.activeRoles.join(',')}, req=${adminScope.requestId}).`
        : `A78 validation failed: bd=${bdScope.ok ? 'ok' : bdScope.reason}; rs=${rsScope.ok ? 'ok' : rsScope.reason}; admin=${adminScope.ok ? 'ok' : adminScope.reason}.`,
      executedAt: nowIso(),
    });

    let adminAcceptanceState = {};
    let officeIntakeState = null;
    if (authOk && officeMode) {
      const call = (token, method, route, body) => callApi(cfg.apiBaseUrl, cfg.anonKey, token, method, route, body, fetchImpl);
      const marker = randomUUID().replace(/-/g,'').slice(0,12).toUpperCase();
      const intake = await exerciseOfficeIntake({cfg,tokens,call,fetchImpl,marker,
        makeSnapshot:(...args)=>{const snapshot=makeSyntheticApplicationSnapshot(...args);
          if(fullOfficeAcceptance)snapshot.applicantEmail=env.OWBD_TEST_CLIENT_EMAIL;
          if(cfg.backendVersion==='owbd-api-manual-handoff-v1'){
            const suffix=String(parseInt(marker.slice(0,8),16)%100000000).padStart(8,'0');
            snapshot.applicantMobile='+88017'+suffix;
          }
          return snapshot;},
        makeForms:canonicalAssistedDraftForms,makePdf:makeSyntheticPdf});
      officeIntakeState = intake.state;
      if(cfg.backendVersion==='owbd-api-manual-handoff-v1' && intake.results.J09_SIMULATED_PAYMENTS?.status==='PASS'){
        try {
          const detail=await exerciseCompanySubmission({cfg,tokens,fetchImpl,marker,
            company:intake.company,context:intake.context,
            makeSnapshot:makeSyntheticApplicationSnapshot,makeForms:canonicalAssistedDraftForms,makePdf:makeSyntheticPdf});
          intake.results.J09_SIMULATED_PAYMENTS.detail+=' '+detail;
        } catch(error) {
          intake.results.J09_SIMULATED_PAYMENTS={status:'FAIL',detail:'Company submission acceptance failed: '+(error instanceof Error?error.message:String(error))};
        }
      }
      for (const [id, result] of Object.entries(intake.results)) setJourney(results,journeyMetaById,id,result.status,result.detail,nowIso);
      const checks = await checkOfficeWorkspaces({call,tokens,scopes:{bd:bdScope,rs:rsScope,admin:adminScope},
        search:'Synthetic company '+marker,caseId:officeIntakeState?.caseId});
      for (const [id, result] of Object.entries(checks)) setJourney(results,journeyMetaById,id,result.status,result.detail,nowIso);
      if (fullOfficeAcceptance) {
        let activatedClientToken = null;
        try {
          activatedClientToken = await activateHostedSyntheticApplicant({
            cfg, intakeToken: tokens.bd, state: officeIntakeState, marker, fetchImpl,
          });
          tokens.client = activatedClientToken;
        } catch (error) {
          setJourney(results,journeyMetaById,'J10_EVIDENCE_REQUEST_RESOLUTION','FAIL',
            `Synthetic applicant activation failed: ${error instanceof Error ? error.message : String(error)}`,nowIso);
        }
        const transfer = await exerciseOfficeTransfer({call,token:tokens.rsIntake,state:officeIntakeState,marker});
        setJourney(results,journeyMetaById,'J11_CROSS_OFFICE_TRANSFER',transfer.status,transfer.detail,nowIso);
        const evidence=transfer.status!=='PASS'
          ? {status:'BLOCKED',detail:'The synthetic transfer must pass first.'}
          : !activatedClientToken
            ? {status:'BLOCKED',detail:'The synthetic applicant activation must pass first.'}
            : await exerciseOfficeEvidence({call,leadToken:tokens.rsLead,
              clientToken:activatedClientToken,foreignToken:tokens.foreignClient,state:officeIntakeState,marker});
        setJourney(results,journeyMetaById,'J10_EVIDENCE_REQUEST_RESOLUTION',evidence.status,evidence.detail,nowIso);
        if(evidence.status==='PASS'){
          const decision=await exerciseOfficeDecision({cfg,tokens,subjects:dutySubjects,state:officeIntakeState,
            marker,fetchImpl,call,makePdf:makeSyntheticPdf,makePng:makeSyntheticSitePng});
          for(const [id,r] of Object.entries(decision))setJourney(results,journeyMetaById,id,r.status,r.detail,nowIso);
          const persistence=decision.J14_CITIZEN_VISIBILITY_SYNC?.status==='PASS'?
            await checkOfficePersistence({call,adminToken:tokens.admin,state:officeIntakeState}):
            {status:'BLOCKED',detail:'The synthetic release and withdrawal must pass first.'};
          setJourney(results,journeyMetaById,'J16_PERSISTENT_SQL_VERIFICATION',persistence.status,persistence.detail,nowIso);
        }else blockJourneys(results,journeyMetaById,['J12_SERBIA_INSPECTION_DECISION',
          'J13_REPORT_RELEASE_DISTRIBUTION','J14_CITIZEN_VISIBILITY_SYNC','J16_PERSISTENT_SQL_VERIFICATION'],
          'The synthetic evidence request must be resolved first.',nowIso);
      }else blockJourneys(results,journeyMetaById,[
        'J10_EVIDENCE_REQUEST_RESOLUTION','J11_CROSS_OFFICE_TRANSFER','J12_SERBIA_INSPECTION_DECISION',
        'J13_REPORT_RELEASE_DISTRIBUTION','J14_CITIZEN_VISIBILITY_SYNC','J16_PERSISTENT_SQL_VERIFICATION',
      ],'These journeys require approved office policies and separately assigned synthetic roles.',nowIso);
    } else if (authOk) {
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
      adminAcceptanceState = await executeAdminAcceptanceJourneys(
        cfg, tokens, cfg.anonKey, fetchImpl, results, journeyMetaById, nowIso,
      );
    } else {
      blockJourneys(results, journeyMetaById, [
        'J07_ASSISTED_APPLICATION', 'J08_PRIVATE_DOCUMENT_LIFECYCLE', 'J09_SIMULATED_PAYMENTS',
        'J10_EVIDENCE_REQUEST_RESOLUTION', 'J11_CROSS_OFFICE_TRANSFER', 'J12_SERBIA_INSPECTION_DECISION',
        'J13_REPORT_RELEASE_DISTRIBUTION', 'J14_CITIZEN_VISIBILITY_SYNC', 'J16_PERSISTENT_SQL_VERIFICATION',
      ], 'Depends on verified BD, RS, and Super Admin managed staff scopes.', nowIso);
    }

    if (officeMode) {
      if (authOk) {
        const call = (token, method, route, body) => callApi(cfg.apiBaseUrl, cfg.anonKey, token, method, route, body, fetchImpl);
        const result = await checkOfficeGrantRevocation({cfg,tokens,call,fetchImpl,fixture:{
          fileId:officeIntakeState?.lastDocument?.fileId ?? cfg.testFileId,
          sha256:officeIntakeState?.lastDocument?.sha256 ?? cfg.testFileSha256,
          sizeBytes:officeIntakeState?.lastDocument?.sizeBytes ?? cfg.testFileSize,
          mimeType:officeIntakeState?.lastDocument?.mimeType ?? cfg.testFileMime}});
        setJourney(results,journeyMetaById,'J15_LOGOUT_AND_GRANT_REVOCATION',result.status,result.detail,nowIso);
      }
      // Revoke the other managed sessions without disclosing their tokens.
      await Promise.allSettled([...new Set(Object.values(tokens).filter(Boolean))].map(token =>
        fetchImpl(cfg.supabaseUrl+'/auth/v1/logout?scope=local',{method:'POST',redirect:'error',
          headers:{apikey:cfg.anonKey,Authorization:'Bearer '+token}})));
    } else {
    // J15: Exercise the SAME real, previously readable A50/A71 grant before A77,
    // after A77 while the session is still valid, and after provider sign-out.
    // No test file or a failed initial stream can never certify revocation.
    let issuedGrantRoute = '';
    let preRevokeGrantOk = false;
    let preRevokeGrantStatus = 'not-configured';
    let preRevokeBytes = 0;
    const runnerFile = adminAcceptanceState?.passportUpload?.file;
    const revokeFileId = runnerFile?.fileId ?? cfg.testFileId;
    const revokeFileMime = runnerFile?.mimeType ?? '';
    const revokeFileSize = runnerFile?.sizeBytes ?? 0;
    const revokeFileSha = String(runnerFile?.sha256 ?? '').replace(/^sha256:/i, '').toLowerCase();
    if (UUID.test(revokeFileId)) {
      try {
        const grantRes = await callOperation(cfg, cfg.anonKey, tokens.bd, {
          operationId: 'A50', workspace: 'bangladesh', method: 'POST',
          route: `/files/${encodeURIComponent(revokeFileId)}/grant`,
        }, fetchImpl);
        const d = grantRes.json?.data;
        const api = new URL(cfg.apiBaseUrl);
        const grantValue = d?.grantUrl ?? d?.redeemUrl ?? d?.redeemPath ??
          (typeof d?.opaqueToken === 'string' ? `${cfg.apiBaseUrl}/files/grants/${d.opaqueToken}` : '');
        const grant = grantValue.startsWith('/files/grants/')
          ? new URL(`${cfg.apiBaseUrl}${grantValue}`)
          : new URL(grantValue, cfg.apiBaseUrl);
        const expectedMime = revokeFileMime || d?.mimeType;
        if (grantRes.status >= 200 && grantRes.status < 300 && isCanonicalApiEnvelope(grantRes.json) &&
            d?.fileId === revokeFileId && ['application/pdf','image/jpeg','image/png'].includes(expectedMime) &&
            typeof d.expiresAt === 'string' && Date.parse(d.expiresAt) > Date.now() && grantValue) {
          const prefix = api.pathname.replace(/\/+$/, '') + '/files/grants/';
          if (grant.origin === api.origin && !grant.username && !grant.password && !grant.search && !grant.hash && grant.pathname.startsWith(prefix) && /^[a-f0-9]{64}$/i.test(grant.pathname.slice(prefix.length)) && (!d.opaqueToken || d.opaqueToken === grant.pathname.slice(prefix.length))) {
            issuedGrantRoute = '/files/grants/' + grant.pathname.slice(prefix.length);
            const preUrl = new URL(cfg.apiBaseUrl + issuedGrantRoute);
            const preHeaders = {Accept:expectedMime,apikey:cfg.anonKey,Authorization:`Bearer ${tokens.bd}`,'x-client-info':'owbd-admin-web/2.0','X-OWBD-Context':'admin:bangladesh'};
            if (cfg.corsSafeHeaders) preUrl.searchParams.set('_op','A71');
            else preHeaders['X-OWBD-Operation-Id'] = 'A71';
            const pre = await fetchImpl(preUrl, {method:'GET',redirect:'error',headers:preHeaders});
            preRevokeGrantStatus = String(pre.status);
            if (pre.status === 200 && !pre.redirected && pre.headers.get('content-type')?.split(';')[0].trim() === expectedMime && pre.body) {
              const preBytes = new Uint8Array(await pre.arrayBuffer());
              preRevokeBytes = preBytes.byteLength;
              const expectedSize = revokeFileSize || d.sizeBytes;
              const expectedSha = revokeFileSha || String(d.sha256 ?? '').replace(/^sha256:/i, '').toLowerCase();
              const actualSha = createHash('sha256').update(preBytes).digest('hex');
              preRevokeGrantOk = preRevokeBytes > 0 && preRevokeBytes <= 10*1024*1024 &&
                Number.isInteger(expectedSize) && expectedSize === preRevokeBytes &&
                /^[a-f0-9]{64}$/.test(expectedSha) && actualSha === expectedSha;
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
        const deniedUrl = new URL(cfg.apiBaseUrl + issuedGrantRoute);
        const deniedHeaders = {Accept:'application/json',apikey:cfg.anonKey,Authorization:`Bearer ${tokens.bd}`,'x-client-info':'owbd-admin-web/2.0','X-OWBD-Context':'admin:bangladesh'};
        if (cfg.corsSafeHeaders) deniedUrl.searchParams.set('_op','A71');
        else deniedHeaders['X-OWBD-Operation-Id'] = 'A71';
        const response = await fetchImpl(deniedUrl,{method:'GET',redirect:'error',headers:deniedHeaders});
        const json = await response.json().catch(()=>null);
        return {status:String(response.status),denied:(afterLogout?[401,403,404,410]:[403,404,410]).includes(response.status) && isStructuredErrorEnvelope(json)};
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
    }
  } catch (err) {
    await Promise.allSettled(Object.values(tokens).filter(Boolean).map(token =>
      fetchImpl(cfg.supabaseUrl+'/auth/v1/logout?scope=local',{method:'POST',redirect:'error',
        headers:{apikey:cfg.anonKey,Authorization:'Bearer '+token}})));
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
