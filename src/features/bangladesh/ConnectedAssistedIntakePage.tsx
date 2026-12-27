import React, { useEffect, useMemo, useRef, useState } from 'react';
import ApartmentRoundedIcon from '@mui/icons-material/ApartmentRounded';
import PersonOutlineRoundedIcon from '@mui/icons-material/PersonOutlineRounded';
import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Divider from '@mui/material/Divider';
import Stack from '@mui/material/Stack';
import Step from '@mui/material/Step';
import StepLabel from '@mui/material/StepLabel';
import Stepper from '@mui/material/Stepper';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { createConnectedOfficeWorkflow, runOffice } from '../../api/office/officeWorkflow';
import type {
  OfficeCompany,
  OfficeIntakeDocument,
  OfficeIntakeResult,
  OfficePaymentView,
  SimulatedAccessResponse,
  SimulatedIntakeSlot,
  SimulatedReferenceRecord,
  SimulatedReferenceResult,
} from '../../api/office/office-client.mjs';
import type { ApplicationIntakeSnapshot } from '../../api/contracts/types';
import { createScopedQueryKey, createScopedQueryPrefix } from '../../api/client/queryKeys';
import { OwButton } from '../../design-system/components/OwButton';
import { OwEmptyState } from '../../design-system/components/OwEmptyState';
import { OwPageHeader } from '../../design-system/components/OwPageHeader';
import { OwSurfaceCard } from '../../design-system/components/OwSurfaceCard';
import { OwCheckboxField } from '../../shared/forms/OwCheckboxField';
import { OwSelectField } from '../../shared/forms/OwSelectField';
import { OwTextField } from '../../shared/forms/OwTextField';
import { OwConfirmDialog } from '../../shared/overlays/OwConfirmDialog';
import { useLocalization } from '../../localization/LocalizationContext';
import { intakeText } from '../../localization/connectedIntake';
import { resolveLocalizedRecordLabel } from '../../utilities/formatters';
import { useAuth } from '../authentication/AuthContext';
import { canUseConnectedIntake } from './connectedIntakeAccess';
import { serializeAssistedIntakeSnapshot } from './assistedIntakeSerializer';
import { validateConnectedIntake } from './connectedIntakeValidation';
import { OW09_COLORS, OW09_RADIUS } from '../../design-system/tokens/ow09Tokens';
import { ApplyAsSelector } from './ApplyAsSelector';
import { getInitialIntakeSelection } from './intakeSubmissionMode';
import { AgencyLicensePanel,type LicenseChoice } from './AgencyLicensePanel';
import { canRunSimulatedPayment, extractValidReceipt } from './connectedQueueMappers';

type Field = Exclude<keyof ApplicationIntakeSnapshot, 'representativeActing' | 'contactRoute'>;
type Kind = 'text' | 'date' | 'country' | 'division' | 'district' | 'nationalities' | 'passport' | 'currency' | 'multiline';
type Row = [Field, string, string, string, Kind?];
const applicant: Row[] = [
  ['givenNames','F-0005','Given names','প্রদত্ত নাম'],
  ['surname','F-0003','Surname','পদবি'],
  ['surnameAtBirth','F-0004','Surname at birth','জন্মকালীন পদবি'],
  ['nameInBangla','F-0710','Name in Bangla','বাংলায় নাম'],
  ['dateOfBirth','F-0006','Date of birth','জন্মতারিখ','date'],
  ['placeOfBirth','F-0008','Place of birth','জন্মস্থান'],
  ['countryOfBirth','F-0009','Country of birth','জন্মের দেশ','country'],
  ['currentNationalities','F-0010','Current nationalities','বর্তমান নাগরিকত্ব','nationalities'],
  ['nationalityAtBirth','F-0011','Nationality at birth','জন্মকালীন নাগরিকত্ব','country'],
  ['passportType','F-0016','Passport type','পাসপোর্টের ধরন','passport'],
  ['otherPassportType','F-0017','Other passport type','অন্য ধরনের পাসপোর্ট'],
  ['passportNumber','F-0018','Passport number','পাসপোর্ট নম্বর'],
  ['passportIssuingCountry','F-0217','Passport issuing country','পাসপোর্ট প্রদানকারী দেশ','country'],
  ['passportIssuingAuthority','F-0019','Issuing authority','পাসপোর্ট প্রদানকারী কর্তৃপক্ষ'],
  ['placeOfPassportIssue','F-0107','Place of passport issue','পাসপোর্ট ইস্যুর স্থান'],
  ['passportIssueDate','F-0020','Passport issue date','পাসপোর্ট ইস্যুর তারিখ','date'],
  ['passportExpiryDate','F-0021','Passport expiry date','পাসপোর্টের মেয়াদ শেষের তারিখ','date'],
  ['applicantMobile','F-0068','Applicant mobile','আবেদনকারীর মোবাইল নম্বর'],
  ['applicantEmail','F-0069','Applicant email','আবেদনকারীর ইমেইল'],
  ['addressCountry','F-0336','Address country','ঠিকানার দেশ','country'],
  ['division','F-0330','Division','বিভাগ','division'],
  ['district','F-0331','District','জেলা','district'],
  ['postalCode','F-0334','Postal code','পোস্ট কোড'],
  ['addressLine','F-0335','Address line','ঠিকানা বিবরণ','multiline'],
];
const employer: Row[] = [
  ['employerLegalName','F-0091','Employer legal name','নিয়োগকারী প্রতিষ্ঠানের নিবন্ধিত নাম'],
  ['employerRegistrationNumber','F-0122','Employer registration number','নিয়োগকারীর নিবন্ধন নম্বর'],
  ['employerTaxIdentifier','F-0244','Employer tax identifier','নিয়োগকারীর কর শনাক্তকরণ নম্বর'],
  ['employerRegisteredAddress','F-0123','Employer registered address','নিয়োগকারীর নিবন্ধিত ঠিকানা','multiline'],
  ['employerContactPerson','F-0137','Employer contact person','নিয়োগকারীর যোগাযোগের ব্যক্তি'],
  ['employerContactPhone','F-0139','Employer contact phone','নিয়োগকর্তার যোগাযোগের ফোন'],
  ['employerContactEmail','F-0140','Employer contact email','নিয়োগকর্তার যোগাযোগের ইমেইল'],
  ['jobTitle','F-0110','Job title','পদের নাম'],
  ['monthlySalary','F-0111','Monthly salary','মাসিক বেতন'],
  ['salaryCurrency','F-0799','Salary currency','বেতনের মুদ্রা','currency'],
  ['applicationComments','F-0267','Application comments','আবেদনের মন্তব্য','multiline'],
];
const profileRows = [
  ['OW13-F02','Company legal name','প্রতিষ্ঠানের নিবন্ধিত নাম','text',true],
  ['OW13-F03','Registration country','নিবন্ধনের দেশ','country',true],
  ['OW13-F04','Registration number','প্রতিষ্ঠানের নিবন্ধন নম্বর','text',true],
  ['OW13-F21','Registration authority','নিবন্ধনকারী কর্তৃপক্ষ','text',true],
  ['OW13-F05','Tax identifier','কর শনাক্তকরণ নম্বর','text',false],
  ['OW13-F07','Registered address','নিবন্ধিত ঠিকানা','text',true],
  ['OW13-F08','Division','বিভাগ','division',true],
  ['OW13-F09','District','জেলা','district',true],
  ['OW13-F10','Postal code','পোস্ট কোড','text',false],
  ['OW13-F11','Company email','প্রতিষ্ঠানের ইমেইল','text',false],
  ['OW13-F12','Company phone','প্রতিষ্ঠানের ফোন','text',false],
  ['OW13-F13','Representative name','প্রতিনিধির নাম','text',true],
  ['OW13-F14','Designation','পদবি','text',false],
  ['OW13-F15','Representative email','প্রতিনিধির ইমেইল','text',false],
  ['OW13-F16','Representative mobile','প্রতিনিধির মোবাইল','text',false],
] as const;
const slots = [
  ['F-0260','Passport scan','পাসপোর্টের স্ক্যান কপি',true],
  ['F-0261','Visa scan','ভিসার স্ক্যান কপি',true],
  ['F-0262','Invitation letter','আমন্ত্রণপত্র',true],
  ['F-0263','Employment contract','কর্মসংস্থান চুক্তিপত্র',true],
  ['F-0264','Power of attorney','ক্ষমতাপত্র',true],
  ['OW14-F02','Agency license','এজেন্সির লাইসেন্স',true],
  ['OW14-F01','Offer letter','অফার লেটার',false],
  ['OW14-F03','Demand letter','চাহিদাপত্র',false],
] as const;
const empty: ApplicationIntakeSnapshot = {
  destinationCountry:'RS',serviceType:'RS_EMPLOYMENT',employmentBasis:'EMPLOYMENT_CONTRACT',
  givenNames:'',surname:'',surnameAtBirth:'',nameInBangla:'',dateOfBirth:'',placeOfBirth:'',
  countryOfBirth:'',currentNationalities:'',nationalityAtBirth:'',passportType:'',otherPassportType:'',
  passportNumber:'',passportIssuingCountry:'',passportIssuingAuthority:'',placeOfPassportIssue:'',
  passportIssueDate:'',passportExpiryDate:'',contactRoute:'PHONE',applicantMobile:'',applicantEmail:'',
  addressType:'CONTACT',addressCountry:'BD',division:'',district:'',postalCode:'',addressLine:'',
  employerLegalName:'',employerRegistrationNumber:'',employerTaxIdentifier:'',employerRegisteredAddress:'',
  employerContactPerson:'',employerContactPhone:'',employerContactEmail:'',jobTitle:'',monthlySalary:'',
  salaryCurrency:'',representativeActing:false,applicationComments:'',
};
export const connectedIntakeRows = [...applicant,...employer];
const rows = connectedIntakeRows;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function validView(v: OfficeIntakeResult | undefined, expected?: string): OfficeIntakeResult {
  if (!v || !uuid.test(v.caseId) || (expected && v.caseId !== expected) ||
      !uuid.test(v.applicationVersionId) || !Number.isSafeInteger(v.revision) ||
      !v.fields || !Array.isArray(v.documents)) throw Error('INVALID_RESPONSE');
  return v;
}
function snapshotFrom(v: OfficeIntakeResult): ApplicationIntakeSnapshot {
  const next = { ...empty };
  for (const [key,id] of rows) {
    const val = v.fields[id];
    (next as unknown as Record<string,unknown>)[key] =
      Array.isArray(val) ? val.join(';') : typeof val === 'string' ? val : '';
  }
  next.representativeActing = v.fields.R7X01 === true;
  next.contactRoute = v.contactRoute === 'EMAIL' ? 'EMAIL' : 'PHONE';
  return next;
}
function requireFile(file: File) {
  if (!['application/pdf','image/jpeg','image/png'].includes(file.type) ||
      file.size < 1 || file.size > 10485760) throw Error('VALIDATION_FAILED');
}

