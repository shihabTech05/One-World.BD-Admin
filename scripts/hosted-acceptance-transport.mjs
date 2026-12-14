#!/usr/bin/env node
/**
 * Out-of-Repo Hosted Acceptance Evidence Transport Resolver (V4.8 / ADM-121 / D10).
 *
 * Solves the git commit SHA chicken-and-egg defect in CI:
 * Commit-bound hosted acceptance evidence for GITHUB_SHA cannot be committed inside the
 * same git commit because modifying the tree changes the SHA. Instead, CI transports
 * commit-bound evidence out-of-repo (e.g. via a verified GitHub Actions artifact downloaded
 * into $RUNNER_TEMP/hosted-acceptance or an explicit runner-staged file path) and validates
 * transport safety fail-closed before passing OWBD_HOSTED_ACCEPTANCE_EVIDENCE_PATH to
 * scripts/release-gate.mjs.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { MANDATORY_HOSTED_JOURNEY_IDS } from './hosted-acceptance-registry.mjs';

export const FORBIDDEN_EVIDENCE_SECRET_PATTERNS = [
  { label: 'Supabase secret key (sb_secret_)', pattern: /sb_secret_[A-Za-z0-9_-]{8,}/ },
  { label: 'Private key material', pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { label: 'Bearer credential', pattern: /\bBearer\s+[A-Za-z0-9._-]{16,}/i },
  { label: 'Dev fixture token', pattern: /dev-jwt-[a-z0-9-]+/i },
  { label: 'Raw access_token field', pattern: /"access_token"\s*:\s*"[^"]{12,}"/i },
  { label: 'Raw refresh_token field', pattern: /"refresh_token"\s*:\s*"[^"]{12,}"/i },
  { label: 'Supabase service_role claim', pattern: /["']role["']\s*:\s*["']service_role["']/i },
];

export function isPathInsideDir(targetPath, parentDir) {
  const rel = path.relative(path.resolve(parentDir), path.resolve(targetPath));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

export function containsForbiddenEvidenceSecrets(rawText) {
  if (typeof rawText !== 'string') return null;
  for (const rule of FORBIDDEN_EVIDENCE_SECRET_PATTERNS) {
    if (rule.pattern.test(rawText)) {
      return rule.label;
    }
  }
  return null;
}

export function validateArtifactDownloadInputs({ runId, artifactName }) {
  const cleanRunId = String(runId ?? '').trim();
  const cleanName = String(artifactName ?? '').trim() || 'hosted-acceptance-evidence';

  if (!/^\d{1,20}$/.test(cleanRunId)) {
    return {
      ok: false,
      code: 'INVALID_ARTIFACT_RUN_ID',
      reason: `hosted_acceptance_artifact_run_id must be a positive numeric GitHub Actions run ID (received "${cleanRunId || 'empty'}").`,
    };
  }
  if (!/^[A-Za-z0-9._-]{1,128}$/.test(cleanName) || cleanName.includes('..')) {
    return {
      ok: false,
      code: 'INVALID_ARTIFACT_NAME',
      reason: `hosted_acceptance_artifact_name contains invalid characters (received "${cleanName}").`,
    };
  }

  return { ok: true, runId: cleanRunId, artifactName: cleanName };
}

function collectJsonFilesWithoutSymlinks(dirPath) {
  const results = [];
  const symlinks = [];
  const walk = (current) => {
    const entries = fs.readdirSync(current, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      const stat = fs.lstatSync(full);
      if (stat.isSymbolicLink()) {
        symlinks.push(full);
        continue;
      }
      if (stat.isDirectory()) {
        walk(full);
      } else if (stat.isFile() && entry.name.toLowerCase().endsWith('.json')) {
        results.push(full);
      }
    }
  };
  walk(dirPath);
  return { files: results, symlinks };
}

/**
 * Resolves and validates an out-of-repo or explicitly staged ADM-121 hosted acceptance evidence JSON file.
 * Fails closed on missing/empty files, ambiguous artifacts, symlinks, path traversal, dist/ placement,
 * leaked credentials, malformed JSON, commit mismatch, or incomplete journey count.
 */
