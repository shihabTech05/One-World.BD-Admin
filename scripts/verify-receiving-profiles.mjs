import { getConnectedStaffDirectoryOptions } from '../src/features/authentication/connectedStaffDirectory.ts';
import { signInManagedAccount, callApi } from './hosted-acceptance-handoff.mjs';
import { validateOfficeAccess } from './office-hosted-workspaces.mjs';

const origin = 'https://kxnwyeqyutuedowmrjll.supabase.co';
const base = origin + '/functions/v1/owbd-api';
const key = process.env.VITE_OWBD_SUPABASE_ANON_KEY;
const password = process.env.OWBD_SIMULATED_PASSWORD;
if (!key || !password) throw Error('Managed profile verification requires configured credentials.');
const safeFetch = (input, options) => {
  const u = new URL(input);
  if (u.origin !== origin || !(u.pathname.startsWith('/functions/v1/owbd-api/') ||
      ['/auth/v1/token','/auth/v1/logout'].includes(u.pathname))) throw Error('Unexpected destination.');
  return fetch(input, { ...options, redirect: 'error' });
};
const profiles = getConnectedStaffDirectoryOptions(password);
for (const role of ['RS_INTAKE','RS_LEAD']) {
  const profile = profiles.find(p => p.activeRole === role);
  if (!profile) throw Error('Missing receiving profile: ' + role);
  const session = await signInManagedAccount(origin, key, profile.email, password, safeFetch);
  try {
    if (!session.synthetic) throw Error('Receiving profile must be an authorized simulation identity.');
    const access = await callApi(base, key, session.accessToken, 'GET', '/session/access', undefined, safeFetch);
    if (access.status !== 200 || !validateOfficeAccess(access.json, session.subjectId, 'RS', role).ok)
      throw Error('Receiving role verification failed: ' + role);
    const queue = await callApi(base, key, session.accessToken, 'GET', '/office/transfer-queue?search=OWBD-NO-MATCH', undefined, safeFetch);
    if (queue.status !== 200 || !Array.isArray(queue.json?.data?.items))
      throw Error('Receiving queue unavailable: ' + role);
    console.log('Verified receiving profile and queue:', role);
  } finally {
    await safeFetch(origin + '/auth/v1/logout?scope=local', {
      method: 'POST', headers: { apikey: key, Authorization: 'Bearer ' + session.accessToken },
    });
  }
}
