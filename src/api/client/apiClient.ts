import { getAppEnvironment } from '../../app/configuration/env';
import type { ApiEnvelope, ApiErrorDetail } from '../contracts/types';

export class OwbdApiError extends Error {
  readonly code: string;
  readonly operationId: string;
  readonly status?: number;
  readonly details?: ApiErrorDetail[];

  constructor(params: {
    message: string;
    code: string;
    operationId: string;
    status?: number;
    details?: ApiErrorDetail[];
  }) {
    super(params.message);
    this.name = 'OwbdApiError';
    this.code = params.code;
    this.operationId = params.operationId;
    this.status = params.status;
    this.details = params.details;
  }
}

export interface ApiRequestOptions {
  operationId: string;
  method: 'GET' | 'POST' | 'PATCH';
  path: string;
  body?: unknown;
  expectedRevision?: number;
  idempotencyKey?: string;
  signal?: AbortSignal;
  accessToken?: string | null;
}

/**
 * Shared Typed HTTP Client for One World.BD Admin & Citizen (FINAL R3 Section 8).
 * Enforces stable Operation IDs, record revision checks, idempotency headers, request cancellation,
 * and strict separation between connected backend calls and isolated dev fixtures.
 */
export async function executeConnectedRequest<T>(options: ApiRequestOptions): Promise<ApiEnvelope<T>> {
  const env = getAppEnvironment();
  const url = `${env.apiBaseUrl.replace(/\/$/, '')}${options.path}`;

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    'X-OWBD-Operation-Id': options.operationId,
  };

  if (options.accessToken) {
    headers.Authorization = `Bearer ${options.accessToken}`;
  }
  if (typeof options.expectedRevision === 'number') {
    headers['X-OWBD-Expected-Revision'] = String(options.expectedRevision);
  }
  if (options.idempotencyKey) {
    headers['Idempotency-Key'] = options.idempotencyKey;
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method: options.method,
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    });
  } catch (err) {
    throw new OwbdApiError({
      operationId: options.operationId,
      code: 'NETWORK_UNAVAILABLE',
      message:
        err instanceof Error
          ? `Authoritative API unavailable (${options.operationId}): ${err.message}`
          : `Authoritative API unavailable (${options.operationId}).`,
    });
  }

  let parsed: ApiEnvelope<T> | null = null;
  try {
    parsed = (await response.json()) as ApiEnvelope<T>;
  } catch {
    parsed = null;
  }

  if (!response.ok || !parsed || !parsed.ok) {
    throw new OwbdApiError({
      operationId: options.operationId,
      status: response.status,
      code: parsed?.error?.code ?? `HTTP_${response.status}`,
      message:
        parsed?.error?.message ??
        `Operation ${options.operationId} returned status ${response.status}.`,
      details: parsed?.error?.details,
    });
  }

  return parsed;
}

export function createFixtureEnvelope<T>(operationId: string, data: T): ApiEnvelope<T> {
  return {
    ok: true,
    operationId,
    requestId: `dev-${operationId.toLowerCase()}-${Date.now().toString(36)}`,
    timestamp: new Date().toISOString(),
    data,
  };
}