export function resolveHostedAcceptanceEvidenceTransport(options = {}) {
  const rootDir = path.resolve(options.rootDir ?? process.cwd());
  const distDir = path.resolve(options.distDir ?? path.join(rootDir, 'dist'));
  const rawArtifactDir = String(options.artifactDir ?? '').trim();
  const rawEvidencePath = String(options.evidencePath ?? '').trim();
  const expectedSourceCommit = String(options.expectedSourceCommit ?? '').trim();

  let candidatePath = '';
  let containmentRoot = '';

  if (rawArtifactDir) {
    const absArtifactDir = path.resolve(rootDir, rawArtifactDir);
    if (!fs.existsSync(absArtifactDir) || !fs.lstatSync(absArtifactDir).isDirectory()) {
      return {
        ok: false,
        code: 'EVIDENCE_ARTIFACT_DIR_MISSING',
        reason: `Hosted acceptance artifact directory does not exist: ${rawArtifactDir}.`,
      };
    }
    containmentRoot = fs.realpathSync(absArtifactDir);

    if (rawEvidencePath && !path.isAbsolute(rawEvidencePath)) {
      const resolvedInside = path.resolve(absArtifactDir, rawEvidencePath);
      if (!isPathInsideDir(resolvedInside, absArtifactDir)) {
        return {
          ok: false,
          code: 'EVIDENCE_PATH_TRAVERSAL',
          reason: `Configured evidence subpath escapes the artifact directory: ${rawEvidencePath}.`,
        };
      }
      candidatePath = resolvedInside;
    } else {
      const { files, symlinks } = collectJsonFilesWithoutSymlinks(absArtifactDir);
      if (symlinks.length > 0) {
        return {
          ok: false,
          code: 'EVIDENCE_SYMLINK_FORBIDDEN',
          reason: 'Hosted acceptance artifact directory contains a forbidden symbolic link.',
        };
      }
      if (files.length === 0) {
        return {
          ok: false,
          code: 'EVIDENCE_ARTIFACT_EMPTY',
          reason: `Hosted acceptance artifact directory contains no JSON evidence file: ${rawArtifactDir}.`,
        };
      }
      if (files.length > 1) {
        return {
          ok: false,
          code: 'EVIDENCE_ARTIFACT_AMBIGUOUS',
          reason: `Hosted acceptance artifact directory contains ${files.length} JSON files; exactly 1 commit-bound evidence JSON file is required.`,
        };
      }
      candidatePath = files[0];
    }
  } else if (rawEvidencePath) {
    if (path.isAbsolute(rawEvidencePath)) {
      candidatePath = path.resolve(rawEvidencePath);
    } else {
      const resolvedInRoot = path.resolve(rootDir, rawEvidencePath);
      if (!isPathInsideDir(resolvedInRoot, rootDir)) {
        return {
          ok: false,
          code: 'EVIDENCE_PATH_TRAVERSAL',
          reason: `Relative OWBD_HOSTED_ACCEPTANCE_EVIDENCE_PATH escapes workspace root: ${rawEvidencePath}.`,
        };
      }
      candidatePath = resolvedInRoot;
    }
  } else {
    return {
      ok: false,
      code: 'EVIDENCE_PATH_MISSING',
      reason:
        'Neither OWBD_HOSTED_ACCEPTANCE_ARTIFACT_DIR nor OWBD_HOSTED_ACCEPTANCE_EVIDENCE_PATH was supplied; release gate will fail closed.',
    };
  }

  if (!fs.existsSync(candidatePath)) {
    return {
      ok: false,
      code: 'EVIDENCE_FILE_MISSING',
      reason: `Hosted acceptance evidence file was not transported or does not exist: ${candidatePath}.`,
    };
  }

  const lstat = fs.lstatSync(candidatePath);
  if (lstat.isSymbolicLink()) {
    return {
      ok: false,
      code: 'EVIDENCE_SYMLINK_FORBIDDEN',
      reason: `Hosted acceptance evidence path must not be a symbolic link: ${candidatePath}.`,
    };
  }
  if (!lstat.isFile()) {
    return {
      ok: false,
      code: 'EVIDENCE_NOT_A_FILE',
      reason: `Hosted acceptance evidence path is not a regular file: ${candidatePath}.`,
    };
  }
  if (lstat.size === 0) {
    return {
      ok: false,
      code: 'EVIDENCE_FILE_EMPTY',
      reason: `Hosted acceptance evidence file is empty: ${candidatePath}.`,
    };
  }

  const realCandidatePath = fs.realpathSync(candidatePath);
  if (containmentRoot && !isPathInsideDir(realCandidatePath, containmentRoot)) {
    return {
      ok: false,
      code: 'EVIDENCE_PATH_TRAVERSAL',
      reason: `Resolved evidence file escapes artifact directory: ${realCandidatePath}.`,
    };
  }
  if (isPathInsideDir(realCandidatePath, distDir)) {
    return {
      ok: false,
      code: 'EVIDENCE_IN_DIST_FORBIDDEN',
      reason:
        'Hosted acceptance evidence must not reside inside public dist/ build output directory.',
    };
  }

  const rawText = fs.readFileSync(realCandidatePath, 'utf8');
  const leakedSecret = containsForbiddenEvidenceSecrets(rawText);
  if (leakedSecret) {
    return {
      ok: false,
      code: 'EVIDENCE_CONTAINS_SECRET',
      reason: `Hosted acceptance evidence contains forbidden credential material (${leakedSecret}).`,
    };
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      code: 'EVIDENCE_JSON_INVALID',
      reason: `Hosted acceptance evidence file is not valid JSON: ${realCandidatePath}.`,
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      ok: false,
      code: 'EVIDENCE_JSON_INVALID',
      reason: 'Hosted acceptance evidence JSON root must be an object.',
    };
  }

  const actualCommit = typeof parsed.sourceCommit === 'string' ? parsed.sourceCommit.trim() : '';
  if (expectedSourceCommit) {
    if (!actualCommit || actualCommit.toLowerCase() !== expectedSourceCommit.toLowerCase()) {
      return {
        ok: false,
        code: 'EVIDENCE_COMMIT_MISMATCH',
        reason: `Transported evidence sourceCommit (${actualCommit || 'missing'}) does not exactly match release commit (${expectedSourceCommit}).`,
      };
    }
  }

  if (!Array.isArray(parsed.testResults) || parsed.testResults.length !== MANDATORY_HOSTED_JOURNEY_IDS.length) {
    return {
      ok: false,
      code: 'EVIDENCE_INCOMPLETE_JOURNEYS',
      reason: `Transported evidence must contain exactly ${MANDATORY_HOSTED_JOURNEY_IDS.length} mandatory ADM-121 journey results.`,
    };
  }

  return {
    ok: true,
    resolvedPath: realCandidatePath,
    evidence: parsed,
  };
}

const isDirectExecution =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);

if (isDirectExecution) {
  const writeGithubEnv = process.argv.includes('--write-github-env');
  const result = resolveHostedAcceptanceEvidenceTransport({
    rootDir: process.cwd(),
    artifactDir: process.env.OWBD_HOSTED_ACCEPTANCE_ARTIFACT_DIR,
    evidencePath: process.env.OWBD_HOSTED_ACCEPTANCE_EVIDENCE_PATH,
    expectedSourceCommit: process.env.EXPECTED_SOURCE_COMMIT || process.env.GITHUB_SHA || '',
  });

  if (!result.ok) {
    console.error(`[FAIL] ${result.code}: ${result.reason}`);
    process.exit(1);
  }

  if (writeGithubEnv && process.env.GITHUB_ENV) {
    fs.appendFileSync(
      process.env.GITHUB_ENV,
      `OWBD_HOSTED_ACCEPTANCE_EVIDENCE_PATH=${result.resolvedPath}\n`,
      'utf8',
    );
  }

  console.log(`[PASS] Transported hosted acceptance evidence verified: ${result.resolvedPath}`);
}
