import { getAppEnvironment, resolveOfficeApiTarget } from '../../app/configuration/env';
import { getManagedAccessToken, generateRequestKey, OwbdApiError } from '../client/apiClient';
import type { ApiEnvelope } from '../contracts/types';
import { createOfficeApiClient, type OfficeEnvelope, type OfficeView } from './office-client.mjs';
import { createAdminOfficeAdapter } from './admin-office-adapter.mjs';

export function isOfficeSimulationMode(): boolean {
  const env = getAppEnvironment();
  return resolveOfficeApiTarget(env)?.simulationMode === true;
}

export function createConnectedOfficeWorkflow() {
  const env = getAppEnvironment();
  const target = resolveOfficeApiTarget(env);
  if (!target) {
    throw new OwbdApiError({ operationId: 'OFFICE', code: 'CONFIGURATION_ERROR', message: 'Office API configuration is unavailable.' });
  }
  const client = createOfficeApiClient({
    url: target.url,
    slug: target.slug,
    publicKey: env.supabaseAnonKey,
    getAccessToken: async () => getManagedAccessToken(),
  });
  return { client, adapter: createAdminOfficeAdapter(client), target };
}

export function officeEnvelope<T>(operationId: string, envelope: OfficeEnvelope<unknown>, data: T): ApiEnvelope<T> {
  return { ok: true, operationId, requestId: envelope.meta.requestId, timestamp: envelope.meta.serverTime, data };
}

export function requireOfficeView(view: OfficeView | undefined, caseId: string, revision: number, action: string): OfficeView {
  if (!view || view.caseId !== caseId || view.revision !== revision || !view.previewDigest ||
      !view.applicationVersionId || !view.inspectionId || !view.allowedActions.some(a => a === action)) {
    throw new OwbdApiError({ operationId: action, code: 'REVISION_CONFLICT', status: 409, message: 'Reload the office case before continuing.' });
  }
  return view;
}

// Keep retry keys stable for the same action, revision and selected file objects.
// The server still verifies the actor, lineage and revision on every request.
const fileKeys = new WeakMap<Blob, string>();
const commandKeys = new Map<string, string>();
export function officeUploadKey(file: Blob): string {
  let key = fileKeys.get(file);
  if (!key) { key = generateRequestKey('upload'); fileKeys.set(file, key); }
  return key;
}
export function officeCommandKey(sessionId: string, action: string, view: OfficeView, fields: unknown): string {
  const identity = JSON.stringify([sessionId, action, view.caseId, view.revision, view.previewDigest, fields]);
  let key = commandKeys.get(identity);
  if (!key) {
    if (commandKeys.size >= 200) commandKeys.clear();
    key = generateRequestKey('command');
    commandKeys.set(identity, key);
  }
  return key;
}
export function officeFailure(operationId: string, error: unknown): never {
  if (error instanceof OwbdApiError) throw error;
  const code = error instanceof Error && /^[A-Z_]+$/.test(error.message) ? error.message : 'TEMPORARILY_UNAVAILABLE';
  const rawStatus =
    error && typeof error === 'object' && 'status' in error && typeof (error as { status?: unknown }).status === 'number'
      ? (error as { status: number }).status
      : undefined;
  const status = rawStatus ?? (
    code === 'UNAUTHENTICATED' ? 401 :
    code === 'FORBIDDEN' || code === 'ACCESS_DENIED' || code === 'ROLE_NOT_ALLOWED' ? 403 :
    code === 'STALE_VERSION' || code === 'VERSION_CONFLICT' || code === 'CONFLICT' || code === 'IDEMPOTENCY_CONFLICT' || code === 'STALE_SOURCE' || code === 'ALREADY_RECORDED' || code === 'DUPLICATE_REFERRAL' ? 409 :
    code === 'VALIDATION_FAILED' ? 422 :
    code === 'RATE_LIMITED' ? 429 :
    code === 'TEMPORARILY_UNAVAILABLE' ? 503 :
    undefined
  );
  throw new OwbdApiError({ operationId, code, status, message: 'The office request could not be completed. Reload and retry.' });
}

export function isOfficeConflictError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { status?: unknown; code?: unknown };
  if (candidate.status === 409) return true;
  if (typeof candidate.code === 'string') {
    return [
      'REVISION_CONFLICT',
      'STALE_VERSION',
      'VERSION_CONFLICT',
      'CONFLICT',
      'IDEMPOTENCY_CONFLICT',
      'STALE_SOURCE',
      'ALREADY_RECORDED',
      'DUPLICATE_REFERRAL',
    ].includes(candidate.code.trim().toUpperCase());
  }
  return false;
}

export async function runOffice<T>(operationId: string, work: () => Promise<T>): Promise<T> {
  try { return await work(); } catch (error) { return officeFailure(operationId, error); }
}

export type { OfficeView };
