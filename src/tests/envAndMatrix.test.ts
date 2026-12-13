import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveAppEnvironment } from '../app/configuration/env';
import { ADM_ACCEPTANCE_MATRIX } from '../api/contracts/acceptanceMatrix';
import { ADMIN_OPERATIONS_REGISTRY } from '../api/contracts/operationsRegistry';
import { build30Criteria } from '../api/client/fixtures';
import {
  evaluateInspectionAccessReadiness,
  evaluateInspectionLockReadiness,
  validateDocumentUploadFile,
  validateFullApplicationIntake,
} from '../utilities/validation';
import type {
  ApplicationIntakeSnapshot,
  InspectionAccessEventRecord,
  UploadedFileSlotRecord,
} from '../api/contracts/types';

test('ADM-08/09: production build fails closed when API base URL is missing or candidate stub, and always disables fixtures', () => {
  const missingUrl = resolveAppEnvironment({
    PROD: true,
    VITE_OWBD_DATA_MODE: 'fixtures',
  });
  assert.equal(missingUrl.dataMode, 'connected');
  assert.equal(missingUrl.isProductionBuild, true);
  assert.ok(missingUrl.configurationError, 'Missing API base URL must produce configurationError in production');

  const candidateStub = resolveAppEnvironment({
    PROD: true,
    VITE_OWBD_API_BASE_URL: 'https://owbd-api-candidate.example.com/v1',
  });
  assert.ok(
    candidateStub.configurationError?.includes('candidate'),
    'Candidate placeholder API URL must be rejected in production',
  );

  const validProd = resolveAppEnvironment({
    PROD: true,
    VITE_OWBD_API_BASE_URL: 'https://api.oneworldbd.org/v1/',
  });
  assert.equal(validProd.configurationError, null);
  assert.equal(validProd.dataMode, 'connected');
  assert.equal(validProd.apiBaseUrl, 'https://api.oneworldbd.org/v1');

  const insecureHttp = resolveAppEnvironment({
    PROD: true,
    VITE_OWBD_API_BASE_URL: 'http://api.oneworldbd.org/v1',
  });
  assert.ok(insecureHttp.configurationError?.includes('HTTPS'));

  const embeddedCreds = resolveAppEnvironment({
    PROD: true,
    VITE_OWBD_API_BASE_URL: 'https://user:pass@api.oneworldbd.org/v1',
  });
  assert.ok(embeddedCreds.configurationError?.includes('credentials'));

  const withQuery = resolveAppEnvironment({
    PROD: true,
    VITE_OWBD_API_BASE_URL: 'https://api.oneworldbd.org/v1?debug=1',
  });
  assert.ok(withQuery.configurationError?.includes('query'));
});

test('ADM-46–48: exact 30 inspection criteria IDs (EM01–EM10, WO01–WO10, AC01–AC10) exist with bilingual labels', () => {
  const criteria = build30Criteria(30);
  assert.equal(criteria.length, 30);

  const expectedIds = [
    ...Array.from({ length: 10 }, (_, i) => `EM${String(i + 1).padStart(2, '0')}`),
    ...Array.from({ length: 10 }, (_, i) => `WO${String(i + 1).padStart(2, '0')}`),
    ...Array.from({ length: 10 }, (_, i) => `AC${String(i + 1).padStart(2, '0')}`),
  ];
  assert.deepEqual(
    criteria.map((c) => c.criterionId),
    expectedIds,
  );
  criteria.forEach((c) => {
    assert.ok(c.labelEn.length > 3);
    assert.ok(c.labelBn.length > 3);
  });
});

test('ADM-45: FM19 site access gate blocks inspection lock unless all 3 areas are GRANTED with visit time', () => {
  const criteria = build30Criteria(30);
  const deniedAccess: InspectionAccessEventRecord[] = [
    {
      area: 'EMPLOYER',
      result: 'GRANTED',
      actualVisitAt: '2026-05-12T10:00',
      note: 'Office verified',
      recordedBy: 'Inspector',
      updatedAt: '2026-05-12T10:05:00Z',
    },
    {
      area: 'WORKPLACE',
      result: 'DENIED',
      actualVisitAt: '2026-05-12T11:30',
      note: 'Security refused entry at factory gate',
      recordedBy: 'Inspector',
      updatedAt: '2026-05-12T11:35:00Z',
    },
    {
      area: 'ACCOMMODATION',
      result: 'GRANTED',
      actualVisitAt: '2026-05-12T14:00',
      note: 'Dormitory verified',
      recordedBy: 'Inspector',
      updatedAt: '2026-05-12T14:10:00Z',
    },
  ];
  const accessCheck = evaluateInspectionAccessReadiness(deniedAccess);
  assert.equal(accessCheck.allGranted, false);
  assert.deepEqual(accessCheck.blockingAreas, ['WORKPLACE']);

  const lockResult = evaluateInspectionLockReadiness(criteria, deniedAccess);
  assert.equal(lockResult.canLock, false);
  assert.deepEqual(lockResult.blockingAccessAreas, ['WORKPLACE']);
});