export const ConnectedAssistedIntakePage: React.FC = () => {
  const { caseId } = useParams();
  const { locale, t } = useLocalization();
  const lang = ({en:'EN','bn-BD':'BN','sr-Cyrl-RS':'EN'} as const)[locale];
  const tr = (en: string, bn: string) => intakeText(locale,en,bn);
  const { session } = useAuth();
  const allowed = canUseConnectedIntake(session);
  const navigate = useNavigate();
  const location = useLocation();
  const navigationCompany = (location.state as {selectedCompany?:OfficeCompany} | null)?.selectedCompany;
  const hasNavigationCompany = !!navigationCompany && uuid.test(navigationCompany.id) &&
    uuid.test(navigationCompany.profileId) && typeof navigationCompany.legalName==='string' &&
    typeof navigationCompany.registrationNumber==='string';
  const initialSelection = getInitialIntakeSelection(location.search, hasNavigationCompany);
  const workflow = useMemo(() => createConnectedOfficeWorkflow(), []);
  const queryClient = useQueryClient();
  const invalidateQueue = () => {
    void queryClient.invalidateQueries({queryKey:createScopedQueryPrefix(session,'bangladesh','connected-intake-queue')});
    void queryClient.invalidateQueries({queryKey:createScopedQueryPrefix(session,'bangladesh','connected-company-roster')});
  };
  const client = workflow.client;
  const isCandidateSim = workflow.target.simulationMode;
  const useOfficeIntake = true;
  const keys = useRef(new Map<string,string>());
  const fileKeys = useRef(new WeakMap<File,string>());
  const running = useRef(false);
  const key = (name: string, value: unknown) => {
    const identity = JSON.stringify([session?.sessionId,name,value]);
    let id = keys.current.get(identity);
    if (!id) { id = crypto.randomUUID(); keys.current.set(identity,id); }
    return id;
  };
  const fileKey = (file: File) => {
    let id = fileKeys.current.get(file);
    if (!id) { id = crypto.randomUUID(); fileKeys.current.set(file,id); }
    return id;
  };
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const [step,setStep] = useState(0);
  const [view,setView] = useState<OfficeIntakeResult | null>(null);
  const [snapshot,setSnapshot] = useState<ApplicationIntakeSnapshot>({...empty});
  const [contact,setContact] = useState<'EMAIL'|'PHONE'|''>('');
  const [dirty,setDirty] = useState(false);
  const [authority,setAuthority] = useState(false);
  const [consent,setConsent] = useState(false);
  const [attempted,setAttempted] = useState(false);
  const [walkInMode,setWalkInMode] = useState(initialSelection.mode==='INDIVIDUAL_WALK_IN');
  const [showSubmissionChoices,setShowSubmissionChoices] = useState(initialSelection.showChoices);
  const handledCompanyNavigation = useRef<string | null>(null);
  const [createNew,setCreateNew] = useState(false);
  const [selected,setSelected] = useState<OfficeCompany | null>(() => {
    const company=(location.state as {selectedCompany?:OfficeCompany} | null)?.selectedCompany;
    return initialSelection.mode==='COMPANY_REPRESENTATIVE' && company && uuid.test(company.id) && uuid.test(company.profileId) &&
      typeof company.legalName==='string' && typeof company.registrationNumber==='string' ? company : null;
  });
  const [searchInput,setSearchInput] = useState('');
  const [search,setSearch] = useState('');
  const [after,setAfter] = useState<string | undefined>();
  const [profileFields,setProfileFields] = useState<Record<string,string>>({});
  const [registryFiles,setRegistryFiles] = useState<Partial<Record<'REGISTRATION'|'REP_AUTH',File>>>({});
  const [profile,setProfile] = useState<{companyId:string;profileId:string} | null>(null);
  const [confirmAction,setConfirmAction] = useState<{kind:'cancel'|'remove'|'reload';doc?:OfficeIntakeDocument} | null>(null);
  const [payment,setPayment] = useState<OfficePaymentView | null>(null);
  const [paymentGroup,setPaymentGroup] = useState<'MOBILE'|'BANKING'|'CARD'|'BRANCH'>('MOBILE');
  const [paymentMethod,setPaymentMethod] = useState('');
  const [receipt,setReceipt] = useState<{receiptRef:string;total:string;currency:string} | null>(null);
  const [simRefs,setSimRefs] = useState<SimulatedReferenceRecord[]>([]);
  const [refDrafts,setRefDrafts] = useState<Record<string,{reference:string;result:SimulatedReferenceResult}>>({});
  const [simAccess,setSimAccess] = useState<SimulatedAccessResponse | null>(null);
  const [accessKeyNonce,setAccessKeyNonce] = useState(0);
  const loaded = useRef<string | null>(null);
  const previousLocation = useRef(location.key);
  const isIndividualCase = view?.officeIntakeKind === 'INDIVIDUAL' || view?.entryChannel === 'INDIVIDUAL' || view?.entryChannel === 'SELF' || (!view && walkInMode);

  useEffect(() => {
    if (previousLocation.current === location.key) return;
    previousLocation.current = location.key;
    handledCompanyNavigation.current = null;
    if (!caseId) {
      const selection = getInitialIntakeSelection(location.search, hasNavigationCompany);
      setWalkInMode(selection.mode==='INDIVIDUAL_WALK_IN');
      setShowSubmissionChoices(selection.showChoices);
      setSelected(selection.mode==='COMPANY_REPRESENTATIVE' && hasNavigationCompany ? navigationCompany! : null);
      setAuthority(false);
      setConsent(false);
    }
  }, [location.key, location.search, caseId, hasNavigationCompany, navigationCompany]);

  // Clear case-scoped transient state from memory on case switch, session change, or unmount.
  useEffect(() => {
    setSimAccess(null);
    setAccessKeyNonce(0);
    setSimRefs([]);
    setRefDrafts({});
    setPayment(null);
    setReceipt(null);
    setError('');
    setNotice('');
    setConsent(false);
    return () => {
      setSimAccess(null);
    };
  }, [caseId, session?.sessionId]);

  const context = useQuery({
    queryKey:createScopedQueryKey(session,'bangladesh','office-intake-context',lang),
    queryFn:async () => {
      const [c,p,s] = await Promise.all([runOffice('OFFICE_CONTEXT',()=>client.intakeContext()),
        runOffice('PASSPORT_OPTIONS',()=>client.intakeOptions('passport_type',lang)),
        runOffice('CURRENCY_OPTIONS',()=>client.intakeOptions('salary_currency',lang))]);
      return { context:c.data,passport:p.data.items,currency:s.data.items };
    }, enabled:!!session && allowed,
  });
  const companies = useQuery({
    queryKey:createScopedQueryKey(session,'bangladesh','office-companies',search,after),
    queryFn:()=>runOffice('OFFICE_COMPANIES',()=>client.companies({search,after})),
    enabled:!!session && allowed && !caseId && !createNew,
  });
  const draft = useQuery({
    queryKey:createScopedQueryKey(session,'bangladesh','office-intake',caseId,lang),
    queryFn:()=>runOffice('OFFICE_READ',()=>
      useOfficeIntake
        ? client.intakeCommand<OfficeIntakeResult>(caseId!,{operation:'A17',args:{locale:lang}})
        : client.readIntake(caseId!,lang)),
    enabled:!!session && allowed && !!caseId,
  });
  const simRefsQuery = useQuery({
    queryKey:createScopedQueryKey(session,'bangladesh','office-sim-refs',caseId),
    queryFn:()=>runOffice('SIM_REFS',()=>client.simulatedReferences(caseId!)),
    enabled:!!session && allowed && !!caseId && useOfficeIntake,
  });
  useEffect(() => {
    if (simRefsQuery.data?.data?.references) {
      setSimRefs(simRefsQuery.data.data.references);
    }
  }, [simRefsQuery.data]);
  const methods = useQuery({
    queryKey:createScopedQueryKey(session,'bangladesh','office-payment-methods',paymentGroup,lang),
    queryFn:()=>runOffice('PAYMENT_METHODS',()=>client.paymentMethods(paymentGroup,lang)),
    enabled:!!session && allowed && step===5,
  });
  const hydrate = (v: OfficeIntakeResult) => {
    setView(v); setSnapshot(snapshotFrom(v)); setContact(v.contactRoute ?? '');
    setDirty(false);
    setConsent(false);setAttempted(false);setPayment(null);setReceipt(null);setSimAccess(null);
    setStep(v.status==='DRAFT' ? 1 : 5);
  };
  const navState = location.state as { selectedCompany?: OfficeCompany | null; selectedCompanyId?: string | null } | null;
  useEffect(() => {
    if (!caseId) {
      if (loaded.current !== null) {
        loaded.current = null;
        setView(null);
        setSnapshot({ ...empty });
        setContact('');
        setDirty(false);
        setAuthority(false);
        setConsent(false);
        setAttempted(false);
        setStep(0);
        setPayment(null);
        setReceipt(null);
        setSimRefs([]);
        setRefDrafts({});
        setCreateNew(false);
        setProfile(null);
        setProfileFields({});
        setRegistryFiles({});
      }
      if (handledCompanyNavigation.current === location.key) return;
      if (new URLSearchParams(location.search).get('mode') === 'individual') {
        handledCompanyNavigation.current = location.key;
        return;
      }
      const nextCompany = navState?.selectedCompany;
      if (
        nextCompany &&
        uuid.test(nextCompany.id) &&
        uuid.test(nextCompany.profileId) &&
        typeof nextCompany.legalName === 'string' &&
        typeof nextCompany.registrationNumber === 'string'
      ) {
        setSelected(nextCompany);
        setWalkInMode(false);
        setShowSubmissionChoices(false);
        setCreateNew(false);
        handledCompanyNavigation.current = location.key;
      } else if (navState?.selectedCompanyId && uuid.test(navState.selectedCompanyId)) {
        const matched = (companies.data?.data ?? []).find((c) => c.id === navState.selectedCompanyId);
        if (matched) {
          setSelected(matched);
          setWalkInMode(false);
          setShowSubmissionChoices(false);
          setCreateNew(false);
          handledCompanyNavigation.current = location.key;
        }
      } else {
        handledCompanyNavigation.current = location.key;
      }
      return;
    }
    const v=draft.data?.data;
    if (v && loaded.current!==caseId) {
      try { hydrate(validView(v,caseId)); loaded.current=caseId; }
      catch { setError('INVALID_RESPONSE'); }
    }
    // Preserve local edits when a background query refreshes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[caseId,draft.data,navState?.selectedCompany,navState?.selectedCompanyId,companies.data,location.key,location.search]);

  async function run(work: () => Promise<void>) {
    if (running.current) return;
    running.current=true; setBusy(true); setError(''); setNotice('');
    try { await work(); }
    catch (e) {
      const code = e instanceof Error && /^[A-Z_]+$/.test(e.message) ? e.message : 'TEMPORARILY_UNAVAILABLE';
      setError(code);
    } finally { running.current=false; setBusy(false); }
  }
  const update = (field: Field,value:string) => {
    setSnapshot(prev => {
      const next={...prev,[field]:value};
      if (field==='addressCountry' && value!==prev.addressCountry) { next.division='';next.district=''; }
      if (field==='division' && value!==prev.division) next.district='';
      if (field==='passportType' && value!=='OTHER') next.otherPassportType='';
      return next;
    });
    setConsent(false);
    setDirty(true);
  };
  const refs=context.data?.context.references ?? [];
  const agencyDocument=view?.documents.find(d=>d.fieldId==='OW14-F02');
  const licenseReady=!!view?.officeAgencyLicense&&(!agencyDocument||agencyDocument.fileId===view.officeAgencyLicense.documentId);
  const acceptedSimRefFields=useMemo(()=>simRefs.filter(r=>r.result==='ACCEPTED').map(r=>r.fieldId),[simRefs]);
  const issues=validateConnectedIntake(snapshot,contact,view?.documents??[],licenseReady,{isIndividual:isIndividualCase,acceptedSimRefFields});
  const issueText=(field:string) => {
    const issue=attempted ? issues.find(i=>i.field===field) : undefined;
    return issue ? issue.code==='REQUIRED' ? tr('Required','আবশ্যক') : tr('Invalid value','অবৈধ মান') : undefined;
  };
  const requiredFields=new Set(['dateOfBirth','currentNationalities','passportType','passportNumber',
    'passportIssuingCountry','passportIssueDate','passportExpiryDate','addressCountry','addressLine',
    'employerLegalName','employerRegistrationNumber','employerRegisteredAddress','jobTitle',
    ...(snapshot.passportType==='OTHER'?['otherPassportType']:[]),
    ...(snapshot.addressCountry==='BD'?['division','district']:[]),
    ...(contact==='EMAIL'?['applicantEmail']:contact==='PHONE'?['applicantMobile']:[])]);
  const refOptions = (set:string,parent?:string) => refs
    .filter(r=>r.set===set && (parent===undefined || r.parentCode===parent))
    .map(r=>({value:r.code,label:resolveLocalizedRecordLabel(locale,{en:r.labelEn,bn:r.labelBn})}));
  const options = (kind:Kind) => {
    if (kind==='country') return refOptions('project_country');
    if (kind==='division') return refOptions('project_division');
    if (kind==='district') return refOptions('project_district',snapshot.division);
    if (kind==='passport') return (context.data?.passport??[]).filter(x=>x.enabled).map(x=>({value:x.code,label:x.label}));
    if (kind==='currency') return (context.data?.currency??[]).filter(x=>x.enabled).map(x=>({value:x.code,label:x.label}));
    return [];
  };
  const fieldControl = ([field,id,en,bn,kind='text']: Row) => {
    if (field==='otherPassportType' && snapshot.passportType!=='OTHER') return null;
    if ((kind==='division'||kind==='district') && snapshot.addressCountry!=='BD') return null;
    const label=tr(en,bn),value=snapshot[field],controlId='office-'+id;
    if (kind==='nationalities') {
      const opts=refOptions('project_country');
      const codes=value.split(';').map(x=>x.trim()).filter(Boolean);
      return <Autocomplete key={id} multiple options={opts} disabled={busy}
        value={codes.flatMap(code=>opts.filter(o=>o.value===code))} getOptionLabel={o=>o.label}
        isOptionEqualToValue={(a,b)=>a.value===b.value}
        onChange={(_,v)=>{ if(v.length<=5) update(field,v.map(x=>x.value).join(';')); }}
        renderInput={p=><TextField {...p} id={controlId} label={label} required
          error={!!issueText(field)} helperText={issueText(field)}/>} />;
    }
    if (['country','division','district','passport','currency'].includes(kind))
      return <OwSelectField key={id} id={controlId} label={label} value={value}
        options={options(kind)} disabled={busy || (kind==='district'&&!snapshot.division)}
        required={requiredFields.has(field)} errorText={issueText(field)} onChange={v=>update(field,v)} />;
    return <OwTextField key={id} id={controlId} label={label} value={value}
      type={kind==='date'?'date':'text'} multiline={kind==='multiline'} minRows={kind==='multiline'?3:undefined}
      disabled={busy} required={requiredFields.has(field)} errorText={issueText(field)} onChange={e=>update(field,e.target.value)}
      slotProps={kind==='date'?{inputLabel:{shrink:true}}:undefined}/>;
  };
  const profileUpdate = (id:string,value:string) => {
    setProfileFields(prev=>{
      const next={...prev,[id]:value};
      if(id==='OW13-F03' && value!=='BD') { next['OW13-F08']='';next['OW13-F09']=''; }
      if(id==='OW13-F08') next['OW13-F09']='';
      return next;
    });
    setConsent(false);
  };
  const profileControl = ([id,en,bn,kind,required]: typeof profileRows[number]) => {
    if ((kind==='division'||kind==='district') && profileFields['OW13-F03']!=='BD') return null;
    const value=profileFields[id]??'', label=tr(en,bn);
    const opts=kind==='country'?refOptions('project_country'):kind==='division'?refOptions('project_division'):
      kind==='district'?refOptions('project_district',profileFields['OW13-F08']??''):[];
    return kind!=='text'
      ? <OwSelectField key={id} id={id} label={label} value={value} options={opts} required={required}
          disabled={busy||!!profile||(kind==='district'&&!profileFields['OW13-F08'])} onChange={v=>profileUpdate(id,v)}/>
      : <OwTextField key={id} id={id} label={label} value={value} required={required}
          disabled={busy||!!profile} onChange={e=>profileUpdate(id,e.target.value)}/>;
  };
  async function startCase() {
    const ctx=context.data?.context;
    if (!ctx || !authority) throw Error('VALIDATION_FAILED');
    if (walkInMode) {
      if (!useOfficeIntake) throw Error('VALIDATION_FAILED');
      const result=validView((await client.createIndividualIntake({
        authorityAccepted:true,
        requestKey:key('create-individual-intake',ctx.consent.version),
      })).data);
      invalidateQueue();
      keys.current.clear();
      navigate('/bangladesh/assisted-intake/'+result.caseId,{replace:true});
      return;
    }
    let company=selected;
    if(createNew) {
      if(!consent || !registryFiles.REGISTRATION || !registryFiles.REP_AUTH ||
        profileRows.some(([id,,,kind,required])=>required &&
          (kind!=='division'&&kind!=='district' || profileFields['OW13-F03']==='BD') && !profileFields[id]?.trim()))
        throw Error('VALIDATION_FAILED');
      requireFile(registryFiles.REGISTRATION);requireFile(registryFiles.REP_AUTH);
      let saved=profile;
      if(!saved) {
        const fields:Record<string,string|null>={};
        for(const [id] of profileRows) fields[id]=profileFields[id]?.trim()||null;
        saved=(await client.saveProfile({fields,consentVersion:ctx.consent.version,accepted:true,
          requestKey:key('profile',[fields,ctx.consent.version])})).data;
        if(!uuid.test(saved.companyId)||!uuid.test(saved.profileId)) throw Error('INVALID_RESPONSE');
        setProfile(saved);
      }
      const reg=(await client.uploadRegistry(saved.companyId,saved.profileId,'REGISTRATION',
        key('registry-registration',[saved.profileId,fileKey(registryFiles.REGISTRATION)]),registryFiles.REGISTRATION)).data;
      const rep=(await client.uploadRegistry(saved.companyId,saved.profileId,'REP_AUTH',
        key('registry-representative',[saved.profileId,fileKey(registryFiles.REP_AUTH)]),registryFiles.REP_AUTH)).data;
      if(!uuid.test(reg.fileId)||!uuid.test(rep.fileId)) throw Error('INVALID_RESPONSE');
      await client.confirmProfile(saved.companyId,{profileId:saved.profileId,registrationId:reg.fileId,
        representativeId:rep.fileId,consentVersion:ctx.consent.version,
        requestKey:key('confirm',[saved.profileId,reg.fileId,rep.fileId,ctx.consent.version])});
      company={id:saved.companyId,profileId:saved.profileId,legalName:profileFields['OW13-F02']??'',
        registrationNumber:profileFields['OW13-F04']??'',caseCount:0};
    }
    if(!company) throw Error('VALIDATION_FAILED');
    const result=validView((await client.createIntake(company.id,{profileId:company.profileId,authorityAccepted:true,
      requestKey:key('create-intake',[company.id,company.profileId])})).data);
    invalidateQueue();
    keys.current.clear();
    setSelected(company);
    navigate('/bangladesh/assisted-intake/'+result.caseId,{replace:true,state:{selectedCompany:company}});
  }
  async function saveAll(): Promise<OfficeIntakeResult> {
    if (!view || view.status!=='DRAFT') throw Error('INVALID_STATE');
    if (!dirty) return view;
    let current=view;
    const forms=serializeAssistedIntakeSnapshot(snapshot);
    for(const f of forms) {
      const fields:Record<string,unknown>={...f.fields,...(f.formId==='FM04'?{R7X01:snapshot.representativeActing}:{})};
      const body={formId:f.formId,fields,expectedVersion:current.revision,
        requestKey:key('save-'+f.formId,[current.caseId,current.revision,fields,contact]),
        ...(f.formId==='FM03'&&contact?{contactRoute:contact}:{})};
      const next=validView((await (
        useOfficeIntake
          ? client.intakeCommand<OfficeIntakeResult>(current.caseId,{operation:'A02',args:body})
          : client.saveIntakeForm(current.caseId,body)
      )).data,current.caseId);
      if(next.revision<=current.revision) throw Error('INVALID_RESPONSE');
      current=next;setView(current);
    }
    setDirty(false);
    invalidateQueue();
    return current;
  }
  async function attach(field:string,file:File) {
    requireFile(file);
    const current=await saveAll(), identity=[current.applicationVersionId,current.revision,field,fileKey(file)];
    await client.uploadIntake(current.applicationVersionId,current.revision,field,file,
      key('stage',identity),key('attach',identity));
    const refreshed=validView((await client.readIntake(current.caseId,lang)).data,current.caseId);
    setConsent(false);
    setView(refreshed);setNotice(tr('Document attached.','নথি সংযুক্ত হয়েছে।'));
  }
  async function recordSimRef(fieldId:SimulatedIntakeSlot,previousFileId?:string) {
    const draftRef=refDrafts[fieldId];
    if(!draftRef||!draftRef.reference.trim()) throw Error('VALIDATION_FAILED');
    const current=await saveAll();
    const res=await client.recordSimulatedReference(current.caseId,{
      expectedVersion:current.revision,
      fieldId,
      reference:draftRef.reference.trim(),
      result:draftRef.result,
      requestKey:key('sim-ref',[current.caseId,current.revision,fieldId,draftRef.reference.trim(),draftRef.result,previousFileId??null]),
      ...(previousFileId?{previousFileId}:{}),
    });
    const refreshedRefs=await client.simulatedReferences(current.caseId);
    setSimRefs(refreshedRefs.data.references);
    const refreshed=validView((await client.intakeCommand<OfficeIntakeResult>(current.caseId,{operation:'A17',args:{locale:lang}})).data,current.caseId);
    setConsent(false);
    setView(refreshed);
    void queryClient.invalidateQueries({queryKey:createScopedQueryKey(session,'bangladesh','office-sim-refs',current.caseId)});
    invalidateQueue();
    setRefDrafts(prev=>({...prev,[fieldId]:{reference:'',result:'ACCEPTED'}}));
    setNotice(res.data.result==='ACCEPTED'
      ? tr('Simulated reference recorded (accepted).','অনুকরণভিত্তিক রেফারেন্স গৃহীত হয়েছে।')
      : tr('Manual reference recorded as rejected.','ম্যানুয়াল রেফারেন্স প্রত্যাখ্যাত হিসেবে সংরক্ষিত হয়েছে।'));
  }
  async function linkLicense(choice:LicenseChoice) {
    const current=await saveAll();
    await client.linkAgencyLicense(current.caseId,{...choice,expectedVersion:current.revision,
      requestKey:key('agency-license',[current.caseId,current.revision,choice])});
    const refreshed=validView((await client.readIntake(current.caseId,lang)).data,current.caseId);
    if(!refreshed.officeAgencyLicense||refreshed.revision<=current.revision)throw Error('INVALID_RESPONSE');
    setConsent(false);
    invalidateQueue();
    setView(refreshed);setNotice(tr('Agency license linked.','এজেন্সির লাইসেন্স যুক্ত হয়েছে।'));
  }
  async function finalize() {
    const ctx=context.data?.context;
    setAttempted(true);
    if(issues.length) {setStep(issues[0].step);throw Error('VALIDATION_FAILED');}
    if(!ctx||!consent||!view||!contact||(!isIndividualCase&&!snapshot.representativeActing)) throw Error('VALIDATION_FAILED');
    const current=await saveAll();
    const requiredSlotsReady=useOfficeIntake
      ? slots.filter(x=>x[3]&&!(isIndividualCase&&(x[0]==='OW14-F02'||(x[0]==='F-0264'&&!snapshot.representativeActing))))
          .every(([id])=>id==='OW14-F02'
            ? Boolean(current.officeAgencyLicense)
            : simRefs.some(r=>r.fieldId===id&&r.result==='ACCEPTED') || current.documents.some(d=>d.fieldId===id&&d.status==='VERIFIED'))
      : (isIndividualCase||Boolean(current.officeAgencyLicense)) &&
          slots.filter(x=>x[3]&&x[0]!=='OW14-F02'&&!(isIndividualCase&&x[0]==='F-0264'&&!snapshot.representativeActing))
            .every(([id])=>current.documents.some(d=>d.fieldId===id&&d.status==='VERIFIED'));
    if(!requiredSlotsReady) throw Error('VALIDATION_FAILED');
    const finalizeArgs={
      expectedVersion:current.revision,consentVersion:ctx.consent.version,consentAccepted:true as const,
      requestKey:key('finalize',[current.caseId,current.revision,ctx.consent.version]),
    };
    const result=validView((await (
      useOfficeIntake
        ? client.intakeCommand<OfficeIntakeResult>(current.caseId,{operation:'A08',args:finalizeArgs})
        : client.finalizeIntake(current.caseId,finalizeArgs)
    )).data,current.caseId);
    invalidateQueue();
    setView(result);setStep(5);setNotice(tr('Application submitted.','আবেদন জমা হয়েছে।'));
  }
  async function confirmedAction(reason:string) {
    if(!confirmAction||!view) return;
    const action=confirmAction;
    await run(async()=>{
      if(action.kind==='reload') {
        hydrate(validView((await (
          useOfficeIntake
            ? client.intakeCommand<OfficeIntakeResult>(view.caseId,{operation:'A17',args:{locale:lang}})
            : client.readIntake(view.caseId,lang)
        )).data,view.caseId));
      } else if(action.kind==='cancel') {
        const cancelArgs={expectedVersion:view.revision,reason:reason||undefined,
          requestKey:key('cancel',[view.caseId,view.revision,reason])};
        if(useOfficeIntake) await client.intakeCommand(view.caseId,{operation:'A03',args:cancelArgs});
        else await client.cancelIntake(view.caseId,cancelArgs);
        invalidateQueue();
        navigate('/bangladesh');
      } else if(action.doc) {
        if(dirty) throw Error('SAVE_DRAFT_FIRST');
        await client.removeIntakeFile(action.doc.linkId,view.revision,key('remove',[action.doc.linkId,view.revision]));
        setConsent(false);
        setView(validView((await client.readIntake(view.caseId,lang)).data,view.caseId));
      }
      setConfirmAction(null);
    });
  }
  async function openDocument(doc:OfficeIntakeDocument) {
    const blob=await client.downloadIntake(doc,crypto.randomUUID());
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a');a.href=url;a.download=doc.filename;a.click();
    window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  async function startPayment() {
    if(!view) throw Error('INVALID_STATE');
    const orderArgs={expectedVersion:view.revision,requestKey:key('order',[view.caseId,view.revision])};
    const p=(await (
      useOfficeIntake
        ? client.intakeCommand<OfficePaymentView>(view.caseId,{operation:'A09',args:orderArgs})
        : client.createPayment(view.caseId,orderArgs)
    )).data;
    if(!uuid.test(p.orderId)||!Number.isSafeInteger(p.revision)) throw Error('INVALID_RESPONSE');
    invalidateQueue();
    setPayment(p);
  }
  async function simulate() {
    if(!payment||!view||!canRunSimulatedPayment(payment,paymentMethod)) throw Error('VALIDATION_FAILED');
    const channel:'BRANCH'|'ONLINE'=paymentGroup==='BRANCH'?'BRANCH':'ONLINE';
    const simArgs={expectedVersion:payment.revision,
      requestKey:key('simulate',[payment.orderId,payment.revision,paymentGroup,paymentMethod]),
      channel,...(paymentGroup==='BRANCH'?{}:{group:paymentGroup}),method:paymentMethod};
    const p=(await (
      useOfficeIntake
        ? client.intakeCommand<OfficePaymentView>(view.caseId,{operation:'A10',resourceId:payment.orderId,args:simArgs})
        : client.simulatePayment(payment.orderId,simArgs)
    )).data;
    invalidateQueue();
    setPayment(p);
    if(p.orderStatus==='PAID'&&p.receiptId&&view) {
      try {
        const res = (await (
          useOfficeIntake
            ? client.intakeCommand<{receiptRef:string;total:string;currency:string}>(view.caseId,{operation:'A14',args:{locale:lang}})
            : client.readReceipt(view.caseId,lang)
        )).data;
        const valid = extractValidReceipt(res);
        if (valid) setReceipt(valid);
      }
      catch { /* Keep paid state visible; user can fetch receipt explicitly via View receipt. */ }
    }
  }
  async function refreshPayment() {
    if(!payment||!view) throw Error('INVALID_STATE');
    const p=(await (
      useOfficeIntake
        ? client.intakeCommand<OfficePaymentView>(view.caseId,{operation:'A12',resourceId:payment.orderId,args:{}})
        : client.paymentStatus(payment.orderId)
    )).data;
    invalidateQueue();
    setPayment(p);
    if(p.receiptId) {
      try {
        const res = (await (
          useOfficeIntake
            ? client.intakeCommand<{receiptRef:string;total:string;currency:string}>(view.caseId,{operation:'A14',args:{locale:lang}})
            : client.readReceipt(view.caseId,lang)
        )).data;
        const valid = extractValidReceipt(res);
        if (valid) setReceipt(valid);
      } catch { /* Keep refreshed payment status visible; user can retry receipt lookup explicitly. */ }
    }
  }
  // Refresh a pending simulated order until the server settles it.
  useEffect(() => {
    if (!payment || payment.orderStatus!=='PENDING' || !view?.caseId) return;
    const orderId=payment.orderId, currentCase=view.caseId;
    let stopped=false;
    const poll=async()=>{
      try {
        const next=(await client.intakeCommand<OfficePaymentView>(currentCase,{
          operation:'A12',resourceId:orderId,args:{},
        })).data;
        if(stopped || next.orderId!==orderId) return;
        if(next.orderStatus!=='PENDING') {
          void queryClient.invalidateQueries({queryKey:createScopedQueryPrefix(session,'bangladesh','connected-intake-queue')});
          void queryClient.invalidateQueries({queryKey:createScopedQueryPrefix(session,'bangladesh','connected-company-roster')});
          if(next.receiptId) {
            try {
              const receiptRes=await client.intakeCommand<{receiptRef:string;total:string;currency:string}>(currentCase,{
                operation:'A14',args:{locale:lang},
              });
              const valid = extractValidReceipt(receiptRes.data);
              if(!stopped && valid) setReceipt(valid);
            } catch { /* The explicit receipt action remains available. */ }
          }
        }
        if(!stopped) setPayment(next);
      } catch { /* The explicit refresh action remains available. */ }
    };
    const timer=window.setInterval(()=>void poll(),3000);
    return ()=>{stopped=true;window.clearInterval(timer);};
  },[payment?.orderId,payment?.orderStatus,view?.caseId,client,queryClient,session,lang]);

  async function requestSimulatedAccess(replace=false) {
    if(!view||!isCandidateSim) throw Error('INVALID_STATE');
    const nextNonce=replace?accessKeyNonce+1:accessKeyNonce;
    if(replace) setAccessKeyNonce(nextNonce);
    const res=await client.issueSimulatedAccess(view.caseId,{
      requestKey:key('sim-access',[view.caseId,nextNonce]),
    });
    setSimAccess(res.data);
    setNotice(replace
      ? tr('Replacement simulation access code issued.','প্রতিস্থাপিত অনুকরণ কোড ইস্যু হয়েছে।')
      : tr('Simulation access code retrieved for staff handoff.','স্টাফ হস্তান্তরের জন্য অনুকরণ কোড পাওয়া গেছে।'));
  }

  if(!allowed) return <OwEmptyState variant="error" title={t('bdAssistedRestrictedTitle')}
    description={t('bdAssistedRestrictedDesc')} actionLabel={t('back')} onAction={()=>navigate('/bangladesh')}/>;
  const labels=[t('applyAsStepShort'),t('applicantStepShort'),t('employerStepShort'),
    t('docsStepShort'),t('reviewFeeStepShort'),t('paymentStepShort')];
  const grid={display:'grid',gridTemplateColumns:{xs:'1fr',md:'repeat(2,minmax(0,1fr))'},gap:4};
  const loading=!!caseId && !view && draft.isLoading;
  const consentInfo=context.data?.context.consent;
  const isVersionConflict=['VERSION_CONFLICT','CONFLICT','STALE_VERSION'].includes(error);
  return <Box>
    <OwPageHeader title={t('navBdAssistedIntake')+(view?' — '+view.reference:'')}
      subtitle={t('bdPageSubtitle')} backLabel={t('back')} onBack={()=>navigate('/bangladesh')}
      breadcrumbs={[{label:t('workspaceBangladesh'),to:'/bangladesh'},{label:t('navBdAssistedIntake')}]}
      actions={view?.status==='DRAFT'?<Box sx={{display:'flex',gap:2,flexWrap:'wrap'}}>
        <OwButton intent="secondary" disabled={busy} onClick={()=>run(async()=>{await saveAll();setNotice(tr('Draft saved.','খসড়া সংরক্ষিত হয়েছে।'));})}>{tr('Save draft','খসড়া সংরক্ষণ')}</OwButton>
        <OwButton intent="text" disabled={busy} onClick={()=>setConfirmAction({kind:'reload'})}>{tr('Reload saved draft','সংরক্ষিত খসড়া খুলুন')}</OwButton>
        <OwButton intent="text" disabled={busy} onClick={()=>setConfirmAction({kind:'cancel'})}>{t('bdAssistedCancelDraft')}</OwButton>
      </Box>:undefined}/>
    {(error||draft.error||context.error||companies.error||methods.error) && <Alert severity={isVersionConflict?'warning':'error'} sx={{mb:4}}
      action={<Box sx={{display:'flex',gap:1,flexWrap:'wrap'}}>
        {isVersionConflict&&view?.status==='DRAFT'&&<OwButton intent="secondary" size="small" onClick={()=>setConfirmAction({kind:'reload'})}>{tr('Reload saved draft','সংরক্ষিত খসড়া খুলুন')}</OwButton>}
        <OwButton intent="text" onClick={()=>{setError('');void context.refetch();if(caseId)void draft.refetch();else void companies.refetch();}}>{t('retry')}</OwButton>
      </Box>}>
      {isVersionConflict
        ? t('connectedVersionConflictNotice')
        : tr('Request could not be completed. Check the saved version and retry.','অনুরোধ সম্পন্ন হয়নি। সংরক্ষিত সংস্করণ যাচাই করে আবার চেষ্টা করুন।')}{' '}{error}</Alert>}
    {notice && <Alert severity="success" sx={{mb:4}}>{notice}</Alert>}
    {(loading||context.isLoading) && <Alert severity="info">{t('loadingOptions')}</Alert>}
    {(!caseId||view) && <>
      <OwSurfaceCard>
        <Box sx={{ display: { xs: 'flex', sm: 'none' }, flexDirection: 'column', gap: 1.25 }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 2 }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 700, color: OW09_COLORS.mainText }}>
              {labels[step] ?? ''}
            </Typography>
            <Typography variant="caption" className="tabular-nums" sx={{ color: OW09_COLORS.secondaryText, fontWeight: 600, flexShrink: 0 }}>
              {step + 1} / {labels.length}
            </Typography>
          </Box>
          <Box
            role="progressbar"
            aria-valuemin={1}
            aria-valuemax={labels.length}
            aria-valuenow={step + 1}
            sx={{
              width: '100%',
              height: 6,
              borderRadius: 999,
              backgroundColor: OW09_COLORS.borderSubtle,
              overflow: 'hidden',
            }}
          >
            <Box
              sx={{
                width: `${((step + 1) / Math.max(1, labels.length)) * 100}%`,
                height: '100%',
                borderRadius: 999,
                backgroundColor: OW09_COLORS.primary,
                transition: 'width 200ms ease',
              }}
            />
          </Box>
        </Box>
        <Box sx={{ display: { xs: 'none', sm: 'block' }, overflowX: 'auto' }}>
          <Stepper activeStep={step} alternativeLabel sx={{ minWidth: { sm: 540, md: '100%' } }}>
            {labels.map(label=><Step key={label}><StepLabel>{label}</StepLabel></Step>)}
          </Stepper>
        </Box>
      </OwSurfaceCard>
      <Box sx={{mt:4,display:'flex',flexDirection:'column',gap:4}}>
      {step===0 && <OwSurfaceCard title={t('applyAsHeading')} subtitle={showSubmissionChoices?t('applyAsSubtitle'):undefined}>
        <Stack spacing={3}>
          {showSubmissionChoices ? <ApplyAsSelector
            value={walkInMode?'INDIVIDUAL_WALK_IN':'COMPANY_REPRESENTATIVE'}
            disabled={busy||!!profile}
            onChange={mode=>{
              handledCompanyNavigation.current=location.key;
              if(mode==='INDIVIDUAL_WALK_IN'){setWalkInMode(true);setCreateNew(false);setSelected(null);setAuthority(false);}
              else{setWalkInMode(false);setAuthority(false);setConsent(false);}
              setShowSubmissionChoices(false);
            }}
          /> : <Box data-testid="connected-apply-as-summary" sx={{
            p:3, borderRadius:`${OW09_RADIUS.card}px`, border:`1.5px solid ${OW09_COLORS.primary}`,
            backgroundColor:OW09_COLORS.studioGuideBg, display:'flex', flexWrap:'wrap',
            alignItems:'center', justifyContent:'space-between', gap:2
          }}>
            <Box sx={{display:'flex',alignItems:'center',gap:2,minWidth:0,flex:1}}>
              <Box sx={{width:48,height:48,borderRadius:3,backgroundColor:OW09_COLORS.primary,
                color:'#fff',display:'grid',placeItems:'center',flexShrink:0}}>
                {walkInMode?<PersonOutlineRoundedIcon/>:<ApartmentRoundedIcon/>}
              </Box>
              <Box sx={{minWidth:0}}>
                <Typography variant="caption" sx={{display:'block',fontWeight:700,color:OW09_COLORS.primary,textTransform:'uppercase'}}>
                  {t('intakeSelectedPathLabel')}
                </Typography>
                <Typography variant="subtitle1" sx={{fontWeight:700}}>
                  {t(walkInMode?'applyAsIndividualTitle':'applyAsCompanyTitle')}
                </Typography>
                <Typography variant="body2" sx={{color:OW09_COLORS.secondaryText}}>
                  {t(walkInMode?'applyAsIndividualDesc':'applyAsCompanyDesc')}
                </Typography>
              </Box>
            </Box>
            <OwButton intent="secondary" size="small" disabled={busy||!!profile}
              onClick={()=>setShowSubmissionChoices(true)}>{t('intakeEditPathAction')}</OwButton>
          </Box>}
          {!showSubmissionChoices && <>
          {walkInMode && <Alert severity="info">
            {tr('Self applications do not require a submitting company or agency license.',
              'ব্যক্তিগত আবেদনে প্রতিষ্ঠান বা এজেন্সির লাইসেন্স প্রয়োজন নেই।')}
          </Alert>}
          {!walkInMode && <Box sx={{p:{xs:3,sm:3.5},borderRadius:`${OW09_RADIUS.control}px`,backgroundColor:OW09_COLORS.surfaceSubtle,display:'flex',flexDirection:'column',gap:2.5}}>
            <Box sx={{display:'flex',flexWrap:'wrap',gap:1.5}}>
              <OwButton size="small" intent={!createNew?'primary':'secondary'} disabled={busy} onClick={()=>{setCreateNew(false);setAuthority(false);setConsent(false);}}>{tr('Existing company','বিদ্যমান প্রতিষ্ঠান')}</OwButton>
              <OwButton size="small" intent={createNew?'primary':'secondary'} disabled={busy||!!profile} onClick={()=>{setCreateNew(true);setSelected(null);setAuthority(false);}}>{tr('Register company','প্রতিষ্ঠান নিবন্ধন')}</OwButton>
            </Box>
            {!createNew && <>
              <Box sx={{display:'flex',flexWrap:'wrap',gap:2,alignItems:'flex-end'}}>
                <Box sx={{flex:1,minWidth:220}}>
                  <OwTextField id="company-search" label={tr('Search company','প্রতিষ্ঠান খুঁজুন')} value={searchInput} onChange={e=>setSearchInput(e.target.value)}/>
                </Box>
                <OwButton intent="secondary" onClick={()=>{setSearch(searchInput.trim().slice(0,128));setAfter(undefined);setSelected(null);}}>{tr('Search','অনুসন্ধান')}</OwButton>
              </Box>
              <OwSelectField id="company" label={t('labelSubmittingCompany')} value={selected?.id??''}
                options={[...(selected&&!(companies.data?.data??[]).some(c=>c.id===selected.id)?[selected]:[]),...(companies.data?.data??[])]
                  .map(c=>({value:c.id,label:c.legalName+' · '+c.registrationNumber}))}
                onChange={id=>{setSelected(companies.data?.data.find(c=>c.id===id)??(selected?.id===id?selected:null));setAuthority(false);}} disabled={busy||companies.isLoading}/>
              {(companies.data?.data.length??0)>=20 && <OwButton intent="text" onClick={()=>{setAfter(companies.data?.data.at(-1)?.id);}}>{tr('Next page','পরের পৃষ্ঠা')}</OwButton>}
            </>}
            {createNew && <>
              <Box sx={grid}>{profileRows.map(profileControl)}</Box>
              {(['REGISTRATION','REP_AUTH'] as const).map(slot=><Box key={slot}>
                <Typography variant="body2" sx={{fontWeight:600,mb:0.5}}>{slot==='REGISTRATION'?tr('Registration document','নিবন্ধন নথি'):tr('Representative authorization','প্রতিনিধির অনুমোদন')}</Typography>
                <input aria-label={slot} type="file" accept="application/pdf,image/jpeg,image/png" disabled={busy}
                  onChange={e=>{const f=e.target.files?.[0];if(f)setRegistryFiles(p=>({...p,[slot]:f}));}}/>
              </Box>)}
              {consentInfo && <Box>
                <Typography variant="subtitle2" sx={{fontWeight:700}}>{resolveLocalizedRecordLabel(locale,{en:consentInfo.titleEn,bn:consentInfo.titleBn})}</Typography>
                <Typography variant="body2" sx={{mb:1}}>{resolveLocalizedRecordLabel(locale,{en:consentInfo.bodyEn,bn:consentInfo.bodyBn})}</Typography>
                <OwCheckboxField id="profile-consent" label={tr('Accept the published company consent','প্রকাশিত প্রতিষ্ঠানের সম্মতিতে সম্মতি দিন')}
                  checked={consent} onChange={setConsent} disabled={busy}/>
              </Box>}
            </>}
            <Typography variant="body2" sx={{color:OW09_COLORS.secondaryText}}>{t('companySameFieldsNote')}</Typography>
          </Box>}
          <Divider sx={{borderColor:OW09_COLORS.borderSubtle}}/>
          <Box sx={{display:'flex',flexWrap:'wrap',justifyContent:'space-between',alignItems:'center',gap:2}}>
            <OwCheckboxField id="authority" label={walkInMode
              ? tr('Applicant confirmed direct self-application authority','আবেদনকারী সরাসরি ব্যক্তিগত আবেদনের সম্মতি দিয়েছেন')
              : tr('Representation is authorized for this individual application','এই ব্যক্তির আবেদনের প্রতিনিধিত্বের অনুমতি আছে')}
              checked={authority} onChange={setAuthority} disabled={busy}/>
            <OwButton data-testid="connected-create-intake-btn" loading={busy}
              disabled={!authority || !context.data || (!walkInMode && !createNew && !selected)}
              onClick={()=>run(startCase)}>
              {tr('Create individual draft','ব্যক্তিগত খসড়া তৈরি করুন')}</OwButton>
          </Box>
          </>}
        </Stack>
      </OwSurfaceCard>}
      {step===1 && <OwSurfaceCard title={labels[1]}>
        <Box sx={grid}>{applicant.map(fieldControl)}
          <OwSelectField id="contact-route" label={tr('Preferred contact route','পছন্দের যোগাযোগ মাধ্যম')} value={contact}
            options={[{value:'EMAIL',label:tr('Email','ইমেইল')},{value:'PHONE',label:tr('Phone','ফোন')}]}
            onChange={v=>{setContact(v as 'EMAIL'|'PHONE');setConsent(false);setDirty(true);}} disabled={busy} required errorText={issueText('contactRoute')}/>
        </Box>
      </OwSurfaceCard>}
      {step===2 && <OwSurfaceCard title={labels[2]}>
        <Box sx={grid}>{employer.map(fieldControl)}</Box>
        <OwCheckboxField id="representation" label={tr('Authorized representative is acting','অনুমোদিত প্রতিনিধি আবেদন করছেন')}
          checked={snapshot.representativeActing} onChange={checked=>{
            setSnapshot(p=>({...p,representativeActing:checked}));setConsent(false);setDirty(true);
          }} disabled={busy} errorText={issueText('representativeActing')}/>
      </OwSurfaceCard>}
      {step===3 && <OwSurfaceCard title={labels[3]} subtitle={t('intakeDocsSubtitle')}>
        {useOfficeIntake && <Alert severity="info" sx={{mb:3}}>
          {tr(
            'Record the reference and result after physically checking each document.',
            'প্রতিটি নথি সরাসরি যাচাই করে রেফারেন্স ও ফলাফল সংরক্ষণ করুন।',
          )}
        </Alert>}
        <Typography variant="subtitle1" sx={{fontWeight:700,mb:2}}>{t('intakeRequiredDocsHeading')}</Typography>
        {slots.filter(s=>s[3]).map(([id,en,bn])=>{
          const doc=view?.documents.find(d=>d.fieldId===id);
          const recorded=simRefs.filter(r=>r.fieldId===id);
          const lastRef=recorded.at(-1);
          const draftRef=refDrafts[id]??{reference:'',result:'ACCEPTED' as SimulatedReferenceResult};
          const optionalForSelf=isIndividualCase&&(id==='OW14-F02'||(id==='F-0264'&&!snapshot.representativeActing));
          return <Box key={id} sx={{mb:4}}>
            <Typography variant="subtitle2">{tr(en,bn)}{optionalForSelf?'':' *'}</Typography>
            {issueText(id) && <Typography color="error" variant="body2">{issueText(id)}</Typography>}
            {useOfficeIntake ? <Stack spacing={1.5} sx={{mt:1}}>
              {recorded.map(r=><Typography key={r.fileId+r.reference} variant="body2" sx={{color:r.result==='ACCEPTED'?OW09_COLORS.primary:'error.main'}}>
                {r.result} · {r.reference}
              </Typography>)}
              <Box sx={{display:'flex',flexWrap:'wrap',gap:1.5,alignItems:'flex-end'}}>
                <Box sx={{flex:1,minWidth:220}}>
                  <OwTextField id={'sim-ref-'+id} label={tr('Manual reference','ম্যানুয়াল রেফারেন্স')}
                    value={draftRef.reference} disabled={busy}
                    onChange={e=>setRefDrafts(prev=>({...prev,[id]:{...draftRef,reference:e.target.value}}))}/>
                </Box>
                <OwSelectField id={'sim-result-'+id} label={tr('Review result','যাচাই ফলাফল')}
                  value={draftRef.result} disabled={busy}
                  options={[{value:'ACCEPTED',label:'ACCEPTED'},{value:'REJECTED',label:'REJECTED'}]}
                  onChange={v=>setRefDrafts(prev=>({...prev,[id]:{...draftRef,result:v as SimulatedReferenceResult}}))}/>
                <OwButton intent="secondary" disabled={busy||!draftRef.reference.trim()}
                  onClick={()=>void run(()=>recordSimRef(id as SimulatedIntakeSlot,lastRef?.fileId??undefined))}>
                  {lastRef?tr('Replace reference','রেফারেন্স প্রতিস্থাপন'):tr('Record reference','রেফারেন্স সংরক্ষণ')}
                </OwButton>
              </Box>
            </Stack> : <>
              {doc && <Box sx={{display:'flex',alignItems:'center',gap:2,flexWrap:'wrap'}}>
                <Typography>{doc.filename}</Typography>
                <OwButton intent="text" disabled={busy} onClick={()=>run(()=>openDocument(doc))}>{tr('Download','ডাউনলোড')}</OwButton>
                <OwButton intent="text" disabled={busy} onClick={()=>setConfirmAction({kind:'remove',doc})}>{tr('Remove','সরান')}</OwButton>
              </Box>}
              <input aria-label={tr(en,bn)} type="file" accept="application/pdf,image/jpeg,image/png" disabled={busy}
                onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void run(()=>attach(id,f));}}/>
            </>}
          </Box>;
        })}
        <Typography variant="subtitle1" sx={{fontWeight:700,mt:3,mb:2}}>{t('intakeOptionalDocsHeading')}</Typography>
        {slots.filter(s=>!s[3]).map(([id,en,bn])=>{
          const doc=view?.documents.find(d=>d.fieldId===id);
          const recorded=simRefs.filter(r=>r.fieldId===id);
          const lastRef=recorded.at(-1);
          const draftRef=refDrafts[id]??{reference:'',result:'ACCEPTED' as SimulatedReferenceResult};
          return <Box key={id} sx={{mb:4}}>
            <Typography variant="subtitle2">{tr(en,bn)}</Typography>
            {useOfficeIntake ? <Stack spacing={1.5} sx={{mt:1}}>
              {recorded.map(r=><Typography key={r.fileId+r.reference} variant="body2" sx={{color:r.result==='ACCEPTED'?OW09_COLORS.primary:'error.main'}}>
                {r.result} · {r.reference}
              </Typography>)}
              <Box sx={{display:'flex',flexWrap:'wrap',gap:1.5,alignItems:'flex-end'}}>
                <Box sx={{flex:1,minWidth:220}}>
                  <OwTextField id={'sim-ref-'+id} label={tr('Manual reference','ম্যানুয়াল রেফারেন্স')}
                    value={draftRef.reference} disabled={busy}
                    onChange={e=>setRefDrafts(prev=>({...prev,[id]:{...draftRef,reference:e.target.value}}))}/>
                </Box>
                <OwSelectField id={'sim-result-'+id} label={tr('Review result','যাচাই ফলাফল')}
                  value={draftRef.result} disabled={busy}
                  options={[{value:'ACCEPTED',label:'ACCEPTED'},{value:'REJECTED',label:'REJECTED'}]}
                  onChange={v=>setRefDrafts(prev=>({...prev,[id]:{...draftRef,result:v as SimulatedReferenceResult}}))}/>
                <OwButton intent="secondary" disabled={busy||!draftRef.reference.trim()}
                  onClick={()=>void run(()=>recordSimRef(id as SimulatedIntakeSlot,lastRef?.fileId??undefined))}>
                  {lastRef?tr('Replace reference','রেফারেন্স প্রতিস্থাপন'):tr('Record reference','রেফারেন্স সংরক্ষণ')}
                </OwButton>
              </Box>
            </Stack> : <>
              {doc && <Box sx={{display:'flex',alignItems:'center',gap:2,flexWrap:'wrap'}}>
                <Typography>{doc.filename}</Typography>
                <OwButton intent="text" disabled={busy} onClick={()=>run(()=>openDocument(doc))}>{tr('Download','ডাউনলোড')}</OwButton>
                <OwButton intent="text" disabled={busy} onClick={()=>setConfirmAction({kind:'remove',doc})}>{tr('Remove','সরান')}</OwButton>
              </Box>}
              <input aria-label={tr(en,bn)} type="file" accept="application/pdf,image/jpeg,image/png" disabled={busy}
                onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void run(()=>attach(id,f));}}/>
            </>}
          </Box>;
        })}
        {view&&!isIndividualCase&&<AgencyLicensePanel key={view.caseId+'-'+(view.officeAgencyLicense?.linkId??'new')+'-'+(agencyDocument?.fileId??'reuse')}
          view={view} busy={busy} onLink={choice=>void run(()=>linkLicense(choice))}/>}
      </OwSurfaceCard>}
      {step===4 && <OwSurfaceCard title={labels[4]}>
        {view?.officeIntakeKind==='COMPANY' && <Alert severity="info" sx={{mb:2}}>
          {tr('This is an individual company case. Consolidated submission and payment require the company submission API.',
            'এটি প্রতিষ্ঠানের একটি ব্যক্তিগত কেস। সম্মিলিত আবেদন ও পেমেন্টের জন্য প্রতিষ্ঠানের সাবমিশন API প্রয়োজন।')}
        </Alert>}
        {view && <Alert severity="info" sx={{mb:3}}>
          {t('versionHistoryTitle')}: Rev {view.revision} ({view.applicationVersionId}) · {t('intakeRoleDistinctionNotice')}
        </Alert>}
        {rows.filter(([f,,, ,kind])=>!(f==='otherPassportType'&&snapshot.passportType!=='OTHER') &&
          !((kind==='division'||kind==='district')&&snapshot.addressCountry!=='BD')).map(([f,id,en,bn])=>
          <Typography key={id} variant="body2"><strong>{tr(en,bn)}</strong>{' — '+(snapshot[f]||'—')}</Typography>)}
        {slots.map(([id,en,bn])=>{
          const latestRef=simRefs.filter(r=>r.fieldId===id).at(-1);
          const docName=view?.documents.find(d=>d.fieldId===id)?.filename;
          const summary=id==='OW14-F02'&&view?.officeAgencyLicense
            ? view.officeAgencyLicense.licenseNumber
            : latestRef
              ? `${latestRef.result} · ${latestRef.reference}`
              : (docName??'—');
          return <Typography key={id} variant="body2">{tr(en,bn)+' — '+summary}</Typography>;
        })}
        {consentInfo && <Box sx={{mt:4}}>
          <Typography variant="subtitle1">{resolveLocalizedRecordLabel(locale,{en:consentInfo.titleEn,bn:consentInfo.titleBn})}</Typography>
          <Typography variant="body2">{resolveLocalizedRecordLabel(locale,{en:consentInfo.bodyEn,bn:consentInfo.bodyBn})}</Typography>
          <OwCheckboxField id="intake-consent" label={tr('Accept the published application consent','প্রকাশিত আবেদনের সম্মতিতে সম্মতি দিন')}
            checked={consent} onChange={setConsent} disabled={busy}/>
        </Box>}
      </OwSurfaceCard>}
      {step===5 && <OwSurfaceCard title={labels[5]}>
        {view?.officeIntakeKind==='COMPANY' && <Alert severity="info" sx={{mb:2}}>
          {tr('This is an individual company case. Consolidated submission and payment require the company submission API.',
            'এটি প্রতিষ্ঠানের একটি ব্যক্তিগত কেস। সম্মিলিত আবেদন ও পেমেন্টের জন্য প্রতিষ্ঠানের সাবমিশন API প্রয়োজন।')}
        </Alert>}
        <Alert severity="info" sx={{mb:3}}>{t('feeSimulationDisclaimer')}</Alert>
        {receipt || view?.receiptId || payment?.orderStatus==='PAID' ? <>
          <Alert severity="success" sx={{mb:2}}>{receipt?receipt.receiptRef+' · '+receipt.total+' '+receipt.currency:tr('Payment receipt issued.','পেমেন্ট রসিদ ইস্যু হয়েছে।')}</Alert>
          {isCandidateSim ? <Stack spacing={2} sx={{mb:2}} data-testid="connected-simulated-access-handoff">
            {simAccess && view && simAccess.caseId===view.caseId && <Box sx={{p:2.5,borderRadius:`${OW09_RADIUS.control}px`,backgroundColor:OW09_COLORS.studioGuideBg,border:`1px solid ${OW09_COLORS.primary}`}}>
              <Typography variant="caption" sx={{color:OW09_COLORS.secondaryText,display:'block'}}>
                {tr('Authorized single-case simulated access (expires in 24h, cleared on navigation/logout)','অনুমোদিত একক-আবেদনের অনুকরণ অ্যাক্সেস (২৪ ঘণ্টা মেয়াদ, প্রস্থান বা লগআউটে মুছে যাবে)')}
              </Typography>
              <Typography variant="body2" sx={{mt:0.5}}>
                <strong>{tr('Receipt','রসিদ')}:</strong> {simAccess.receipt??simAccess.receiptRef??simAccess.receiptReference}
              </Typography>
              <Typography data-testid="connected-simulated-login-code" variant="h1" component="div" className="tabular-nums" sx={{fontSize:'2rem',lineHeight:1.2,fontWeight:800,letterSpacing:4,color:OW09_COLORS.primary,mt:0.5}}>
                {simAccess.loginCode}
              </Typography>
              <Typography variant="caption" sx={{color:OW09_COLORS.secondaryText}}>
                {tr('Expires','মেয়াদ শেষ')}: {simAccess.expiresAt}
              </Typography>
            </Box>}
            <Box sx={{display:'flex',flexWrap:'wrap',gap:1.5}}>
              <OwButton intent="primary" disabled={busy} onClick={()=>run(()=>requestSimulatedAccess(false))}>
                {simAccess?tr('Retry code lookup','কোড পুনরায় আনুন'):tr('Get access code','অ্যাক্সেস কোড আনুন')}
              </OwButton>
              {simAccess && <OwButton intent="secondary" disabled={busy} onClick={()=>run(()=>requestSimulatedAccess(true))}>
                {tr('Issue replacement code','নতুন প্রতিস্থাপিত কোড ইস্যু করুন')}
              </OwButton>}
            </Box>
            <Alert severity="info">{tr('No SMS/email is sent. Staff hand the receipt and 6-digit code directly to the applicant.','কোনো SMS/ইমেইল পাঠানো হয় না। স্টাফ সরাসরি আবেদনকারীকে রসিদ ও ৬-সংখ্যার কোড হস্তান্তর করবেন।')}</Alert>
          </Stack> : <Alert severity="warning" sx={{mb:2}}>{t('connectedSimulationCodeBackendNotice')}</Alert>}
          {view?.officeIntakeKind==='COMPANY' && <OwButton intent="secondary" disabled={busy}
            onClick={()=>navigate('/bangladesh/assisted-intake',{state:{selectedCompany:selected,selectedCompanyId:view.submittingCompanyId??selected?.id??null}})}>
            {tr('Add next applicant','পরবর্তী আবেদনকারী যোগ করুন')}
          </OwButton>}
          <OwButton intent="secondary" disabled={busy} onClick={()=>navigate('/bangladesh')}>
            {tr('Return to applications','আবেদনের তালিকায় ফিরুন')}
          </OwButton>
          {!receipt && <OwButton intent="secondary" disabled={busy} onClick={()=>run(async()=>{
            if(!view) return;
            const res=(await (
              useOfficeIntake
                ? client.intakeCommand<{receiptRef:string;total:string;currency:string}>(view.caseId,{operation:'A14',args:{locale:lang}})
                : client.readReceipt(view.caseId,lang)
            )).data;
            const valid=extractValidReceipt(res);
            if(!valid) throw Error('INVALID_RESPONSE');
            setReceipt(valid);
          })}>{tr('View receipt','রসিদ দেখুন')}</OwButton>}
        </> : !payment && view?.allowedActions.includes('A09') ? <OwButton loading={busy} onClick={()=>run(startPayment)}>{tr('Create simulated order','অনুকরণভিত্তিক অর্ডার তৈরি করুন')}</OwButton>
          : !payment ? <Alert severity="info">{tr('No payment action is available for this status.','এই অবস্থায় পেমেন্ট কার্যক্রম উপলভ্য নেই।')}</Alert>
          : <>
            <Typography sx={{mb:2}}><strong>{t('feeTotalPerApplicantLabel')}:</strong> {payment.total+' '+payment.currency+' · '+payment.orderStatus}</Typography>
            {payment.orderStatus==='FAILED' && <Alert severity="error" sx={{mb:2}}>{t('paymentFailedNoCodeNotice')}</Alert>}
            {payment.allowedActions.includes('A10') && payment.orderStatus!=='PENDING' && payment.orderStatus!=='PAID' && <>
              <OwSelectField id="payment-group" label={tr('Payment group','পেমেন্টের ধরন')} value={paymentGroup}
                options={['MOBILE','BANKING','CARD','BRANCH'].map(x=>({value:x,label:x}))}
                onChange={v=>{setPaymentGroup(v as typeof paymentGroup);setPaymentMethod('');}} disabled={busy}/>
              <OwSelectField id="payment-method" label={tr('Simulated method','অনুকরণভিত্তিক পদ্ধতি')} value={paymentMethod}
                options={(methods.data?.data.items??[]).filter(x=>x.enabled).map(x=>({value:x.code,label:x.label}))}
                onChange={setPaymentMethod} disabled={busy||methods.isLoading}/>
              <OwButton loading={busy} disabled={!canRunSimulatedPayment(payment,paymentMethod)} onClick={()=>run(simulate)}>{tr('Simulate payment','পেমেন্ট অনুকরণ করুন')}</OwButton>
            </>}
            <OwButton intent="secondary" disabled={busy} onClick={()=>run(refreshPayment)}>{tr('Refresh payment status','পেমেন্টের অবস্থা হালনাগাদ')}</OwButton>
            {payment.attempt && payment.allowedActions.includes('A11') && <OwButton intent="text" disabled={busy}
              onClick={()=>run(async()=>{
                const cancelArgs={expectedVersion:payment.revision,requestKey:key('cancel-payment',[payment.orderId,payment.revision])};
                const updated=(await (
                  isCandidateSim && view
                    ? client.intakeCommand<OfficePaymentView>(view.caseId,{operation:'A11',resourceId:payment.attempt!.attemptId,args:cancelArgs})
                    : client.cancelPayment(payment.attempt!.attemptId,cancelArgs)
                )).data;
                invalidateQueue();
                setPayment(updated);
              })}>{tr('Cancel pending attempt','অপেক্ষমাণ প্রচেষ্টা বাতিল করুন')}</OwButton>}
          </>}
      </OwSurfaceCard>}
      {step>0 && step<5 && view?.status==='DRAFT' && <Box sx={{display:'flex',gap:2,justifyContent:'space-between'}}>
        <OwButton intent="secondary" disabled={busy||step===1} onClick={()=>setStep(s=>s-1)}>{t('back')}</OwButton>
        {step<4?<OwButton loading={busy} onClick={()=>run(async()=>{await saveAll();setStep(s=>s+1);})}>{tr('Save and continue','সংরক্ষণ করে এগিয়ে যান')}</OwButton>
          :<OwButton loading={busy} disabled={!consent} onClick={()=>run(finalize)}>{tr('Submit application','আবেদন জমা দিন')}</OwButton>}
      </Box>}
      </Box>
    </>}
    <OwConfirmDialog open={!!confirmAction} onClose={()=>setConfirmAction(null)} onConfirm={confirmedAction}
      title={tr('Confirm action','কার্যক্রম নিশ্চিত করুন')}
      description={confirmAction?.kind==='reload'?tr('Reloading discards unsaved changes.','আবার খুললে অসংরক্ষিত পরিবর্তন হারাবে।'):
        confirmAction?.kind==='remove'?tr('Remove this document from the draft?','খসড়া থেকে এই নথি সরাবেন?'):
        tr('Cancel this draft?','এই খসড়া বাতিল করবেন?')}
      confirmLabel={tr('Confirm','নিশ্চিত করুন')} cancelLabel={tr('Cancel','বাতিল')} intent="danger"
      loading={busy}/>
  </Box>;
};
