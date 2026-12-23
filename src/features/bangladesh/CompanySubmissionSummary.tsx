import React from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import {OwButton} from '../../design-system/components/OwButton';
import {OwCheckboxField} from '../../shared/forms/OwCheckboxField';
import {useLocalization} from '../../localization/LocalizationContext';
import {buildPerApplicantFeeBreakdown} from './intakePaymentRules';
import {PerApplicantFeeBreakdownCard} from './SimulationCitizenAccessCard';
import {reviewCompanySubmission} from './companySubmission';
import {formatStatusLabel, resolveLocalizedRecordLabel} from '../../utilities/formatters';

export function CompanySubmissionSummary({review, companyName, reference, payment, disabled,
  onEdit, onConsent}: {
  review: ReturnType<typeof reviewCompanySubmission>; companyName: string; reference: string;
  payment?: boolean; disabled: boolean; onEdit: (id: string) => void; onConsent: (id: string, value: boolean) => void;
}) {
  const {locale, formatBdt} = useLocalization();
  const sr: Record<string,string> = {
    Applicants:'Подносиоци', Completed:'Завршено', Pending:'На чекању',
    'Total payable':'Укупно за плаћање',
    'Complete and consent to every applicant before finalizing.':'Пре закључавања довршите податке и прибавите сагласност сваког подносиоца.',
    Documents:'Документи', 'Details complete':'Подаци су потпуни', 'Details pending':'Подаци недостају',
    'Duplicate passport number':'Дупли број пасоша', 'Details and fee breakdown':'Детаљи и преглед накнада',
    'Review or edit':'Прегледај или измени',
    'Applicant reviewed the details and fees and explicitly consented to processing.':'Подносилац је прегледао податке и накнаде и изричито пристао на обраду.',
    Receipt:'Потврда', Passport:'Пасош', Dates:'Датуми', Contact:'Контакт',
    Address:'Адреса', Employer:'Послодавац',
  };
  const tr = (en: string, bn: string) => resolveLocalizedRecordLabel(locale,{en,bn,sr:sr[en]});
  return <Stack spacing={2}>
    <Typography variant="subtitle1" sx={{fontWeight:700}}>{companyName} · {reference}</Typography>
    <Typography>{tr('Applicants','আবেদনকারী')}: {review.count} · {tr('Completed','সম্পন্ন')}: {review.completed} · {tr('Pending','অপেক্ষমাণ')}: {review.pending}</Typography>
    <Typography variant="h6" color="primary">{tr('Total payable','মোট প্রদেয়')}: {formatBdt(review.totalBdt)}</Typography>
    {!payment && !review.canFinalize && <Alert severity="info">{tr('Complete and consent to every applicant before finalizing.','চূড়ান্ত করার আগে প্রত্যেক আবেদনকারীর তথ্য ও সম্মতি সম্পন্ন করুন।')}</Alert>}
    {review.rows.map(({slot, name, index, amountBdt, documents, complete, consented, duplicate}) => {
      const s = slot.snapshot;
      const breakdown = buildPerApplicantFeeBreakdown({
        caseId: slot.draftCaseId, reference: slot.draftRecord?.reference ?? reference,
        applicantName: name, submissionMode: 'COMPANY_REPRESENTATIVE',
        submittingCompanyName: companyName, recruitingAgencyName: slot.recruitingAgencyName || null,
        employerDeclaredName: s.employerLegalName, amountBdt,
        feePolicyVersion: slot.draftRecord?.feeBreakdown?.feePolicyVersion,
      });
      return <Box key={slot.slotId} sx={{border: 1, borderColor: 'divider', borderRadius: 1, p: 2}}>
        <Typography variant="subtitle1" sx={{fontWeight:700}}>{index + 1}. {name} · {formatBdt(amountBdt)}</Typography>
        <Typography variant="body2">{tr('Documents','নথি')}: {documents} · {complete ? tr('Details complete','তথ্য সম্পূর্ণ') : tr('Details pending','তথ্য বাকি')}</Typography>
        {duplicate && <Alert severity="error">{tr('Duplicate passport number','একই পাসপোর্ট নম্বর')}</Alert>}
        {payment && <Typography variant="body2">{slot.draftRecord?.reference} · {formatStatusLabel(slot.draftRecord?.paidStatus ?? 'UNPAID', locale)}</Typography>}
        <Box component="details" sx={{my: 1}}>
          <Box component="summary" sx={{cursor: 'pointer'}}>{tr('Details and fee breakdown','বিস্তারিত ও ফির হিসাব')}</Box>
          <Typography variant="body2">{tr('Passport','পাসপোর্ট')}: {s.passportNumber} · {s.passportType} · {s.passportIssuingCountry}</Typography>
          <Typography variant="body2">{tr('Dates','তারিখ')}: {s.dateOfBirth} · {s.passportIssueDate} · {s.passportExpiryDate}</Typography>
          <Typography variant="body2">{tr('Contact','যোগাযোগ')}: {s.applicantMobile} {s.applicantEmail} · {s.contactRoute}</Typography>
          <Typography variant="body2">{tr('Address','ঠিকানা')}: {s.addressLine}, {s.district}, {s.division}, {s.postalCode}, {s.addressCountry}</Typography>
          <Typography variant="body2">{tr('Employer','নিয়োগকর্তা')}: {s.employerLegalName} · {s.employerRegistrationNumber} · {s.employerTaxIdentifier}</Typography>
          <Typography variant="body2">{s.employerRegisteredAddress} · {s.employerContactPerson} · {s.employerContactPhone} · {s.employerContactEmail}</Typography>
          <Typography variant="body2">{s.jobTitle} · {s.monthlySalary} {s.salaryCurrency} · {s.employmentBasis}</Typography>
          {slot.documents.map(d => <Typography key={d.linkId} variant="body2">{d.labelEn} · {d.fileName}</Typography>)}
          <PerApplicantFeeBreakdownCard breakdown={breakdown}/>
        </Box>
        {!payment && <>
          <OwButton intent="secondary" size="small" disabled={disabled} onClick={() => onEdit(slot.slotId)}>{tr('Review or edit','পর্যালোচনা বা সম্পাদনা')}</OwButton>
          <OwCheckboxField id={'company-consent-'+slot.slotId} checked={consented} disabled={disabled}
            label={tr('Applicant reviewed the details and fees and explicitly consented to processing.','আবেদনকারী তথ্য ও ফি পর্যালোচনা করে প্রক্রিয়াকরণে সম্মতি দিয়েছেন।')}
            onChange={value => onConsent(slot.slotId, value)}/>
        </>}
        {payment && slot.draftRecord?.paymentHistory.find(p => p.status === 'PAID')?.receiptReference &&
          <Typography variant="body2">{tr('Receipt','রসিদ')}: {slot.draftRecord.paymentHistory.find(p => p.status === 'PAID')?.receiptReference}</Typography>}
      </Box>;
    })}
  </Stack>;
}
