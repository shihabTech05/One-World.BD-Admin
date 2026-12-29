import React, { useEffect, useMemo, useRef, useState } from 'react';
import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Collapse from '@mui/material/Collapse';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import InputLabel from '@mui/material/InputLabel';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import ApartmentRoundedIcon from '@mui/icons-material/ApartmentRounded';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded';
import KeyboardArrowUpRoundedIcon from '@mui/icons-material/KeyboardArrowUpRounded';
import PersonAddAlt1RoundedIcon from '@mui/icons-material/PersonAddAlt1Rounded';
import PersonOutlineRoundedIcon from '@mui/icons-material/PersonOutlineRounded';
import SaveRoundedIcon from '@mui/icons-material/SaveRounded';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { createConnectedOfficeWorkflow, runOffice } from '../../api/office/officeWorkflow';
import type {
  OfficeCompany,
  OfficeIntakeDocument,
  OfficeIntakeResult,
  OfficePaymentView,
  SimulatedIntakeSlot,
  SimulatedReferenceRecord,
  SimulatedReferenceResult,
} from '../../api/office/office-client.mjs';
import type { ApplicationIntakeSnapshot } from '../../api/contracts/types';
import { createScopedQueryKey, createScopedQueryPrefix } from '../../api/client/queryKeys';
import { OwButton } from '../../design-system/components/OwButton';
import { OwEmptyState } from '../../design-system/components/OwEmptyState';
import { OwStatusChip } from '../../design-system/components/OwStatusChip';
import { OwSurfaceCard } from '../../design-system/components/OwSurfaceCard';
import { OwCheckboxField } from '../../shared/forms/OwCheckboxField';
import { OwSelectField } from '../../shared/forms/OwSelectField';
import { OwTextField } from '../../shared/forms/OwTextField';
import { OwConfirmDialog } from '../../shared/overlays/OwConfirmDialog';
import { useLocalization } from '../../localization/LocalizationContext';
import { intakeText } from '../../localization/connectedIntake';
import { formatStatusLabel, resolveLocalizedRecordLabel } from '../../utilities/formatters';
import { useAuth } from '../authentication/AuthContext';
import { canUseConnectedIntake } from './connectedIntakeAccess';
import { serializeAssistedIntakeSnapshot } from './assistedIntakeSerializer';
import { validateConnectedIntake } from './connectedIntakeValidation';
import { resolveIntakeCompany } from './resolveIntakeCompany';
import { IntakeAttachmentControl, isIntakeAttachmentFile, isValidIntakeAttachment } from './IntakeAttachmentControl';
import { isValidIntakePhone, normalizeIntakePhone } from './connectedIntakePhone';
import { OW09_COLORS, OW09_RADIUS, OW09_SPACE } from '../../design-system/tokens/ow09Tokens';
import { OW09_VAR } from '../../design-system/tokens/workspaceThemes';
import { ApplyAsSelector } from './ApplyAsSelector';
import { AgencyLicensePanel, type LicenseChoice } from './AgencyLicensePanel';
import { canRunSimulatedPayment, extractValidReceipt } from './connectedQueueMappers';

