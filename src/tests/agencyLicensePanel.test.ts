import assert from 'node:assert/strict';
import test from 'node:test';
import {currentAgencyLicenses} from '../features/bangladesh/AgencyLicensePanel';
import type {AgencyLicense} from '../api/office/office-client.mjs';

const license=(id:string,validFrom:string,validUntil:string):AgencyLicense=>({id,number:id,issuer:'Synthetic issuer',validFrom,validUntil,version:1});

test('agency intake reuses only current licenses and prefers the latest valid one',()=>{
 const choices=[
  license('expired','2026-12-01','2026-12-26'),
  license('future','2026-12-30','2027-12-31'),
  license('older-current','2026-01-01','2026-12-31'),
  license('current','2026-12-01','2027-12-31'),
 ];
 assert.deepEqual(currentAgencyLicenses(choices,'2026-12-29').map(item=>item.id),['current','older-current']);
});
