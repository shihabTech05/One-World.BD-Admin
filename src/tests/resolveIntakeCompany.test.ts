import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveIntakeCompany } from '../features/bangladesh/resolveIntakeCompany';
import type { OfficeCompany } from '../api/office/office-client.mjs';

const company = (id: string): OfficeCompany => ({
  id, profileId: 'profile-' + id, legalName: 'Company ' + id, registrationNumber: id, caseCount: 1,
});

test('reuse only the selected company matching the current case', async () => {
  const selected = company('a');
  assert.equal(await resolveIntakeCompany('a', selected, async () => { throw Error('unexpected'); }), selected);
  assert.equal((await resolveIntakeCompany('b', selected, async () => [company('b')])).id, 'b');
});

test('resolve a company outside the first registry page when resuming a draft', async () => {
  const cursors: (string | undefined)[] = [];
  const result = await resolveIntakeCompany('21', null, async after => {
    cursors.push(after);
    return after ? [company('21')] : Array.from({length: 20}, (_, i) => company(String(i + 1)));
  });
  assert.equal(result.id, '21');
  assert.deepEqual(cursors, [undefined, '20']);
});

test('missing companies and repeated pages fail without creating a draft', async () => {
  await assert.rejects(resolveIntakeCompany('missing', null, async () => []), /COMPANY_NOT_FOUND/);
  await assert.rejects(resolveIntakeCompany('missing', null, async () =>
    Array.from({length: 20}, (_, i) => company(String(i)))), /INVALID_RESPONSE/);
});