type Field = Exclude<keyof ApplicationIntakeSnapshot, 'representativeActing' | 'contactRoute'>;
type Kind = 'text' | 'date' | 'country' | 'division' | 'district' | 'nationalities' | 'passport' | 'currency' | 'multiline';
type Row = [Field, string, string, string, Kind?];
const applicant: Row[] = [
  ['givenNames','F-0005','Given names (as on passport)','প্রদত্ত নাম (পাসপোর্ট অনুযায়ী)'],
  ['surname','F-0003','Surname (as on passport)','পদবি (পাসপোর্ট অনুযায়ী)'],
  ['surnameAtBirth','F-0004','Surname at birth (optional)','জন্মকালীন পদবি (ঐচ্ছিক)'],
  ['nameInBangla','F-0710','Applicant name in Bangla (optional)','বাংলায় আবেদনকারীর নাম (ঐচ্ছিক)'],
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
  ['applicantMobile','F-0068','Applicant mobile number','আবেদনকারীর মোবাইল নম্বর'],
  ['applicantEmail','F-0069','Applicant email address','আবেদনকারীর ইমেইল'],
  ['addressCountry','F-0336','Address country','ঠিকানার দেশ','country'],
  ['division','F-0330','Division','বিভাগ','division'],
  ['district','F-0331','District','জেলা','district'],
  ['postalCode','F-0334','Postal code','পোস্ট কোড'],
  ['addressLine','F-0335','Street / village address line','রাস্তা / গ্রামের ঠিকানা বিবরণ','multiline'],
];
const employer: Row[] = [
  ['employerLegalName','F-0091','Employer legal name','নিয়োগকারী প্রতিষ্ঠানের নিবন্ধিত নাম'],
  ['employerRegistrationNumber','F-0122','Employer registration number','নিয়োগকারীর নিবন্ধন নম্বর'],
  ['employerTaxIdentifier','F-0244','Employer tax identifier','নিয়োগকারীর কর শনাক্তকরণ নম্বর'],
  ['employerRegisteredAddress','F-0123','Employer registered address in Serbia','সার্বিয়ায় নিয়োগকারীর নিবন্ধিত ঠিকানা','multiline'],
  ['employerContactPerson','F-0137','Employer contact person','নিয়োগকারীর যোগাযোগের ব্যক্তি'],
  ['employerContactPhone','F-0139','Employer contact phone','নিয়োগকর্তার যোগাযোগের ফোন'],
  ['employerContactEmail','F-0140','Employer contact email','নিয়োগকর্তার যোগাযোগের ইমেইল'],
  ['jobTitle','F-0110','Offered job title or trade','প্রস্তাবিত পদের নাম'],
  ['monthlySalary','F-0111','Monthly gross salary','মাসিক মোট বেতন'],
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
class IntakeFieldValidationError extends Error {
  constructor() {
    super('INTAKE_FIELD_VALIDATION');
    this.name = 'IntakeFieldValidationError';
  }
}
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
  const [searchParams] = useSearchParams();
  const { locale, t, formatNumber, formatBdt } = useLocalization();
  const lang = ({en:'EN','bn-BD':'BN','sr-Cyrl-RS':'EN'} as const)[locale];
  const tr = (en: string, bn: string) => intakeText(locale,en,bn);
  const { session } = useAuth();
  const allowed = canUseConnectedIntake(session);
  const navigate = useNavigate();
  const location = useLocation();
  const workflow = useMemo(() => createConnectedOfficeWorkflow(), []);
  const queryClient = useQueryClient();
  const invalidateQueue = () => {
    void queryClient.invalidateQueries({queryKey:createScopedQueryPrefix(session,'bangladesh','connected-intake-queue')});
    void queryClient.invalidateQueries({queryKey:createScopedQueryPrefix(session,'bangladesh','connected-company-roster')});
    void queryClient.invalidateQueries({queryKey:createScopedQueryPrefix(session,'bangladesh','connected-intake-company-roster')});
    void queryClient.invalidateQueries({queryKey:createScopedQueryPrefix(session,'bangladesh','office-company-submission')});
  };
  const client = workflow.client;
  const isCandidateSim = workflow.target.simulationMode;
  const useOfficeIntake = true;
  const keys = useRef(new Map<string,string>());
  const fileKeys = useRef(new WeakMap<File,string>());
  const running = useRef(false);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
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

  const navState = location.state as { selectedCompany?: OfficeCompany | null; selectedCompanyId?: string | null } | null;
  const pathMode: 'individual' | 'company' | null = location.pathname.includes('/assisted-intake/company')
    ? 'company'
    : location.pathname.includes('/assisted-intake/individual')
      ? 'individual'
      : null;
  const requestedMode = searchParams.get('mode');
  const companyIdParam = searchParams.get('companyId');
  const resolvedModeFromUrl: 'individual' | 'company' | null =
    pathMode ??
    (requestedMode === 'company' || Boolean(navState?.selectedCompany || navState?.selectedCompanyId || companyIdParam)
      ? 'company'
      : requestedMode === 'individual'
        ? 'individual'
        : null);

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
  const [walkInMode,setWalkInMode] = useState(resolvedModeFromUrl === 'individual');
  const [pathChosen,setPathChosen] = useState(Boolean(resolvedModeFromUrl || caseId));
  const [editingMode,setEditingMode] = useState(!resolvedModeFromUrl && !caseId);
  const [rosterCollapsed,setRosterCollapsed] = useState(false);
  const [collapsedSections,setCollapsedSections] = useState<Record<string,boolean>>({});
  const toggleSection = (key: string) => setCollapsedSections(prev => ({ ...prev, [key]: !prev[key] }));
  const [createNew,setCreateNew] = useState(false);
  const [selected,setSelected] = useState<OfficeCompany | null>(() => {
    const company=(location.state as {selectedCompany?:OfficeCompany} | null)?.selectedCompany;
    return company && uuid.test(company.id) && uuid.test(company.profileId) &&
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
  const [uploadingField,setUploadingField] = useState<string|null>(null);
  const [attachmentErrors,setAttachmentErrors] = useState<Record<string,string>>({});
  const [simAccess,setSimAccess] = useState<{caseId:string;receipt:string;loginCode:string;expiresAt:string} | null>(null);
  const [accessKeyNonce,setAccessKeyNonce] = useState(0);
  const loaded = useRef<string | null>(null);
  const isIndividualCase = view?.officeIntakeKind === 'INDIVIDUAL' || view?.entryChannel === 'INDIVIDUAL' || view?.entryChannel === 'SELF' || (!view && walkInMode);
  const activeCompanyId = view?.submittingCompanyId ?? selected?.id ?? null;

  useEffect(() => {
    if (scrollContainerRef.current && typeof scrollContainerRef.current.scrollTo === 'function') {
      scrollContainerRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [step]);

  // Clear case-scoped transient state from memory on case switch, session change, or unmount.
  useEffect(() => {
    setSimAccess(null);
    setAccessKeyNonce(0);
    setSimRefs([]);
    setRefDrafts({});
    setAttachmentErrors({});
    setUploadingField(null);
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
    enabled:!!session && allowed && ((!caseId && !createNew) || (!!view?.submittingCompanyId && !selected)),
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
  const companyBatch = useQuery({
    queryKey:createScopedQueryKey(session,'bangladesh','office-company-submission',view?.caseId,view?.submissionId),
    enabled:!!session && allowed && !!view && !isIndividualCase && !!activeCompanyId &&
      (view.status==='DRAFT' || !!view.submissionId),
    queryFn:()=>runOffice('COMPANY_SUBMISSION',async()=>
      (await client.companySubmission(view!.caseId,'READ')).data),
  });
  const hydrate = (v: OfficeIntakeResult) => {
    setView(v); setSnapshot(snapshotFrom(v)); setContact(v.contactRoute ?? '');
    setDirty(false);
    setConsent(false);setAttempted(false);setPayment(null);setReceipt(null);setSimAccess(null);
    const ind=v.officeIntakeKind==='INDIVIDUAL'||v.entryChannel==='INDIVIDUAL'||v.entryChannel==='SELF';
    setWalkInMode(ind);
    setPathChosen(true);
    setEditingMode(false);
    setStep(v.status==='DRAFT' ? 1 : 5);
  };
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
      if (!pathMode && resolvedModeFromUrl) {
        const qs = companyIdParam ? `?companyId=${encodeURIComponent(companyIdParam)}` : '';
        navigate(`/bangladesh/assisted-intake/${resolvedModeFromUrl}${qs}`, {
          replace: true,
          state: location.state,
        });
        return;
      }
      if (pathMode === 'individual') {
        setWalkInMode(true);
        setPathChosen(true);
        setEditingMode(false);
        setCreateNew(false);
        setSelected(null);
        setAuthority(false);
        setStep(0);
      } else if (pathMode === 'company') {
        setWalkInMode(false);
        setPathChosen(true);
        setEditingMode(false);
        setStep(0);
      } else {
        setPathChosen(false);
        setEditingMode(true);
        setCreateNew(false);
        setSelected(null);
        setAuthority(false);
        setStep(0);
      }
      const nextCompany = navState?.selectedCompany;
      const targetCompanyId = navState?.selectedCompanyId ?? companyIdParam;
      if (
        nextCompany &&
        uuid.test(nextCompany.id) &&
        uuid.test(nextCompany.profileId) &&
        typeof nextCompany.legalName === 'string' &&
        typeof nextCompany.registrationNumber === 'string'
      ) {
        setSelected(nextCompany);
        setWalkInMode(false);
        setPathChosen(true);
        setEditingMode(false);
        setCreateNew(false);
      } else if (targetCompanyId && uuid.test(targetCompanyId)) {
        const matched = (companies.data?.data ?? []).find((c) => c.id === targetCompanyId);
        if (matched) {
          setSelected(matched);
          setWalkInMode(false);
          setPathChosen(true);
          setEditingMode(false);
          setCreateNew(false);
        }
      }
      return;
    }
    const v=draft.data?.data;
    if (v && loaded.current!==caseId) {
      try { hydrate(validView(v,caseId)); loaded.current=caseId; }
      catch { setError('INVALID_RESPONSE'); }
    }
    if (v?.submittingCompanyId && !selected) {
      const matched = (companies.data?.data ?? []).find((c) => c.id === v.submittingCompanyId);
      if (matched) setSelected(matched);
    }
    // Preserve local edits when a background query refreshes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[caseId,draft.data,pathMode,resolvedModeFromUrl,companyIdParam,navState?.selectedCompany,navState?.selectedCompanyId,companies.data]);

  async function run(work: () => Promise<void>) {
    if (running.current) return;
    running.current=true; setBusy(true); setError(''); setNotice('');
    try { await work(); }
    catch (e) {
      if (e instanceof IntakeFieldValidationError) {
        setError('');
        return;
      }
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
  const acceptedSimRefFields=useMemo(()=>simRefs.filter(r=>r.result==='ACCEPTED'&&view?.documents.some(d=>d.fileId===r.fileId&&d.fieldId===r.fieldId&&d.status==='VERIFIED')).map(r=>r.fieldId),[simRefs,view]);
  const issues=validateConnectedIntake(snapshot,contact,view?.documents??[],licenseReady,{isIndividual:isIndividualCase,acceptedSimRefFields});
  const issueText=(field:string) => {
    const issue=attempted ? issues.find(i=>i.field===field) : undefined;
    if (issue?.field==='nameInBangla' && issue.code==='INVALID') {
      return tr('Enter the name in Bangla or leave this optional field empty.','নাম বাংলায় লিখুন অথবা ঐচ্ছিক ঘরটি খালি রাখুন।');
    }
    return issue ? issue.code==='REQUIRED' ? tr('Required','আবশ্যক') : tr('Invalid value','অবৈধ মান') : undefined;
  };
  const focusIntakeField=(field:string) => {
    const fieldId=rows.find(([name])=>name===field)?.[1] ?? field;
    window.requestAnimationFrame(()=>{
      const input=field==='contactRoute' ? document.getElementById('contact-route')
        : field==='representativeActing' ? document.getElementById('representation')
        : document.getElementById('office-'+fieldId) ?? document.getElementById('sim-ref-'+fieldId);
      input?.focus();
      input?.scrollIntoView({block:'center',behavior:'smooth'});
    });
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
    const isFullSpan = kind === 'multiline';
    let control: React.ReactNode;
    if (kind==='nationalities') {
      const opts=refOptions('project_country');
      const codes=value.split(';').map(x=>x.trim()).filter(Boolean);
      const errMsg = issueText(field);
      control = (
        <Box sx={{ width: '100%', minWidth: 0 }}>
          <InputLabel
            htmlFor={controlId}
            required
            error={!!errMsg}
            sx={{
              mb: 1.5,
              display: 'block',
              color: errMsg ? OW09_COLORS.danger : OW09_VAR.mainText,
              '& .MuiFormLabel-asterisk': {
                color: OW09_COLORS.danger,
              },
            }}
          >
            {label}
          </InputLabel>
          <Autocomplete
            multiple
            options={opts}
            disabled={busy}
            value={codes.flatMap(code=>opts.filter(o=>o.value===code))}
            getOptionLabel={o=>o.label}
            isOptionEqualToValue={(a,b)=>a.value===b.value}
            onChange={(_,v)=>{ if(v.length<=5) update(field,v.map(x=>x.value).join(';')); }}
            renderInput={p=>(
              <TextField
                {...p}
                id={controlId}
                variant="outlined"
                hiddenLabel
                required
                error={!!errMsg}
                helperText={errMsg}
                sx={{
                  '& .MuiOutlinedInput-root': {
                    minHeight: 44,
                    py: '4px',
                  },
                }}
              />
            )}
          />
        </Box>
      );
    } else if (['country','division','district','passport','currency'].includes(kind)) {
      control = <OwSelectField id={controlId} label={label} value={value}
        options={options(kind)} disabled={busy || (kind==='district'&&!snapshot.division)}
        required={requiredFields.has(field)} errorText={issueText(field)} onChange={v=>update(field,v)} />;
    } else {
      const phone=field==='applicantMobile'||field==='employerContactPhone';
      control = <OwTextField id={controlId} label={label} value={value}
        type={kind==='date'?'date':phone?'tel':'text'} multiline={kind==='multiline'} minRows={kind==='multiline'?3:undefined}
        disabled={busy} required={requiredFields.has(field)} errorText={issueText(field)} onChange={e=>update(field,e.target.value)}
        helperText={phone ? tr('Use a country code or a Bangladesh mobile number.','দেশের কোড অথবা বাংলাদেশের মোবাইল নম্বর লিখুন।') : undefined}
        onBlur={phone ? () => {
          const normalized=normalizeIntakePhone(value);
          if (normalized!==value && isValidIntakePhone(value)) update(field,normalized);
        } : undefined}
        slotProps={kind==='date'?{inputLabel:{shrink:true}}:undefined}/>;
    }
    return isFullSpan
      ? <Box key={id} sx={{ gridColumn: { xs: 'auto', sm: '1 / -1' }, minWidth: 0 }}>{control}</Box>
      : <Box key={id} sx={{ minWidth: 0 }}>{control}</Box>;
  };
  const expandSectionForField = (field: string) => {
    const identityFields = new Set(applicant.slice(0, 9).map(([name]) => name as string));
    const passportFields = new Set(applicant.slice(9, 17).map(([name]) => name as string));
    const contactFields = new Set(['contactRoute', ...applicant.slice(17).map(([name]) => name as string)]);
    const employerFields = new Set(['representativeActing', ...employer.map(([name]) => name as string)]);
    const sectionKey = identityFields.has(field)
      ? 'identity'
      : passportFields.has(field)
        ? 'passport'
        : contactFields.has(field)
          ? 'contact'
          : employerFields.has(field)
            ? 'employer'
            : 'documents';
    setCollapsedSections(prev => (prev[sectionKey] ? { ...prev, [sectionKey]: false } : prev));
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
    if (!ctx || !pathChosen || !authority) throw Error('VALIDATION_FAILED');
    if (walkInMode) {
      if (!useOfficeIntake) throw Error('VALIDATION_FAILED');
      const result=validView((await client.createIndividualIntake({
        authorityAccepted:true,
        requestKey:key('create-individual-intake',ctx.consent.version),
      })).data);
      invalidateQueue();
      keys.current.clear();
      navigate('/bangladesh/assisted-intake/individual/'+result.caseId,{replace:true});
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
    navigate('/bangladesh/assisted-intake/company/'+result.caseId,{replace:true,state:{selectedCompany:company}});
  }
  async function saveAll(): Promise<OfficeIntakeResult> {
    if (!view || view.status!=='DRAFT') throw Error('INVALID_STATE');
    const invalidField = issues.find(issue => issue.code === 'INVALID');
    if (invalidField) {
      setAttempted(true);
      setStep(invalidField.step);
      expandSectionForField(invalidField.field);
      focusIntakeField(invalidField.field);
      throw new IntakeFieldValidationError();
    }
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
  async function readCurrentIntake(caseId:string) {
    return validView((await (
      useOfficeIntake
        ? client.intakeCommand<OfficeIntakeResult>(caseId,{operation:'A17',args:{locale:lang}})
        : client.readIntake(caseId,lang)
    )).data,caseId);
  }
  async function attach(field:string,file:File) {
    setAttachmentErrors(prev=>({...prev,[field]:''}));
    if (!isValidIntakeAttachment(file)) {
      setAttachmentErrors(prev=>({...prev,[field]:tr('Choose a PDF, JPG or PNG file up to 10 MB.','১০ MB পর্যন্ত PDF, JPG বা PNG ফাইল নির্বাচন করুন।')}));
      return;
    }
    setUploadingField(field);
    try {
      const current=await saveAll(), identity=[current.applicationVersionId,current.revision,field,fileKey(file)];
      const attached=(await client.uploadIntake(current.applicationVersionId,current.revision,field,file,
        key('stage',identity),key('attach',identity))).data;
      const refreshed=await readCurrentIntake(current.caseId);
      if (refreshed.revision<attached.parentVersion ||
          !refreshed.documents.some(d=>d.fieldId===field&&d.fileId===attached.fileId&&d.sha256===attached.sha256)) {
        throw Error('INVALID_RESPONSE');
      }
      setConsent(false);
      setView(refreshed);invalidateQueue();
      setNotice(tr('Document attached.','নথি সংযুক্ত হয়েছে।'));
    } catch (error) {
      setAttachmentErrors(prev=>({...prev,[field]:tr('The file could not be confirmed. Reload the saved draft before retrying.','ফাইল নিশ্চিত করা যায়নি। আবার চেষ্টা করার আগে সংরক্ষিত খসড়া পুনরায় খুলুন।')}));
      throw error;
    } finally {setUploadingField(null);}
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
    let current=await saveAll();
    const attached=current.documents.find(d=>d.fieldId==='OW14-F02'&&d.status==='VERIFIED');
    if(attached) {
      const isLinkedCaseCopy=choice.licenseId
        ? current.officeAgencyLicense?.licenseId===choice.licenseId&&attached.fileId===current.officeAgencyLicense?.documentId
        : attached.fileId===choice.documentId;
      if(!isLinkedCaseCopy) {
        await client.removeIntakeFile(attached.linkId,current.revision,
          key('replace-agency-license-document',[current.caseId,current.revision,attached.linkId,choice.licenseId]));
        current=await readCurrentIntake(current.caseId);
        setView(current);
      }
    }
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
    if(!isIndividualCase) {
      const batch=(await client.companySubmission(current.caseId,'READ')).data;
      const result=(await client.companySubmission(current.caseId,'FINALIZE',{
        members:batch.members.map(m=>({caseId:m.caseId,revision:m.revision})),
        consentVersion:ctx.consent.version,consentAccepted:true,
      })).data;
      invalidateQueue();
      if(result.submissionId!==current.caseId) {
        navigate('/bangladesh/assisted-intake/company/'+result.submissionId,{replace:true,
          state:{selectedCompany:selected,selectedCompanyId:activeCompanyId}});
      } else {
        setView(await readCurrentIntake(current.caseId));setStep(5);
      }
      setNotice(tr('Company application submitted.','প্রতিষ্ঠানের আবেদন জমা হয়েছে।'));
      return;
    }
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
        setView(await readCurrentIntake(view.caseId));
        invalidateQueue();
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
    if(!isIndividualCase && companyBatch.data) {
      const batch=(await client.companySubmission(view.caseId,'ORDER')).data;
      if(!batch.payment) throw Error('INVALID_RESPONSE');
      setPayment(batch.payment);
      invalidateQueue();
      return;
    }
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
      try { await requestSimulatedAccess(false); }
      catch { setNotice(tr('Payment settled. Issue the login code to complete the handoff.','পেমেন্ট সম্পন্ন। হস্তান্তরের জন্য লগইন কোড ইস্যু করুন।')); }
    }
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
          void queryClient.invalidateQueries({queryKey:createScopedQueryPrefix(session,'bangladesh','connected-intake-company-roster')});
          if(next.orderStatus==='PAID'&&next.receiptId) {
            try { await requestSimulatedAccess(false); }
            catch { /* The explicit issue action remains available. */ }
          }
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

  async function requestSimulatedAccess(replace=false, targetCaseId=view?.caseId) {
    if(!view || !targetCaseId) throw Error('INVALID_STATE');
    const nextNonce=replace?accessKeyNonce+1:accessKeyNonce;
    if(replace) setAccessKeyNonce(nextNonce);
    const res=await client.issueManualAccess(targetCaseId,{
      requestKey:key('sim-access',[targetCaseId,nextNonce]),
    });
    setSimAccess({...res.data,receipt:receipt?.receiptRef ?? res.data.receiptId});
    setNotice(replace
      ? tr('Replacement login code issued.','প্রতিস্থাপিত লগইন কোড ইস্যু হয়েছে।')
      : tr('Login code ready for the applicant.','আবেদনকারীর জন্য লগইন কোড প্রস্তুত।'));
  }

  const connectedRosterItems = (companyBatch.data?.members ?? []).map(member=>({
    caseId:member.caseId, reference:member.reference, applicantName:member.name || tr('Company applicant','প্রতিষ্ঠানের আবেদনকারী'),
    reviewStatus:member.status, paidStatus:companyBatch.data?.state==='PAID'?'PAID':'UNPAID',
  }));
  useEffect(()=>{
    const batch=companyBatch.data;
    if(batch?.payment) setPayment(batch.payment);
    if(batch && batch.state!=='DRAFT' && view && view.caseId!==batch.submissionId) {
      navigate('/bangladesh/assisted-intake/company/'+batch.submissionId,{replace:true});
    }
  },[companyBatch.data,view?.caseId,navigate]);

  if(!allowed) return <OwEmptyState variant="error" title={t('bdAssistedRestrictedTitle')}
    description={t('bdAssistedRestrictedDesc')} actionLabel={t('back')} onAction={()=>navigate('/bangladesh')}/>;

  const labels=[t('applyAsStepShort'),t('applicantStepShort'),t('employerStepShort'),
    t('docsStepShort'),t('reviewFeeStepShort'),t('paymentStepShort')];
  const loading=!!caseId && !view && draft.isLoading;
  const consentInfo=context.data?.context.consent;
  const isVersionConflict=['VERSION_CONFLICT','CONFLICT','STALE_VERSION'].includes(error);
  const showCompanyWorkspace = !isIndividualCase && Boolean(view && activeCompanyId);
  const isTwoColumnActive = showCompanyWorkspace && step >= 1;
  const studioMaxWidth = isTwoColumnActive ? 1480 : 1080;
  const grid = {
    display: 'grid',
    gridTemplateColumns: isTwoColumnActive && !rosterCollapsed
      ? { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' }
      : { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', md: 'repeat(3, minmax(0, 1fr))' },
    gap: OW09_SPACE.gridGap,
  };
  const studioTitle =
    selected?.legalName && step >= 1 && !isIndividualCase
      ? selected.legalName
      : view?.reference
        ? `${t('navBdAssistedIntake')} · ${view.reference}`
        : t('navBdAssistedIntake');
  const studioSubtitle = (() => {
    const parts: string[] = [];
    if (!pathChosen && !view) {
      parts.push(t('applyAsHeading'));
    } else if (isIndividualCase) {
      parts.push(t('intakeModeIndividualMeta'));
    } else {
      parts.push(t('intakeModeCompanyMeta'));
      if (selected?.legalName && step === 0) parts.push(selected.legalName);
    }
    if (view?.reference) parts.push(view.reference);
    return parts.join(' · ');
  })();
  const progressPct = ((step + 1) / Math.max(1, labels.length)) * 100;
  const isDraft = !view || view.status === 'DRAFT';

  const handleAddCompanyApplicant = () => {
    void run(async () => {
      if (!view?.submittingCompanyId || isIndividualCase || view.status!=='DRAFT') throw Error('INVALID_STATE');
      const current=await saveAll();
      const existing=(await client.companySubmission(current.caseId,'READ')).data;
      const batch=(await client.companySubmission(current.caseId,'ADD',{
        requestKey:key('add-company-applicant',[current.caseId,current.revision,existing.members.length]),
      })).data;
      if(!batch.addedCaseId || batch.addedCaseId===current.caseId ||
        !batch.members.some(m=>m.caseId===batch.addedCaseId)) throw Error('INVALID_RESPONSE');
      invalidateQueue();
      navigate('/bangladesh/assisted-intake/company/'+batch.addedCaseId,{
        state:{selectedCompany:selected,selectedCompanyId:activeCompanyId},
      });
    });
  };

  return (
    <Box
      data-testid="assisted-intake-fullscreen"
      role="dialog"
      aria-modal="true"
      aria-label={t('navBdAssistedIntake')}
      sx={{
        position: 'fixed',
        inset: 0,
        zIndex: 1200,
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: OW09_VAR.pageBackground,
        overflow: 'hidden',
      }}
    >
      {/* Slim Full-Screen Studio Top Bar */}
      <Box
        component="header"
        sx={{
          flexShrink: 0,
          backgroundColor: OW09_VAR.surface,
          borderBottom: `1px solid ${OW09_VAR.borderSubtle}`,
          position: 'relative',
        }}
      >
        <Box
          sx={{
            minHeight: 68,
            px: { xs: '16px', sm: '28px' },
            py: '12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: { xs: '10px', sm: OW09_SPACE.controlGap },
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: 1, sm: 2 }, minWidth: 0 }}>
            <IconButton
              aria-label={t('intakeReturnToQueue')}
              onClick={() => navigate('/bangladesh')}
              size="small"
              sx={{
                display: { xs: 'inline-flex', sm: 'none' },
                width: 44,
                height: 44,
                border: `1px solid ${OW09_VAR.border}`,
                borderRadius: `${OW09_RADIUS.control}px`,
                color: OW09_VAR.mainText,
                flexShrink: 0,
              }}
            >
              <ArrowBackRoundedIcon fontSize="small" />
            </IconButton>

            <OwButton
              intent="secondary"
              size="small"
              startIcon={<ArrowBackRoundedIcon />}
              data-testid="intake-return-to-queue"
              onClick={() => navigate('/bangladesh')}
              sx={{
                display: { xs: 'none', sm: 'inline-flex' },
                whiteSpace: 'nowrap',
                flexShrink: 0,
                minHeight: 44,
                px: 1.75,
              }}
            >
              {t('intakeReturnToQueue')}
            </OwButton>

            <Divider
              orientation="vertical"
              flexItem
              sx={{
                borderColor: OW09_VAR.borderSubtle,
                my: 0.75,
                display: { xs: 'none', sm: 'block' },
              }}
            />

            <Box sx={{ minWidth: 0 }}>
              <Typography
                variant="subtitle1"
                component="h1"
                sx={{
                  fontWeight: 700,
                  color: OW09_VAR.mainText,
                  lineHeight: 1.2,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {studioTitle}
              </Typography>
              <Typography
                variant="caption"
                className="tabular-nums"
                sx={{
                  color: OW09_VAR.secondaryText,
                  display: { xs: 'none', sm: 'block' },
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  mt: 0.15,
                }}
              >
                {studioSubtitle}
              </Typography>
            </Box>
          </Box>

          <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: 0.75, sm: 1.25 }, flexShrink: 0 }}>
            {view?.status === 'DRAFT' && (
              <>
                <IconButton
                  aria-label={tr('Save draft','খসড়া সংরক্ষণ')}
                  disabled={busy}
                  onClick={() => run(async () => { await saveAll(); setNotice(tr('Draft saved.','খসড়া সংরক্ষিত হয়েছে।')); })}
                  size="small"
                  sx={{
                    display: { xs: 'inline-flex', sm: 'none' },
                    width: 44,
                    height: 44,
                    border: `1px solid ${OW09_VAR.border}`,
                    borderRadius: `${OW09_RADIUS.control}px`,
                    color: OW09_VAR.mainText,
                    flexShrink: 0,
                  }}
                >
                  <SaveRoundedIcon fontSize="small" />
                </IconButton>
                <OwButton
                  intent="secondary"
                  size="small"
                  startIcon={<SaveRoundedIcon />}
                  disabled={busy}
                  onClick={() => run(async () => { await saveAll(); setNotice(tr('Draft saved.','খসড়া সংরক্ষিত হয়েছে।')); })}
                  sx={{
                    display: { xs: 'none', sm: 'inline-flex' },
                    whiteSpace: 'nowrap',
                    minHeight: 44,
                    px: 1.75,
                  }}
                >
                  {tr('Save draft','খসড়া সংরক্ষণ')}
                </OwButton>
                <OwButton
                  intent="text"
                  size="small"
                  disabled={busy}
                  onClick={() => setConfirmAction({ kind: 'reload' })}
                  sx={{
                    whiteSpace: 'nowrap',
                    display: { xs: 'none', md: 'inline-flex' },
                    minHeight: 44,
                  }}
                >
                  {tr('Reload saved draft','সংরক্ষিত খসড়া খুলুন')}
                </OwButton>
                <OwButton
                  intent="text"
                  size="small"
                  disabled={busy}
                  onClick={() => setConfirmAction({ kind: 'cancel' })}
                  sx={{
                    whiteSpace: 'nowrap',
                    display: { xs: 'none', lg: 'inline-flex' },
                    minHeight: 44,
                  }}
                >
                  {t('bdAssistedCancelDraft')}
                </OwButton>
              </>
            )}
            <IconButton
              aria-label={t('close')}
              data-testid="intake-close-studio"
              onClick={() => navigate('/bangladesh')}
              size="small"
              sx={{
                width: 44,
                height: 44,
                borderRadius: `${OW09_RADIUS.control}px`,
                color: OW09_VAR.secondaryText,
                '&:hover': {
                  color: OW09_VAR.mainText,
                  backgroundColor: OW09_VAR.surfaceSubtle,
                },
              }}
            >
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Box>
        </Box>

        {/* Thin 3px progress strip */}
        <Box
          role="progressbar"
          aria-valuemin={1}
          aria-valuemax={labels.length}
          aria-valuenow={step + 1}
          aria-label={t('intakeStepOfTotal', {
            current: formatNumber(step + 1),
            total: formatNumber(labels.length),
          })}
          sx={{
            width: '100%',
            height: 3,
            backgroundColor: OW09_VAR.borderSubtle,
          }}
        >
          <Box
            sx={{
              width: `${progressPct}%`,
              height: '100%',
              backgroundColor: OW09_VAR.primary,
              transition: 'width 240ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          />
        </Box>
      </Box>

      {/* Clean Horizontal Step Navigation Strip */}
      <Box
        component="nav"
        aria-label={t('navBdAssistedIntake')}
        sx={{
          flexShrink: 0,
          backgroundColor: OW09_VAR.surface,
          borderBottom: `1px solid ${OW09_VAR.borderSubtle}`,
        }}
      >
        <Box
          sx={{
            maxWidth: studioMaxWidth,
            mx: 'auto',
            px: { xs: '16px', sm: '32px' },
            display: 'flex',
            alignItems: 'center',
            gap: { xs: '6px', sm: OW09_SPACE.tightGap },
            overflowX: 'auto',
            scrollbarWidth: 'none',
            '&::-webkit-scrollbar': { display: 'none' },
            py: '12px',
            transition: 'max-width 180ms ease',
          }}
        >
          {labels.map((label, idx) => {
            const isActive = idx === step;
            const isCompleted = idx < step || (idx === 5 && (Boolean(receipt) || Boolean(view?.receiptId) || payment?.orderStatus === 'PAID'));
            const isClickable = Boolean(view) && (!isDraft ? idx === 5 : (idx >= 1 && idx < step) || (idx === step + 1 && step >= 1 && step < 4));

            return (
              <Box
                key={label}
                component="button"
                type="button"
                aria-current={isActive ? 'step' : undefined}
                disabled={!isClickable && !isActive}
                onClick={() => {
                  if (isActive || busy) return;
                  if (idx >= 1 && idx < step && isDraft) {
                    setStep(idx);
                  } else if (idx === step + 1 && step >= 1 && step < 4 && isDraft) {
                    void run(async () => { await saveAll(); setStep(idx); });
                  } else if (idx === 5 && !isDraft) {
                    setStep(5);
                  }
                }}
                sx={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  minHeight: 40,
                  gap: 0.75,
                  px: { xs: 1.25, sm: 1.75 },
                  py: 0.9,
                  borderRadius: `${OW09_RADIUS.control}px`,
                  border: 'none',
                  backgroundColor: isActive ? OW09_VAR.primaryActiveBg : 'transparent',
                  color: isActive
                    ? OW09_VAR.primary
                    : isCompleted
                      ? OW09_VAR.mainText
                      : OW09_VAR.secondaryText,
                  fontFamily: 'inherit',
                  fontSize: '0.84375rem',
                  fontWeight: isActive ? 700 : isCompleted ? 600 : 500,
                  lineHeight: 1.2,
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                  cursor: isClickable ? 'pointer' : 'default',
                  opacity: !isActive && !isCompleted && !isClickable ? 0.7 : 1,
                  transition: 'background-color 140ms ease, color 140ms ease',
                  '&:hover': isClickable && !isActive
                    ? { backgroundColor: OW09_VAR.surfaceSubtle, color: OW09_VAR.mainText }
                    : undefined,
                  '&:focus-visible': {
                    outline: `2px solid ${OW09_VAR.primary}`,
                    outlineOffset: -2,
                  },
                }}
              >
                {isCompleted && !isActive ? (
                  <CheckCircleRoundedIcon sx={{ fontSize: 15, color: OW09_VAR.primary }} />
                ) : (
                  <Box
                    component="span"
                    className="tabular-nums"
                    sx={{
                      width: 18,
                      height: 18,
                      borderRadius: '50%',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.6875rem',
                      fontWeight: 700,
                      backgroundColor: isActive ? OW09_VAR.primary : OW09_VAR.surfaceSubtle,
                      color: isActive ? '#FFFFFF' : OW09_VAR.secondaryText,
                    }}
                  >
                    {formatNumber(idx + 1)}
                  </Box>
                )}
                <span>{label}</span>
              </Box>
            );
          })}
        </Box>
      </Box>

      {/* Scrollable Centered Studio Workspace */}
      <Box
        ref={scrollContainerRef}
        sx={{
          flex: 1,
          overflowY: 'auto',
          WebkitOverflowScrolling: 'touch',
        }}
      >
        <Box
          sx={{
            maxWidth: studioMaxWidth,
            mx: 'auto',
            width: '100%',
            px: { xs: '16px', sm: '32px' },
            py: { xs: '20px', sm: '28px' },
            pb: { xs: '32px', sm: '48px' },
            transition: 'max-width 180ms ease',
          }}
        >
          {(error||draft.error||context.error||companies.error||methods.error) && (
            <Alert
              severity={isVersionConflict ? 'warning' : 'error'}
              sx={{ mb: 3 }}
              action={
                <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                  {isVersionConflict && view?.status === 'DRAFT' && (
                    <OwButton intent="secondary" size="small" onClick={() => setConfirmAction({ kind: 'reload' })}>
                      {tr('Reload saved draft','সংরক্ষিত খসড়া খুলুন')}
                    </OwButton>
                  )}
                  <OwButton
                    intent="text"
                    onClick={() => {
                      setError('');
                      void context.refetch();
                      if (caseId) void draft.refetch();
                      else void companies.refetch();
                    }}
                  >
                    {t('retry')}
                  </OwButton>
                </Box>
              }
            >
              {isVersionConflict
                ? t('connectedVersionConflictNotice')
                : tr('Request could not be completed. Check the saved version and retry.','অনুরোধ সম্পন্ন হয়নি। সংরক্ষিত সংস্করণ যাচাই করে আবার চেষ্টা করুন।')}{' '}{error}
            </Alert>
          )}
          {notice && <Alert severity="success" sx={{ mb: 3 }}>{notice}</Alert>}
          {(loading||context.isLoading) && <Alert severity="info" sx={{ mb: 3 }}>{t('loadingOptions')}</Alert>}

          {(!caseId || view) && (
            <>
              {/* Mobile / Tablet compact Company roster bar (< lg) */}
              {isTwoColumnActive && (
                <Box
                  data-testid="company-intake-context-bar"
                  sx={{
                    display: { xs: 'flex', lg: 'none' },
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 1.5,
                    mb: 2.5,
                    p: '14px 18px',
                    backgroundColor: OW09_VAR.surface,
                    border: `1px solid ${OW09_VAR.studioHairline}`,
                    borderRadius: `${OW09_RADIUS.card}px`,
                    boxShadow: OW09_VAR.cardShadow,
                  }}
                >
                  <Box sx={{ minWidth: 0 }}>
                    <Typography variant="subtitle2" sx={{ fontWeight: 700, color: OW09_VAR.mainText }}>
                      {selected?.legalName || t('intakeModeCompanyMeta')}
                    </Typography>
                    <Typography variant="caption" className="tabular-nums" sx={{ color: OW09_VAR.secondaryText }}>
                      {t('batchRosterTitle')} ({formatNumber(Math.max(1, connectedRosterItems.length))})
                    </Typography>
                  </Box>
                  <OwButton
                    intent="secondary"
                    size="small"
                    startIcon={<AddRoundedIcon />}
                    disabled={busy}
                    onClick={handleAddCompanyApplicant}
                  >
                    {t('batchAddApplicant')}
                  </OwButton>
                </Box>
              )}

              {/* Desktop lg+ collapsed roster restore bar */}
              {isTwoColumnActive && rosterCollapsed && (
                <Box
                  sx={{
                    display: { xs: 'none', lg: 'flex' },
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: OW09_SPACE.inlineGap,
                    mb: '20px',
                    px: '20px',
                    py: '12px',
                    backgroundColor: OW09_VAR.surface,
                    border: `1px solid ${OW09_VAR.studioHairline}`,
                    borderRadius: `${OW09_RADIUS.card}px`,
                    boxShadow: OW09_VAR.cardShadow,
                  }}
                >
                  <OwButton
                    intent="secondary"
                    size="small"
                    data-testid="roster-expand-bar-btn"
                    onClick={() => setRosterCollapsed(false)}
                  >
                    {t('intakeExpandRoster', { count: formatNumber(Math.max(1, connectedRosterItems.length)) })}
                  </OwButton>
                  <Typography variant="body2" sx={{ color: OW09_VAR.secondaryText, fontWeight: 500 }}>
                    {selected?.legalName || view?.reference}
                  </Typography>
                </Box>
              )}

              {/* Step 0: Apply as — Read-only selected path or selector & path-specific controls */}
              {step === 0 && (
                <OwSurfaceCard
                  title={t('applyAsHeading')}
                  subtitle={!pathChosen || editingMode ? t('applyAsSubtitle') : undefined}
                >
                  <Stack spacing="24px">
                    {pathChosen && !editingMode ? (
                      <Box
                        data-testid="apply-as-readonly-summary"
                        sx={{
                          p: OW09_SPACE.cardPad,
                          borderRadius: `${OW09_RADIUS.card}px`,
                          border: `1.5px solid ${OW09_VAR.primary}`,
                          backgroundColor: OW09_VAR.studioGuideBg,
                          display: 'flex',
                          flexWrap: 'wrap',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: OW09_SPACE.controlGap,
                        }}
                      >
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: '16px', minWidth: 0, flex: 1 }}>
                          <Box
                            aria-hidden="true"
                            sx={{
                              width: 48,
                              height: 48,
                              borderRadius: '12px',
                              backgroundColor: OW09_VAR.primary,
                              color: '#FFFFFF',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}
                          >
                            {!walkInMode ? (
                              <ApartmentRoundedIcon sx={{ fontSize: 24 }} />
                            ) : (
                              <PersonOutlineRoundedIcon sx={{ fontSize: 24 }} />
                            )}
                          </Box>
                          <Box sx={{ minWidth: 0 }}>
                            <Typography
                              variant="caption"
                              sx={{
                                color: OW09_VAR.primary,
                                fontWeight: 700,
                                letterSpacing: 0.4,
                                textTransform: 'uppercase',
                                display: 'block',
                              }}
                            >
                              {t('intakeSelectedPathLabel')}
                            </Typography>
                            <Typography
                              variant="subtitle1"
                              sx={{ fontWeight: 700, color: OW09_VAR.mainText, mt: '2px' }}
                            >
                              {!walkInMode ? t('applyAsCompanyTitle') : t('applyAsIndividualTitle')}
                            </Typography>
                            <Typography variant="body2" sx={{ color: OW09_VAR.secondaryText, mt: '2px' }}>
                              {!walkInMode ? t('applyAsCompanyDesc') : t('applyAsIndividualDesc')}
                            </Typography>
                          </Box>
                        </Box>

                        {!view && (
                          <OwButton
                            data-testid="apply-as-edit-mode-btn"
                            intent="secondary"
                            size="small"
                            startIcon={<EditOutlinedIcon sx={{ fontSize: '16px !important' }} />}
                            onClick={() => setEditingMode(true)}
                            sx={{ flexShrink: 0, whiteSpace: 'nowrap', backgroundColor: OW09_VAR.surface }}
                          >
                            {t('intakeEditPathAction')}
                          </OwButton>
                        )}
                      </Box>
                    ) : (
                      <Box id="fm02-submission-mode">
                        <ApplyAsSelector
                          value={pathChosen ? (walkInMode ? 'INDIVIDUAL_WALK_IN' : 'COMPANY_REPRESENTATIVE') : null}
                          disabled={busy}
                          onChange={mode => {
                            const nextSegment = mode === 'INDIVIDUAL_WALK_IN' ? 'individual' : 'company';
                            setPathChosen(true);
                            setEditingMode(false);
                            if (mode === 'INDIVIDUAL_WALK_IN') {
                              setWalkInMode(true);
                              setCreateNew(false);
                              setSelected(null);
                              setAuthority(false);
                            } else {
                              setWalkInMode(false);
                              setAuthority(false);
                              setConsent(false);
                            }
                            if (!caseId) {
                              navigate(`/bangladesh/assisted-intake/${nextSegment}`, { replace: true });
                            }
                          }}
                        />
                      </Box>
                    )}

                    {!pathChosen && (
                      <Alert severity="info">
                        {tr(
                          'Select Individual or Company to open the matching intake studio.',
                          'সংশ্লিষ্ট ইনটেক স্টুডিও খুলতে ব্যক্তিগত বা প্রতিষ্ঠান নির্বাচন করুন।',
                        )}
                      </Alert>
                    )}

                    {pathChosen && walkInMode && (
                      <Alert severity="info">
                        {tr(
                          'Self applications do not require a submitting company or agency license.',
                          'ব্যক্তিগত আবেদনে প্রতিষ্ঠান বা এজেন্সির লাইসেন্স প্রয়োজন নেই।',
                        )}
                      </Alert>
                    )}

                    {pathChosen && !walkInMode && (
                      <Box
                        sx={{
                          p: OW09_SPACE.cardPad,
                          borderRadius: `${OW09_RADIUS.control}px`,
                          backgroundColor: OW09_VAR.surfaceSubtle,
                          border: `1px solid ${OW09_VAR.studioHairline}`,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 2.5,
                        }}
                      >
                        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5 }}>
                          <OwButton
                            size="small"
                            intent={!createNew ? 'primary' : 'secondary'}
                            disabled={busy}
                            onClick={() => { setCreateNew(false); setAuthority(false); setConsent(false); }}
                          >
                            {tr('Existing company','বিদ্যমান প্রতিষ্ঠান')}
                          </OwButton>
                          <OwButton
                            size="small"
                            intent={createNew ? 'primary' : 'secondary'}
                            disabled={busy || !!profile}
                            onClick={() => { setCreateNew(true); setSelected(null); setAuthority(false); }}
                          >
                            {tr('Register company','প্রতিষ্ঠান নিবন্ধন')}
                          </OwButton>
                        </Box>

                        {!createNew && (
                          <>
                            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'flex-end' }}>
                              <Box sx={{ flex: 1, minWidth: 220 }}>
                                <OwTextField
                                  id="company-search"
                                  label={tr('Search company','প্রতিষ্ঠান খুঁজুন')}
                                  value={searchInput}
                                  onChange={e => setSearchInput(e.target.value)}
                                />
                              </Box>
                              <OwButton
                                intent="secondary"
                                onClick={() => {
                                  setSearch(searchInput.trim().slice(0, 128));
                                  setAfter(undefined);
                                  setSelected(null);
                                }}
                              >
                                {tr('Search','অনুসন্ধান')}
                              </OwButton>
                            </Box>
                            <OwSelectField
                              id="company"
                              label={t('labelSubmittingCompany')}
                              value={selected?.id ?? ''}
                              options={[
                                ...(selected && !(companies.data?.data ?? []).some(c => c.id === selected.id) ? [selected] : []),
                                ...(companies.data?.data ?? []),
                              ].map(c => ({ value: c.id, label: c.legalName + ' · ' + c.registrationNumber }))}
                              onChange={id => {
                                setSelected(companies.data?.data.find(c => c.id === id) ?? (selected?.id === id ? selected : null));
                                setAuthority(false);
                              }}
                              disabled={busy || companies.isLoading}
                            />
                            {(companies.data?.data.length ?? 0) >= 20 && (
                              <OwButton intent="text" onClick={() => { setAfter(companies.data?.data.at(-1)?.id); }}>
                                {tr('Next page','পরের পৃষ্ঠা')}
                              </OwButton>
                            )}
                            {selected && (
                              <Box
                                data-testid="selected-company-summary-card"
                                sx={{
                                  p: '16px 20px',
                                  borderRadius: `${OW09_RADIUS.control}px`,
                                  backgroundColor: OW09_VAR.surface,
                                  border: `1px solid ${OW09_VAR.studioHairline}`,
                                  display: 'grid',
                                  gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, 1fr)' },
                                  gap: '14px',
                                }}
                              >
                                <Box>
                                  <Typography variant="caption" sx={{ color: OW09_VAR.secondaryText, display: 'block' }}>
                                    {t('labelSubmittingCompany')}
                                  </Typography>
                                  <Typography variant="body2" sx={{ fontWeight: 700, mt: '2px' }}>
                                    {selected.legalName}
                                  </Typography>
                                </Box>
                                <Box>
                                  <Typography variant="caption" sx={{ color: OW09_VAR.secondaryText, display: 'block' }}>
                                    {t('intakeCompanyRegLabel')}
                                  </Typography>
                                  <Typography variant="body2" className="tabular-nums" sx={{ fontWeight: 600, mt: '2px' }}>
                                    {selected.registrationNumber}
                                  </Typography>
                                </Box>
                                <Box>
                                  <Typography variant="caption" sx={{ color: OW09_VAR.secondaryText, display: 'block' }}>
                                    {t('applicationsCountLabel')}
                                  </Typography>
                                  <Typography variant="body2" className="tabular-nums" sx={{ fontWeight: 600, color: OW09_VAR.primary, mt: '2px' }}>
                                    {t('companyContextLinkedCount', { count: formatNumber(selected.caseCount) })}
                                  </Typography>
                                </Box>
                              </Box>
                            )}
                          </>
                        )}

                        {createNew && (
                          <>
                            <Box sx={grid}>{profileRows.map(profileControl)}</Box>
                            {(['REGISTRATION', 'REP_AUTH'] as const).map(slot => (
                              <Box key={slot}>
                                <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>
                                  {slot === 'REGISTRATION'
                                    ? tr('Registration document','নিবন্ধন নথি')
                                    : tr('Representative authorization','প্রতিনিধির অনুমোদন')}
                                </Typography>
                                <input
                                  aria-label={slot}
                                  type="file"
                                  accept="application/pdf,image/jpeg,image/png"
                                  disabled={busy}
                                  onChange={e => { const f = e.target.files?.[0]; if (f) setRegistryFiles(p => ({ ...p, [slot]: f })); }}
                                />
                              </Box>
                            ))}
                            {consentInfo && (
                              <Box>
                                <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                                  {resolveLocalizedRecordLabel(locale, { en: consentInfo.titleEn, bn: consentInfo.titleBn })}
                                </Typography>
                                <Typography variant="body2" sx={{ mb: 1 }}>
                                  {resolveLocalizedRecordLabel(locale, { en: consentInfo.bodyEn, bn: consentInfo.bodyBn })}
                                </Typography>
                                <OwCheckboxField
                                  id="profile-consent"
                                  label={tr('Accept the published company consent','প্রকাশিত প্রতিষ্ঠানের সম্মতিতে সম্মতি দিন')}
                                  checked={consent}
                                  onChange={setConsent}
                                  disabled={busy}
                                />
                              </Box>
                            )}
                          </>
                        )}

                        <Typography variant="body2" sx={{ color: OW09_VAR.secondaryText }}>
                          {t('companySameFieldsNote')}
                        </Typography>
                      </Box>
                    )}

                    {pathChosen && (
                      <OwCheckboxField
                        id="authority"
                        label={walkInMode
                          ? tr('Applicant confirmed direct self-application authority','আবেদনকারী সরাসরি ব্যক্তিগত আবেদনের সম্মতি দিয়েছেন')
                          : tr('Representation is authorized for this individual application','এই ব্যক্তির আবেদনের প্রতিনিধিত্বের অনুমতি আছে')}
                        checked={authority}
                        onChange={setAuthority}
                        disabled={busy}
                      />
                    )}

                    <Divider sx={{ borderColor: OW09_VAR.borderSubtle }} />

                    <Box
                      sx={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: OW09_SPACE.inlineGap,
                      }}
                    >
                      <Typography variant="body2" sx={{ color: OW09_VAR.secondaryText }}>
                        <Box component="span" sx={{ color: OW09_VAR.mainText, fontWeight: 600 }}>
                          {t('programScopeLabel')}:
                        </Box>{' '}
                        {t('programScopeSummary')}
                      </Typography>
                      <Typography variant="caption" sx={{ color: OW09_VAR.secondaryText }}>
                        {t('intakeRoleDistinctionNotice')}
                      </Typography>
                    </Box>
                  </Stack>
                </OwSurfaceCard>
              )}

              {/* Steps 1–5: 2-Column Company Studio vs 1-Column Individual Studio */}
              {step >= 1 && (
                <Box
                  data-testid={isTwoColumnActive ? 'intake-two-column-layout' : 'intake-single-column-layout'}
                  sx={{
                    display: isTwoColumnActive ? { xs: 'block', lg: 'grid' } : 'block',
                    gridTemplateColumns:
                      isTwoColumnActive && !rosterCollapsed
                        ? { lg: 'minmax(0, 2fr) minmax(0, 3fr)' }
                        : { lg: 'minmax(0, 1fr)' },
                    gap: OW09_SPACE.sectionGap,
                    alignItems: 'start',
                  }}
                >
                  {/* Left Column (40%): Connected Company Applicants Roster Panel */}
                  {isTwoColumnActive && !rosterCollapsed && (
                    <Box
                      sx={{
                        display: { xs: 'none', lg: 'block' },
                        position: 'sticky',
                        top: 0,
                        minWidth: 0,
                      }}
                    >
                      <Box
                        data-testid="company-roster-panel"
                        sx={{
                          backgroundColor: OW09_VAR.surface,
                          border: `1px solid ${OW09_VAR.studioHairline}`,
                          borderRadius: `${OW09_RADIUS.card}px`,
                          boxShadow: OW09_VAR.cardShadow,
                          display: 'flex',
                          flexDirection: 'column',
                          overflow: 'hidden',
                          height: { lg: 'calc(100vh - 232px)' },
                          maxHeight: { lg: 820 },
                          minHeight: { lg: 440 },
                        }}
                      >
                        <Box
                          sx={{
                            px: '24px',
                            py: '20px',
                            borderBottom: `1px solid ${OW09_VAR.studioHairline}`,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '14px',
                            flexShrink: 0,
                          }}
                        >
                          <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px' }}>
                            <Box sx={{ minWidth: 0 }}>
                              <Box sx={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                                <Typography variant="h3" component="h2" sx={{ fontWeight: 700, color: OW09_VAR.mainText }}>
                                  {t('batchRosterTitle')}
                                </Typography>
                                <Box
                                  component="span"
                                  className="tabular-nums"
                                  sx={{
                                    px: '10px',
                                    py: '3px',
                                    borderRadius: '999px',
                                    backgroundColor: OW09_VAR.primarySoft,
                                    color: OW09_VAR.primary,
                                    fontSize: '0.78125rem',
                                    fontWeight: 600,
                                    whiteSpace: 'nowrap',
                                  }}
                                >
                                  {connectedRosterItems.length === 1
                                    ? t('batchApplicantOne', { count: formatNumber(connectedRosterItems.length) })
                                    : t('batchApplicantsCount', { count: formatNumber(Math.max(1, connectedRosterItems.length)) })}
                                </Box>
                              </Box>
                              <Typography variant="body2" sx={{ color: OW09_VAR.secondaryText, mt: '4px' }}>
                                {selected ? `${selected.legalName} · ${selected.registrationNumber}` : t('intakeModeCompanyMeta')}
                              </Typography>
                            </Box>
                            <IconButton
                              size="small"
                              data-testid="roster-collapse-toggle"
                              aria-label={t('intakeCollapseRoster')}
                              onClick={() => setRosterCollapsed(true)}
                              sx={{
                                width: 34,
                                height: 34,
                                borderRadius: '10px',
                                border: `1px solid ${OW09_VAR.studioHairline}`,
                                color: OW09_VAR.secondaryText,
                              }}
                            >
                              {rosterCollapsed ? (
                                <KeyboardArrowDownRoundedIcon fontSize="small" />
                              ) : (
                                <KeyboardArrowUpRoundedIcon fontSize="small" />
                              )}
                            </IconButton>
                          </Box>

                          <OwButton
                            intent="primary"
                            size="small"
                            startIcon={<AddRoundedIcon />}
                            disabled={busy}
                            data-testid="company-roster-add-applicant"
                            onClick={handleAddCompanyApplicant}
                            sx={{ alignSelf: 'flex-start', whiteSpace: 'nowrap', minHeight: 40, px: '16px' }}
                          >
                            {t('batchAddApplicant')}
                          </OwButton>
                        </Box>

                        <Collapse in={!rosterCollapsed} sx={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
                          <Box sx={{ flex: 1, overflowY: 'auto' }}>
                            {companyBatch.isLoading ? (
                              <Box sx={{ p: 3 }}>
                                <Typography variant="body2" sx={{ color: OW09_VAR.secondaryText }}>
                                  {t('loadingCompanyApplications')}
                                </Typography>
                              </Box>
                            ) : connectedRosterItems.length === 0 ? (
                              <Box sx={{ p: 3 }}>
                                <Typography variant="body2" sx={{ color: OW09_VAR.secondaryText }}>
                                  {view?.reference ?? tr('Company applicant','প্রতিষ্ঠানের আবেদনকারী')}
                                </Typography>
                              </Box>
                            ) : (
                              connectedRosterItems.map((item, idx) => {
                                const isActive = item.caseId === view?.caseId;
                                const typedName = `${snapshot.givenNames} ${snapshot.surname}`.trim();
                                const title = isActive && typedName ? typedName : item.applicantName;
                                return (
                                  <Box
                                    key={item.caseId}
                                    component="button"
                                    type="button"
                                    onClick={() => {
                                      if (!isActive) {
                                        void run(async()=>{
                                        if(view?.status==='DRAFT') await saveAll();
                                        navigate(`/bangladesh/assisted-intake/company/${item.caseId}`, {
                                          state: { selectedCompany: selected, selectedCompanyId: activeCompanyId },
                                        });
                                        });
                                      }
                                    }}
                                    sx={{
                                      width: '100%',
                                      textAlign: 'left',
                                      fontFamily: 'inherit',
                                      border: 'none',
                                      borderBottom: `1px solid ${OW09_VAR.borderSubtle}`,
                                      px: '24px',
                                      py: '16px',
                                      backgroundColor: isActive ? OW09_VAR.primaryActiveBg : OW09_VAR.surface,
                                      cursor: isActive ? 'default' : 'pointer',
                                      display: 'flex',
                                      flexDirection: 'column',
                                      gap: 0.75,
                                      '&:hover': isActive ? undefined : { backgroundColor: OW09_VAR.surfaceSubtle },
                                    }}
                                  >
                                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1 }}>
                                      <Typography variant="body2" sx={{ fontWeight: isActive ? 700 : 600, color: OW09_VAR.mainText }}>
                                        #{formatNumber(idx + 1)} · {title}
                                      </Typography>
                                      <OwStatusChip
                                        size="compact"
                                        tone={item.paidStatus === 'PAID' ? 'success' : 'warning'}
                                        label={formatStatusLabel(item.reviewStatus, locale)}
                                      />
                                    </Box>
                                    <Typography variant="caption" className="tabular-nums" sx={{ color: OW09_VAR.secondaryText }}>
                                      {item.reference}
                                    </Typography>
                                  </Box>
                                );
                              })
                            )}
                          </Box>
                        </Collapse>
                      </Box>
                    </Box>
                  )}

                  {/* Right Column (60%) / Single Column: Main Intake Step Form */}
                  <Box sx={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: OW09_SPACE.sectionGap }}>
                    {step === 1 && (
                      <Box sx={{ display: 'flex', flexDirection: 'column', gap: OW09_SPACE.sectionGap }}>
                        <OwSurfaceCard
                          title={t('bdAssistedStep2')}
                          collapsible
                          collapsed={Boolean(collapsedSections.identity)}
                          onToggleCollapsed={() => toggleSection('identity')}
                          collapseAriaLabel={t('intakeCollapseSection')}
                          expandAriaLabel={t('intakeExpandSection')}
                        >
                          <Box sx={grid}>{applicant.slice(0, 9).map(fieldControl)}</Box>
                        </OwSurfaceCard>

                        <OwSurfaceCard
                          title={tr('Passport details','পাসপোর্টের তথ্য')}
                          collapsible
                          collapsed={Boolean(collapsedSections.passport)}
                          onToggleCollapsed={() => toggleSection('passport')}
                          collapseAriaLabel={t('intakeCollapseSection')}
                          expandAriaLabel={t('intakeExpandSection')}
                        >
                          <Box sx={grid}>{applicant.slice(9, 17).map(fieldControl)}</Box>
                        </OwSurfaceCard>

                        <OwSurfaceCard
                          title={tr('Contact & residential address','যোগাযোগ ও আবাসিক ঠিকানা')}
                          collapsible
                          collapsed={Boolean(collapsedSections.contact)}
                          onToggleCollapsed={() => toggleSection('contact')}
                          collapseAriaLabel={t('intakeCollapseSection')}
                          expandAriaLabel={t('intakeExpandSection')}
                        >
                          <Box sx={grid}>
                            <Box sx={{ minWidth: 0 }}>
                              <OwSelectField
                                id="contact-route"
                                label={tr('Preferred contact route','পছন্দের যোগাযোগ মাধ্যম')}
                                value={contact}
                                options={[
                                  { value: 'EMAIL', label: tr('Email','ইমেইল') },
                                  { value: 'PHONE', label: tr('Phone','ফোন') },
                                ]}
                                onChange={v => {
                                  setContact(v as 'EMAIL' | 'PHONE');
                                  setConsent(false);
                                  setDirty(true);
                                }}
                                disabled={busy}
                                required
                                errorText={issueText('contactRoute')}
                              />
                            </Box>
                            {applicant.slice(17).map(fieldControl)}
                          </Box>
                        </OwSurfaceCard>
                      </Box>
                    )}

                    {step === 2 && (
                      <OwSurfaceCard
                        title={labels[2]}
                        collapsible
                        collapsed={Boolean(collapsedSections.employer)}
                        onToggleCollapsed={() => toggleSection('employer')}
                        collapseAriaLabel={t('intakeCollapseSection')}
                        expandAriaLabel={t('intakeExpandSection')}
                      >
                        <Box sx={grid}>{employer.map(fieldControl)}</Box>
                        <Box sx={{ mt: 3.5 }}>
                          <OwCheckboxField
                            id="representation"
                            label={tr('Authorized representative is acting','অনুমোদিত প্রতিনিধি আবেদন করছেন')}
                            checked={snapshot.representativeActing}
                            onChange={checked => {
                              setSnapshot(p => ({ ...p, representativeActing: checked }));
                              setConsent(false);
                              setDirty(true);
                            }}
                            disabled={busy}
                            errorText={issueText('representativeActing')}
                          />
                        </Box>
                      </OwSurfaceCard>
                    )}

                    {step === 3 && (() => {
                      const requiredSlotRows = slots.filter(s => s[3] && !(isIndividualCase &&
                        (s[0] === 'OW14-F02' || (s[0] === 'F-0264' && !snapshot.representativeActing))));
                      const optionalSlotRows = slots.filter(s => !requiredSlotRows.some(r => r[0] === s[0]));
                      const isSlotComplete = (id: string) => {
                        if (id === 'OW14-F02') {
                          return isIndividualCase
                            ? Boolean(view?.documents.some(d => d.fieldId === id && d.status === 'VERIFIED'))
                            : licenseReady;
                        }
                        return Boolean(view?.documents.some(d => d.fieldId === id && d.status === 'VERIFIED'));
                      };
                      const requiredReadyCount = requiredSlotRows.filter(([id]) => isSlotComplete(id)).length;
                      const optionalReadyCount = optionalSlotRows.filter(([id]) => isSlotComplete(id)).length;

                      const renderSlotCard = ([id, en, bn, isRequired]: readonly [string, string, string, boolean]) => {
                        const doc = view?.documents.find(d => d.fieldId === id);
                        const recorded = simRefs.filter(r => r.fieldId === id);
                        const latestRef = recorded.at(-1);
                        const lastRef = doc && !isIntakeAttachmentFile(doc) ? recorded.find(r => r.fileId === doc.fileId) : undefined;
                        const draftRef = refDrafts[id] ?? { reference: '', result: 'ACCEPTED' as SimulatedReferenceResult };
                        const optionalForSelf = isIndividualCase && (id === 'OW14-F02' || (id === 'F-0264' && !snapshot.representativeActing));
                        const err = issueText(id);
                        const chipTone: 'success' | 'danger' | 'warning' | 'neutral' =
                          Boolean(doc?.status === 'VERIFIED')
                            ? 'success'
                            : latestRef?.result === 'REJECTED' && !doc
                              ? 'danger'
                              : isRequired && !optionalForSelf
                                ? 'warning'
                                : 'neutral';
                        const chipLabel = lastRef
                          ? (lastRef.result === 'ACCEPTED' ? tr('Accepted','গৃহীত') : tr('Rejected','প্রত্যাখ্যাত'))
                          : doc
                            ? (isIntakeAttachmentFile(doc) ? tr('Uploaded','আপলোড হয়েছে') : tr('Reference recorded','রেফারেন্স সংরক্ষিত'))
                            : isRequired && !optionalForSelf
                              ? tr('Missing required','প্রয়োজনীয় নথি বাকি')
                              : tr('Optional','ঐচ্ছিক');

                        return (
                          <Box
                            key={id}
                            sx={{
                              p: '20px',
                              borderRadius: `${OW09_RADIUS.control}px`,
                              border: `1px solid ${err ? OW09_COLORS.danger : OW09_VAR.border}`,
                              backgroundColor: OW09_VAR.surface,
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '14px',
                            }}
                          >
                            <Box
                              sx={{
                                display: 'flex',
                                flexWrap: 'wrap',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: OW09_SPACE.inlineGap,
                              }}
                            >
                              <Box sx={{ minWidth: 0 }}>
                                <Typography variant="subtitle1" sx={{ fontWeight: 700, color: OW09_VAR.mainText }}>
                                  {tr(en, bn)}{optionalForSelf || !isRequired ? '' : ' *'}
                                </Typography>
                                {err ? (
                                  <Typography color="error" variant="body2" sx={{ mt: 0.25 }}>
                                    {err}
                                  </Typography>
                                ) : (
                                  <Typography variant="body2" sx={{ color: OW09_VAR.secondaryText, mt: 0.25 }}>
                                    {lastRef
                                      ? `${lastRef.result} · ${lastRef.reference}`
                                      : doc
                                        ? doc.filename
                                        : tr('No file attached yet','এখনও কোনো ফাইল সংযুক্ত হয়নি')}
                                  </Typography>
                                )}
                              </Box>
                              <OwStatusChip size="compact" tone={chipTone} label={chipLabel} />
                            </Box>

                            <IntakeAttachmentControl
                              fieldLabel={tr(en,bn)} document={doc} busy={busy} uploading={uploadingField===id}
                              error={attachmentErrors[id]} translate={tr}
                              onAttach={file=>void run(()=>attach(id,file))}
                              onDownload={document=>void run(()=>openDocument(document))}
                              onRemove={document=>setConfirmAction({kind:'remove',doc:document})}
                            />
                            {useOfficeIntake && !isIntakeAttachmentFile(doc) && (
                              <Box component="details">
                                <Box component="summary" sx={{cursor:'pointer',color:OW09_VAR.secondaryText,mb:1}}>
                                  {tr('Record a physical reference instead','এর পরিবর্তে সরাসরি যাচাইয়ের রেফারেন্স লিখুন')}
                                </Box>
                              <Stack spacing={1.5}>
                                {recorded.length > 0 && (
                                  <Stack spacing={1}>
                                    {recorded.map(r => (
                                      <Box
                                        key={r.fileId + r.reference}
                                        sx={{
                                          px: '14px',
                                          py: '10px',
                                          borderRadius: `${OW09_RADIUS.control}px`,
                                          backgroundColor: OW09_VAR.surfaceSubtle,
                                          border: `1px solid ${OW09_VAR.border}`,
                                          display: 'flex',
                                          alignItems: 'center',
                                          justifyContent: 'space-between',
                                          gap: 1.5,
                                          flexWrap: 'wrap',
                                        }}
                                      >
                                        <Typography
                                          variant="body2"
                                          className="tabular-nums"
                                          sx={{ fontWeight: 600, color: r.result === 'ACCEPTED' ? OW09_COLORS.success : OW09_COLORS.danger }}
                                        >
                                          {r.result} · {r.reference}
                                        </Typography>
                                      </Box>
                                    ))}
                                  </Stack>
                                )}
                                <Box
                                  sx={{
                                    display: 'grid',
                                    gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1fr) 170px auto' },
                                    gap: OW09_SPACE.inlineGap,
                                    alignItems: 'end',
                                  }}
                                >
                                  <Box sx={{ minWidth: 0 }}>
                                    <OwTextField
                                      id={'sim-ref-' + id}
                                      label={tr('Manual reference','ম্যানুয়াল রেফারেন্স')}
                                      value={draftRef.reference}
                                      disabled={busy}
                                      onChange={e => setRefDrafts(prev => ({ ...prev, [id]: { ...draftRef, reference: e.target.value } }))}
                                    />
                                  </Box>
                                  <Box sx={{ minWidth: 0 }}>
                                    <OwSelectField
                                      id={'sim-result-' + id}
                                      label={tr('Review result','যাচাই ফলাফল')}
                                      value={draftRef.result}
                                      disabled={busy}
                                      options={[{ value: 'ACCEPTED', label: 'ACCEPTED' }, { value: 'REJECTED', label: 'REJECTED' }]}
                                      onChange={v => setRefDrafts(prev => ({ ...prev, [id]: { ...draftRef, result: v as SimulatedReferenceResult } }))}
                                    />
                                  </Box>
                                  <OwButton
                                    intent="secondary"
                                    disabled={busy || !draftRef.reference.trim()}
                                    onClick={() => void run(() => recordSimRef(id as SimulatedIntakeSlot, doc?.fileId))}
                                    sx={{ minHeight: 44, whiteSpace: 'nowrap' }}
                                  >
                                    {lastRef ? tr('Replace reference','রেফারেন্স প্রতিস্থাপন') : tr('Record reference','রেফারেন্স সংরক্ষণ')}
                                  </OwButton>
                                </Box>
                              </Stack>
                              </Box>
                            )}
                          </Box>
                        );
                      };

                      return (
                        <OwSurfaceCard
                          title={labels[3]}
                          subtitle={tr('Attach supporting documents or record a physical reference after checking each document.','প্রতিটি নথি যাচাই করে ফাইল সংযুক্ত করুন অথবা সরাসরি যাচাইয়ের রেফারেন্স লিখুন।')}
                          collapsible
                          collapsed={Boolean(collapsedSections.documents)}
                          onToggleCollapsed={() => toggleSection('documents')}
                          collapseAriaLabel={t('intakeCollapseSection')}
                          expandAriaLabel={t('intakeExpandSection')}
                          headerActions={
                            <OwStatusChip
                              label={`${formatNumber(requiredReadyCount)}/${formatNumber(requiredSlotRows.length)} ${t('requiredLabel')} · ${formatNumber(optionalReadyCount)}/${formatNumber(optionalSlotRows.length)} ${t('optionalLabel')}`}
                              tone={requiredReadyCount === requiredSlotRows.length ? 'success' : 'warning'}
                              size="compact"
                            />
                          }
                        >
                          <Box sx={{ display: 'flex', flexDirection: 'column', gap: OW09_SPACE.sectionGap }}>
                            {useOfficeIntake && (
                              <Alert severity="info">
                                {tr(
                                  'Physically check each document before attaching it or recording its reference.',
                                  'ফাইল বা রেফারেন্স সংরক্ষণের আগে প্রতিটি নথি সরাসরি যাচাই করুন।',
                                )}
                              </Alert>
                            )}

                            <Box>
                              <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: '14px', color: OW09_VAR.mainText }}>
                                {tr('Required documents','বাধ্যতামূলক নথি')} ({formatNumber(requiredReadyCount)}/{formatNumber(requiredSlotRows.length)})
                              </Typography>
                              <Stack spacing="16px">
                                {requiredSlotRows.map(renderSlotCard)}
                              </Stack>
                            </Box>

                            <Divider sx={{ borderColor: OW09_VAR.borderSubtle }} />

                            <Box>
                              <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: '14px', color: OW09_VAR.mainText }}>
                                {tr('Optional attachments','ঐচ্ছিক সংযুক্তি')} ({formatNumber(optionalReadyCount)}/{formatNumber(optionalSlotRows.length)})
                              </Typography>
                              <Stack spacing="16px">
                                {optionalSlotRows.map(renderSlotCard)}
                              </Stack>
                            </Box>

                            {view && !isIndividualCase && (
                              <Box
                                sx={{
                                  p: '20px',
                                  borderRadius: `${OW09_RADIUS.control}px`,
                                  border: `1px solid ${OW09_VAR.border}`,
                                  backgroundColor: OW09_VAR.surfaceSubtle,
                                }}
                              >
                                <AgencyLicensePanel
                                  key={view.caseId + '-' + (view.officeAgencyLicense?.linkId ?? 'new') + '-' + (agencyDocument?.fileId ?? 'reuse')}
                                  view={view}
                                  busy={busy}
                                  onLink={choice => void run(() => linkLicense(choice))}
                                />
                              </Box>
                            )}
                          </Box>
                        </OwSurfaceCard>
                      );
                    })()}

                    {step === 4 && (() => {
                      const visibleRows = rows.filter(([f,,,, kind]) =>
                        !(f === 'otherPassportType' && snapshot.passportType !== 'OTHER') &&
                        !((kind === 'division' || kind === 'district') && snapshot.addressCountry !== 'BD'),
                      );
                      const applicantKeys = new Set(applicant.slice(0, 9).map(([name]) => name as string));
                      const passportAndContactKeys = new Set(applicant.slice(9).map(([name]) => name as string));
                      const groupOne = visibleRows.filter(([f]) => applicantKeys.has(f));
                      const groupTwo = visibleRows.filter(([f]) => passportAndContactKeys.has(f));
                      const groupThree = visibleRows.filter(([f]) => !applicantKeys.has(f) && !passportAndContactKeys.has(f));

                      const renderGroupList = (title: string, items: Row[], withDivider = false) => (
                        <Stack
                          spacing={1}
                          sx={withDivider ? { pl: { xs: 0, md: 3 }, borderLeft: { xs: 'none', md: `1px solid ${OW09_VAR.borderSubtle}` } } : undefined}
                        >
                          <Typography variant="caption" sx={{ fontWeight: 700, color: OW09_VAR.secondaryText, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                            {title}
                          </Typography>
                          {items.map(([f, id, en, bn]) => (
                            <Typography key={id} variant="body2" sx={{ color: OW09_VAR.mainText, overflowWrap: 'anywhere' }}>
                              <Box component="span" sx={{ color: OW09_VAR.secondaryText }}>{tr(en, bn)}:</Box>{' '}
                              <strong>{snapshot[f] || '—'}</strong>
                            </Typography>
                          ))}
                        </Stack>
                      );

                      return (
                        <OwSurfaceCard
                          title={labels[4]}
                          subtitle={t('reviewFeeSectionSubtitle')}
                          collapsible
                          collapsed={Boolean(collapsedSections.review)}
                          onToggleCollapsed={() => toggleSection('review')}
                          collapseAriaLabel={t('intakeCollapseSection')}
                          expandAriaLabel={t('intakeExpandSection')}
                        >
                          <Stack spacing={3}>
                            {view?.officeIntakeKind==='COMPANY' && <Stack spacing={1.5}>
                              <Typography variant="h6">{tr('Company fee breakdown','প্রতিষ্ঠানের ফির হিসাব')}</Typography>
                              {companyBatch.isError && <Alert severity="error">{tr('Unable to load company submission. Retry before submitting.','প্রতিষ্ঠানের আবেদন লোড হয়নি। জমা দেওয়ার আগে আবার চেষ্টা করুন।')}</Alert>}
                              {companyBatch.data?.members.map((member,index)=><Box key={member.caseId}
                                sx={{border:1,borderColor:'divider',borderRadius:1,p:1.5}}>
                                <Typography sx={{fontWeight:600}}>{index+1}. {member.name || tr('Pending applicant','অপেক্ষমাণ আবেদনকারী')} · {formatBdt(Number(member.amount))}</Typography>
                                <Typography variant="caption">{member.reference} · {formatStatusLabel(member.status,locale)}</Typography>
                                {member.caseId!==view.caseId && <OwButton size="small" intent="secondary" disabled={busy}
                                  onClick={()=>run(async()=>{await saveAll();navigate('/bangladesh/assisted-intake/company/'+member.caseId);})}>
                                  {tr('Review applicant','আবেদনকারী পর্যালোচনা করুন')}</OwButton>}
                              </Box>)}
                              {companyBatch.data && <Typography variant="h6">{tr('Total payable','মোট প্রদেয়')}: {formatBdt(Number(companyBatch.data.total))}</Typography>}
                            </Stack>}
                            {view && (
                              <Alert severity="info">
                                {t('versionHistoryTitle')}: Rev {view.revision} ({view.applicationVersionId}) · {t('intakeRoleDistinctionNotice')}
                              </Alert>
                            )}

                            <Box
                              sx={{
                                display: 'grid',
                                gridTemplateColumns: isTwoColumnActive && !rosterCollapsed ? '1fr' : { xs: '1fr', md: 'repeat(3, minmax(0, 1fr))' },
                                gap: OW09_SPACE.gridGap,
                                pb: 3,
                                borderBottom: `1px solid ${OW09_VAR.borderSubtle}`,
                              }}
                            >
                              {renderGroupList(tr('Applicant identity','আবেদনকারীর পরিচয়'), groupOne)}
                              {renderGroupList(tr('Passport details','পাসপোর্টের তথ্য'), groupTwo, !(isTwoColumnActive && !rosterCollapsed))}
                              {renderGroupList(tr('Employer & offer','নিয়োগকর্তা ও প্রস্তাব'), groupThree, !(isTwoColumnActive && !rosterCollapsed))}
                            </Box>

                            <Box>
                              <Typography variant="caption" sx={{ fontWeight: 700, color: OW09_VAR.secondaryText, textTransform: 'uppercase', letterSpacing: 0.5, display: 'block', mb: 1.5 }}>
                                {tr('Documents summary','নথির সারসংক্ষেপ')}
                              </Typography>
                              <Box
                                sx={{
                                  display: 'grid',
                                  gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' },
                                  gap: 1.5,
                                }}
                              >
                                {slots.map(([id, en, bn]) => {
                                  const latestRef=simRefs.filter(r=>r.fieldId===id).at(-1);
                                  const currentDoc = view?.documents.find(d => d.fieldId === id);
                                  const docName = isIntakeAttachmentFile(currentDoc) ? currentDoc?.filename : undefined;
                                  const summary = id === 'OW14-F02' && view?.officeAgencyLicense
                                    ? view.officeAgencyLicense.licenseNumber
                                    : docName ?? (latestRef && latestRef.fileId===currentDoc?.fileId
                                      ? `${latestRef.result} · ${latestRef.reference}`
                                      : '—');
                                  const isReady = (id === 'OW14-F02' && Boolean(view?.officeAgencyLicense)) || Boolean(currentDoc?.status==='VERIFIED');
                                  return (
                                    <Box
                                      key={id}
                                      sx={{
                                        px: '14px',
                                        py: '12px',
                                        borderRadius: `${OW09_RADIUS.control}px`,
                                        backgroundColor: OW09_VAR.surfaceSubtle,
                                        border: `1px solid ${OW09_VAR.border}`,
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                        gap: 1.5,
                                      }}
                                    >
                                      <Box sx={{ minWidth: 0 }}>
                                        <Typography variant="body2" sx={{ fontWeight: 600, color: OW09_VAR.mainText }}>
                                          {tr(en, bn)}
                                        </Typography>
                                        <Typography variant="caption" className="tabular-nums" sx={{ color: OW09_VAR.secondaryText, overflowWrap: 'anywhere' }}>
                                          {summary}
                                        </Typography>
                                      </Box>
                                      <OwStatusChip
                                        size="compact"
                                        tone={isReady ? 'success' : latestRef?.result === 'REJECTED' ? 'danger' : 'neutral'}
                                        label={isReady ? tr('Accepted','গৃহীত') : (latestRef?.result ?? '—')}
                                      />
                                    </Box>
                                  );
                                })}
                              </Box>
                            </Box>

                            {consentInfo && (
                              <Box
                                sx={{
                                  p: '20px',
                                  borderRadius: `${OW09_RADIUS.control}px`,
                                  border: `1px solid ${OW09_VAR.border}`,
                                  backgroundColor: OW09_VAR.studioGuideBg,
                                }}
                              >
                                <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 0.5 }}>
                                  {resolveLocalizedRecordLabel(locale, { en: consentInfo.titleEn, bn: consentInfo.titleBn })}
                                </Typography>
                                <Typography variant="body2" sx={{ color: OW09_VAR.secondaryText, mb: 1.5 }}>
                                  {resolveLocalizedRecordLabel(locale, { en: consentInfo.bodyEn, bn: consentInfo.bodyBn })}
                                </Typography>
                                <OwCheckboxField
                                  id="intake-consent"
                                  label={isIndividualCase ? tr('Accept the published application consent','প্রকাশিত আবেদনের সম্মতিতে সম্মতি দিন') : tr('Confirm consent and review for every applicant in this company submission','এই প্রতিষ্ঠানের সব আবেদনকারীর পর্যালোচনা ও সম্মতি নিশ্চিত করুন')}
                                  checked={consent}
                                  onChange={setConsent}
                                  disabled={busy}
                                />
                              </Box>
                            )}
                          </Stack>
                        </OwSurfaceCard>
                      );
                    })()}

                    {step === 5 && (
                      <OwSurfaceCard title={labels[5]}>
                        {companyBatch.data && <Stack spacing={1} sx={{mb:2}}>
                          <Typography variant="h6">{tr('Company payment','প্রতিষ্ঠানের পেমেন্ট')}</Typography>
                          {companyBatch.data.members.map(m=><Box key={m.caseId}>
                            <Typography>{m.name || m.reference} · {formatBdt(Number(m.amount))}</Typography>
                            {payment?.orderStatus==='PAID' && <OwButton intent="secondary" size="small" disabled={busy}
                              onClick={()=>run(()=>requestSimulatedAccess(false,m.caseId))}>{tr('Get applicant access code','আবেদনকারীর অ্যাক্সেস কোড আনুন')}</OwButton>}
                          </Box>)}
                          <Typography sx={{fontWeight:700}}>{tr('Total payable','মোট প্রদেয়')}: {formatBdt(Number(companyBatch.data.total))}</Typography>
                        </Stack>}
                        <Alert severity="info" sx={{ mb: 3 }}>{t('feeSimulationDisclaimer')}</Alert>
                        {receipt || view?.receiptId || payment?.orderStatus === 'PAID' ? (
                          <>
                            <Alert severity="success" sx={{ mb: 2 }}>
                              {receipt ? receipt.receiptRef + ' · ' + receipt.total + ' ' + receipt.currency : tr('Payment receipt issued.','পেমেন্ট রসিদ ইস্যু হয়েছে।')}
                            </Alert>
                            <Stack spacing={2} sx={{ mb: 2 }} data-testid="connected-simulated-access-handoff">
                                {simAccess && view && (simAccess.caseId === view.caseId || companyBatch.data?.members.some(m=>m.caseId===simAccess.caseId)) && (
                                  <Box sx={{ p: 2.5, borderRadius: `${OW09_RADIUS.control}px`, backgroundColor: OW09_VAR.studioGuideBg, border: `1px solid ${OW09_VAR.primary}` }}>
                                    <Typography variant="caption" sx={{ color: OW09_VAR.secondaryText, display: 'block' }}>
                                      {tr('Applicant login code for this paid case (valid 24 hours; cleared on navigation/logout)','এই পরিশোধিত কেসের আবেদনকারী লগইন কোড (২৪ ঘণ্টা বৈধ; প্রস্থান বা লগআউটে মুছে যাবে)')}
                                    </Typography>
                                    <Typography variant="body2" sx={{ mt: 0.5 }}>
                                      <strong>{tr('Receipt','রসিদ')}:</strong> {receipt?.receiptRef ?? simAccess.receipt}
                                    </Typography>
                                    <Typography data-testid="connected-simulated-login-code" variant="h1" component="div" className="tabular-nums" sx={{ fontSize: '2rem', lineHeight: 1.2, fontWeight: 800, letterSpacing: 4, color: OW09_VAR.primary, mt: 0.5 }}>
                                      {simAccess.loginCode}
                                    </Typography>
                                    <Typography variant="caption" sx={{ color: OW09_VAR.secondaryText }}>
                                      {tr('Expires','মেয়াদ শেষ')}: {simAccess.expiresAt}
                                    </Typography>
                                  </Box>
                                )}
                                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5 }}>
                                  <OwButton intent="primary" disabled={busy} onClick={() => run(() => requestSimulatedAccess(false))}>
                                    {simAccess ? tr('Retry code lookup','কোড পুনরায় আনুন') : tr('Get access code','অ্যাক্সেস কোড আনুন')}
                                  </OwButton>
                                  {simAccess && (
                                    <OwButton intent="secondary" disabled={busy} onClick={() => run(() => requestSimulatedAccess(true))}>
                                      {tr('Issue replacement code','নতুন প্রতিস্থাপিত কোড ইস্যু করুন')}
                                    </OwButton>
                                  )}
                                </Box>
                                <Alert severity="info">
                                  {simAccess
                                    ? tr('Staff provide the receipt and 6-digit login code directly to the applicant.','স্টাফ রসিদ ও ৬-সংখ্যার লগইন কোড সরাসরি আবেদনকারীকে দেবেন।')
                                    : tr('The server issues the code after simulated payment settles. Select Get access code if it is not shown.','অনুকরণ পেমেন্ট সম্পন্ন হলে সার্ভার কোড ইস্যু করে। কোড না দেখালে অ্যাক্সেস কোড আনুন নির্বাচন করুন।')}
                                </Alert>
                            </Stack>
                            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5 }}>
                              {view?.officeIntakeKind === 'COMPANY' && !view.submissionId && (
                                <OwButton
                                  intent="secondary"
                                  startIcon={<PersonAddAlt1RoundedIcon />}
                                  disabled={busy}
                                  onClick={handleAddCompanyApplicant}
                                >
                                  {tr('Add next applicant','পরবর্তী আবেদনকারী যোগ করুন')}
                                </OwButton>
                              )}
                              <OwButton intent="secondary" disabled={busy} onClick={() => navigate('/bangladesh')}>
                                {tr('Return to applications','আবেদনের তালিকায় ফিরুন')}
                              </OwButton>
                              {!receipt && (
                                <OwButton
                                  intent="secondary"
                                  disabled={busy}
                                  onClick={() => run(async () => {
                                    if (!view) return;
                                    const res = (await (
                                      useOfficeIntake
                                        ? client.intakeCommand<{ receiptRef: string; total: string; currency: string }>(view.caseId, { operation: 'A14', args: { locale: lang } })
                                        : client.readReceipt(view.caseId, lang)
                                    )).data;
                                    const valid = extractValidReceipt(res);
                                    if (!valid) throw Error('INVALID_RESPONSE');
                                    setReceipt(valid);
                                  })}
                                >
                                  {tr('View receipt','রসিদ দেখুন')}
                                </OwButton>
                              )}
                            </Box>
                          </>
                        ) : !payment && (view?.allowedActions.includes('A09') || companyBatch.data?.state==='SUBMITTED') ? (
                          <OwButton loading={busy} onClick={() => run(startPayment)}>{tr('Create simulated order','অনুকরণভিত্তিক অর্ডার তৈরি করুন')}</OwButton>
                        ) : !payment ? (
                          <Alert severity="info">{tr('No payment action is available for this status.','এই অবস্থায় পেমেন্ট কার্যক্রম উপলভ্য নেই।')}</Alert>
                        ) : (
                          <Stack spacing={2}>
                            <Typography><strong>{t('feeTotalPerApplicantLabel')}:</strong> {payment.total + ' ' + payment.currency + ' · ' + payment.orderStatus}</Typography>
                            {payment.orderStatus === 'FAILED' && <Alert severity="error">{t('paymentFailedNoCodeNotice')}</Alert>}
                            {companyBatch.data && ['EXPIRED','CANCELLED'].includes(payment.orderStatus) &&
                              <OwButton intent="primary" disabled={busy} onClick={()=>run(startPayment)}>
                                {tr('Create replacement order','নতুন পেমেন্ট অর্ডার তৈরি করুন')}
                              </OwButton>}
                            {payment.allowedActions.includes('A10') && payment.orderStatus !== 'PENDING' && payment.orderStatus !== 'PAID' && (
                              <>
                                <OwSelectField
                                  id="payment-group"
                                  label={tr('Payment group','পেমেন্টের ধরন')}
                                  value={paymentGroup}
                                  options={['MOBILE', 'BANKING', 'CARD', 'BRANCH'].map(x => ({ value: x, label: x }))}
                                  onChange={v => { setPaymentGroup(v as typeof paymentGroup); setPaymentMethod(''); }}
                                  disabled={busy}
                                />
                                <OwSelectField
                                  id="payment-method"
                                  label={tr('Simulated method','অনুকরণভিত্তিক পদ্ধতি')}
                                  value={paymentMethod}
                                  options={(methods.data?.data.items ?? []).filter(x => x.enabled).map(x => ({ value: x.code, label: x.label }))}
                                  onChange={setPaymentMethod}
                                  disabled={busy || methods.isLoading}
                                />
                                <Box>
                                  <OwButton
                                    loading={busy}
                                    disabled={!canRunSimulatedPayment(payment,paymentMethod)}
                                    onClick={() => run(simulate)}
                                  >
                                    {tr('Simulate payment','পেমেন্ট অনুকরণ করুন')}
                                  </OwButton>
                                </Box>
                              </>
                            )}
                            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5 }}>
                              <OwButton intent="secondary" disabled={busy} onClick={() => run(refreshPayment)}>{tr('Refresh payment status','পেমেন্টের অবস্থা হালনাগাদ')}</OwButton>
                              {payment.attempt && payment.allowedActions.includes('A11') && (
                                <OwButton
                                  intent="text"
                                  disabled={busy}
                                  onClick={() => run(async () => {
                                    const cancelArgs = { expectedVersion: payment.revision, requestKey: key('cancel-payment', [payment.orderId, payment.revision]) };
                                    const updated = (await (
                                      isCandidateSim && view
                                        ? client.intakeCommand<OfficePaymentView>(view.caseId, { operation: 'A11', resourceId: payment.attempt!.attemptId, args: cancelArgs })
                                        : client.cancelPayment(payment.attempt!.attemptId, cancelArgs)
                                    )).data;
                                    invalidateQueue();
                                    setPayment(updated);
                                  })}
                                >
                                  {tr('Cancel pending attempt','অপেক্ষমাণ প্রচেষ্টা বাতিল করুন')}
                                </OwButton>
                              )}
                            </Box>
                          </Stack>
                        )}
                      </OwSurfaceCard>
                    )}
                  </Box>
                </Box>
              )}
            </>
          )}
        </Box>
      </Box>

      {/* Sticky Bottom Studio Navigation Footer for Steps 0–4 */}
      {step < 5 && (!caseId || view) && (
        <Box
          component="footer"
          sx={{
            flexShrink: 0,
            backgroundColor: OW09_VAR.surface,
            borderTop: `1px solid ${OW09_VAR.borderSubtle}`,
          }}
        >
          <Box
            sx={{
              maxWidth: studioMaxWidth,
              mx: 'auto',
              width: '100%',
              px: { xs: '16px', sm: '32px' },
              py: '16px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: OW09_SPACE.controlGap,
              transition: 'max-width 180ms ease',
            }}
          >
            <Typography
              variant="body2"
              className="tabular-nums"
              sx={{
                display: { xs: 'none', sm: 'block' },
                color: OW09_VAR.secondaryText,
                fontWeight: 500,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {t('intakeStepOfTotal', {
                current: formatNumber(step + 1),
                total: formatNumber(labels.length),
              })}
              {` · ${labels[step] ?? ''}`}
            </Typography>

            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: { xs: 'space-between', sm: 'flex-end' },
                gap: 1.25,
                width: { xs: '100%', sm: 'auto' },
                flexShrink: 0,
              }}
            >
              <OwButton
                intent="secondary"
                startIcon={<ArrowBackRoundedIcon />}
                disabled={busy || step <= 1}
                onClick={() => setStep(s => s - 1)}
                sx={{ whiteSpace: 'nowrap', minHeight: 40 }}
              >
                {t('back')}
              </OwButton>

              {step === 0 ? (
                <OwButton
                  data-testid="connected-create-intake-btn"
                  intent="primary"
                  endIcon={<ArrowForwardRoundedIcon />}
                  loading={busy}
                  disabled={!pathChosen || !authority || !context.data || (!walkInMode && !createNew && !selected)}
                  onClick={() => run(startCase)}
                  sx={{ whiteSpace: 'nowrap', minHeight: 40 }}
                >
                  {walkInMode
                    ? tr('Create individual draft','ব্যক্তিগত খসড়া তৈরি করুন')
                    : tr('Create company applicant draft','প্রতিষ্ঠানের আবেদনকারীর খসড়া তৈরি করুন')}
                </OwButton>
              ) : view?.status === 'DRAFT' ? (
                step < 4 ? (
                  <OwButton
                    intent="primary"
                    endIcon={<ArrowForwardRoundedIcon />}
                    data-testid="intake-next-step-btn"
                    loading={busy}
                    onClick={() => run(async () => {
                      const currentStep = Math.min(step, 3) as 1 | 2 | 3;
                      const currentStepIssues = issues.filter(issue => issue.step <= currentStep);
                      if (currentStepIssues.length) {
                        setAttempted(true);
                        setStep(currentStepIssues[0].step);
                        const field = currentStepIssues[0].field;
                        expandSectionForField(field);
                        focusIntakeField(field);
                        throw new IntakeFieldValidationError();
                      }
                      await saveAll();
                      setStep(s => s + 1);
                    })}
                    sx={{ whiteSpace: 'nowrap', minHeight: 40 }}
                  >
                    {tr('Save and continue','সংরক্ষণ করে এগিয়ে যান')}
                  </OwButton>
                ) : (
                  <OwButton
                    intent="primary"
                    startIcon={<CheckCircleRoundedIcon />}
                    loading={busy}
                    disabled={!consent || (!isIndividualCase && !companyBatch.data)}
                    onClick={() => run(finalize)}
                    sx={{ whiteSpace: 'nowrap', minHeight: 40 }}
                  >
                    {isIndividualCase ? tr('Submit application','আবেদন জমা দিন') : tr('Submit company application','প্রতিষ্ঠানের আবেদন জমা দিন')}
                  </OwButton>
                )
              ) : null}
            </Box>
          </Box>
        </Box>
      )}

      <OwConfirmDialog
        open={!!confirmAction}
        onClose={() => setConfirmAction(null)}
        onConfirm={confirmedAction}
        title={tr('Confirm action','কার্যক্রম নিশ্চিত করুন')}
        description={confirmAction?.kind === 'reload'
          ? tr('Reloading discards unsaved changes.','আবার খুললে অসংরক্ষিত পরিবর্তন হারাবে।')
          : confirmAction?.kind === 'remove'
            ? tr('Remove this document from the draft?','খসড়া থেকে এই নথি সরাবেন?')
            : tr('Cancel this draft?','এই খসড়া বাতিল করবেন?')}
        confirmLabel={tr('Confirm','নিশ্চিত করুন')}
        cancelLabel={tr('Cancel','বাতিল')}
        intent="danger"
        loading={busy}
      />
    </Box>
  );
};
