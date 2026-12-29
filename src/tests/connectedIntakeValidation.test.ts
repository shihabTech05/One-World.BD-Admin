import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ApplicationIntakeSnapshot } from '../api/contracts/types';
import type { OfficeIntakeDocument } from '../api/office/office-client.mjs';
import { REQUIRED_DOCUMENT_SLOTS, validateConnectedIntake } from '../features/bangladesh/connectedIntakeValidation';
import { isValidIntakePhone, normalizeIntakePhone } from '../features/bangladesh/connectedIntakePhone';
import { serializeAssistedIntakeSnapshot } from '../features/bangladesh/assistedIntakeSerializer';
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
const docs=REQUIRED_DOCUMENT_SLOTS.map(fieldId=>({fieldId,status:'VERIFIED',mimeType:'application/pdf'} as OfficeIntakeDocument));

test('a single-part name and five verified slots satisfy the intake checks',()=>{
  assert.deepEqual(validateConnectedIntake(valid,'EMAIL',docs),[]);
});
test('dependent fields, representation and exact required document slots are checked',()=>{
  const issues=validateConnectedIntake({...valid,passportType:'OTHER',district:'',monthlySalary:'10',
    representativeActing:false},'PHONE',docs.slice(0,-1));
  for(const field of ['otherPassportType','district','applicantMobile','salaryCurrency','representativeActing','F-0264'])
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
  const issues = validateConnectedIntake({ ...valid, dateOfBirth: tomorrow }, 'EMAIL', docs);
  assert.ok(issues.some(issue => issue.field === 'dateOfBirth' && issue.code === 'INVALID'));
});
test('flags employer fields that exceed the API field limits before saving',()=>{
  const issues=validateConnectedIntake({...valid,
    employerLegalName:'x'.repeat(151),
    employerRegistrationNumber:'x'.repeat(41),
    jobTitle:'x'.repeat(151),
  },'EMAIL',docs);
  for(const field of ['employerLegalName','employerRegistrationNumber','jobTitle'])
    assert.ok(issues.some(issue=>issue.field===field&&issue.step===2&&issue.code==='INVALID'),field);
});
test('flags control characters in employer text before the API rejects the draft',()=>{
  const issues=validateConnectedIntake({...valid,employerRegisteredAddress:'Synthetic\u0007 address'},'EMAIL',docs);
  assert.ok(issues.some(issue=>issue.field==='employerRegisteredAddress'&&issue.step===2&&issue.code==='INVALID'));
});
test('accepts Bangladesh mobile formats and sends the API country-code format',()=>{
  for (const value of ['01712345678','০১৭১২৩৪৫৬৭৮','+880 1712-345678','8801712345678','008801712345678']) {
    assert.equal(normalizeIntakePhone(value),'+8801712345678',value);
    assert.equal(isValidIntakePhone(value),true,value);
  }
  assert.equal(isValidIntakePhone('017123'),false);
  assert.equal(isValidIntakePhone('+88012abc4567'),false);
  assert.equal(normalizeIntakePhone('+381 60 123 4567'),'+381601234567');
  const snapshot={...valid,currentNationalities:'BD;BA;AX',contactRoute:'PHONE' as const,
    applicantMobile:'০১৭১২৩৪৫৬৭৮',employerContactPhone:'01712-345678'};
  assert.deepEqual(validateConnectedIntake(snapshot,'PHONE',docs),[]);
  const fields=serializeAssistedIntakeSnapshot(snapshot);
  assert.deepEqual(fields[0].fields['F-0010'],['BD','BA','AX']);
  assert.equal(fields[0].fields['F-0068'],'+8801712345678');
  assert.equal(fields[1].fields['F-0139'],'+8801712345678');
});
test('keeps an invalid phone attached to the correct intake step',()=>{
  const issues=validateConnectedIntake({...valid,applicantMobile:'01712',employerContactPhone:'bad'},'EMAIL',docs);
  assert.ok(issues.some(i=>i.field==='applicantMobile'&&i.step===1&&i.code==='INVALID'));
  assert.ok(issues.some(i=>i.field==='employerContactPhone'&&i.step===2&&i.code==='INVALID'));
});
test('intake copy supports the three application languages',()=>{
  assert.equal(intakeText('en','Company','প্রতিষ্ঠান'),'Company');
  assert.equal(intakeText('bn-BD','Company','প্রতিষ্ঠান'),'প্রতিষ্ঠান');
  assert.equal(intakeText('sr-Cyrl-RS','Company','প্রতিষ্ঠান'),'Компанија');
});

test('matches the Bangla name rule while allowing the optional field to be blank',()=>{
  for (const nameInBangla of ['', '   ', 'মোহাম্মদ আহমেদ', 'Md. আহমেদ']) {
    assert.ok(!validateConnectedIntake({...valid,nameInBangla},'EMAIL',docs)
      .some(issue=>issue.field==='nameInBangla'),nameInBangla);
  }
  const issues=validateConnectedIntake({...valid,nameInBangla:'hghgfghf'},'EMAIL',docs);
  assert.deepEqual(issues.filter(issue=>issue.field==='nameInBangla'),
    [{field:'nameInBangla',step:1,code:'INVALID'}]);
});

test('company intake needs uploaded documents but no agency license or manual reference',()=>{
  const required=docs.filter(d=>d.fieldId!=='OW14-F02');
  assert.deepEqual(validateConnectedIntake(valid,'EMAIL',required,{isIndividual:false}),[]);
  const referenceOnly=required.map(d=>d.fieldId==='F-0260'?{...d,mimeType:'text/plain'}:d);
  assert.ok(validateConnectedIntake(valid,'EMAIL',referenceOnly).some(i=>i.field==='F-0260'));
});
