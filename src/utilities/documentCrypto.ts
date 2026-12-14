/**
 * Authoritative Private Document Cryptography & Object-URL Lifecycle Utilities (D06, D07, D08).
 * - Computes complete 64-character lowercase hexadecimal SHA-256 digests over real binary bytes.
 * - Uses Web Crypto SubtleCrypto when available, with an exact FIPS 180-4 SHA-256 fallback.
 * - Never truncates digests and never fabricates filename/size placeholder strings.
 * - Tracks created Blob Object URLs so every preview/download handle is revoked on close, unmount, or logout.
 */

const SHA256_HEX_PATTERN = /^[0-9a-f]{64}$/;

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits));
}

function bytesToLowerHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

/**
 * Pure FIPS 180-4 SHA-256 implementation for environments where crypto.subtle is unavailable
 * (e.g., non-HTTPS local test contexts). Produces identical 64-character lowercase hex digests.
 */
export function computeSha256HexSync(data: Uint8Array): string {
  const bitLenHi = Math.floor((data.length * 8) / 0x100000000);
  const bitLenLo = (data.length * 8) >>> 0;

  const paddedLen = Math.ceil((data.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(data);
  padded[data.length] = 0x80;

  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, bitLenHi, false);
  view.setUint32(paddedLen - 4, bitLenLo, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i += 1) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + s1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (s0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, h0, false);
  outView.setUint32(4, h1, false);
  outView.setUint32(8, h2, false);
  outView.setUint32(12, h3, false);
  outView.setUint32(16, h4, false);
  outView.setUint32(20, h5, false);
  outView.setUint32(24, h6, false);
  outView.setUint32(28, h7, false);
  return bytesToLowerHex(out);
}

/**
 * Validates that a digest is a complete 64-character lowercase hexadecimal SHA-256 string.
 */
export function isValidSha256Hex(value: unknown): value is string {
  return typeof value === 'string' && SHA256_HEX_PATTERN.test(value.trim().toLowerCase());
}

/**
 * Computes a complete 64-character lowercase hex SHA-256 digest over real file/blob/bytes.
 * Never truncates and never fabricates filename/size substitutes.
 */
export async function computeCompleteSha256Hex(
  input: Blob | ArrayBuffer | Uint8Array,
): Promise<string> {
  const bytes =
    input instanceof Uint8Array
      ? input
      : input instanceof ArrayBuffer
        ? new Uint8Array(input)
        : new Uint8Array(await input.arrayBuffer());

  if (typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.digest === 'function') {
    try {
      const bufferCopy = new Uint8Array(bytes.byteLength);
      bufferCopy.set(bytes);
      const digest = await crypto.subtle.digest('SHA-256', bufferCopy.buffer);
      const hex = bytesToLowerHex(new Uint8Array(digest));
      if (isValidSha256Hex(hex)) {
        return hex;
      }
    } catch {
      // Fall through to pure FIPS 180-4 SHA-256 computation
    }
  }

  return computeSha256HexSync(bytes);
}

export interface DocumentIntegrityCheckResult {
  valid: boolean;
  actualSha256: string;
  actualSizeBytes: number;
  reason?: string;
}

/**
 * Verifies downloaded or staged document bytes against authoritative expected size and SHA-256 digest.
 */
export async function verifyDocumentBytesIntegrity(params: {
  bytes: Uint8Array;
  expectedSha256?: string;
  expectedSizeBytes?: number;
}): Promise<DocumentIntegrityCheckResult> {
  const actualSizeBytes = params.bytes.byteLength;
  const actualSha256 = await computeCompleteSha256Hex(params.bytes);

  if (
    typeof params.expectedSizeBytes === 'number' &&
    params.expectedSizeBytes >= 0 &&
    actualSizeBytes !== params.expectedSizeBytes
  ) {
    return {
      valid: false,
      actualSha256,
      actualSizeBytes,
      reason: `Document byte size mismatch (expected ${params.expectedSizeBytes}, received ${actualSizeBytes}).`,
    };
  }

  if (params.expectedSha256) {
    const normalizedExpected = params.expectedSha256.trim().toLowerCase();
    if (!isValidSha256Hex(normalizedExpected)) {
      return {
        valid: false,
        actualSha256,
        actualSizeBytes,
        reason: 'Expected SHA-256 digest is malformed or truncated.',
      };
    }
    if (actualSha256 !== normalizedExpected) {
      return {
        valid: false,
        actualSha256,
        actualSizeBytes,
        reason: 'Document SHA-256 digest verification failed.',
      };
    }
  }

  return {
    valid: true,
    actualSha256,
    actualSizeBytes,
  };
}

// Tracked Blob ObjectURL registry so logout, modal close, and unmount revoke every sensitive handle (D03, D08)
const activeObjectUrls = new Set<string>();

export function createTrackedObjectUrl(blob: Blob): string {
  const url = URL.createObjectURL(blob);
  activeObjectUrls.add(url);
  return url;
}

export function revokeTrackedObjectUrl(url: string | null | undefined): void {
  if (!url) return;
  if (activeObjectUrls.has(url)) {
    activeObjectUrls.delete(url);
  }
  try {
    URL.revokeObjectURL(url);
  } catch {
    // Ignore non-browser test environments
  }
}

export function revokeAllTrackedObjectUrls(): number {
  let count = 0;
  for (const url of Array.from(activeObjectUrls)) {
    activeObjectUrls.delete(url);
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore non-browser test environments
    }
    count += 1;
  }
  return count;
}

export function getTrackedObjectUrlCount(): number {
  return activeObjectUrls.size;
}
