#!/usr/bin/env node
/**
 * Mandatory Hosted Production Release Gate (D10 / D22 / D23 / D24 / ADM-08 / ADM-121 / ADM-122 — V2.2 FINAL).
 *
 * Fails with non-zero exit code unless ALL production safety conditions hold:
 * 1. Single authoritative reproducible dependency lockfile (bun.lock) exists without competing lockfiles.
 * 2. Production API base URL is configured, uses HTTPS on standard port 443, targets an exact approved
 *    production host AND exact approved Edge Function path (/functions/v1/owbd-api on kxnwyeqyutuedowmrjll.supabase.co),
 *    and rejects candidate, acceptance, staging, dev, test, or unrelated Edge Functions (D24).
 * 3. No private/service-role secret keys or dev fixture tokens exist in env vars or built dist/ bundle.
 * 4. Probing the production API never skips cleanly for release certification, never assumes /health,
 *    rejects redirects, HTTP 401/403/404/429/5xx, HTTP 200 JSON null, { data: null }, and bare { ok: true }
 *    responses without a valid canonical FINAL R3 { data, meta } envelope (D22).
 * 5. Hosted acceptance verification rejects unsupported boolean flags and requires evidence bound to
 *    sourceCommit, frontendVersion, backendVersion, approvedEndpoint, executionId, executedAt, and
 *    passing testResults (D23).
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import {
  MANDATORY_HOSTED_JOURNEYS,
  MANDATORY_HOSTED_JOURNEY_IDS,
  MANDATORY_HOSTED_JOURNEY_SET,
} from './hosted-acceptance-registry.mjs';
import {
  containsForbiddenEvidenceSecrets,
  isPathInsideDir,
} from './hosted-acceptance-transport.mjs';

export { MANDATORY_HOSTED_JOURNEYS, MANDATORY_HOSTED_JOURNEY_IDS };

export const APPROVED_SUPABASE_HOST = 'kxnwyeqyutuedowmrjll.supabase.co';
export const APPROVED_SUPABASE_FUNCTION_PATH = '/functions/v1/owbd-api';
export const APPROVED_PRODUCTION_HOSTS = [
  APPROVED_SUPABASE_HOST,
  'api.oneworldbd.org',
  'oneworldbd.org',
  'api.oneworld.bd',
  'oneworld.bd',
];

const APPROVED_CUSTOM_API_PATH_PREFIXES = ['', '/', '/v1', '/api', APPROVED_SUPABASE_FUNCTION_PATH];
const APPROVED_SUPABASE_AUTH_PATHS = ['', '/', '/auth/v1'];

const FORBIDDEN_NON_PRODUCTION_SLUGS =
  /owbd-api-(candidate|acceptance|staging|dev|test)\b/i;

const FORBIDDEN_PATTERNS = [
  { label: 'Supabase secret key (sb_secret_)', pattern: /sb_secret_[A-Za-z0-9_-]{8,}/ },
  { label: 'Supabase service_role claim', pattern: /["']role["']\s*:\s*["']service_role["']/i },
  { label: 'Dev fixture bearer token', pattern: /dev-jwt-[a-z0-9-]+/i },
];

export function isApprovedProductionOrigin(rawUrl, kind = 'api') {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return { ok: false, reason: 'Production URL is missing or empty.' };
  }
  const trimmed = rawUrl.trim();
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, reason: 'Invalid URL syntax.' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, reason: 'Production URL must use HTTPS.' };
  }
  if (parsed.port !== '' && parsed.port !== '443') {
    return {
      ok: false,
      reason: `Unauthorized production port (${parsed.port}). Standard HTTPS (443) is required.`,
    };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, reason: 'Production URL must not embed credentials.' };
  }
  if (parsed.search || parsed.hash) {
    return { ok: false, reason: 'Production URL must not include query string or fragment.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (!APPROVED_PRODUCTION_HOSTS.includes(host)) {
    return {
      ok: false,
      reason: `Unapproved production origin host: ${host} (exact host allowlist required).`,
    };
  }
  if (FORBIDDEN_NON_PRODUCTION_SLUGS.test(trimmed)) {
    return {
      ok: false,
      reason: 'Production API URL cannot reference candidate, acceptance, staging, dev, or test endpoints.',
    };
  }

  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  if (host === APPROVED_SUPABASE_HOST) {
    if (kind === 'auth') {
      if (!APPROVED_SUPABASE_AUTH_PATHS.includes(cleanPath)) {
        return {
          ok: false,
          reason: `Unapproved Supabase Auth path (${cleanPath || '/'}). Expected root origin or /auth/v1.`,
        };
      }
    } else if (cleanPath !== APPROVED_SUPABASE_FUNCTION_PATH) {
      return {
        ok: false,
        reason: `Unapproved Supabase function path (${cleanPath || '/'}). Exact ${APPROVED_SUPABASE_FUNCTION_PATH} is required.`,
      };
    }
  } else if (!APPROVED_CUSTOM_API_PATH_PREFIXES.includes(cleanPath)) {
    return {
      ok: false,
      reason: `Unapproved API path (${cleanPath || '/'}) on ${host}.`,
    };
  }

  return { ok: true, normalized: trimmed.replace(/\/+$/, ''), origin: parsed.origin };
}

function isCanonicalConnectivityEnvelope(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, reason: 'HTTP 200 response body is not a JSON object.' };
  }
  // D22: Bare { ok: true } without canonical FINAL R3 meta + non-null data is rejected
  if (!('meta' in raw)) {
    return {
      ok: false,
      reason: 'HTTP 200 response lacks canonical FINAL R3 meta envelope (unsupported bare { ok: true } rejected).',
    };
  }

  const meta = raw.meta;
  const hasData = Object.prototype.hasOwnProperty.call(raw, 'data');
  const hasError = Object.prototype.hasOwnProperty.call(raw, 'error');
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
    return { ok: false, reason: 'HTTP 200 FINAL R3 meta header is missing or malformed.' };
  }
  if (hasError) {
    return { ok: false, reason: 'HTTP 200 FINAL R3 response unexpectedly contains an error payload.' };
  }
  if (!hasData || raw.data === null || raw.data === undefined || typeof raw.data !== 'object') {
    return { ok: false, reason: 'HTTP 200 FINAL R3 response has null or non-object data.' };
  }

  return { ok: true };
}

const FORBIDDEN_PLACEHOLDER_VERSION = /^(unknown|tbd|todo|none|n\/a|placeholder|mock|fixture|manual|test-only|unconfirmed.*|pending.*)$/i;
const FORBIDDEN_PLACEHOLDER_EVIDENCE =
  /\b(not yet executed|unexecuted|mock|fixture|placeholder|fabricated|manual pass|manual override|todo|skipped|stub|simulated offline)\b/i;

export function validateHostedAcceptanceEvidence(
  evidence,
  expectedEndpoint,
  expectedSourceCommit = '',
  options = {},
) {
  if (!evidence || typeof evidence !== 'object' || Array.isArray(evidence)) {
    return {
      ok: false,
      reason:
        'HOSTED_ACCEPTANCE_BLOCKED: Authenticated hosted staff sign-in and functional acceptance evidence is missing.',
    };
  }

  try {
    const leakedSecret = containsForbiddenEvidenceSecrets(JSON.stringify(evidence));
    if (leakedSecret) {
      return {
        ok: false,
        reason: `EVIDENCE_CONTAINS_SECRET: Hosted acceptance evidence contains forbidden credential material (${leakedSecret}).`,
      };
    }
  } catch {
    return {
      ok: false,
      reason: 'UNVERIFIED_ACCEPTANCE_EVIDENCE: Hosted acceptance evidence could not be serialized for inspection.',
    };
  }

  // Reject contradictory top-level status flags or manual override markers
  if (
    evidence.passed === false ||
    evidence.blocked === true ||
    evidence.manualPass === true ||
    evidence.manualOverride === true ||
    (typeof evidence.status === 'string' && evidence.status.trim().toUpperCase() !== 'PASS')
  ) {
    return {
      ok: false,
      reason:
        'CONTRADICTORY_ACCEPTANCE_EVIDENCE: Hosted acceptance evidence contains contradictory failure/blocked/manual-override status fields.',
    };
  }

  if (evidence.authVerified !== true) {
    return {
      ok: false,
      reason: 'HOSTED_AUTH_FAILED: Hosted staff authentication acceptance did not pass.',
    };
  }
  if (evidence.functionalPassed !== true) {
    return {
      ok: false,
      reason: 'HOSTED_FUNCTIONAL_ACCEPTANCE_FAILED: Hosted end-to-end functional acceptance did not pass.',
    };
  }

  const commit = typeof evidence.sourceCommit === 'string' ? evidence.sourceCommit.trim() : '';
  const frontendVersion =
    typeof evidence.frontendVersion === 'string' ? evidence.frontendVersion.trim() : '';
  const backendVersion =
    typeof evidence.backendVersion === 'string' ? evidence.backendVersion.trim() : '';
  const approvedEndpoint =
    typeof evidence.approvedEndpoint === 'string'
      ? evidence.approvedEndpoint.trim().replace(/\/+$/, '')
      : '';
  const executionId =
    typeof evidence.executionId === 'string' ? evidence.executionId.trim() : '';
  const executedAt =
    typeof evidence.executedAt === 'string' ? evidence.executedAt.trim() : '';

  if (
    !/^[0-9a-f]{7,40}$/i.test(commit) ||
    !frontendVersion ||
    FORBIDDEN_PLACEHOLDER_VERSION.test(frontendVersion) ||
    !backendVersion ||
    FORBIDDEN_PLACEHOLDER_VERSION.test(backendVersion) ||
    executionId.length < 6 ||
    FORBIDDEN_PLACEHOLDER_VERSION.test(executionId) ||
    !Number.isFinite(Date.parse(executedAt)) ||
    !Array.isArray(evidence.testResults) ||
    evidence.testResults.length === 0
  ) {
    return {
      ok: false,
      reason:
        'UNVERIFIED_ACCEPTANCE_EVIDENCE: Hosted acceptance cannot rely on boolean flags or placeholders; bound commit, frontend/backend versions, traceable executionId, executedAt, and complete mandatory testResults are mandatory.',
    };
  }

  const expectedFrontendVersion =
    typeof options.expectedFrontendVersion === 'string' ? options.expectedFrontendVersion.trim() : '';
  if (expectedFrontendVersion && frontendVersion !== expectedFrontendVersion) {
    return {
      ok: false,
      reason: `UNVERIFIED_ACCEPTANCE_EVIDENCE: Hosted acceptance frontendVersion (${frontendVersion}) does not match release frontendVersion (${expectedFrontendVersion}).`,
    };
  }

  const expectedBackendVersion =
    typeof options.expectedBackendVersion === 'string' ? options.expectedBackendVersion.trim() : '';
  if (expectedBackendVersion && backendVersion !== expectedBackendVersion) {
    return {
      ok: false,
      reason: `UNVERIFIED_ACCEPTANCE_EVIDENCE: Hosted acceptance backendVersion (${backendVersion}) does not match deployed backendVersion (${expectedBackendVersion}).`,
    };
  }

  const normalizedExpectedCommit =
    typeof expectedSourceCommit === 'string' ? expectedSourceCommit.trim().toLowerCase() : '';
  if (normalizedExpectedCommit) {
    const normalizedEvidenceCommit = commit.toLowerCase();
    if (normalizedExpectedCommit !== normalizedEvidenceCommit) {
      return {
        ok: false,
        reason: `UNVERIFIED_ACCEPTANCE_EVIDENCE: Hosted acceptance sourceCommit (${commit}) does not exactly match release commit (${expectedSourceCommit}).`,
      };
    }
  }

  const endpointValidity = isApprovedProductionOrigin(approvedEndpoint, 'api');
  if (!approvedEndpoint || !endpointValidity.ok || (expectedEndpoint && approvedEndpoint !== expectedEndpoint)) {
    return {
      ok: false,
      reason: `UNVERIFIED_ACCEPTANCE_EVIDENCE: Hosted acceptance approvedEndpoint (${approvedEndpoint || 'missing'}) does not match ${expectedEndpoint || 'approved API URL'}.`,
    };
  }

  // F02: Require ALL 16 unique canonical mandatory ADM-121 journeys with explicit PASS and real execution evidence
  const seenIds = new Set();
  for (const item of evidence.testResults) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return {
        ok: false,
        reason: 'UNVERIFIED_ACCEPTANCE_EVIDENCE: Every hosted testResult entry must be an object.',
      };
    }
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    if (!id || !MANDATORY_HOSTED_JOURNEY_SET.has(id)) {
      return {
        ok: false,
        reason: `UNKNOWN_JOURNEY_ID: Hosted acceptance testResult contains unapproved or unknown journey ID (${id || 'missing'}).`,
      };
    }
    if (seenIds.has(id)) {
      return {
        ok: false,
        reason: `DUPLICATE_JOURNEY_ID: Hosted acceptance testResults contains duplicate mandatory journey ID (${id}).`,
      };
    }
    seenIds.add(id);

    if (item.status !== 'PASS' || item.passed === false || item.blocked === true) {
      return {
        ok: false,
        reason: `JOURNEY_NOT_PASSED: Mandatory hosted journey ${id} must explicitly report status PASS without contradictory failure flags (received status=${String(item.status)}, passed=${String(item.passed)}).`,
      };
    }

    const evidenceText =
      typeof item.evidence === 'string' && item.evidence.trim().length > 0
        ? item.evidence.trim()
        : typeof item.detail === 'string'
          ? item.detail.trim()
          : '';
    if (evidenceText.length < 8 || FORBIDDEN_PLACEHOLDER_EVIDENCE.test(evidenceText)) {
      return {
        ok: false,
        reason: `MISSING_EXECUTION_EVIDENCE: Mandatory hosted journey ${id} lacks actual execution evidence (detail/evidence required; placeholders and manual passes are rejected).`,
      };
    }

    const journeyExecutedAt =
      typeof item.executedAt === 'string' ? item.executedAt.trim() : '';
    if (!journeyExecutedAt) {
      return {
        ok: false,
        reason: `MISSING_JOURNEY_TIMESTAMP: Mandatory hosted journey ${id} is missing an executedAt timestamp.`,
      };
    }
    if (!Number.isFinite(Date.parse(journeyExecutedAt))) {
      return {
        ok: false,
        reason: `INVALID_JOURNEY_TIMESTAMP: Mandatory hosted journey ${id} has an invalid executedAt timestamp.`,
      };
    }
  }

  const missingIds = MANDATORY_HOSTED_JOURNEY_IDS.filter((id) => !seenIds.has(id));
  if (missingIds.length > 0) {
    return {
      ok: false,
      reason: `INCOMPLETE_ACCEPTANCE_EVIDENCE: Missing ${missingIds.length} of ${MANDATORY_HOSTED_JOURNEY_IDS.length} mandatory ADM-121 hosted journeys (${missingIds.join(', ')}).`,
    };
  }

  return { ok: true };
}

function collectFilesRecursively(dirPath) {
  if (!fs.existsSync(dirPath)) return [];
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFilesRecursively(full));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

export async function runReleaseGate(options = {}) {
  const rootDir = options.rootDir ?? process.cwd();
  const env = options.env ?? process.env;
  const skipLiveProbe = Boolean(options.skipLiveProbe);
  const requireHostedAcceptance = Boolean(options.requireHostedAcceptance);
  const hostedAcceptanceEvidence = options.hostedAcceptanceEvidence ?? null;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const expectedSourceCommit = String(
    options.expectedSourceCommit ?? env.EXPECTED_SOURCE_COMMIT ?? env.GITHUB_SHA ?? '',
  ).trim();
  const expectedRunId = String(
    options.expectedRunId ?? env.EXPECTED_RUN_ID ?? env.GITHUB_RUN_ID ?? '',
  ).trim();
  const expectedFrontendVersion = String(
    options.expectedFrontendVersion ?? env.EXPECTED_FRONTEND_VERSION ?? '',
  ).trim();
  const expectedBackendVersion = String(
    options.expectedBackendVersion ?? env.EXPECTED_BACKEND_VERSION ?? '',
  ).trim();
  // D22: A61 (GET /help?locale=EN) is the canonical public read route.
  // The bare Edge Function root and /health are not operations in the approved API.
  const probePath = typeof options.probePath === 'string' ? options.probePath : '/help?locale=EN';
  /** @type {string[]} */
  const failures = [];
  /** @type {string[]} */
  const checks = [];

  // 1. Reproducible lockfile check (D11)
  const hasBunLock = fs.existsSync(path.join(rootDir, 'bun.lock'));
  const hasNpmLock = fs.existsSync(path.join(rootDir, 'package-lock.json'));
  if (!hasBunLock && !hasNpmLock) {
    failures.push('Missing reproducible lockfile (bun.lock or package-lock.json).');
  } else if (hasBunLock && hasNpmLock) {
    failures.push('Competing lockfiles detected (both bun.lock and package-lock.json). Keep one authoritative lockfile.');
  } else {
    checks.push(`Lockfile verified (${hasBunLock ? 'bun.lock' : 'package-lock.json'}).`);
  }

  // 2. Production API base URL validation (D05 / D10 / D24)
  const apiBaseUrl = (env.VITE_OWBD_API_BASE_URL ?? '').trim();
  const apiOriginCheck = isApprovedProductionOrigin(apiBaseUrl, 'api');
  if (!apiBaseUrl) {
    failures.push('VITE_OWBD_API_BASE_URL is required for hosted production deployment.');
  } else if (!apiOriginCheck.ok) {
    failures.push(`VITE_OWBD_API_BASE_URL rejected: ${apiOriginCheck.reason}`);
  } else {
    checks.push(`Approved production API URL verified (${apiOriginCheck.normalized}).`);
  }

  // 3. Reject forbidden private secrets in env & validate Auth URL
  const anonKey = (env.VITE_OWBD_SUPABASE_ANON_KEY ?? '').trim();
  if (anonKey && /sb_secret_/i.test(anonKey)) {
    failures.push('VITE_OWBD_SUPABASE_ANON_KEY contains a forbidden sb_secret_ key.');
  }
  const supabaseUrl = (env.VITE_OWBD_SUPABASE_URL ?? '').trim();
  if (supabaseUrl) {
    const authOriginCheck = isApprovedProductionOrigin(supabaseUrl, 'auth');
    if (!authOriginCheck.ok) {
      failures.push(`VITE_OWBD_SUPABASE_URL rejected: ${authOriginCheck.reason}`);
    } else {
      checks.push(`Approved production Auth URL verified (${authOriginCheck.normalized}).`);
    }
  }

  // 4. Scan built dist/ artifacts for leaked secrets or dev tokens & verify provenance
  const distDir = path.join(rootDir, 'dist');
  let artifactFrontendVersion = '';
  if (!fs.existsSync(distDir)) {
    failures.push('Built dist/ directory is missing. Run build before release gate.');
  } else {
    const allDistFiles = collectFilesRecursively(distDir);
    for (const file of allDistFiles) {
      const relFile = path.relative(distDir, file).replace(/\\/g, '/');
      if (/(^|\/)(aistudio(\/|$)|Paste_.*|.*hosted-acceptance.*\.json|.*evidence.*\.json)/i.test(relFile)) {
        failures.push(
          `FORBIDDEN_PUBLIC_ARTIFACT: Internal/evidence file must not exist in dist/ (${relFile}).`,
        );
      }
    }
    const distFiles = allDistFiles.filter((file) =>
      /\.(js|mjs|cjs|html|css|json)$/i.test(file),
    );
    if (distFiles.length === 0) {
      failures.push('Built dist/ directory contains no static web assets.');
    } else {
      for (const file of distFiles) {
        const content = fs.readFileSync(file, 'utf8');
        for (const rule of FORBIDDEN_PATTERNS) {
          if (rule.pattern.test(content)) {
            failures.push(
              `Forbidden artifact content detected (${rule.label}) in ${path.relative(rootDir, file)}.`,
            );
          }
        }
      }
      checks.push(`Scanned ${distFiles.length} built dist/ files with zero leaked secrets.`);
    }

    const versionFile = path.join(distDir, 'version.json');
    if (fs.existsSync(versionFile)) {
      try {
        const versionMeta = JSON.parse(fs.readFileSync(versionFile, 'utf8'));
        const actualSha = typeof versionMeta?.sha === 'string' ? versionMeta.sha.trim() : '';
        const actualBuild = String(versionMeta?.build ?? versionMeta?.runId ?? '').trim();
        const actualFrontendVersion =
          typeof versionMeta?.frontendVersion === 'string'
            ? versionMeta.frontendVersion.trim()
            : '';

        if (actualFrontendVersion) {
          if (FORBIDDEN_PLACEHOLDER_VERSION.test(actualFrontendVersion)) {
            failures.push(
              `ARTIFACT_VERSION_INVALID: dist/version.json frontendVersion (${actualFrontendVersion}) cannot use placeholder values.`,
            );
          } else {
            artifactFrontendVersion = actualFrontendVersion;
          }
        }

        if (expectedSourceCommit && actualSha.toLowerCase() !== expectedSourceCommit.toLowerCase()) {
          failures.push(
            `ARTIFACT_COMMIT_MISMATCH: dist/version.json sha (${actualSha || 'missing'}) does not match expected commit (${expectedSourceCommit}).`,
          );
        }
        if (expectedRunId && actualBuild !== expectedRunId) {
          failures.push(
            `ARTIFACT_RUN_MISMATCH: dist/version.json build (${actualBuild || 'missing'}) does not match expected workflow run (${expectedRunId}).`,
          );
        }
        if (
          expectedFrontendVersion &&
          actualFrontendVersion &&
          actualFrontendVersion !== expectedFrontendVersion
        ) {
          failures.push(
            `ARTIFACT_VERSION_MISMATCH: dist/version.json frontendVersion (${actualFrontendVersion}) does not match expected version (${expectedFrontendVersion}).`,
          );
        }
        if (
          (!expectedSourceCommit || actualSha.toLowerCase() === expectedSourceCommit.toLowerCase()) &&
          (!expectedRunId || actualBuild === expectedRunId) &&
          (!expectedFrontendVersion || !actualFrontendVersion || actualFrontendVersion === expectedFrontendVersion)
        ) {
          checks.push(
            `Built artifact provenance verified (sha=${actualSha || 'n/a'}, build=${actualBuild || 'n/a'}${actualFrontendVersion ? `, frontendVersion=${actualFrontendVersion}` : ''}).`,
          );
        }
      } catch {
        failures.push('ARTIFACT_PROVENANCE_INVALID: Built dist/version.json is not valid JSON.');
      }
    } else if (expectedSourceCommit || expectedRunId) {
      failures.push(
        'ARTIFACT_PROVENANCE_MISSING: Built dist/version.json is missing for commit/run provenance verification.',
      );
    }
  }

  // 5. Strict live production API connectivity probe (D10 / D22)
  // Rejects skipped probes, redirects, 401/403/404/429/5xx, null JSON, and bare { ok: true }!
  let liveBackendVersion = '';
  if (skipLiveProbe) {
    failures.push(
      'LIVE_PROBE_SKIPPED: Skipping the live production API probe cannot certify release readiness.',
    );
  } else if (apiOriginCheck.ok) {
    const normalizedPath = probePath
      ? probePath.startsWith('/')
        ? probePath
        : `/${probePath}`
      : '';
    const probeUrl = `${apiOriginCheck.normalized}${normalizedPath}`;
    try {
      const response = await fetchImpl(probeUrl, {
        method: 'GET',
        redirect: 'error',
        headers: {
          Accept: 'application/json',
          'x-client-info': 'owbd-admin-release-gate/2.2',
          ...(anonKey ? { apikey: anonKey } : {}),
        },
      });

      if (response.redirected || (response.status >= 300 && response.status < 400)) {
        failures.push(
          `Production API readiness probe rejected unexpected redirect (${probeUrl} -> HTTP ${response.status}).`,
        );
      } else if (response.url) {
        try {
          const actualOrigin = new URL(response.url).origin;
          if (actualOrigin !== apiOriginCheck.origin) {
            failures.push(
              `Production API readiness probe origin mismatch (expected ${apiOriginCheck.origin}, received ${actualOrigin}).`,
            );
          }
        } catch {
          failures.push('Production API readiness probe returned a malformed response URL.');
        }
      }

      if (response.status !== 200) {
        failures.push(
          `Production API readiness probe failed: ${probeUrl} returned HTTP ${response.status} (HTTP 200 with canonical FINAL R3 JSON envelope required).`,
        );
      } else {
        let parsedBody;
        let parseOk = true;
        try {
          parsedBody = await response.json();
        } catch {
          parseOk = false;
          failures.push(
            `Production API readiness probe failed: ${probeUrl} returned HTTP 200 with non-JSON/malformed body.`,
          );
        }
        if (parseOk) {
          const envelopeCheck = isCanonicalConnectivityEnvelope(parsedBody);
          if (!envelopeCheck.ok) {
            failures.push(
              `Production API readiness probe failed: ${envelopeCheck.reason}`,
            );
          } else {
            const candidateBackendVersion =
              parsedBody?.meta?.backendVersion ??
              parsedBody?.data?.backendVersion ??
              parsedBody?.data?.version;
            if (typeof candidateBackendVersion === 'string' && candidateBackendVersion.trim()) {
              const trimmedVer = candidateBackendVersion.trim();
              if (!FORBIDDEN_PLACEHOLDER_VERSION.test(trimmedVer)) {
                liveBackendVersion = trimmedVer;
              }
            }
            if (expectedBackendVersion && !liveBackendVersion) {
              failures.push('BACKEND_VERSION_UNVERIFIED: The live API did not report a backend version.');
            } else if (
              liveBackendVersion &&
              expectedBackendVersion &&
              liveBackendVersion !== expectedBackendVersion
            ) {
              failures.push(
                `BACKEND_VERSION_MISMATCH: Live API backendVersion (${liveBackendVersion}) does not match expected backendVersion (${expectedBackendVersion}).`,
              );
            } else {
              checks.push(
                `Live production API connectivity probe passed (${probeUrl} -> HTTP 200 canonical FINAL R3 JSON${liveBackendVersion ? `, backendVersion=${liveBackendVersion}` : ''}).`,
              );
            }
          }
        }
      }
    } catch (err) {
      failures.push(
        `Production API readiness probe unreachable for ${probeUrl}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  // 6. Mandatory Hosted Auth & Functional Acceptance Gate (D10 / D23 / F02)
  if (requireHostedAcceptance) {
    let evidence = hostedAcceptanceEvidence;
    if (!evidence && env.OWBD_HOSTED_ACCEPTANCE_EVIDENCE_PATH) {
      const evidencePath = path.resolve(rootDir, env.OWBD_HOSTED_ACCEPTANCE_EVIDENCE_PATH);
      if (!fs.existsSync(evidencePath)) {
        failures.push(
          `HOSTED_ACCEPTANCE_FILE_MISSING: Configured OWBD_HOSTED_ACCEPTANCE_EVIDENCE_PATH does not exist or is empty (${env.OWBD_HOSTED_ACCEPTANCE_EVIDENCE_PATH}).`,
        );
      } else {
        const lstat = fs.lstatSync(evidencePath);
        if (lstat.isSymbolicLink()) {
          failures.push(
            `EVIDENCE_SYMLINK_FORBIDDEN: Configured OWBD_HOSTED_ACCEPTANCE_EVIDENCE_PATH must not be a symbolic link (${env.OWBD_HOSTED_ACCEPTANCE_EVIDENCE_PATH}).`,
          );
        } else if (!lstat.isFile() || lstat.size === 0) {
          failures.push(
            `HOSTED_ACCEPTANCE_FILE_MISSING: Configured OWBD_HOSTED_ACCEPTANCE_EVIDENCE_PATH does not exist or is empty (${env.OWBD_HOSTED_ACCEPTANCE_EVIDENCE_PATH}).`,
          );
        } else if (isPathInsideDir(fs.realpathSync(evidencePath), distDir)) {
          failures.push(
            `EVIDENCE_IN_DIST_FORBIDDEN: Hosted acceptance evidence must not reside inside public dist/ (${env.OWBD_HOSTED_ACCEPTANCE_EVIDENCE_PATH}).`,
          );
        } else {
          try {
            evidence = JSON.parse(fs.readFileSync(evidencePath, 'utf8'));
          } catch {
            failures.push('Hosted acceptance evidence JSON file is malformed.');
          }
        }
      }
    }

    const resolvedExpectedFrontendVersion = expectedFrontendVersion || artifactFrontendVersion;
    const resolvedExpectedBackendVersion = expectedBackendVersion || liveBackendVersion;

    const evidenceCheck = validateHostedAcceptanceEvidence(
      evidence,
      apiOriginCheck.ok ? apiOriginCheck.normalized : '',
      expectedSourceCommit,
      {
        expectedFrontendVersion: resolvedExpectedFrontendVersion,
        expectedBackendVersion: resolvedExpectedBackendVersion,
      },
    );
    if (!evidenceCheck.ok) {
      failures.push(
        evidenceCheck.reason ?? 'UNVERIFIED_ACCEPTANCE_EVIDENCE: Hosted acceptance evidence rejected.',
      );
    } else {
      checks.push(
        `Hosted staff authentication and all ${MANDATORY_HOSTED_JOURNEY_IDS.length}/${MANDATORY_HOSTED_JOURNEY_IDS.length} mandatory ADM-121 functional journeys verified PASS.`,
      );
    }
  }

  return {
    passed: failures.length === 0,
    checks,
    failures,
  };
}

const isDirectExecution =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);

if (isDirectExecution) {
  const skipLiveProbe = process.argv.includes('--skip-live-probe');
  const requireHostedAcceptance = !process.argv.includes('--connectivity-only');
  runReleaseGate({ skipLiveProbe, requireHostedAcceptance })
    .then((result) => {
      for (const line of result.checks) {
        console.log(`[PASS] ${line}`);
      }
      for (const err of result.failures) {
        console.error(`[FAIL] ${err}`);
      }
      if (!result.passed) {
        console.error(`Release gate BLOCKED (${result.failures.length} failure(s)).`);
        process.exit(1);
      }
      console.log('Release gate PASSED.');
    })
    .catch((err) => {
      console.error(`[FAIL] Release gate crashed: ${err instanceof Error ? err.message : String(err)}`);
      process.exit(1);
    });
}
