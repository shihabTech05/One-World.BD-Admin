import assert from 'node:assert/strict';
import test from 'node:test';
import type { ApplicationIntakeSnapshot } from '../api/contracts/types';
import { serializeAssistedIntakeSnapshot } from '../features/bangladesh/assistedIntakeSerializer';

const snapshot: ApplicationIntakeSnapshot = {
  destinationCountry: 'Bangladesh',
  serviceType: 'Serbia Skilled Trade Verification',
  employmentBasis: 'Agency Facilitated Offer',
  givenNames: 'Amina',
  surname: 'Rahman',
  surnameAtBirth: 'Akter',
  nameInBangla: 'আমিনা রহমান',
  dateOfBirth: '1995-05-10',
  placeOfBirth: 'Dhaka',
  countryOfBirth: 'Bangladesh',
  currentNationalities: 'Bangladeshi',
  nationalityAtBirth: 'Bangladeshi',
  passportType: 'ORDINARY',
  otherPassportType: '',
  passportNumber: 'AB1234567',
  passportIssuingCountry: 'Bangladesh',
  passportIssuingAuthority: 'Department of Immigration & Passports (DIP)',
  placeOfPassportIssue: 'Dhaka',
  passportIssueDate: '2023-01-01',
  passportExpiryDate: '2033-01-01',
  contactRoute: 'PHONE',
  applicantMobile: '+8801712345678',
  applicantEmail: '',
  addressType: 'PERMANENT',
  addressCountry: 'Bangladesh',
  division: 'Dhaka',
  district: 'Dhaka',
  postalCode: '1205',
  addressLine: 'Mirpur, Dhaka',
  employerLegalName: 'Example Serbia d.o.o.',
  employerRegistrationNumber: '12345678',
  employerTaxIdentifier: 'RS-123',
  employerRegisteredAddress: 'Belgrade, Serbia',
  employerContactPerson: 'Milan Example',
  employerContactPhone: '+381601234567',
  employerContactEmail: 'hr@example.invalid',
  jobTitle: 'Electrician',
  monthlySalary: '1250.00',
  salaryCurrency: 'EUR',
  representativeActing: true,
  applicationComments: 'Synthetic intake note',
};

test('A02 serializer emits canonical FM02–FM05 field IDs and fixed FM02 values', () => {
  const forms = serializeAssistedIntakeSnapshot(snapshot);

  assert.deepEqual(forms.map(({ formId }) => formId), ['FM02', 'FM03', 'FM04', 'FM05']);
  assert.deepEqual(forms[0].fields, {
    'F-0029': 'RS',
    'F-0320': 'RS_EMPLOYMENT',
    'F-0321': 'EMPLOYMENT_CONTRACT',
  });
  assert.equal(forms[1].fields['F-0005'], 'Amina');
  assert.equal(forms[1].fields['F-0003'], 'Rahman');
  assert.equal(forms[1].fields['F-0009'], 'BD');
  assert.deepEqual(forms[1].fields['F-0010'], ['BD']);
  assert.equal(forms[1].fields['F-0330'], 'PBD-D03');
  assert.equal(forms[1].fields['F-0331'], 'PBD-D03-01');
  assert.equal(forms[1].contactRoute, 'PHONE');
});

test('FM04 uses canonical employer and salary fields and never writes server-owned R7X01', () => {
  const form = serializeAssistedIntakeSnapshot(snapshot)[2];

  assert.deepEqual(form.fields, {
    'F-0091': 'Example Serbia d.o.o.',
    'F-0122': '12345678',
    'F-0244': 'RS-123',
    'F-0123': 'Belgrade, Serbia',
    'F-0137': 'Milan Example',
    'F-0139': '+381601234567',
    'F-0140': 'hr@example.invalid',
    'F-0110': 'Electrician',
    'F-0111': '1250.00',
    'F-0799': 'EUR',
  });
  assert.equal(Object.hasOwn(form.fields, 'R7X01'), false);
  assert.equal(Object.hasOwn(form.fields, 'representativeActing'), false);
});

test('FM05 writes comments as F-0267; noncanonical address and workspace aliases are omitted', () => {
  const forms = serializeAssistedIntakeSnapshot(snapshot);
  assert.deepEqual(forms[3].fields, { 'F-0267': 'Synthetic intake note' });
  assert.equal(Object.hasOwn(forms[1].fields, 'F-0329'), false);
  assert.equal(Object.hasOwn(forms[1].fields, 'givenNames'), false);
  assert.equal(Object.hasOwn(forms[0].fields, 'destinationCountry'), false);
});

test('non-Bangladesh address clears Bangladesh-only geography and blank text fields serialize as null', () => {
  const forms = serializeAssistedIntakeSnapshot({
    ...snapshot,
    addressCountry: 'RS',
    division: 'Dhaka',
    district: 'Dhaka',
    applicationComments: '  ',
  });

  assert.equal(forms[1].fields['F-0336'], 'RS');
  assert.equal(forms[1].fields['F-0330'], null);
  assert.equal(forms[1].fields['F-0331'], null);
  assert.equal(forms[3].fields['F-0267'], null);
});
