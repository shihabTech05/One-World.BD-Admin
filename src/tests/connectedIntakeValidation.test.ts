import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ApplicationIntakeSnapshot } from '../api/contracts/types';
import type { OfficeIntakeDocument } from '../api/office/office-client.mjs';
import { REQUIRED_DOCUMENT_SLOTS, validateConnectedIntake } from '../features/bangladesh/connectedIntakeValidation';
import { intakeText } from '../localization/connectedIntake';

const valid:ApplicationIntakeSnapshot={
  destinationCountry:'RS',serviceType:'RS_EMPLOYMENT',employmentBasis:'EMPLOYMENT_CONTRACT',
  givenNames:'Synthetic',surname:'',surnameAtBirth:'',nameInBangla:'',dateOfBirth:'1990-01-01',
  placeOfBirth:'',countryOfBirth:'',currentNationalities:'BD;RS',nationalityAtBirth:'',
  passportType:'ORDINARY',otherPassportType:'',passportNumber:'TEST001',passportIssuingCountry:'BD',
  passportIssuingAuthority:'',placeOfPassportIssue:'',passportIssueDate:'2020-01-01',passportExpiryDate:'2090-01-01',
  contactRoute:'EMAIL',applicantMobile:'',applicantEmail:'synthetic@example.invalid',
  addressType:'CONTACT',addressCountry:'BD',division:'PBD-D03',district:'PBD-D03-01',postalCode:'',
  addressLine:'Synthetic address',employerLegalName:'Synthetic employer',employerRegistrationNumber:'001',
  employerTaxIdentifier:'',employerRegisteredAddress:'Synthetic address',employerContactPerson:'',
  employerContactPhone:'',employerContactEmail:'',jobTitle:'Synthetic role',monthlySalary:'',
  salaryCurrency:'',representativeActing:true,applicationComments:'',
};
const docs=REQUIRED_DOCUMENT_SLOTS.map(fieldId=>({fieldId,status:'VERIFIED'} as OfficeIntakeDocument));

test('a single-part name and six verified slots satisfy the intake checks',()=>{
  assert.deepEqual(validateConnectedIntake(valid,'EMAIL',docs,true),[]);
});
test('dependent fields, representation and exact required document slots are checked',()=>{
  const issues=validateConnectedIntake({...valid,passportType:'OTHER',district:'',monthlySalary:'10',
    representativeActing:false},'PHONE',docs.slice(0,-1));
  for(const field of ['otherPassportType','district','applicantMobile','salaryCurrency','representativeActing','OW14-F02'])
    assert.ok(issues.some(i=>i.field===field),field);
});
test('rejects duplicate nationalities, malformed contacts, dates and salary',()=>{
  const issues=validateConnectedIntake({...valid,currentNationalities:'BD;BD',applicantEmail:'invalid',
    passportIssueDate:'2099-02-31',monthlySalary:'-1',salaryCurrency:'EUR'},'EMAIL',docs);
  for(const field of ['currentNationalities','applicantEmail','passportIssueDate','monthlySalary'])
    assert.ok(issues.some(i=>i.field===field),field);
});
test('flags a future applicant date of birth before intake is saved',()=>{
  const today = new Date().toISOString().slice(0,10);
  const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86400000).toISOString().slice(0,10);
  const issues = validateConnectedIntake({ ...valid, dateOfBirth: tomorrow }, 'EMAIL', docs, true);
  assert.ok(issues.some(issue => issue.field === 'dateOfBirth' && issue.code === 'INVALID'));
});
test('intake copy supports the three application languages',()=>{
  assert.equal(intakeText('en','Company','প্রতিষ্ঠান'),'Company');
  assert.equal(intakeText('bn-BD','Company','প্রতিষ্ঠান'),'প্রতিষ্ঠান');
  assert.equal(intakeText('sr-Cyrl-RS','Company','প্রতিষ্ঠান'),'Компанија');
});
