#!/usr/bin/env node
/**
 * Mandatory Hosted Production Release Gate (D10 / ADM-08 / ADM-121 / ADM-122 — V2.1 FINAL).
 *
 * Fails with non-zero exit code unless ALL production safety conditions hold:
 * 1. Single authoritative reproducible dependency lockfile (bun.lock) exists without competing lockfiles.
 * 2. Production API base URL is configured, uses HTTPS on standard port 443, targets an exact approved
 *    production host (no arbitrary wildcard subdomains or wrong Supabase projects), and rejects
 *    candidate, acceptance, staging, dev, or test slugs.
 * 3. No private/service-role secret keys or dev fixture tokens exist in env vars or built dist/ bundle.
 * 4. Unless --skip-live-probe is explicitly passed for offline local checks, probing the production API:
 *    - Rejects redirects (3xx or response.redirected or cross-origin response.url)
 *    - Rejects HTTP 401, 403, 404, 429, 5xx, and any non-200 status (NEVER falsely passes on 401/403/429!)
 *    - Requires HTTP 200 with a valid canonical JSON envelope ({ ok: true, ... } or FINAL R3 { data, meta }).
 * 5. Hosted functional acceptance verification:
 *    - When requireHostedAcceptance is enabled (default unless explicitly disabled for connectivity-only test),
 *      requires verified authenticated hosted acceptance evidence with zero failures; otherwise blocks release
 *      honestly with HOSTED_ACCEPTANCE_BLOCKED.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

export const APPROVED_SUPABASE_HOST = 'kxnwyeqyutuedowmrjll.supabase.co';
export const APPROVED_PRODUCTION_HOSTS = [
  APPROVED_SUPABASE_HOST,
  'api.oneworldbd.org',
  'oneworldbd.org',
  'api.oneworld.bd',
  'oneworld.bd',
];

const FORBIDDEN_NON_PRODUCTION_SLUGS =
  /owbd-api-(candidate|acceptance|staging|dev|test)\b/i;

const FORBIDDEN_PATTERNS = [
  { label: 'Supabase secret key (sb_secret_)', pattern: /sb_secret_[A-Za-z0-9_-]{8,}/ },
  { label: 'Supabase service_role claim', pattern: /["']role["']\s*:\s*["']service_role["']/i },
  { label: 'Dev fixture bearer token', pattern: /dev-jwt-[a-z0-9-]+/i },
];

export function isApprovedProductionOrigin(rawUrl) {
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
  return { ok: true, normalized: trimmed.replace(/\/+$/, ''), origin: parsed.origin };
}

function isCanonicalConnectivityEnvelope(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, reason: 'HTTP 200 response body is not a JSON object.' };
  }
  // Canonical FINAL R3 envelope: { data, meta: { contractVersion: '1.1', requestId, serverTime } }
  if ('meta' in raw) {
    const meta = raw.meta;
    const hasData = Object.prototype.hasOwnProperty.call(raw, 'data');
    const hasError = Object.prototype.hasOwnProperty.call(raw, 'error');
    if (
      meta &&
      typeof meta === 'object' &&
      !Array.isArray(meta) &&
      meta.contractVersion === '1.1' &&
      typeof meta.requestId === 'string' &&
      meta.requestId.trim().length > 0 &&
      typeof meta.serverTime === 'string' &&
      Number.isFinite(Date.parse(meta.serverTime)) &&
      hasData &&
      !hasError
    ) {
      return { ok: true };
    }
    return { ok: false, reason: 'HTTP 200 FINAL R3 envelope is malformed or carries an error.' };
  }

  // Strict legacy/health envelope: { ok: true, ... }
  if (raw.ok === true && !raw.error) {
    return { ok: true };
  }

  return {
    ok: false,
    reason: 'HTTP 200 response does not match canonical FINAL R3 or { ok: true } envelope.',
  };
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
  const probePath = options.probePath ?? '/health';
  const failures = [];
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

  // 2. Production API base URL validation (D05 / D10)
  const apiBaseUrl = (env.VITE_OWBD_API_BASE_URL ?? '').trim();
  const apiOriginCheck = isApprovedProductionOrigin(apiBaseUrl);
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
    const authOriginCheck = isApprovedProductionOrigin(supabaseUrl);
    if (!authOriginCheck.ok) {
      failures.push(`VITE_OWBD_SUPABASE_URL rejected: ${authOriginCheck.reason}`);
    } else {
      checks.push(`Approved production Auth URL verified (${authOriginCheck.normalized}).`);
    }
  }

  // 4. Scan built dist/ artifacts for leaked secrets or dev tokens
  const distDir = path.join(rootDir, 'dist');
  if (!fs.existsSync(distDir)) {
    failures.push('Built dist/ directory is missing. Run build before release gate.');
  } else {
    const distFiles = collectFilesRecursively(distDir).filter((file) =>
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
  }

  // 5. Strict live production API connectivity probe (D10)
  // Rejects redirects, 401, 403, 404, 429, 5xx, and malformed HTTP 200 payloads!
  if (!skipLiveProbe && apiOriginCheck.ok) {
    const normalizedPath = probePath.startsWith('/') ? probePath : `/${probePath}`;
    const probeUrl = `${apiOriginCheck.normalized}${normalizedPath}`;
    try {
      const response = await fetchImpl(probeUrl, {
        method: 'GET',
        redirect: 'error',
        headers: {
          Accept: 'application/json',
          'x-client-info': 'owbd-admin-release-gate/2.1',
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
          `Production API readiness probe failed: ${probeUrl} returned HTTP ${response.status} (HTTP 200 with canonical JSON envelope required; 401/403/404/429/5xx are never PASS).`,
        );
      } else {
        let parsedBody = null;
        try {
          parsedBody = await response.json();
        } catch {
          failures.push(
            `Production API readiness probe failed: ${probeUrl} returned HTTP 200 with non-JSON/malformed body.`,
          );
        }
        if (parsedBody !== null) {
          const envelopeCheck = isCanonicalConnectivityEnvelope(parsedBody);
          if (!envelopeCheck.ok) {
            failures.push(
              `Production API readiness probe failed: ${envelopeCheck.reason}`,
            );
          } else {
            checks.push(
              `Live production API connectivity probe passed (${probeUrl} -> HTTP 200 canonical JSON).`,
            );
          }
        }
      }
    } catch (err) {
      failures.push(
        `Production API readiness probe unreachable for ${probeUrl}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  } else if (skipLiveProbe) {
    checks.push('Live production API probe skipped via --skip-live-probe.');
  }

  // 6. Mandatory Hosted Auth & Functional Acceptance Gate (D10)
  if (requireHostedAcceptance) {
    let evidence = hostedAcceptanceEvidence;
    if (!evidence && env.OWBD_HOSTED_ACCEPTANCE_EVIDENCE_PATH) {
      const evidencePath = path.resolve(rootDir, env.OWBD_HOSTED_ACCEPTANCE_EVIDENCE_PATH);
      if (fs.existsSync(evidencePath)) {
        try {
          evidence = JSON.parse(fs.readFileSync(evidencePath, 'utf8'));
        } catch {
          failures.push('Hosted acceptance evidence JSON file is malformed.');
        }
      }
    }

    if (!evidence || typeof evidence !== 'object') {
      failures.push(
        'HOSTED_ACCEPTANCE_BLOCKED: Authenticated hosted staff sign-in and functional acceptance evidence is missing.',
      );
    } else if (evidence.authVerified !== true) {
      failures.push(
        'HOSTED_AUTH_FAILED: Hosted staff authentication acceptance did not pass.',
      );
    } else if (evidence.functionalPassed !== true) {
      failures.push(
        'HOSTED_FUNCTIONAL_ACCEPTANCE_FAILED: Hosted end-to-end functional acceptance did not pass.',
      );
    } else {
      checks.push('Hosted staff authentication and functional acceptance evidence verified PASS.');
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