test('ADM-15/17/18: validateFullApplicationIntake enforces F-0017, conditional POA (R7X01), and K01 consent', () => {
  const snapshot: ApplicationIntakeSnapshot = {
    destinationCountry: 'Serbia',
    serviceType: 'STANDARD_EMPLOYMENT_VERIFICATION',
    employmentBasis: 'DIRECT_CONTRACT',
    givenNames: 'Rahim',
    surname: 'Uddin',
    surnameAtBirth: 'Uddin',
    nameInBangla: 'রহিম উদ্দিন',
    dateOfBirth: '1994-05-12',
    placeOfBirth: 'Dhaka',
    countryOfBirth: 'Bangladesh',
    currentNationalities: 'Bangladeshi',
    nationalityAtBirth: 'Bangladeshi',
    passportType: 'OTHER',
    otherPassportType: '',
    passportNumber: 'A09234112',
    passportIssuingCountry: 'Bangladesh',
    passportIssuingAuthority: 'DIP Dhaka',
    placeOfPassportIssue: 'Dhaka',
    passportIssueDate: '2022-01-10',
    passportExpiryDate: '2032-01-09',
    contactRoute: 'EMAIL',
    applicantMobile: '+8801711223344',
    applicantEmail: 'rahim@example.com',
    addressType: 'PRESENT',
    addressCountry: 'Bangladesh',
    division: 'Dhaka',
    district: 'Dhaka',
    postalCode: '1216',
    addressLine: 'Mirpur 10, Dhaka',
    employerLegalName: 'Belgrade Steel DOO',
    employerRegistrationNumber: 'RS-APR-99812',
    employerTaxIdentifier: '108291002',
    employerRegisteredAddress: 'Bulevar Oslobodjenja 14, Belgrade',
    employerContactPerson: 'Marko Petrovic',
    employerContactPhone: '+38111223344',
    employerContactEmail: 'hr@belgradesteel.rs',
    jobTitle: 'Welder',
    monthlySalary: '950',
    salaryCurrency: 'EUR',
    representativeActing: true,
    applicationComments: '',
  };

  const docs: UploadedFileSlotRecord[] = [
    {
      linkId: 'lnk-1',
      fileId: 'f1',
      fieldId: 'F-0260',
      labelEn: 'Applicant Passport Bio-Page',
      labelBn: 'আবেদনকারীর পাসপোর্ট',
      fileName: 'passport.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 250000,
      sha256: 'abc123',
      uploadedBy: 'Staff',
      uploadedAt: '2026-05-01T10:00:00Z',
      status: 'ATTACHED',
    },
    {
      linkId: 'lnk-2',
      fileId: 'f2',
      fieldId: 'F-0263',
      labelEn: 'Employment Offer Letter',
      labelBn: 'চাকরির অফার লেটার',
      fileName: 'offer.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 200000,
      sha256: 'def456',
      uploadedBy: 'Staff',
      uploadedAt: '2026-05-01T10:00:00Z',
      status: 'ATTACHED',
    },
  ];

  const result = validateFullApplicationIntake(snapshot, docs, false);
  assert.equal(result.valid, false);
  assert.ok(result.errors.otherPassportType, 'F-0017 required when passportType is OTHER');
  assert.ok(result.errors['F-0264'], 'F-0264 POA required when R7X01 representativeActing is true');
  assert.ok(result.errors.consentAccepted, 'K01 declaration consent is mandatory');

  const fileErr = validateDocumentUploadFile({
    name: 'oversize.exe',
    type: 'application/x-msdownload',
    size: 12 * 1024 * 1024,
  });
  assert.ok(typeof fileErr === 'string' && fileErr.length > 0, 'Invalid file MIME/size must return error string');

  const validFile = validateDocumentUploadFile({
    name: 'passport.pdf',
    type: 'application/pdf',
    size: 512000,
  });
  assert.equal(validFile, null);
});

test('ADM-117 & ADM-99: ADM_ACCEPTANCE_MATRIX has all 122 unique items (ADM-01–ADM-122), original B01 definitions, and honest statuses', () => {
  assert.equal(ADM_ACCEPTANCE_MATRIX.length, 122);
  const ids = new Set(ADM_ACCEPTANCE_MATRIX.map((i) => i.itemId));
  assert.equal(ids.size, 122);
  for (let i = 1; i <= 122; i++) {
    const key = `ADM-${String(i).padStart(2, '0')}`;
    assert.ok(ids.has(key), `Missing audit item ${key}`);
  }
  const b01Areas = ADM_ACCEPTANCE_MATRIX.filter((i) => i.batch === 'B01').map((i) => [
    i.itemId,
    i.area,
  ]);
  assert.deepEqual(b01Areas, [
    ['ADM-01', 'Managed authentication'],
    ['ADM-02', 'Bearer token integration'],
    ['ADM-03', 'Session restoration'],
    ['ADM-04', 'Session expiry and revocation'],
    ['ADM-05', 'Authoritative logout'],
    ['ADM-06', 'Workspace authorization'],
    ['ADM-07', 'Production login safety'],
    ['ADM-08', 'Production API configuration'],
    ['ADM-09', 'API contract reconciliation'],
    ['ADM-10', 'Routing and refresh'],
  ]);
  const allowedStatuses = new Set([
    'PARTIAL',
    'IMPLEMENTED',
    'VERIFIED FRONTEND',
    'VERIFIED CONNECTED',
    'FAILED',
    'UNVERIFIED',
  ]);
  for (const row of ADM_ACCEPTANCE_MATRIX) {
    assert.ok(allowedStatuses.has(row.frontendStatus), `Invalid frontendStatus on ${row.itemId}`);
    assert.ok(
      allowedStatuses.has(row.connectedApiStatus),
      `Invalid connectedApiStatus on ${row.itemId}`,
    );
    assert.notEqual(
      row.connectedApiStatus,
      'VERIFIED CONNECTED',
      `${row.itemId} cannot claim VERIFIED CONNECTED without live authenticated test evidence`,
    );
  }
  assert.equal(ADMIN_OPERATIONS_REGISTRY.length, 68, 'Operations registry must enumerate all 68 Admin operations');
});
