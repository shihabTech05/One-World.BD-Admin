// Office-mode hosted checks. All requests use the managed user's session and the
// canonical production gateway. No client-selected office context is trusted.
import { createHash, randomUUID } from 'node:crypto';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SHA256 = /^[0-9a-f]{64}$/;
const roles = {
  BD: ['BD_INTAKE', 'BD_REVIEWER', 'BD_LEAD', 'BD_TRANSLATOR', 'BD_GOV_RECORDER'],
  RS: ['RS_LEGAL', 'RS_DECIDER', 'RS_INTAKE', 'RS_LEAD', 'RS_INSPECTOR', 'RS_RELEASER'],
  ADMIN: ['SUPER_ADMIN'],
};

export function validateOfficeAccess(envelope, subjectId, workspace, requiredRole) {
  const d = envelope?.data, m = envelope?.meta;
  if (!m || m.contractVersion !== '1.1' || !m.requestId ||
      !Number.isFinite(Date.parse(m.serverTime)) || !UUID.test(subjectId ?? '') ||
      d?.subjectId !== subjectId || !Array.isArray(d.activeRoles) || !d.activeRoles.length ||
      !d.activeRoles.every(r => roles[workspace]?.includes(r)) ||
      !Array.isArray(d.officeIds) || d.officeIds.length !== 1 || !UUID.test(d.officeIds[0]) ||
      !Array.isArray(d.allowedWorkspaces) || d.allowedWorkspaces.length !== 1 ||
      d.allowedWorkspaces[0] !== workspace || d.assurance !== 'AAL1' ||
      d.deviceVerified !== false || d.networkVerified !== false ||
      !Array.isArray(d.allowedActions) || !['A77','A78'].every(a => d.allowedActions.includes(a)) ||
      (d.effectiveContext !== undefined && d.effectiveContext !== 'INDIVIDUAL') ||
      (d.allowedContexts !== undefined && JSON.stringify(d.allowedContexts) !== '["INDIVIDUAL"]')) {
    return { ok: false, reason: 'Managed identity or office scope did not match.' };
  }
  const required = requiredRole ? (roles[workspace]?.includes(requiredRole) ? [requiredRole] : []) :
    { BD: ['BD_INTAKE'], RS: ['RS_LEGAL','RS_DECIDER'], ADMIN: ['SUPER_ADMIN'] }[workspace];
  if (!required.some(r => d.activeRoles.includes(r))) return { ok: false, reason: 'Required office role is missing.' };
  return { ok: true, officeId: d.officeIds[0], activeRoles: d.activeRoles, requestId: m.requestId };
}

const canonical = r => r.status === 200 && r.json?.meta?.contractVersion === '1.1' &&
  typeof r.json.meta.requestId === 'string' && Number.isFinite(Date.parse(r.json.meta.serverTime)) &&
  r.json?.data !== null && typeof r.json?.data === 'object' && !r.json.error;
const denied = r => (r.status === 403 && r.json?.error?.code === 'FORBIDDEN') ||
  (r.status === 404 && r.json?.error?.code === 'UNAVAILABLE');
const ensure = (condition, message) => { if (!condition) throw Error(message); };

export async function checkOfficeWorkspaces({ call, tokens, scopes, search, caseId }) {
  const results = {};
  const check = async (id, fn) => {
    try { const detail = await fn(); if (detail !== null) results[id] = { status: 'PASS', detail }; }
    catch (e) { results[id] = { status: 'FAIL', detail: e instanceof Error ? e.message : 'Request failed.' }; }
  };
  const get = (who, route) => call(tokens[who], 'GET', route);
  // Never enumerate or open unrelated applicants during production acceptance.
  const queueRoute = (route, after) => {
    ensure(typeof search === 'string' && /^Synthetic company [A-F0-9]{12}$/.test(search),
      'A unique synthetic company marker is required.');
    const q = new URLSearchParams({search, ...(after ? {after} : {})});
    return route + '?' + q;
  };
  const rsRole = scopes.rs.activeRoles.includes('RS_LEGAL') ? 'RS_LEGAL' : 'RS_DECIDER';
  const readPage = async (who, route) => {
    const r = await get(who, route);
    ensure(canonical(r) && Array.isArray(r.json.data.items), `Queue response was not canonical (HTTP ${r.status}, ${r.json?.error?.code ?? 'no-code'}).`);
    return r.json.data;
  };
  await check('J02_BD_WORKSPACE_ACCESS', async () => {
    const context = await get('bd','/office/intake-context');
    ensure(canonical(context) && typeof context.json.data.consent?.version === 'string' &&
      Array.isArray(context.json.data.references), 'Bangladesh intake context was unavailable.');
    const page = await readPage('bd',queueRoute('/office/intake-queue/BD_INTAKE'));
    return `Authorized Bangladesh intake context and queue returned ${page.items.length} rows.`;
  });
  await check('J03_RS_WORKSPACE_ACCESS', async () => {
    const page = await readPage('rs',queueRoute(`/office/queue/${rsRole}`));
    return `Authorized ${rsRole} queue returned ${page.items.length} rows.`;
  });
  await check('J04_SUPER_ADMIN_ACCESS', async () => {
    const config = await get('admin','/admin/config/settings?locale=EN');
    const audit = await get('admin','/admin/activity?locale=EN&purpose=One%20World%20BD%20release%20acceptance');
    const review = await get('admin',`/office/queue/${rsRole}`);
    ensure(canonical(config) && Array.isArray(config.json.data.items) &&
      canonical(audit) && Array.isArray(audit.json.data.items) && denied(review),
      `Configuration HTTP ${config.status} (${config.json?.error?.code ?? 'no-code'}), audit HTTP ${audit.status} (${audit.json?.error?.code ?? 'no-code'}), review denial HTTP ${review.status} (${review.json?.error?.code ?? 'no-code'}).`);
    return 'Configuration and audit returned canonical pages; the office review queue denied the administrator.';
  });
  await check('J05_WRONG_OFFICE_DENIAL', async () => {
    const checks = await Promise.all([
      get('rs','/office/intake-context'), get('bd',`/office/queue/${rsRole}`),
      get('bd','/admin/config/settings?locale=EN'),
      get('rs','/office/intake-queue/BD_INTAKE'),
    ]);
    ensure(checks.every(denied), 'One or more cross-office requests were not denied.');
    return 'Direct intake, review, and configuration requests denied across office scopes.';
  });
  await check('J06_AUTHORITATIVE_QUEUES', async () => {
    const all = [];
    for (const [who, base, role] of [
      ['bd','/office/intake-queue/BD_INTAKE','BD_INTAKE'],
      ['rs',`/office/queue/${rsRole}`,rsRole],
    ]) {
      let after, pages = 0;
      const ids = new Set(), cursors = new Set(), rows = [];
      do {
        const p = await readPage(who,queueRoute(base,after));
        ensure(++pages <= 1000, 'Queue pagination exceeded the safety limit.');
        for (const row of p.items) {
          ensure(UUID.test(row?.caseId ?? '') && !ids.has(row.caseId) &&
            Number.isSafeInteger(row.revision), 'Queue contained a duplicate or invalid case.');
          ids.add(row.caseId); rows.push(row);
        }
        after = p.nextCursor ?? undefined;
        if (after) {
          ensure(UUID.test(after) && !cursors.has(after) && p.items.at(-1)?.caseId === after,
            'Queue cursor did not match the last row.');
          cursors.add(after);
        }
      } while (after);
      // Queue retrieval is valid when the synthetic case has not yet reached
      // this office. The later transfer and review journeys certify its detail.
      const sample = rows.find(row => row.caseId === caseId);
      if (sample) {
        const detail = await get(who, who === 'bd' ?
          `/cases/${sample.caseId}?locale=EN` : `/office/cases/${sample.caseId}/review/${role}`);
        ensure(canonical(detail) && detail.json.data.caseId === sample.caseId,
          'Queue case did not match its authorized detail.');
      }
      all.push(`${role} ${rows.length} matching rows across ${pages} pages`);
    }
    return 'Pagination and case details reconciled for '+all.join('; ')+'.';
  });
  return results;
}

