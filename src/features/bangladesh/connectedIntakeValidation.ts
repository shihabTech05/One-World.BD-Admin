import type { ApplicationIntakeSnapshot } from '../../api/contracts/types';
import type { OfficeIntakeDocument } from '../../api/office/office-client.mjs';
import { isValidIntakePhone } from './connectedIntakePhone';

export type IntakeIssue = {field:string;step:1|2|3;code:'REQUIRED'|'INVALID'};

export const REQUIRED_DOCUMENT_SLOTS = ['F-0260','F-0261','F-0262','F-0263','F-0264','OW14-F02'] as const;
export function validateConnectedIntake(
  s:ApplicationIntakeSnapshot, route:'EMAIL'|'PHONE'|'',
  documents:OfficeIntakeDocument[], hasVerifiedAgencyLicense=false,
  options:{isIndividual?:boolean;acceptedSimRefFields?:readonly string[]}={},
):IntakeIssue[] {
  const isIndividual=Boolean(options.isIndividual);
  const acceptedRefs=new Set(options.acceptedSimRefFields??[]);
  const issues:IntakeIssue[]=[];
  const required=(field:keyof ApplicationIntakeSnapshot,step:1|2|3)=>{
    if(!String(s[field]??'').trim()) issues.push({field,step,code:'REQUIRED'});
  };
  const invalid=(field:string,step:1|2|3)=>issues.push({field,step,code:'INVALID'});
  if(!s.givenNames.trim()&&!s.surname.trim()) issues.push({field:'givenNames',step:1,code:'REQUIRED'});
  // Match the existing F-0710 database rule for an optional Bangla name.
  if(s.nameInBangla.trim()&&!/[\u0980-\u09ff]/u.test(s.nameInBangla)) invalid('nameInBangla',1);
  for(const f of ['dateOfBirth','passportType','passportNumber','passportIssuingCountry','passportIssueDate',
    'passportExpiryDate','addressCountry','addressLine'] as const) required(f,1);
  if(s.passportType==='OTHER') required('otherPassportType',1);
  const nationalities=s.currentNationalities.split(';').map(x=>x.trim()).filter(Boolean);
  if(!nationalities.length) issues.push({field:'currentNationalities',step:1,code:'REQUIRED'});
  else if(nationalities.length>5||new Set(nationalities).size!==nationalities.length) invalid('currentNationalities',1);
  if(!route) issues.push({field:'contactRoute',step:1,code:'REQUIRED'});
  if(route==='EMAIL') required('applicantEmail',1);
  if(route==='PHONE') required('applicantMobile',1);
  if(s.addressCountry==='BD') { required('division',1);required('district',1); }
  const email=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const today=new Date().toISOString().slice(0,10);
  const validDate=(value:string)=>{
    if(!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date=new Date(value+'T00:00:00Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10)===value;
  };
  for(const f of ['dateOfBirth','passportIssueDate','passportExpiryDate'] as const) {
    const value=s[f];
    if(value && (!validDate(value)||(f==='passportIssueDate'?value>today:
      f==='dateOfBirth'?value>=today:value<=today))) invalid(f,1);
  }
  for(const f of ['applicantEmail','employerContactEmail'] as const)
    if(s[f].trim()&&(s[f].trim().length>254||!email.test(s[f].trim()))) invalid(f,f==='applicantEmail'?1:2);
  for(const f of ['applicantMobile','employerContactPhone'] as const)
    if(s[f].trim()&&!isValidIntakePhone(s[f])) invalid(f,f==='applicantMobile'?1:2);
  // Keep the UI aligned with owbd.intake_field_text() so the API never has
  // to reject a draft for a length/control-character rule the form did not show.
  const textLimits: Partial<Record<keyof ApplicationIntakeSnapshot,{max:number;step:1|2|3}>>={
    givenNames:{max:150,step:1},surname:{max:150,step:1},surnameAtBirth:{max:150,step:1},
    nameInBangla:{max:150,step:1},placeOfBirth:{max:150,step:1},otherPassportType:{max:100,step:1},
    passportNumber:{max:40,step:1},passportIssuingAuthority:{max:150,step:1},placeOfPassportIssue:{max:150,step:1},
    postalCode:{max:255,step:1},addressLine:{max:255,step:1},
    employerLegalName:{max:150,step:2},employerRegistrationNumber:{max:40,step:2},
    employerTaxIdentifier:{max:255,step:2},employerRegisteredAddress:{max:500,step:2},
    employerContactPerson:{max:255,step:2},jobTitle:{max:150,step:2},applicationComments:{max:2000,step:2},
  };
  const controlChars=/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
  for(const [field,rule] of Object.entries(textLimits) as [keyof ApplicationIntakeSnapshot,{max:number;step:1|2|3}][]) {
    const value=String(s[field]??'').trim();
    if(value && (Array.from(value).length>rule.max || controlChars.test(value))) invalid(field,rule.step);
  }
  if(s.passportIssueDate&&s.passportExpiryDate&&s.passportIssueDate>s.passportExpiryDate) invalid('passportExpiryDate',1);
  for(const f of ['employerLegalName','employerRegistrationNumber','employerRegisteredAddress','jobTitle'] as const) required(f,2);
  if(Boolean(s.monthlySalary.trim())!==Boolean(s.salaryCurrency.trim()))
    issues.push({field:s.monthlySalary.trim()?'salaryCurrency':'monthlySalary',step:2,code:'REQUIRED'});
  if(s.monthlySalary.trim()&&(!/^[0-9]+(\.[0-9]{1,2})?$/.test(s.monthlySalary.trim())||
     s.monthlySalary.replace('.','').length>14||Number(s.monthlySalary)<=0)) invalid('monthlySalary',2);
  if(!isIndividual && !s.representativeActing) issues.push({field:'representativeActing',step:2,code:'REQUIRED'});
  for(const field of REQUIRED_DOCUMENT_SLOTS) {
    if(isIndividual && (field==='OW14-F02' || (field==='F-0264' && !s.representativeActing))) continue;
    if(field==='OW14-F02'
      ? !hasVerifiedAgencyLicense
      : !acceptedRefs.has(field) && !documents.some(d=>d.fieldId===field&&d.status==='VERIFIED')) issues.push({field,step:3,code:'REQUIRED'});
  }
  return issues;
}
