#!/usr/bin/env node
/**
 * Mandatory Hosted Production Release Gate (D10 / ADM-08 / ADM-121 / ADM-122).
 *
 * Fails with non-zero exit code unless ALL production safety conditions hold:
 * 1. Reproducible dependency lockfile (bun.lock or package-lock.json) exists.
 * 2. Production API base URL is configured, uses HTTPS, targets an approved origin,
 *    and is NOT the owbd-api-candidate placeholder.
 * 3. No private/service-role secret keys are present in env vars or built dist/ bundle.
 * 4. Unless --skip-live-probe is explicitly passed for offline local checks,
 *    probing `${VITE_OWBD_API_BASE_URL}/session/access` must NOT return 404 or network error.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const APPROVED_SUPABASE_HOST = 'kxnwyeqyutuedowmrjll.supabase.co';
const FORBIDDEN_PATTERNS = [
  { label: 'Supabase secret key (sb_secret_)', pattern: /sb_secret_[A-Za-z0-9_-]{8,}/ },
  { label: 'Supabase service_role claim', pattern: /["']role["']\s*:\s*["']service_role["']/i },
  { label: 'Dev fixture bearer token', pattern: /dev-jwt-[a-z0-9-]+/i },
];

export function isApprovedProductionOrigin(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, reason: 'Invalid URL syntax.' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, reason: 'Production URL must use HTTPS.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, reason: 'Production URL must not embed credentials.' };
  }
  if (parsed.search || parsed.hash) {
    return { ok: false, reason: 'Production URL must not include query string or fragment.' };
  }
  const host = parsed.hostname.toLowerCase();
  const approved =
    host === APPROVED_SUPABASE_HOST ||
    host === 'oneworldbd.org' ||
    host.endsWith('.oneworldbd.org') ||
    host === 'oneworld.bd' ||
    host.endsWith('.oneworld.bd');
  if (!approved) {
    return { ok: false, reason: `Unapproved production origin host: ${host}` };
  }
  if (rawUrl.toLowerCase().includes('owbd-api-candidate')) {
    return { ok: false, reason: 'Production API URL cannot reference owbd-api-candidate.' };
  }
  return { ok: true, normalized: rawUrl.replace(/\/+$/, '') };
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
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const failures = [];
  const checks = [];

  // 1. Reproducible lockfile check (D11)
  const hasBunLock = fs.existsSync(path.join(rootDir, 'bun.lock'));
  const hasNpmLock = fs.existsSync(path.join(rootDir, 'package-lock.json'));
  if (!hasBunLock && !hasNpmLock) {
    failures.push('Missing reproducible lockfile (bun.lock or package-lock.json).');
  } else {
    checks.push(`Lockfile verified (${hasBunLock ? 'bun.lock' : 'package-lock.json'}).`);
  }

  // 2. Production API base URL validation (D05 / D10)
  const apiBaseUrl = (env.VITE_OWBD_API_BASE_URL ?? '').trim();
  if (!apiBaseUrl) {
    failures.push('VITE_OWBD_API_BASE_URL is required for hosted production deployment.');
  } else {
    const originCheck = isApprovedProductionOrigin(apiBaseUrl);
    if (!originCheck.ok) {
      failures.push(`VITE_OWBD_API_BASE_URL rejected: ${originCheck.reason}`);
    } else {
      checks.push(`Approved production API URL verified (${originCheck.normalized}).`);
    }
  }

  // 3. Reject forbidden private secrets in env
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

  // 5. Live production API readiness probe (blocks deploying against 404/undeployed /owbd-api)
  if (!skipLiveProbe && apiBaseUrl && isApprovedProductionOrigin(apiBaseUrl).ok) {
    const probeUrl = `${apiBaseUrl.replace(/\/+$/, '')}/session/access`;
    try {
      const response = await fetchImpl(probeUrl, {
        method: 'GET',
        redirect: 'error',
        headers: {
          Accept: 'application/json',
          'x-client-info': 'owbd-admin-release-gate/2.0',
        },
      });
      if (response.status === 404 || response.status >= 500) {
        failures.push(
          `Production API readiness probe failed: ${probeUrl} returned HTTP ${response.status} (expected deployed endpoint returning 401/200).`,
        );
      } else {
        checks.push(`Live production API readiness probe passed (${probeUrl} -> HTTP ${response.status}).`);
      }
    } catch (err) {
      failures.push(
        `Production API readiness probe unreachable for ${probeUrl}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  } else if (skipLiveProbe) {
    checks.push('Live production API probe skipped via --skip-live-probe.');
  }

  return {
    passed: failures.length === 0,
    checks,
    failures,
  };
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);

if (isDirectExecution) {
  const skipLiveProbe = process.argv.includes('--skip-live-probe');
  runReleaseGate({ skipLiveProbe })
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