export async function checkOfficeGrantRevocation({cfg,tokens,call,fetchImpl,fixture}) {
  if (!fixture || !UUID.test(fixture.fileId ?? '') || !SHA256.test(fixture.sha256 ?? '') ||
      !Number.isSafeInteger(fixture.sizeBytes) || fixture.sizeBytes < 1 || fixture.sizeBytes > 10485760 ||
      !['application/pdf','image/jpeg','image/png'].includes(fixture.mimeType)) {
    return {status:'BLOCKED',detail:'A verified synthetic file ID, SHA-256, size and MIME type are required.'};
  }
  let stage = 'grant';
  try {
    const grant = await call(tokens.bd,'POST',`/files/${fixture.fileId}/grant`,
      {purpose:'INTAKE',requestKey:randomUUID()});
    ensure(canonical(grant) && grant.json.data.fileId === fixture.fileId &&
      grant.json.data.mimeType === fixture.mimeType && Date.parse(grant.json.data.expiresAt) > Date.now(),
      'Grant did not match the synthetic file.');
    const prefix = cfg.apiBaseUrl + '/files/grants/';
    const url = grant.json.data.grantUrl;
    ensure(typeof url === 'string' && url.startsWith(prefix) && SHA256.test(url.slice(prefix.length)),
      'Grant URL was outside the approved gateway.');
    const stream = () => fetchImpl(url,{method:'GET',redirect:'error',
      headers:{apikey:cfg.anonKey,Authorization:'Bearer '+tokens.bd}});
    const initial = await stream();
    ensure(initial.status === 200 && initial.headers.get('content-type')?.split(';')[0] === fixture.mimeType,
      'Initial file stream failed.');
    const bytes = new Uint8Array(await initial.arrayBuffer());
    ensure(bytes.length === fixture.sizeBytes &&
      createHash('sha256').update(bytes).digest('hex') === fixture.sha256, 'File bytes did not match.');
    stage = 'revoke';
    const revoke = await call(tokens.bd,'POST','/session/revoke-file-grants',{});
    ensure(canonical(revoke) && revoke.json.data.accepted === true, 'Grant revocation failed.');
    const stillActive = await call(tokens.bd,'GET','/session/access');
    ensure(canonical(stillActive), 'Session was no longer active before logout.');
    const after = await stream();
    ensure([403,404,410].includes(after.status), 'Revoked grant remained readable.');
    stage = 'logout';
    const logout = await fetchImpl(cfg.supabaseUrl+'/auth/v1/logout?scope=local',{
      method:'POST',redirect:'error',headers:{apikey:cfg.anonKey,Authorization:'Bearer '+tokens.bd}});
    ensure(logout.ok, 'Managed sign-out failed.');
    const access = await call(tokens.bd,'GET','/session/access');
    const final = await stream();
    ensure([401,403].includes(access.status) && [401,403,404,410].includes(final.status),
      'Signed-out session or cached grant remained accessible.');
    return {status:'PASS',detail:'Verified synthetic file bytes, grant revocation, and managed sign-out denial.'};
  } catch (e) {
    return {status:'FAIL',detail:`File lifecycle failed at ${stage}: ${e instanceof Error ? e.message : 'request failed'}`};
  }
}
