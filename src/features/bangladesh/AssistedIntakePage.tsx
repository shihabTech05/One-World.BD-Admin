import React, { useEffect, useMemo, useRef, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { adminApi, companySubmissionFixture } from '../../api/endpoints/adminApi';
import { createScopedQueryKey, createScopedQueryPrefix } from '../../api/client/queryKeys';
import type {
  ApplicationIntakeSnapshot,
  BangladeshApplicationRecord,
  SubmissionMode,
  UploadedFileSlotRecord,
} from '../../api/contracts/types';
import ApartmentRoundedIcon from '@mui/icons-material/ApartmentRounded';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import PersonAddAlt1RoundedIcon from '@mui/icons-material/PersonAddAlt1Rounded';
import PersonOutlineRoundedIcon from '@mui/icons-material/PersonOutlineRounded';
import SaveRoundedIcon from '@mui/icons-material/SaveRounded';
import { OwButton } from '../../design-system/components/OwButton';
import { OwStatusChip } from '../../design-system/components/OwStatusChip';
import { OwSurfaceCard } from '../../design-system/components/OwSurfaceCard';
import { OW09_COLORS, OW09_LAYOUT, OW09_RADIUS, OW09_SPACE } from '../../design-system/tokens/ow09Tokens';
import {
  OwDocumentPreview,
  type DocumentPreviewMetadata,
} from '../../shared/documents/OwDocumentPreview';
import { OwDocumentUploader } from '../../shared/documents/OwDocumentUploader';
import { useNotification } from '../../shared/feedback/NotificationContext';
import { OwAutocompleteField } from '../../shared/forms/OwAutocompleteField';
import { OwCheckboxField } from '../../shared/forms/OwCheckboxField';
import { OwDateField } from '../../shared/forms/OwDateField';
import { OwRadioGroupField } from '../../shared/forms/OwRadioGroupField';
import { OwSelectField } from '../../shared/forms/OwSelectField';
import { OwTextField } from '../../shared/forms/OwTextField';
import { OwConfirmDialog } from '../../shared/overlays/OwConfirmDialog';
import { useLocalization } from '../../localization/LocalizationContext';
import { resolveLocalizedErrorMessage } from '../../localization/errorMessages';
import { formatStatusLabel, resolveLocalizedRecordLabel } from '../../utilities/formatters';
import { OwEmptyState } from '../../design-system/components/OwEmptyState';
import { useAuth } from '../authentication/AuthContext';
import { canPerformAction } from '../authentication/permissions';
import { validateFullApplicationIntake } from '../../utilities/validation';
import { getAppEnvironment } from '../../app/configuration/env';
import { ConnectedAssistedIntakePage } from './ConnectedAssistedIntakePage';
import {
  buildPerApplicantFeeBreakdown,
  summarizeDocumentSlots,
} from './intakePaymentRules';
import { ApplyAsSelector } from './ApplyAsSelector';
import {
  PerApplicantFeeBreakdownCard,
  SimulationCitizenAccessCard,
} from './SimulationCitizenAccessCard';
import {
  createEmptyApplicantSlot,
  removeApplicantSlot,
  type CompanyApplicantSlot,
} from './companyBatchState';
import { CompanyApplicantBar, CompanyApplicantRosterPanel } from './CompanyBatchPanel';
import { CompanySubmissionSummary } from './CompanySubmissionSummary';
import { reviewCompanySubmission } from './companySubmission';

const DEFAULT_SNAPSHOT: ApplicationIntakeSnapshot = {
  destinationCountry: 'Serbia',
  serviceType: 'Serbia Employment Verification',
  employmentBasis: 'Direct Employer Contract',
  givenNames: '',
  surname: '',
  surnameAtBirth: '',
  nameInBangla: '',
  dateOfBirth: '',
  placeOfBirth: '',
  countryOfBirth: 'Bangladesh',
  currentNationalities: 'Bangladeshi',
  nationalityAtBirth: 'Bangladeshi',
  passportType: 'ORDINARY',
  otherPassportType: '',
  passportNumber: '',
  passportIssuingCountry: 'Bangladesh',
  passportIssuingAuthority: 'Department of Immigration & Passports (DIP)',
  placeOfPassportIssue: 'Dhaka',
  passportIssueDate: '',
  passportExpiryDate: '',
  contactRoute: 'PHONE',
  applicantMobile: '',
  applicantEmail: '',
  addressType: 'PERMANENT',
  addressCountry: 'Bangladesh',
  division: 'Dhaka',
  district: 'Dhaka',
  postalCode: '',
  addressLine: '',
  employerLegalName: '',
  employerRegistrationNumber: '',
  employerTaxIdentifier: '',
  employerRegisteredAddress: '',
  employerContactPerson: '',
  employerContactPhone: '',
  employerContactEmail: '',
  jobTitle: '',
  monthlySalary: '',
  salaryCurrency: 'EUR',
  representativeActing: false,
  applicationComments: '',
};

const PAYMENT_METHODS: Record<'MOBILE_BANKING' | 'CARD' | 'INTERNET_BANKING', string[]> = {
  MOBILE_BANKING: ['bKash (Simulated)', 'Nagad (Simulated)', 'Rocket (Simulated)'],
  CARD: ['Visa / Mastercard (Simulated)', 'DBBL Nexus (Simulated)'],
  INTERNET_BANKING: ['Citytouch (Simulated)', 'BRAC Bank Astha (Simulated)'],
};

/**
 * SC06–SC13 — Complete Citizen-Parity 6-Step Assisted Intake Wizard (FM02–FM07 + FM32).
 * Covers ADM-14 through ADM-20: full field parity, real file staging, draft save/reopen/cancel,
 * consent-gated finalization (A08), and approved simulated payment + receipt (A09–A14).
 */
export const AssistedIntakePage: React.FC = () =>
  getAppEnvironment().dataMode === 'connected' ? <ConnectedAssistedIntakePage /> : <LegacyAssistedIntakePage />;

const LegacyAssistedIntakePage: React.FC = () => {
  const { caseId: routeCaseId } = useParams();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const { t, locale, formatBdt, formatDateTime, formatNumber } = useLocalization();
  const ct = (en:string,bn:string,sr:string) => resolveLocalizedRecordLabel(locale,{en,bn,sr});
  const { session } = useAuth();
  const { notify } = useNotification();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const canCreateAssisted = canPerformAction({
    session,
    action: 'BD_ASSISTED_CREATE',
    requiredOffice: 'BD',
  });

  const preselectedCompanyId =
    searchParams.get('companyId') ??
    (location.state as { selectedCompanyId?: string } | null)?.selectedCompanyId ??
    '';
  const pathMode: 'individual' | 'company' | null = location.pathname.includes('/assisted-intake/company')
    ? 'company'
    : location.pathname.includes('/assisted-intake/individual')
      ? 'individual'
      : null;
  const requestedMode = searchParams.get('mode');
  const resolvedModeFromUrl: 'individual' | 'company' | null =
    pathMode ??
    (requestedMode === 'company' || Boolean(preselectedCompanyId)
      ? 'company'
      : requestedMode === 'individual'
        ? 'individual'
        : null);
  const hasExplicitModeParam = Boolean(resolvedModeFromUrl) || Boolean(routeCaseId);
  const initialSubmissionMode: SubmissionMode =
    resolvedModeFromUrl === 'company'
      ? 'COMPANY_REPRESENTATIVE'
      : 'INDIVIDUAL_WALK_IN';

  const [activeStep, setActiveStep] = useState(0);
  const [draftCaseId, setDraftCaseId] = useState<string | undefined>(routeCaseId);
  const [draftRecord, setDraftRecord] = useState<BangladeshApplicationRecord | null>(null);
  const [submissionMode, setSubmissionMode] = useState<SubmissionMode>(initialSubmissionMode);
  const [hasChosenPath, setHasChosenPath] = useState<boolean>(hasExplicitModeParam);
  const [editingSubmissionMode, setEditingSubmissionMode] = useState(!hasExplicitModeParam);
  const [rosterCollapsed, setRosterCollapsed] = useState(false);
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>(preselectedCompanyId);
  const [recruitingAgencyName, setRecruitingAgencyName] = useState<string>('');
  const [recruitingAgencyLicenseNumber, setRecruitingAgencyLicenseNumber] = useState<string>('');
  const [snapshot, setSnapshot] = useState<ApplicationIntakeSnapshot>(DEFAULT_SNAPSHOT);
  const [documents, setDocuments] = useState<UploadedFileSlotRecord[]>([]);
  const [consentAccepted, setConsentAccepted] = useState(false); // K01 default unchecked
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [cancelDraftOpen, setCancelDraftOpen] = useState(false);
  const [showIndividualAgency, setShowIndividualAgency] = useState(false);

  // Canonicalize legacy ?mode= or ?companyId= launches to dedicated /individual or /company path and sync sidebar launches
  useEffect(() => {
    if (routeCaseId) {
      setHasChosenPath(true);
      return;
    }
    if (!pathMode && resolvedModeFromUrl) {
      const qs = preselectedCompanyId ? `?companyId=${encodeURIComponent(preselectedCompanyId)}` : '';
      navigate(`/bangladesh/assisted-intake/${resolvedModeFromUrl}${qs}`, {
        replace: true,
        state: location.state,
      });
      return;
    }
    if (pathMode === 'company') {
      setSubmissionMode('COMPANY_REPRESENTATIVE');
      setHasChosenPath(true);
      setEditingSubmissionMode(false);
      if (preselectedCompanyId) {
        setSelectedCompanyId(preselectedCompanyId);
      }
      setErrors((prev) => {
        if (!prev.submissionMode) return prev;
        const copy = { ...prev };
        delete copy.submissionMode;
        return copy;
      });
      setActiveStep(0);
    } else if (pathMode === 'individual') {
      setSubmissionMode('INDIVIDUAL_WALK_IN');
      setHasChosenPath(true);
      setEditingSubmissionMode(false);
      setSelectedCompanyId('');
      setErrors((prev) => {
        if (!prev.submittingCompanyId && !prev.submissionMode) return prev;
        const copy = { ...prev };
        delete copy.submittingCompanyId;
        delete copy.submissionMode;
        return copy;
      });
      setActiveStep(0);
    } else {
      setHasChosenPath(false);
      setEditingSubmissionMode(true);
      setSelectedCompanyId('');
      setActiveStep(0);
    }
  }, [pathMode, resolvedModeFromUrl, preselectedCompanyId, routeCaseId, navigate, location.state]);

  // FM07 Simulated Payment controls & idempotency guard
  const [paymentChannel, setPaymentChannel] = useState<'ONLINE' | 'BRANCH'>('ONLINE');
  const [paymentGroup, setPaymentGroup] = useState<'MOBILE_BANKING' | 'CARD' | 'INTERNET_BANKING'>(
    'MOBILE_BANKING',
  );
  const [paymentMethod, setPaymentMethod] = useState('bKash (Simulated)');
  const [receiptPreview, setReceiptPreview] = useState<DocumentPreviewMetadata | null>(null);
  const paymentAttemptKeyRef = useRef<{ caseId: string; attemptSeed: number; key: string } | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const slotCounterRef = useRef(1);
  const initialSlotIdRef = useRef('slot-1');
  const [activeSlotId, setActiveSlotId] = useState<string>(initialSlotIdRef.current);
  const [companySubmissionId, setCompanySubmissionId] = useState(() => 'SUB-' + crypto.randomUUID());
  const companyPaymentKey = useRef<string | null>(null);
  const [companySlots, setCompanySlots] = useState<CompanyApplicantSlot[]>(() => [
    createEmptyApplicantSlot({
      slotId: initialSlotIdRef.current,
      snapshot: DEFAULT_SNAPSHOT,
      activeStep: 0,
    }),
  ]);

  const { data: companiesData } = useQuery({
    queryKey: createScopedQueryKey(session, 'bangladesh', 'companies-selector'),
    queryFn: () => adminApi.listBangladeshCompanies(),
    enabled: Boolean(session) && canCreateAssisted,
  });

  const companyOptions = companiesData?.data ?? [];
  const selectedCompanyRecord = companyOptions.find((c) => c.companyId === selectedCompanyId) ?? null;

  useEffect(() => {
    if (submissionMode === 'COMPANY_REPRESENTATIVE' && selectedCompanyRecord && !recruitingAgencyName.trim()) {
      setRecruitingAgencyName(selectedCompanyRecord.legalName);
      setRecruitingAgencyLicenseNumber(selectedCompanyRecord.recruitingLicenseNumber);
    }
  }, [submissionMode, selectedCompanyRecord, recruitingAgencyName]);

  useEffect(() => {
    if (scrollContainerRef.current && typeof scrollContainerRef.current.scrollTo === 'function') {
      scrollContainerRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [activeStep]);

  // D15 + D16: Load published Bangladesh intake reference data (divisions/districts & FM05 slots) via A62
  const {
    data: refCatalogData,
    isLoading: refCatalogLoading,
    error: refCatalogError,
    refetch: refetchRefCatalog,
  } = useQuery({
    queryKey: createScopedQueryKey(session, 'bangladesh', 'intake-reference-data'),
    queryFn: () => adminApi.getBangladeshIntakeReferenceData(),
    enabled: Boolean(session) && canCreateAssisted,
  });

  const divisionsDistricts = refCatalogData?.data?.divisionsDistricts ?? {};
  const documentSlots = refCatalogData?.data?.documentSlots ?? [];

  const {
    data: loadedDraft,
    isLoading: loadedDraftLoading,
    error: loadedDraftError,
    refetch: refetchLoadedDraft,
  } = useQuery({
    queryKey: createScopedQueryKey(session, 'bangladesh', 'assisted-draft', routeCaseId),
    queryFn: () => adminApi.getBangladeshCase(routeCaseId!),
    enabled: Boolean(session) && Boolean(routeCaseId) && canCreateAssisted,
  });

  useEffect(() => {
    const rec = loadedDraft?.data;
    if (rec) {
      setDraftCaseId(rec.caseId);
      setDraftRecord(rec);
      const resolvedRecordMode =
        rec.submissionMode ?? (rec.submittingCompanyId ? 'COMPANY_REPRESENTATIVE' : 'INDIVIDUAL_WALK_IN');
      setSubmissionMode(resolvedRecordMode);
      setHasChosenPath(true);
      setEditingSubmissionMode(false);
      setSelectedCompanyId(rec.submittingCompanyId ?? '');
      setRecruitingAgencyName(rec.recruitingAgencyName ?? '');
      setRecruitingAgencyLicenseNumber(rec.recruitingAgencyLicenseNumber ?? '');
      if (rec.intakeSnapshot) {
        setSnapshot((prev) => ({ ...prev, ...rec.intakeSnapshot }));
      }
      setDocuments(rec.documents ?? []);
      if (rec.companySubmissionId && session) {
        const records = companySubmissionFixture.read(rec.companySubmissionId, session);
        setCompanySubmissionId(rec.companySubmissionId);
        const slots = records.map(record => createEmptyApplicantSlot({
          slotId: record.companyApplicantSlotId ?? record.caseId, draftCaseId: record.caseId,
          draftRecord: record, snapshot: {...DEFAULT_SNAPSHOT, ...record.intakeSnapshot},
          documents: record.documents, consentAccepted: record.companyConsentAccepted ?? record.locked, activeStep: record.locked ? 5 : 4,
          recruitingAgencyName: record.recruitingAgencyName ?? '',
          recruitingAgencyLicenseNumber: record.recruitingAgencyLicenseNumber ?? '',
        }));
        setCompanySlots(slots);
        slotCounterRef.current = Math.max(slotCounterRef.current, ...slots.map(slot =>
          Number(/^slot-(\d+)$/.exec(slot.slotId)?.[1] ?? 0)));
        const current = slots.find(slot => slot.draftCaseId === rec.caseId);
        if (current) applySlotToEditor(current);
      }
      if (rec.locked) {
        setActiveStep(5);
      }
    }
  }, [loadedDraft]);

  const updateField = <K extends keyof ApplicationIntakeSnapshot>(
    key: K,
    value: ApplicationIntakeSnapshot[K],
  ) => {
    setConsentAccepted(false);
    setSnapshot((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'division' && typeof value === 'string') {
        const nextDistricts = divisionsDistricts[value] ?? [];
        if (prev.district && !nextDistricts.includes(prev.district)) {
          next.district = '';
        }
      }
      return next;
    });
    if (errors[key as string]) {
      setErrors((prev) => {
        const copy = { ...prev };
        delete copy[key as string];
        return copy;
      });
    }
  };

  const saveDraftMutation = useMutation({
    mutationFn: () => {
      if (!session) throw new Error('Authorized staff session required.');
      return adminApi.saveAssistedDraft({
        caseId: draftCaseId,
        expectedRevision: draftRecord?.revision,
        snapshot,
        documents,
        submissionMode,
        submittingCompanyId: submissionMode === 'COMPANY_REPRESENTATIVE' ? selectedCompanyId || null : null,
        submittingCompanyName:
          submissionMode === 'COMPANY_REPRESENTATIVE' ? selectedCompanyRecord?.legalName ?? null : null,
        recruitingAgencyName: recruitingAgencyName.trim() || null,
        recruitingAgencyLicenseNumber: recruitingAgencyLicenseNumber.trim() || null,
        syntheticSimulationCase: true,
        actor: session,
      });
    },
    onSuccess: (res) => {
      if (res.data) {
        setDraftCaseId(res.data.caseId);
        setDraftRecord(res.data);
      }
      queryClient.invalidateQueries({
        queryKey: createScopedQueryPrefix(session, 'bangladesh', 'queue'),
      });
      notify(
        `${t('bdAssistedDraftSaved')}${res.data?.reference ? ` (${res.data.reference})` : ''}`,
        'success',
      );
    },
    onError: async (err) => {
      if (draftCaseId) {
        try {
          const refreshed = await adminApi.getBangladeshCase(draftCaseId);
          if (refreshed.data) setDraftRecord(refreshed.data);
        } catch {
          // Keep the user's form values and surface the original save error.
        }
      }
      notify(resolveLocalizedErrorMessage(err, t, 'errorOperationSaveFailed'), 'error');
    },
  });

  const cancelDraftMutation = useMutation({
    mutationFn: (reason: string) => {
      if (!session || !draftCaseId) throw new Error('Draft record required.');
      return adminApi.cancelAssistedDraft({
        caseId: draftCaseId,
        expectedRevision: draftRecord?.revision,
        reason,
        actor: session,
      });
    },
    onSuccess: () => {
      setCancelDraftOpen(false);
      queryClient.invalidateQueries({
        queryKey: createScopedQueryPrefix(session, 'bangladesh', 'queue'),
      });
      notify('Assisted draft cancelled.', 'info');
      navigate('/bangladesh');
    },
    onError: (err) => {
      notify(resolveLocalizedErrorMessage(err, t), 'error');
    },
  });

  const finalizeMutation = useMutation({
    mutationFn: () => {
      if (!session) throw new Error('Authorized staff session required.');
      return adminApi.finalizeAssistedApplication({
        caseId: draftCaseId,
        expectedRevision: draftRecord?.revision,
        snapshot,
        documents,
        consentAccepted,
        submissionMode,
        submittingCompanyId: submissionMode === 'COMPANY_REPRESENTATIVE' ? selectedCompanyId || null : null,
        submittingCompanyName:
          submissionMode === 'COMPANY_REPRESENTATIVE' ? selectedCompanyRecord?.legalName ?? null : null,
        recruitingAgencyName: recruitingAgencyName.trim() || null,
        recruitingAgencyLicenseNumber: recruitingAgencyLicenseNumber.trim() || null,
        syntheticSimulationCase: true,
        actor: session,
      });
    },
    onSuccess: (res) => {
      if (res.data) {
        setDraftCaseId(res.data.caseId);
        setDraftRecord(res.data);
      }
      queryClient.invalidateQueries({
        queryKey: createScopedQueryPrefix(session, 'bangladesh', 'queue'),
      });
      notify(`Application ${res.data?.reference ?? ''} locked and ready for payment.`, 'success');
      setActiveStep(5);
    },
    onError: (err) => {
      notify(resolveLocalizedErrorMessage(err, t, 'errorOperationSaveFailed'), 'error');
    },
  });

  const paymentMutation = useMutation({
    mutationFn: (outcome: 'PAID' | 'PENDING' | 'FAILED') => {
      if (!session || !draftCaseId) throw new Error('Finalized application required.');
      const attemptCount = draftRecord?.paymentHistory.length ?? 0;
      let idempotencyKey: string | undefined;
      if (outcome === 'PAID') {
        if (
          !paymentAttemptKeyRef.current ||
          paymentAttemptKeyRef.current.caseId !== draftCaseId ||
          paymentAttemptKeyRef.current.attemptSeed !== attemptCount
        ) {
          paymentAttemptKeyRef.current = {
            caseId: draftCaseId,
            attemptSeed: attemptCount,
            key: `pay-settle-${draftCaseId}-${attemptCount}-${Date.now()}`,
          };
        }
        idempotencyKey = paymentAttemptKeyRef.current.key;
      }
      return adminApi.createAndSimulatePayment({
        caseId: draftCaseId,
        channel: paymentChannel,
        methodGroup: paymentGroup,
        selectedMethod: paymentMethod,
        outcome,
        idempotencyKey,
        actor: session,
      });
    },
    onSuccess: (res) => {
      if (res.data) {
        setDraftRecord(res.data);
      }
      queryClient.invalidateQueries({
        queryKey: createScopedQueryPrefix(session, 'bangladesh', 'queue'),
      });
      notify(
        `Simulated payment recorded (${res.data?.paidStatus ?? 'UPDATED'}).`,
        res.data?.paidStatus === 'PAID' ? 'success' : 'warning',
      );
    },
    onError: (err) => {
      notify(resolveLocalizedErrorMessage(err, t), 'error');
    },
  });

  const cancelPaymentMutation = useMutation({
    mutationFn: (attemptId: string) => {
      if (!session || !draftCaseId) throw new Error('Application required.');
      return adminApi.cancelPaymentAttempt({ caseId: draftCaseId, attemptId, actor: session });
    },
    onSuccess: (res) => {
      if (res.data) setDraftRecord(res.data);
      notify('Pending simulated payment attempt cancelled.', 'info');
    },
    onError: (err) => {
      notify(resolveLocalizedErrorMessage(err, t), 'error');
    },
  });

  const checkPaymentStatusMutation = useMutation({
    mutationFn: async (orderId: string) => {
      const statusRes = await adminApi.getPaymentOrderStatus(orderId);
      if (draftCaseId) {
        const refreshed = await adminApi.getBangladeshCase(draftCaseId);
        if (refreshed.data) {
          setDraftRecord(refreshed.data);
        }
      }
      return statusRes;
    },
    onSuccess: (res) => {
      const statusLabel = res.data?.status
        ? formatStatusLabel(res.data.status, locale)
        : formatStatusLabel('PENDING', locale);
      notify(`Authoritative payment status: ${statusLabel}.`, 'info');
    },
    onError: (err) => {
      notify(resolveLocalizedErrorMessage(err, t), 'error');
    },
  });

  const stepLabels = [
    t('applyAsStepShort'),
    t('applicantStepShort'),
    t('employerStepShort'),
    t('docsStepShort'),
    t('reviewFeeStepShort'),
    t('paymentStepShort'),
  ];

  const buildCurrentSlotState = (slotId: string): CompanyApplicantSlot => ({
    slotId,
    draftCaseId,
    draftRecord,
    snapshot,
    documents,
    consentAccepted,
    activeStep,
    errors,
    recruitingAgencyName,
    recruitingAgencyLicenseNumber,
    paymentChannel,
    paymentGroup,
    paymentMethod,
  });

  const applySlotToEditor = (slot: CompanyApplicantSlot) => {
    setActiveSlotId(slot.slotId);
    setDraftCaseId(slot.draftCaseId);
    setDraftRecord(slot.draftRecord);
    setSnapshot(slot.snapshot);
    setDocuments(slot.documents);
    setConsentAccepted(slot.consentAccepted);
    setErrors(slot.errors);
    setRecruitingAgencyName(slot.recruitingAgencyName);
    setRecruitingAgencyLicenseNumber(slot.recruitingAgencyLicenseNumber);
    setPaymentChannel(slot.paymentChannel);
    setPaymentGroup(slot.paymentGroup);
    setPaymentMethod(slot.paymentMethod);
    paymentAttemptKeyRef.current = null;
    setActiveStep(slot.draftRecord?.locked ? 5 : Math.max(1, slot.activeStep));
  };

  const liveCompanySlots = useMemo<CompanyApplicantSlot[]>(() => {
    const exists = companySlots.some((s) => s.slotId === activeSlotId);
    if (!exists) {
      return [
        buildCurrentSlotState(activeSlotId),
        ...companySlots,
      ];
    }
    return companySlots.map((s) =>
      s.slotId === activeSlotId ? buildCurrentSlotState(activeSlotId) : s,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    companySlots,
    activeSlotId,
    draftCaseId,
    draftRecord,
    snapshot,
    documents,
    consentAccepted,
    activeStep,
    errors,
    recruitingAgencyName,
    recruitingAgencyLicenseNumber,
    paymentChannel,
    paymentGroup,
    paymentMethod,
  ]);

  const companyReview = reviewCompanySubmission(liveCompanySlots, slot =>
    validateFullApplicationIntake(slot.snapshot, slot.documents, true).valid);

  const applyCompanyRecords = (records: BangladeshApplicationRecord[]) => {
    const next = liveCompanySlots.map(slot => {
      const record = records.find(r => r.companyApplicantSlotId === slot.slotId);
      if (!record) throw new Error('INVALID_RESPONSE');
      return {...slot, draftCaseId: record.caseId, draftRecord: record, consentAccepted: true, activeStep: 5};
    });
    setCompanySlots(next);
    const active = next.find(slot => slot.slotId === activeSlotId) ?? next[0];
    if (active) applySlotToEditor(active);
    setActiveStep(5);
  };
  const companySaveMutation = useMutation({
    mutationFn: async () => {
      if (!session || !selectedCompanyId || !selectedCompanyRecord) throw new Error('VALIDATION_FAILED');
      return companySubmissionFixture.save({submissionId:companySubmissionId,companyId:selectedCompanyId,
        companyName:selectedCompanyRecord.legalName,slots:liveCompanySlots,actor:session});
    },
    onSuccess: records => {
      const next=liveCompanySlots.map(slot=>{
        const record=records.find(r=>r.companyApplicantSlotId===slot.slotId);
        if(!record) throw new Error('INVALID_RESPONSE');
        return {...slot,draftCaseId:record.caseId,draftRecord:record};
      });
      setCompanySlots(next);
      const current=next.find(slot=>slot.slotId===activeSlotId);
      if(current) {
        setDraftCaseId(current.draftCaseId);
        setDraftRecord(current.draftRecord);
      }
      queryClient.invalidateQueries({queryKey:createScopedQueryPrefix(session,'bangladesh','queue')});
      notify(t('bdAssistedDraftSaved'),'success');
    },
    onError: err => notify(resolveLocalizedErrorMessage(err,t,'errorOperationSaveFailed'),'error'),
  });
  const saveCurrentDraft = () => {
    if (submissionMode==='COMPANY_REPRESENTATIVE' && selectedCompanyId) companySaveMutation.mutate();
    else saveDraftMutation.mutate();
  };
  const companyFinalizeMutation = useMutation({
    mutationFn: async () => {
      if (!session || !selectedCompanyId || !selectedCompanyRecord || !companyReview.canFinalize)
        throw new Error('VALIDATION_FAILED');
      return companySubmissionFixture.finalize({submissionId: companySubmissionId,
        companyId: selectedCompanyId, companyName: selectedCompanyRecord.legalName,
        slots: liveCompanySlots, actor: session});
    },
    onSuccess: records => {
      applyCompanyRecords(records);
      queryClient.invalidateQueries({queryKey: createScopedQueryPrefix(session, 'bangladesh', 'queue')});
      notify(ct("Company submission locked. All applicant cases are ready for payment.","প্রতিষ্ঠানের আবেদন লক হয়েছে। সব আবেদনকারীর পেমেন্ট করা যাবে।","Пријава компаније је закључана. Сви предмети су спремни за плаћање."), 'success');
    },
    onError: err => notify(resolveLocalizedErrorMessage(err, t, 'errorOperationSaveFailed'), 'error'),
  });
  const companyPaymentMutation = useMutation({
    mutationFn: async (outcome: 'PAID' | 'PENDING' | 'FAILED') => {
      if (!session) throw new Error('FORBIDDEN');
      companyPaymentKey.current ??= crypto.randomUUID();
      return companySubmissionFixture.pay({submissionId: companySubmissionId,
        requestKey: companyPaymentKey.current, outcome, channel: paymentChannel,
        methodGroup: paymentGroup, selectedMethod: paymentMethod, actor: session});
    },
    onSuccess: records => {
      companyPaymentKey.current = null;
      applyCompanyRecords(records);
      queryClient.invalidateQueries({queryKey: createScopedQueryPrefix(session, 'bangladesh', 'queue')});
    },
    onError: err => notify(resolveLocalizedErrorMessage(err, t, 'errorOperationSaveFailed'), 'error'),
  });
  const companyCancelMutation = useMutation({
    mutationFn: async () => {
      if (!session) throw new Error('FORBIDDEN');
      return companySubmissionFixture.cancelPending(companySubmissionId, session);
    },
    onSuccess: records => {
      companyPaymentKey.current = null;
      applyCompanyRecords(records);
      queryClient.invalidateQueries({queryKey:createScopedQueryPrefix(session,'bangladesh','queue')});
    },
    onError: err => notify(resolveLocalizedErrorMessage(err, t, 'errorOperationSaveFailed'), 'error'),
  });
  const setSlotConsent = (slotId: string, checked: boolean) => {
    if (slotId === activeSlotId) setConsentAccepted(checked);
    else setCompanySlots(prev => prev.map(slot => slot.slotId === slotId ? {...slot, consentAccepted: checked} : slot));
  };

  const handleSelectCompanySlot = (targetSlotId: string) => {
    if (targetSlotId === activeSlotId) return;
    const currentSnapshot = buildCurrentSlotState(activeSlotId);
    const updatedList = companySlots.some((s) => s.slotId === activeSlotId)
      ? companySlots.map((s) => (s.slotId === activeSlotId ? currentSnapshot : s))
      : [currentSnapshot, ...companySlots];
    const target = updatedList.find((s) => s.slotId === targetSlotId);
    if (!target) return;
    setCompanySlots(updatedList);
    applySlotToEditor(target);
  };

  const handleRemoveCompanySlot = (targetSlotId: string) => {
    const currentSnapshot = buildCurrentSlotState(activeSlotId);
    const updatedList = companySlots.some((s) => s.slotId === activeSlotId)
      ? companySlots.map((s) => (s.slotId === activeSlotId ? currentSnapshot : s))
      : [currentSnapshot, ...companySlots];
    const result = removeApplicantSlot(updatedList, targetSlotId, activeSlotId);
    setCompanySlots(result.slots);
    if (result.nextActiveSlotId !== activeSlotId) {
      const nextSlot = result.slots.find((s) => s.slotId === result.nextActiveSlotId);
      if (nextSlot) applySlotToEditor(nextSlot);
    }
  };

  const handleAddNextApplicantForCompany = () => {
    const cid = draftRecord?.submittingCompanyId ?? selectedCompanyId;
    if (!cid) {
      setErrors((prev) => ({
        ...prev,
        submittingCompanyId: t('intakeSelectSubmittingCompanyRequired'),
      }));
      setActiveStep(0);
      return;
    }
    const currentSnapshot = buildCurrentSlotState(activeSlotId);
    const updatedList = companySlots.some((s) => s.slotId === activeSlotId)
      ? companySlots.map((s) => (s.slotId === activeSlotId ? currentSnapshot : s))
      : [currentSnapshot, ...companySlots];
    slotCounterRef.current += 1;
    const newSlot = createEmptyApplicantSlot({
      slotId: `slot-${slotCounterRef.current}`,
      snapshot: DEFAULT_SNAPSHOT,
      recruitingAgencyName: recruitingAgencyName || selectedCompanyRecord?.legalName || '',
      recruitingAgencyLicenseNumber:
        recruitingAgencyLicenseNumber || selectedCompanyRecord?.recruitingLicenseNumber || '',
      activeStep: 1,
    });
    setCompanySlots([...updatedList, newSlot]);
    setSubmissionMode('COMPANY_REPRESENTATIVE');
    setSelectedCompanyId(cid);
    applySlotToEditor(newSlot);
  };

  const toggleSection = (key: string) => {
    setCollapsedSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const expandSectionsForErrors = (nextErrors: Record<string, string>) => {
    const keys = Object.keys(nextErrors);
    if (keys.length === 0) return;
    setCollapsedSections((prev) => {
      const next = { ...prev };
      const identityFields = ['givenNames', 'surname', 'dateOfBirth', 'placeOfBirth'];
      const passportFields = ['passportType', 'otherPassportType', 'passportNumber', 'passportIssueDate', 'passportExpiryDate'];
      const contactFields = ['applicantMobile', 'applicantEmail', 'division', 'district', 'addressLine'];
      const employerFields = ['employerLegalName', 'employerRegisteredAddress', 'jobTitle', 'monthlySalary'];
      if (keys.some((k) => identityFields.includes(k))) next.identity = false;
      if (keys.some((k) => passportFields.includes(k))) next.passport = false;
      if (keys.some((k) => contactFields.includes(k))) next.contact = false;
      if (keys.some((k) => employerFields.includes(k))) next.employer = false;
      if (keys.some((k) => k.startsWith('F-'))) next.documents = false;
      if (keys.includes('consentAccepted')) next.review = false;
      return next;
    });
  };

  const handleNextStep = () => {
    if (activeStep === 0 && !hasChosenPath) {
      setErrors((prev) => ({
        ...prev,
        submissionMode: t('applyAsSubtitle'),
      }));
      return;
    }
    if (activeStep === 0 && submissionMode === 'COMPANY_REPRESENTATIVE' && !selectedCompanyId) {
      setErrors((prev) => ({
        ...prev,
        submittingCompanyId: t('intakeSelectSubmittingCompanyRequired'),
      }));
      return;
    }
    if (activeStep <= 3) {
      const check = validateFullApplicationIntake(
        snapshot,
        documents,
        consentAccepted,
        activeStep as 0 | 1 | 2 | 3,
      );
      setErrors(check.errors);
      if (!check.valid) {
        expandSectionsForErrors(check.errors);
        return;
      }
      setActiveStep((prev) => prev + 1);
    }
  };

  const handleFinalize = () => {
    if (submissionMode === 'COMPANY_REPRESENTATIVE') {
      if (!companyReview.canFinalize || !selectedCompanyId) {
        notify(ct("Complete and consent to every applicant before finalizing.","চূড়ান্ত করার আগে প্রত্যেক আবেদনকারীর তথ্য ও সম্মতি সম্পন্ন করুন।","Пре закључавања довршите податке и прибавите сагласност сваког подносиоца."), 'warning');
        return;
      }
      companyFinalizeMutation.mutate();
      return;
    }
    const check = validateFullApplicationIntake(snapshot, documents, consentAccepted);
    setErrors(check.errors);
    if (!check.valid) {
      expandSectionsForErrors(check.errors);
      return;
    }
    finalizeMutation.mutate();
  };

  const divisions = Object.keys(divisionsDistricts);
  const districts = divisionsDistricts[snapshot.division] ?? [];

  const handleAttachSlot = (record: UploadedFileSlotRecord) => {
    setConsentAccepted(false);
    setDocuments((prev) => [
      ...prev.filter((d) => d.fieldId !== record.fieldId),
      record,
    ]);
    setErrors((prev) => {
      const next = { ...prev };
      delete next[record.fieldId];
      return next;
    });
  };

  const handleRemoveSlot = (linkId: string) => {
    setConsentAccepted(false);
    setDocuments((prev) => prev.filter((d) => d.linkId !== linkId));
  };

  const docSummary = useMemo(() => summarizeDocumentSlots(documents), [documents]);
  const liveFeeBreakdown = useMemo(
    () =>
      draftRecord?.feeBreakdown ??
      buildPerApplicantFeeBreakdown({
        caseId: draftRecord?.caseId ?? draftCaseId,
        reference: draftRecord?.reference ?? t('intakeNewReferencePending'),
        applicantName:
          `${snapshot.givenNames} ${snapshot.surname}`.trim() || draftRecord?.applicantName || t('bdColApplicant'),
        submissionMode,
        submittingCompanyName:
          submissionMode === 'COMPANY_REPRESENTATIVE'
            ? selectedCompanyRecord?.legalName ?? draftRecord?.submittingCompanyName ?? null
            : null,
        recruitingAgencyName: recruitingAgencyName.trim() || draftRecord?.recruitingAgencyName || null,
        employerDeclaredName: snapshot.employerLegalName.trim() || draftRecord?.employerDeclaredName || '',
        amountBdt: draftRecord?.amountBdt ?? 5500,
      }),
    [
      draftRecord,
      draftCaseId,
      snapshot.givenNames,
      snapshot.surname,
      snapshot.employerLegalName,
      submissionMode,
      selectedCompanyRecord,
      recruitingAgencyName,
      t,
    ],
  );

  const isLocked = Boolean(draftRecord?.locked);

  if (!canCreateAssisted) {
    return (
      <OwEmptyState
        variant="error"
        title={t('bdAssistedRestrictedTitle')}
        description={t('bdAssistedRestrictedDesc')}
        actionLabel={t('back')}
        onAction={() => navigate('/bangladesh')}
      />
    );
  }

  const showCompanyBatchWorkspace =
    submissionMode === 'COMPANY_REPRESENTATIVE' &&
    (Boolean(selectedCompanyId) || liveCompanySlots.length > 1 || Boolean(draftRecord?.submittingCompanyId));

  const activeCompanyName =
    selectedCompanyRecord?.legalName ?? draftRecord?.submittingCompanyName ?? null;
  const activeCompanyLicense =
    selectedCompanyRecord?.recruitingLicenseNumber ?? draftRecord?.recruitingAgencyLicenseNumber ?? null;

  const studioTitle =
    showCompanyBatchWorkspace && activeStep >= 1 && activeCompanyName
      ? activeCompanyName
      : draftRecord?.reference
        ? `${t('navBdAssistedIntake')} · ${draftRecord.reference}`
        : t('navBdAssistedIntake');

  const studioMetaParts: string[] = [];
  if (showCompanyBatchWorkspace && activeStep >= 1) {
    if (activeCompanyLicense) studioMetaParts.push(activeCompanyLicense);
    studioMetaParts.push(t('intakeModeCompanyMeta'));
    if (draftRecord?.reference) studioMetaParts.push(draftRecord.reference);
  } else if (!hasChosenPath) {
    studioMetaParts.push(t('applyAsHeading'));
  } else if (submissionMode === 'COMPANY_REPRESENTATIVE') {
    studioMetaParts.push(t('intakeModeCompanyMeta'));
  } else {
    studioMetaParts.push(t('intakeModeIndividualMeta'));
  }
  const studioSubtitle = studioMetaParts.join(' · ');

  const activeSlotIndex = Math.max(
    0,
    liveCompanySlots.findIndex((s) => s.slotId === activeSlotId),
  );
  const activeTypedName = `${snapshot.givenNames} ${snapshot.surname}`.trim();
  const activeApplicantDisplayLabel = activeTypedName
    ? `#${formatNumber(activeSlotIndex + 1)} · ${activeTypedName}`
    : t('batchApplicantLabel', { num: formatNumber(activeSlotIndex + 1) });
  const isTwoColumnActive = showCompanyBatchWorkspace && activeStep >= 1;
  const studioMaxWidth = isTwoColumnActive ? 1480 : 1080;
  const formGridTwoCol = isTwoColumnActive && !rosterCollapsed
    ? { xs: '1fr', sm: 'repeat(2, 1fr)' }
    : { xs: '1fr', md: 'repeat(3, 1fr)' };

  const progressPct = ((activeStep + 1) / Math.max(1, stepLabels.length)) * 100;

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
        backgroundColor: '#F4F7F7',
        overflow: 'hidden',
      }}
    >
      {/* Slim Full-Screen Studio Top Bar */}
      <Box
        component="header"
        sx={{
          flexShrink: 0,
          backgroundColor: OW09_COLORS.surface,
          borderBottom: `1px solid ${OW09_COLORS.borderSubtle}`,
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
          {/* Left: Return link + divider + title & unboxed metadata */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: 1, sm: 2 }, minWidth: 0 }}>
            <IconButton
              aria-label={t('intakeReturnToQueue')}
              onClick={() => navigate('/bangladesh')}
              size="small"
              sx={{
                display: { xs: 'inline-flex', sm: 'none' },
                width: 44,
                height: 44,
                border: `1px solid ${OW09_COLORS.border}`,
                borderRadius: `${OW09_RADIUS.control}px`,
                color: OW09_COLORS.mainText,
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
                borderColor: OW09_COLORS.borderSubtle,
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
                  color: OW09_COLORS.mainText,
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
                  color: OW09_COLORS.secondaryText,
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

          {/* Right: quiet secondary actions + close */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: 0.75, sm: 1.25 }, flexShrink: 0 }}>
            {showCompanyBatchWorkspace && activeStep >= 1 && activeStep <= 4 && !isLocked && (
              <OwButton
                intent="text"
                size="small"
                onClick={() => setActiveStep(0)}
                sx={{
                  whiteSpace: 'nowrap',
                  display: { xs: 'none', md: 'inline-flex' },
                  minHeight: 44,
                }}
              >
                {t('intakeChangeCompanyMode')}
              </OwButton>
            )}
            {!isLocked && (
              <>
                <IconButton
                  aria-label={t('bdAssistedSaveDraft')}
                  disabled={saveDraftMutation.isPending || companySaveMutation.isPending}
                  onClick={saveCurrentDraft}
                  size="small"
                  sx={{
                    display: { xs: 'inline-flex', sm: 'none' },
                    width: 44,
                    height: 44,
                    border: `1px solid ${OW09_COLORS.border}`,
                    borderRadius: `${OW09_RADIUS.control}px`,
                    color: OW09_COLORS.mainText,
                    flexShrink: 0,
                  }}
                >
                  <SaveRoundedIcon fontSize="small" />
                </IconButton>
                <OwButton
                  intent="secondary"
                  size="small"
                  startIcon={<SaveRoundedIcon />}
                  loading={saveDraftMutation.isPending || companySaveMutation.isPending}
                  onClick={saveCurrentDraft}
                  sx={{
                    display: { xs: 'none', sm: 'inline-flex' },
                    whiteSpace: 'nowrap',
                    minHeight: 44,
                    px: 1.75,
                  }}
                >
                  {t('bdAssistedSaveDraft')}
                </OwButton>
              </>
            )}
            {draftCaseId && !isLocked && (
              <OwButton
                intent="text"
                size="small"
                onClick={() => setCancelDraftOpen(true)}
                sx={{
                  whiteSpace: 'nowrap',
                  display: { xs: 'none', lg: 'inline-flex' },
                  minHeight: 44,
                }}
              >
                {t('bdAssistedCancelDraft')}
              </OwButton>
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
                color: OW09_COLORS.secondaryText,
                '&:hover': {
                  color: OW09_COLORS.mainText,
                  backgroundColor: OW09_COLORS.surfaceSubtle,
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
          aria-valuemax={stepLabels.length}
          aria-valuenow={activeStep + 1}
          aria-label={t('intakeStepOfTotal', {
            current: formatNumber(activeStep + 1),
            total: formatNumber(stepLabels.length),
          })}
          sx={{
            width: '100%',
            height: 3,
            backgroundColor: OW09_COLORS.borderSubtle,
          }}
        >
          <Box
            sx={{
              width: `${progressPct}%`,
              height: '100%',
              backgroundColor: OW09_COLORS.primary,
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
          backgroundColor: OW09_COLORS.surface,
          borderBottom: `1px solid ${OW09_COLORS.borderSubtle}`,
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
          {stepLabels.map((label, idx) => {
            const isActive = idx === activeStep;
            const isCompleted = idx < activeStep || (idx === 5 && draftRecord?.paidStatus === 'PAID');
            const isClickable = isLocked
              ? idx === 5
              : idx < activeStep || idx === activeStep + 1;

            return (
              <Box
                key={label}
                component="button"
                type="button"
                aria-current={isActive ? 'step' : undefined}
                disabled={!isClickable && !isActive}
                onClick={() => {
                  if (isActive) return;
                  if (idx < activeStep && !isLocked) {
                    setActiveStep(idx);
                  } else if (idx === activeStep + 1 && activeStep < 4 && !isLocked) {
                    handleNextStep();
                  } else if (idx === 5 && isLocked) {
                    setActiveStep(5);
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
                  backgroundColor: isActive ? '#EDF6F5' : 'transparent',
                  color: isActive
                    ? OW09_COLORS.primary
                    : isCompleted
                      ? OW09_COLORS.mainText
                      : OW09_COLORS.secondaryText,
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
                    ? { backgroundColor: OW09_COLORS.surfaceSubtle, color: OW09_COLORS.mainText }
                    : undefined,
                  '&:focus-visible': {
                    outline: `2px solid ${OW09_COLORS.primary}`,
                    outlineOffset: -2,
                  },
                }}
              >
                {isCompleted && !isActive ? (
                  <CheckCircleRoundedIcon sx={{ fontSize: 15, color: OW09_COLORS.primary }} />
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
                      backgroundColor: isActive ? OW09_COLORS.primary : OW09_COLORS.surfaceSubtle,
                      color: isActive ? '#FFFFFF' : OW09_COLORS.secondaryText,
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
          {routeCaseId && loadedDraftError && (
            <Alert
              severity="error"
              sx={{ mb: '20px' }}
              action={
                <OwButton intent="text" onClick={() => refetchLoadedDraft()}>
                  {t('retry')}
                </OwButton>
              }
            >
              {resolveLocalizedErrorMessage(loadedDraftError, t, 'errorGenericRequestFailed')}
            </Alert>
          )}
          {routeCaseId && loadedDraftLoading && !draftRecord && (
            <Alert severity="info" sx={{ mb: '20px' }}>
              {t('loadingOptions')}
            </Alert>
          )}

          {/* Mobile / Tablet compact bar (< lg) when in Company mode (Steps 2–6) */}
          {isTwoColumnActive && (
            <Box sx={{ display: { xs: 'block', lg: 'none' }, mb: OW09_SPACE.sectionGap }}>
              <CompanyApplicantBar
                companyName={activeCompanyName}
                slots={liveCompanySlots}
                activeSlotId={activeSlotId}
                onSelectSlot={handleSelectCompanySlot}
                onAddSlot={handleAddNextApplicantForCompany}
                onRemoveSlot={handleRemoveCompanySlot}
              />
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
                backgroundColor: OW09_COLORS.surface,
                border: `1px solid ${OW09_COLORS.studioHairline}`,
                borderRadius: `${OW09_RADIUS.card}px`,
                boxShadow: OW09_LAYOUT.cardShadow,
              }}
            >
              <OwButton
                intent="secondary"
                size="small"
                data-testid="roster-expand-bar-btn"
                onClick={() => setRosterCollapsed(false)}
              >
                {t('intakeExpandRoster', { count: formatNumber(liveCompanySlots.length) })}
              </OwButton>
              <Typography variant="body2" sx={{ color: OW09_COLORS.secondaryText, fontWeight: 500 }}>
                {t('intakeEditingApplicantLabel', { label: activeApplicantDisplayLabel })}
              </Typography>
            </Box>
          )}

          {/* Step 0: Apply as — Read-only selected path with Edit option & path-specific fields */}
      {activeStep === 0 && (
        <OwSurfaceCard
          title={t('applyAsHeading')}
          subtitle={editingSubmissionMode ? t('applyAsSubtitle') : undefined}
        >
          <Stack spacing="24px">
            {errors.submissionMode && (
              <Alert severity="warning">{errors.submissionMode}</Alert>
            )}
            {hasChosenPath && !editingSubmissionMode ? (
              <Box
                data-testid="apply-as-readonly-summary"
                sx={{
                  p: OW09_SPACE.cardPad,
                  borderRadius: `${OW09_RADIUS.card}px`,
                  border: `1.5px solid ${OW09_COLORS.primary}`,
                  backgroundColor: OW09_COLORS.studioGuideBg,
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
                      backgroundColor: OW09_COLORS.primary,
                      color: '#FFFFFF',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {submissionMode === 'COMPANY_REPRESENTATIVE' ? (
                      <ApartmentRoundedIcon sx={{ fontSize: 24 }} />
                    ) : (
                      <PersonOutlineRoundedIcon sx={{ fontSize: 24 }} />
                    )}
                  </Box>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography
                      variant="caption"
                      sx={{
                        color: OW09_COLORS.primary,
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
                      sx={{ fontWeight: 700, color: OW09_COLORS.mainText, mt: '2px' }}
                    >
                      {submissionMode === 'COMPANY_REPRESENTATIVE'
                        ? t('applyAsCompanyTitle')
                        : t('applyAsIndividualTitle')}
                    </Typography>
                    <Typography variant="body2" sx={{ color: OW09_COLORS.secondaryText, mt: '2px' }}>
                      {submissionMode === 'COMPANY_REPRESENTATIVE'
                        ? t('applyAsCompanyDesc')
                        : t('applyAsIndividualDesc')}
                    </Typography>
                  </Box>
                </Box>

                {!isLocked && (
                  <OwButton
                    data-testid="apply-as-edit-mode-btn"
                    intent="secondary"
                    size="small"
                    startIcon={<EditOutlinedIcon sx={{ fontSize: '16px !important' }} />}
                    onClick={() => setEditingSubmissionMode(true)}
                    sx={{ flexShrink: 0, whiteSpace: 'nowrap', backgroundColor: OW09_COLORS.surface }}
                  >
                    {t('intakeEditPathAction')}
                  </OwButton>
                )}
              </Box>
            ) : (
              <Box id="fm02-submission-mode">
                <ApplyAsSelector
                  value={hasChosenPath ? submissionMode : null}
                  labelId="fm02-submission-mode"
                  onChange={(mode) => {
                    const nextSegment = mode === 'COMPANY_REPRESENTATIVE' ? 'company' : 'individual';
                    setSubmissionMode(mode);
                    setHasChosenPath(true);
                    if (mode === 'INDIVIDUAL_WALK_IN') {
                      setSelectedCompanyId('');
                      setErrors((prev) => {
                        const copy = { ...prev };
                        delete copy.submittingCompanyId;
                        delete copy.submissionMode;
                        return copy;
                      });
                    } else {
                      setErrors((prev) => {
                        const copy = { ...prev };
                        delete copy.submissionMode;
                        return copy;
                      });
                    }
                    setEditingSubmissionMode(false);
                    if (!draftCaseId && !routeCaseId) {
                      navigate(`/bangladesh/assisted-intake/${nextSegment}`, { replace: true });
                    }
                  }}
                />
              </Box>
            )}

            {hasChosenPath && submissionMode === 'COMPANY_REPRESENTATIVE' && (
              <Box
                sx={{
                  p: OW09_SPACE.cardPad,
                  borderRadius: `${OW09_RADIUS.control}px`,
                  backgroundColor: OW09_COLORS.surfaceSubtle,
                  border: `1px solid ${OW09_COLORS.studioHairline}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: OW09_SPACE.controlGap,
                }}
              >
                <Box
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: { xs: '1fr', md: 'repeat(2, 1fr)' },
                    gap: OW09_SPACE.gridGap,
                  }}
                >
                  <Box sx={{ gridColumn: { xs: 'auto', md: 'span 2' } }}>
                    <OwSelectField
                      id="fm02-submitting-company"
                      label={t('labelSubmittingCompany')}
                      value={selectedCompanyId}
                      onChange={(val) => {
                        setSelectedCompanyId(val);
                        const comp = companyOptions.find((c) => c.companyId === val);
                        if (comp) {
                          setRecruitingAgencyName(comp.legalName);
                          setRecruitingAgencyLicenseNumber(comp.recruitingLicenseNumber);
                        }
                        setErrors((prev) => {
                          const copy = { ...prev };
                          delete copy.submittingCompanyId;
                          return copy;
                        });
                      }}
                      required
                      errorText={errors.submittingCompanyId}
                      options={companyOptions.map((c) => ({
                        value: c.companyId,
                        label: `${c.legalName} · ${c.recruitingLicenseNumber} (${formatNumber(c.linkedApplicationCount)})`,
                      }))}
                    />
                  </Box>
                  <OwTextField
                    id="fm02-recruiting-agency-name"
                    label={t('ow14RecruitingAgencyLabel')}
                    value={recruitingAgencyName}
                    onChange={(e) => {setConsentAccepted(false);setRecruitingAgencyName(e.target.value);}}
                    placeholder="Optional if distinct from submitting company"
                  />
                  <OwTextField
                    id="fm02-recruiting-license"
                    label={t('recruitingLicenseNumberLabel')}
                    value={recruitingAgencyLicenseNumber}
                    onChange={(e) => {setConsentAccepted(false);setRecruitingAgencyLicenseNumber(e.target.value);}}
                    placeholder="e.g. RL-2204"
                  />
                </Box>

                {selectedCompanyRecord && (
                  <Box
                    data-testid="selected-company-summary-card"
                    sx={{
                      p: '16px 20px',
                      borderRadius: `${OW09_RADIUS.control}px`,
                      backgroundColor: OW09_COLORS.surface,
                      border: `1px solid ${OW09_COLORS.studioHairline}`,
                      display: 'grid',
                      gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, 1fr)' },
                      gap: '14px',
                    }}
                  >
                    <Box>
                      <Typography variant="caption" sx={{ color: OW09_COLORS.secondaryText, display: 'block' }}>
                        {t('intakeCompanyRegLabel')}
                      </Typography>
                      <Typography variant="body2" className="tabular-nums" sx={{ fontWeight: 600, mt: '2px' }}>
                        {selectedCompanyRecord.registrationCode}
                      </Typography>
                    </Box>
                    <Box>
                      <Typography variant="caption" sx={{ color: OW09_COLORS.secondaryText, display: 'block' }}>
                        {t('intakeCompanyContactLabel')}
                      </Typography>
                      <Typography variant="body2" sx={{ fontWeight: 600, mt: '2px' }}>
                        {selectedCompanyRecord.contactPerson} · {selectedCompanyRecord.contactPhone}
                      </Typography>
                    </Box>
                    <Box>
                      <Typography variant="caption" sx={{ color: OW09_COLORS.secondaryText, display: 'block' }}>
                        {t('recruitingLicenseNumberLabel')}
                      </Typography>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', mt: '2px' }}>
                        <Typography variant="body2" className="tabular-nums" sx={{ fontWeight: 600, color: OW09_COLORS.primary }}>
                          {selectedCompanyRecord.recruitingLicenseNumber}
                        </Typography>
                        <Typography variant="caption" className="tabular-nums" sx={{ color: OW09_COLORS.secondaryText }}>
                          · {t('companyContextLinkedCount', { count: formatNumber(selectedCompanyRecord.linkedApplicationCount) })}
                        </Typography>
                      </Box>
                    </Box>
                  </Box>
                )}

                <Typography variant="body2" sx={{ color: OW09_COLORS.secondaryText }}>
                  {t('companySameFieldsNote')}
                </Typography>
              </Box>
            )}

            {hasChosenPath && submissionMode === 'INDIVIDUAL_WALK_IN' && (
              <Box>
                <OwButton
                  intent="text"
                  size="small"
                  onClick={() => setShowIndividualAgency((open) => !open)}
                  sx={{ px: 0 }}
                >
                  {showIndividualAgency || recruitingAgencyName || recruitingAgencyLicenseNumber
                    ? t('optionalAgencyHideToggle')
                    : `+ ${t('optionalAgencyAddToggle')}`}
                </OwButton>
                {(showIndividualAgency || recruitingAgencyName || recruitingAgencyLicenseNumber) && (
                  <Box
                    sx={{
                      mt: '16px',
                      display: 'grid',
                      gridTemplateColumns: { xs: '1fr', md: 'repeat(2, 1fr)' },
                      gap: OW09_SPACE.gridGap,
                    }}
                  >
                    <OwTextField
                      id="fm02-walkin-agency-name"
                      label={`${t('ow14RecruitingAgencyLabel')} (${t('optionalLabel')})`}
                      value={recruitingAgencyName}
                      onChange={(e) => {setConsentAccepted(false);setRecruitingAgencyName(e.target.value);}}
                    />
                    <OwTextField
                      id="fm02-walkin-agency-license"
                      label={`${t('recruitingLicenseNumberLabel')} (${t('optionalLabel')})`}
                      value={recruitingAgencyLicenseNumber}
                      onChange={(e) => {setConsentAccepted(false);setRecruitingAgencyLicenseNumber(e.target.value);}}
                    />
                  </Box>
                )}
              </Box>
            )}

            <Divider sx={{ borderColor: OW09_COLORS.borderSubtle }} />

            <Box
              sx={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: OW09_SPACE.inlineGap,
              }}
            >
              <Typography variant="body2" sx={{ color: OW09_COLORS.secondaryText }}>
                <Box component="span" sx={{ color: OW09_COLORS.mainText, fontWeight: 600 }}>
                  {t('programScopeLabel')}:
                </Box>{' '}
                {t('programScopeSummary')}
              </Typography>
              <Typography variant="caption" sx={{ color: OW09_COLORS.secondaryText }}>
                {t('intakeRoleDistinctionNotice')}
              </Typography>
            </Box>
          </Stack>
        </OwSurfaceCard>
      )}

      {/* Steps 1–5: 40:60 2-Column Split Workspace for Company mode on lg+, centered single column for Individual */}
      {activeStep >= 1 && (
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
          {/* Left Column (40%): Inline Full-Featured Collapsible Company Applicants Roster */}
          {isTwoColumnActive && !rosterCollapsed && (
            <Box
              sx={{
                display: { xs: 'none', lg: 'block' },
                position: 'sticky',
                top: 0,
                minWidth: 0,
              }}
            >
              <CompanyApplicantRosterPanel
                companyName={activeCompanyName}
                slots={liveCompanySlots}
                activeSlotId={activeSlotId}
                onSelectSlot={handleSelectCompanySlot}
                onAddSlot={handleAddNextApplicantForCompany}
                onRemoveSlot={handleRemoveCompanySlot}
                collapsed={rosterCollapsed}
                onToggleCollapsed={() => setRosterCollapsed(true)}
              />
            </Box>
          )}

          {/* Right Column (60%, expands to 100% if left collapsed): Active Applicant Form */}
          <Box sx={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: OW09_SPACE.sectionGap }}>
            {isTwoColumnActive && !rosterCollapsed && (
              <Box
                sx={{
                  display: { xs: 'none', lg: 'flex' },
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: OW09_SPACE.inlineGap,
                  px: '20px',
                  py: '14px',
                  borderRadius: `${OW09_RADIUS.control}px`,
                  backgroundColor: OW09_COLORS.surface,
                  border: `1px solid ${OW09_COLORS.studioHairline}`,
                }}
              >
                <Box sx={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                  <Box
                    aria-hidden="true"
                    sx={{
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      backgroundColor: OW09_COLORS.primary,
                      flexShrink: 0,
                    }}
                  />
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, color: OW09_COLORS.mainText }}>
                    {t('intakeEditingApplicantLabel', { label: activeApplicantDisplayLabel })}
                  </Typography>
                </Box>
                {draftRecord?.reference && (
                  <OwStatusChip label={draftRecord.reference} tone="neutral" size="compact" />
                )}
              </Box>
            )}

      {/* Step 1: FM03 Applicant, Passport, Contact & Cascading Address */}
      {activeStep === 1 && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: OW09_SPACE.sectionGap }}>
          <OwSurfaceCard
            title={t('bdAssistedStep2')}
            collapsible
            collapsed={Boolean(collapsedSections.identity)}
            onToggleCollapsed={() => toggleSection('identity')}
            collapseAriaLabel={t('intakeCollapseSection')}
            expandAriaLabel={t('intakeExpandSection')}
          >
            {session && (
              <Box sx={{ mb: OW09_SPACE.sectionGap }}>
                <OwDocumentUploader
                  fieldId="F-0001"
                  label="Applicant portrait photo (optional)"
                  labelEn="Applicant portrait photo"
                  labelBn="আবেদনকারীর ছবি"
                  actor={session}
                  caseId={draftCaseId}
                  files={documents.filter((d) => d.fieldId === 'F-0001')}
                  onAttached={handleAttachSlot}
                  onRemoved={handleRemoveSlot}
                />
              </Box>
            )}
            <Box sx={{ display: 'grid', gridTemplateColumns: formGridTwoCol, gap: OW09_SPACE.gridGap }}>
              <OwTextField
                id="fm03-given-names"
                label="Given names (as on passport)"
                value={snapshot.givenNames}
                onChange={(e) => updateField('givenNames', e.target.value)}
                required
                errorText={errors.givenNames}
              />
              <OwTextField
                id="fm03-surname"
                label="Surname (as on passport)"
                value={snapshot.surname}
                onChange={(e) => updateField('surname', e.target.value)}
                required
                errorText={errors.surname}
              />
              <OwTextField
                id="fm03-surname-birth"
                label="Surname at birth (optional)"
                value={snapshot.surnameAtBirth}
                onChange={(e) => updateField('surnameAtBirth', e.target.value)}
              />
              <OwTextField
                id="fm03-name-bn"
                label="Applicant name in Bangla (optional)"
                value={snapshot.nameInBangla}
                onChange={(e) => updateField('nameInBangla', e.target.value)}
              />
              <OwDateField
                id="fm03-dob"
                label="Date of birth"
                value={snapshot.dateOfBirth}
                onChange={(e) => updateField('dateOfBirth', e.target.value)}
                required
                errorText={errors.dateOfBirth}
              />
              <OwTextField
                id="fm03-pob"
                label="Place of birth"
                value={snapshot.placeOfBirth}
                onChange={(e) => updateField('placeOfBirth', e.target.value)}
                required
                errorText={errors.placeOfBirth}
              />
              <OwTextField
                id="fm03-cob"
                label="Country of birth"
                value={snapshot.countryOfBirth}
                onChange={(e) => updateField('countryOfBirth', e.target.value)}
                required
              />
              <OwTextField
                id="fm03-nat-current"
                label="Current nationality"
                value={snapshot.currentNationalities}
                onChange={(e) => updateField('currentNationalities', e.target.value)}
                required
              />
              <OwTextField
                id="fm03-nat-birth"
                label="Nationality at birth"
                value={snapshot.nationalityAtBirth}
                onChange={(e) => updateField('nationalityAtBirth', e.target.value)}
              />
            </Box>
          </OwSurfaceCard>

          <OwSurfaceCard
            title="Passport details"
            collapsible
            collapsed={Boolean(collapsedSections.passport)}
            onToggleCollapsed={() => toggleSection('passport')}
            collapseAriaLabel={t('intakeCollapseSection')}
            expandAriaLabel={t('intakeExpandSection')}
          >
            <Box sx={{ display: 'grid', gridTemplateColumns: formGridTwoCol, gap: OW09_SPACE.gridGap }}>
              <OwSelectField
                id="fm03-passport-type"
                label="Passport type"
                value={snapshot.passportType}
                onChange={(val) => updateField('passportType', val)}
                required
                errorText={errors.passportType}
                options={[
                  { value: 'ORDINARY', label: 'Ordinary Passport' },
                  { value: 'OFFICIAL', label: 'Official Passport' },
                  { value: 'OTHER', label: 'Other Travel Document' },
                ]}
              />
              {snapshot.passportType === 'OTHER' && (
                <OwTextField
                  id="fm03-other-passport"
                  label="Specify other passport type"
                  value={snapshot.otherPassportType}
                  onChange={(e) => updateField('otherPassportType', e.target.value)}
                  required
                  errorText={errors.otherPassportType}
                />
              )}
              <OwTextField
                id="fm03-passport-number"
                label="Passport number"
                value={snapshot.passportNumber}
                onChange={(e) => updateField('passportNumber', e.target.value)}
                required
                errorText={errors.passportNumber}
              />
              <OwTextField
                id="fm03-issuing-country"
                label="Passport issuing country"
                value={snapshot.passportIssuingCountry}
                onChange={(e) => updateField('passportIssuingCountry', e.target.value)}
              />
              <OwTextField
                id="fm03-issuing-authority"
                label="Issuing authority"
                value={snapshot.passportIssuingAuthority}
                onChange={(e) => updateField('passportIssuingAuthority', e.target.value)}
              />
              <OwTextField
                id="fm03-place-issue"
                label="Place of issue"
                value={snapshot.placeOfPassportIssue}
                onChange={(e) => updateField('placeOfPassportIssue', e.target.value)}
              />
              <OwDateField
                id="fm03-issue-date"
                label="Passport issue date"
                value={snapshot.passportIssueDate}
                onChange={(e) => updateField('passportIssueDate', e.target.value)}
                maxDate={snapshot.passportExpiryDate || undefined}
                required
                errorText={errors.passportIssueDate}
              />
              <OwDateField
                id="fm03-expiry-date"
                label="Passport expiry date"
                value={snapshot.passportExpiryDate}
                onChange={(e) => updateField('passportExpiryDate', e.target.value)}
                minDate={snapshot.passportIssueDate || undefined}
                required
                errorText={errors.passportExpiryDate}
              />
            </Box>
          </OwSurfaceCard>

          <OwSurfaceCard
            title="Contact & residential address"
            collapsible
            collapsed={Boolean(collapsedSections.contact)}
            onToggleCollapsed={() => toggleSection('contact')}
            collapseAriaLabel={t('intakeCollapseSection')}
            expandAriaLabel={t('intakeExpandSection')}
          >
            <Box sx={{ display: 'grid', gridTemplateColumns: formGridTwoCol, gap: OW09_SPACE.gridGap }}>
              <OwSelectField
                id="fm03-contact-route"
                label="Preferred contact route"
                value={snapshot.contactRoute}
                onChange={(val) => updateField('contactRoute', val as 'EMAIL' | 'PHONE')}
                options={[
                  { value: 'PHONE', label: 'Mobile phone' },
                  { value: 'EMAIL', label: 'Email address' },
                ]}
              />
              <OwTextField
                id="fm03-mobile"
                label="Applicant mobile number"
                type="tel"
                value={snapshot.applicantMobile}
                onChange={(e) => updateField('applicantMobile', e.target.value)}
                placeholder="+8801712345678"
                required
                errorText={errors.applicantMobile}
              />
              <OwTextField
                id="fm03-email"
                label="Applicant email address"
                type="email"
                value={snapshot.applicantEmail}
                onChange={(e) => updateField('applicantEmail', e.target.value)}
                required={snapshot.contactRoute === 'EMAIL'}
                errorText={errors.applicantEmail}
              />
              <OwSelectField
                id="fm03-address-country"
                label="Address country"
                value={snapshot.addressCountry}
                onChange={(val) => updateField('addressCountry', val)}
                options={[
                  { value: 'Bangladesh', label: 'Bangladesh' },
                  { value: 'Other', label: 'Other country' },
                ]}
              />
              {snapshot.addressCountry === 'Bangladesh' && (
                <>
                  <OwSelectField
                    id="fm03-division"
                    label="Bangladesh division"
                    value={snapshot.division}
                    onChange={(val) => updateField('division', val)}
                    required
                    loading={refCatalogLoading}
                    loadingText={t('loadingOptions')}
                    unresolvedValueLabel={t('unresolvedReferenceValue')}
                    errorText={errors.division}
                    options={divisions.map((d) => ({ value: d, label: d }))}
                  />
                  <OwAutocompleteField
                    id="fm03-district"
                    label="Bangladesh district"
                    value={snapshot.district}
                    onChange={(val) => updateField('district', val)}
                    required
                    loading={refCatalogLoading}
                    loadingText={t('loadingOptions')}
                    unresolvedValueLabel={t('unresolvedReferenceValue')}
                    errorText={errors.district}
                    options={districts.map((d) => ({ value: d, label: d }))}
                  />
                </>
              )}
              <OwTextField
                id="fm03-postal"
                label="Postal code"
                value={snapshot.postalCode}
                onChange={(e) => updateField('postalCode', e.target.value)}
              />
              <Box sx={{ gridColumn: { xs: 'auto', md: 'span 2' } }}>
                <OwTextField
                  id="fm03-address-line"
                  label="Street / village address line"
                  value={snapshot.addressLine}
                  onChange={(e) => updateField('addressLine', e.target.value)}
                  required
                  errorText={errors.addressLine}
                />
              </Box>
            </Box>
          </OwSurfaceCard>
        </Box>
      )}

      {/* Step 2: FM04 Employer & Employment */}
      {activeStep === 2 && (
        <OwSurfaceCard
          title={t('bdAssistedStep3')}
          collapsible
          collapsed={Boolean(collapsedSections.employer)}
          onToggleCollapsed={() => toggleSection('employer')}
          collapseAriaLabel={t('intakeCollapseSection')}
          expandAriaLabel={t('intakeExpandSection')}
        >
          <Box sx={{ display: 'grid', gridTemplateColumns: formGridTwoCol, gap: OW09_SPACE.gridGap }}>
            <OwTextField
              id="fm04-employer-name"
              label="Employer legal name"
              value={snapshot.employerLegalName}
              onChange={(e) => updateField('employerLegalName', e.target.value)}
              required
              errorText={errors.employerLegalName}
            />
            <OwTextField
              id="fm04-reg-num"
              label="Employer registration number (optional)"
              value={snapshot.employerRegistrationNumber}
              onChange={(e) => updateField('employerRegistrationNumber', e.target.value)}
            />
            <OwTextField
              id="fm04-tax-id"
              label="Employer tax identifier (PIB)"
              value={snapshot.employerTaxIdentifier}
              onChange={(e) => updateField('employerTaxIdentifier', e.target.value)}
            />
            <Box sx={{ gridColumn: { xs: 'auto', sm: isTwoColumnActive && !rosterCollapsed ? 'span 2' : 'auto', md: isTwoColumnActive && !rosterCollapsed ? 'span 2' : 'span 3' } }}>
              <OwTextField
                id="fm04-employer-address"
                label="Employer registered address in Serbia"
                value={snapshot.employerRegisteredAddress}
                onChange={(e) => updateField('employerRegisteredAddress', e.target.value)}
                required
                errorText={errors.employerRegisteredAddress}
              />
            </Box>
            <OwTextField
              id="fm04-contact-person"
              label="Employer contact person"
              value={snapshot.employerContactPerson}
              onChange={(e) => updateField('employerContactPerson', e.target.value)}
            />
            <OwTextField
              id="fm04-contact-phone"
              label="Employer contact phone"
              value={snapshot.employerContactPhone}
              onChange={(e) => updateField('employerContactPhone', e.target.value)}
            />
            <OwTextField
              id="fm04-contact-email"
              label="Employer contact email"
              type="email"
              value={snapshot.employerContactEmail}
              onChange={(e) => updateField('employerContactEmail', e.target.value)}
            />
            <OwTextField
              id="fm04-job-title"
              label="Offered job title or trade"
              value={snapshot.jobTitle}
              onChange={(e) => updateField('jobTitle', e.target.value)}
              required
              errorText={errors.jobTitle}
            />
            <OwTextField
              id="fm04-salary"
              label="Monthly gross salary"
              type="number"
              value={snapshot.monthlySalary}
              onChange={(e) => updateField('monthlySalary', e.target.value)}
              required
              errorText={errors.monthlySalary}
            />
            <OwSelectField
              id="fm04-currency"
              label="Salary currency"
              value={snapshot.salaryCurrency}
              onChange={(val) => updateField('salaryCurrency', val)}
              options={[
                { value: 'EUR', label: 'EUR (Euro)' },
                { value: 'RSD', label: 'RSD (Serbian Dinar)' },
              ]}
            />
          </Box>
          <Box sx={{ mt: 5 }}>
            <OwCheckboxField
              id="fm04-representative-acting"
              label="An authorized representative is submitting on behalf of the applicant (requires Power of Attorney document upload)"
              checked={snapshot.representativeActing}
              onChange={(checked) => updateField('representativeActing', checked)}
            />
          </Box>
        </OwSurfaceCard>
      )}

      {/* Step 3: FM05 Fixed Supporting Document Slots (6 Required + 2 Optional) */}
      {activeStep === 3 && (
        <OwSurfaceCard
          title={t('bdAssistedStep4')}
          subtitle={t('intakeDocsSubtitle')}
          collapsible
          collapsed={Boolean(collapsedSections.documents)}
          onToggleCollapsed={() => toggleSection('documents')}
          collapseAriaLabel={t('intakeCollapseSection')}
          expandAriaLabel={t('intakeExpandSection')}
          headerActions={
            <OwStatusChip
              label={`${formatNumber(docSummary.requiredAttached)}/${formatNumber(docSummary.requiredTotal)} ${t('requiredLabel')} · ${formatNumber(docSummary.optionalAttached)}/${formatNumber(docSummary.optionalTotal)} ${t('optionalLabel')}`}
              tone={docSummary.allRequiredPresent ? 'success' : 'warning'}
              size="compact"
            />
          }
        >
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: OW09_SPACE.sectionGap }}>
            {refCatalogError && (
              <Alert
                severity="error"
                action={
                  <OwButton intent="text" onClick={() => refetchRefCatalog()}>
                    {t('retry')}
                  </OwButton>
                }
              >
                {resolveLocalizedErrorMessage(refCatalogError, t, 'errorGenericRequestFailed')}
              </Alert>
            )}
            {refCatalogLoading && documentSlots.length === 0 && (
              <Typography variant="body2" sx={{ color: OW09_COLORS.secondaryText }}>
                Loading authorized document slot catalogue...
              </Typography>
            )}

            {/* 6 Required Document Slots */}
            <Box>
              <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: '14px' }}>
                {t('intakeRequiredDocsHeading')} ({formatNumber(docSummary.requiredAttached)}/{formatNumber(docSummary.requiredTotal)})
              </Typography>
              <Stack spacing="16px">
                {session &&
                  documentSlots
                    .filter((slot) => slot.required)
                    .map((slot) => (
                      <OwDocumentUploader
                        key={slot.fieldId}
                        fieldId={slot.fieldId}
                        label={resolveLocalizedRecordLabel(locale, {
                          en: slot.labelEn,
                          bn: slot.labelBn,
                        })}
                        labelEn={slot.labelEn}
                        labelBn={slot.labelBn}
                        required
                        caseId={draftCaseId}
                        actor={session}
                        files={documents.filter((d) => d.fieldId === slot.fieldId)}
                        errorText={errors[slot.fieldId]}
                        onAttached={handleAttachSlot}
                        onRemoved={handleRemoveSlot}
                      />
                    ))}
              </Stack>
            </Box>

            <Divider />

            {/* 2 Optional Document Slots */}
            <Box>
              <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: '14px' }}>
                {t('intakeOptionalDocsHeading')} ({formatNumber(docSummary.optionalAttached)}/{formatNumber(docSummary.optionalTotal)})
              </Typography>
              <Stack spacing="16px">
                {session &&
                  documentSlots
                    .filter((slot) => !slot.required)
                    .map((slot) => (
                      <OwDocumentUploader
                        key={slot.fieldId}
                        fieldId={slot.fieldId}
                        label={resolveLocalizedRecordLabel(locale, {
                          en: slot.labelEn,
                          bn: slot.labelBn,
                        })}
                        labelEn={slot.labelEn}
                        labelBn={slot.labelBn}
                        required={false}
                        caseId={draftCaseId}
                        actor={session}
                        files={documents.filter((d) => d.fieldId === slot.fieldId)}
                        errorText={errors[slot.fieldId]}
                        onAttached={handleAttachSlot}
                        onRemoved={handleRemoveSlot}
                      />
                    ))}
              </Stack>
            </Box>

            <OwTextField
              id="fm05-comments"
              label="Additional application comments (optional)"
              value={snapshot.applicationComments}
              onChange={(e) => updateField('applicationComments', e.target.value)}
              multiline
              minRows={3}
            />
          </Box>
        </OwSurfaceCard>
      )}

      {activeStep === 4 && submissionMode === 'COMPANY_REPRESENTATIVE' && <OwSurfaceCard title={t('reviewFeeSectionTitle')}>
        <CompanySubmissionSummary review={companyReview} companyName={selectedCompanyRecord?.legalName ?? ''}
          reference={companySubmissionId} disabled={companyFinalizeMutation.isPending}
          onEdit={id => {handleSelectCompanySlot(id); setActiveStep(1);}} onConsent={setSlotConsent}/>
      </OwSurfaceCard>}
      {/* Step 4: FM06 Canonical Read-Only Preview, Fee Summary, Version History & Explicit K01 Consent */}
      {activeStep === 4 && submissionMode !== 'COMPANY_REPRESENTATIVE' && (
        <OwSurfaceCard
          title={t('reviewFeeSectionTitle')}
          subtitle={t('reviewFeeSectionSubtitle')}
          collapsible
          collapsed={Boolean(collapsedSections.review)}
          onToggleCollapsed={() => toggleSection('review')}
          collapseAriaLabel={t('intakeCollapseSection')}
          expandAriaLabel={t('intakeExpandSection')}
        >
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns:
                isTwoColumnActive && !rosterCollapsed
                  ? '1fr'
                  : { xs: '1fr', md: 'repeat(3, 1fr)' },
              gap: OW09_SPACE.gridGap,
              pb: OW09_SPACE.sectionGap,
              mb: OW09_SPACE.sectionGap,
              borderBottom: `1px solid ${OW09_COLORS.borderSubtle}`,
            }}
          >
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: OW09_COLORS.secondaryText, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                Applicant & passport
              </Typography>
              <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                {snapshot.givenNames} {snapshot.surname}
              </Typography>
              <Typography variant="body2" sx={{ color: OW09_COLORS.secondaryText }}>
                {snapshot.passportNumber} ({snapshot.passportType}) · {snapshot.dateOfBirth}
              </Typography>
              <Typography variant="body2" sx={{ color: OW09_COLORS.secondaryText }}>
                {snapshot.applicantMobile} {snapshot.applicantEmail ? `· ${snapshot.applicantEmail}` : ''}
              </Typography>
              <Typography variant="body2" sx={{ color: OW09_COLORS.secondaryText }}>
                {snapshot.addressLine}, {snapshot.district}, {snapshot.division}
              </Typography>
            </Stack>
            <Stack
              spacing={0.75}
              sx={{
                pl: { xs: 0, md: 3.5 },
                borderLeft: { xs: 'none', md: `1px solid ${OW09_COLORS.borderSubtle}` },
              }}
            >
              <Typography variant="caption" sx={{ fontWeight: 700, color: OW09_COLORS.secondaryText, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                {t('intakePartyDistinctionTitle')}
              </Typography>
              <Typography variant="body2">
                <Box component="span" sx={{ color: OW09_COLORS.secondaryText }}>{t('labelSubmittingCompany')}:</Box>{' '}
                <Box component="span" sx={{ fontWeight: 600 }}>
                  {t('applyAsIndividualTitle')}
                </Box>
              </Typography>
              <Typography variant="body2">
                <Box component="span" sx={{ color: OW09_COLORS.secondaryText }}>{t('ow14RecruitingAgencyLabel')}:</Box>{' '}
                <Box component="span" sx={{ fontWeight: 600 }}>
                  {recruitingAgencyName.trim() || t('labelNotApplicable')}
                  {recruitingAgencyLicenseNumber.trim() ? ` (${recruitingAgencyLicenseNumber.trim()})` : ''}
                </Box>
              </Typography>
              <Typography variant="body2">
                <Box component="span" sx={{ color: OW09_COLORS.secondaryText }}>{t('labelDeclaredEmployer')}:</Box>{' '}
                <Box component="span" sx={{ fontWeight: 600 }}>{snapshot.employerLegalName}</Box>
              </Typography>
            </Stack>
            <Stack
              spacing={0.75}
              sx={{
                pl: { xs: 0, md: 3.5 },
                borderLeft: { xs: 'none', md: `1px solid ${OW09_COLORS.borderSubtle}` },
              }}
            >
              <Typography variant="caption" sx={{ fontWeight: 700, color: OW09_COLORS.secondaryText, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                Employer & documents
              </Typography>
              <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                {snapshot.employerLegalName}
              </Typography>
              <Typography variant="body2" sx={{ color: OW09_COLORS.secondaryText }}>
                {snapshot.employerRegisteredAddress}
              </Typography>
              <Typography variant="body2" className="tabular-nums" sx={{ color: OW09_COLORS.secondaryText }}>
                {snapshot.jobTitle} · {snapshot.monthlySalary} {snapshot.salaryCurrency}/month
              </Typography>
              <Typography variant="body2" sx={{ fontWeight: 600, color: OW09_COLORS.primary }}>
                {t('rosterDocStatusLabel')}: {docSummary.summaryText}
              </Typography>
            </Stack>
          </Box>

          {/* Deferred Per-Applicant Fee Summary (shown at Final Preview before Payment) */}
          <Box sx={{ mb: 4 }}>
            <PerApplicantFeeBreakdownCard breakdown={liveFeeBreakdown} />
          </Box>

          {/* Preserved Application Version History */}
          {draftRecord?.versionHistory && draftRecord.versionHistory.length > 0 && (
            <Box
              data-testid="preserved-version-history"
              sx={{
                mb: 4,
                pb: 3,
                borderBottom: `1px solid ${OW09_COLORS.borderSubtle}`,
              }}
            >
              <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1.5 }}>
                {t('versionHistoryTitle')} ({formatNumber(draftRecord.versionHistory.length)})
              </Typography>
              <Stack spacing={1}>
                {draftRecord.versionHistory.map((ver) => (
                  <Box
                    key={`${ver.versionNumber}-${ver.revision}-${ver.recordedAt}`}
                    sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 1 }}
                  >
                    <Typography variant="body2">
                      <strong>v{ver.versionNumber} (Rev {ver.revision})</strong> · {ver.summary}
                    </Typography>
                    <Typography variant="caption" sx={{ color: OW09_COLORS.secondaryText }}>
                      {ver.actorName} · {formatDateTime(ver.recordedAt, 'Asia/Dhaka')}
                    </Typography>
                  </Box>
                ))}
              </Stack>
            </Box>
          )}

          <OwCheckboxField
            id="fm06-consent-k01"
            label="I confirm that the applicant has reviewed these details and the fee summary, and explicitly consented to private employment verification processing by One World.BD."
            checked={consentAccepted}
            onChange={(checked) => {
              setConsentAccepted(checked);
              if (checked && errors.consentAccepted) {
                setErrors((prev) => {
                  const copy = { ...prev };
                  delete copy.consentAccepted;
                  return copy;
                });
              }
            }}
            errorText={errors.consentAccepted}
          />
        </OwSurfaceCard>
      )}

      {activeStep === 5 && submissionMode === 'COMPANY_REPRESENTATIVE' && <OwSurfaceCard title={t('paymentStepShort')}>
        <Stack spacing={3}>
          <CompanySubmissionSummary review={companyReview} companyName={selectedCompanyRecord?.legalName ?? ''}
            reference={companySubmissionId} payment disabled onEdit={() => {}} onConsent={() => {}}/>
          <Alert severity="info">{t('feeSimulationDisclaimer')}</Alert>
          {liveCompanySlots.every(s => s.draftRecord?.paidStatus === 'PAID') ? <Alert severity="success">{ct("Payment settled for every applicant.","সব আবেদনকারীর পেমেন্ট সম্পন্ন হয়েছে।","Плаћање је завршено за све подносиоце.")}</Alert>
            : liveCompanySlots.some(s => s.draftRecord?.paidStatus === 'PENDING') ?
              <OwButton loading={companyCancelMutation.isPending} onClick={() => companyCancelMutation.mutate()}>{ct("Cancel pending payment","অপেক্ষমাণ পেমেন্ট বাতিল করুন","Откажи плаћање на чекању")}</OwButton>
              : <>
                <OwSelectField id="company-payment-channel" label="Payment channel" value={paymentChannel}
                  options={[{value:'ONLINE',label:ct("Online payment","অনলাইন পেমেন্ট","Онлајн плаћање")},{value:'BRANCH',label:ct("Dhaka Office counter","ঢাকা অফিস কাউন্টার","Шалтер канцеларије у Даки")}]}
                  onChange={v => setPaymentChannel(v as 'ONLINE' | 'BRANCH')}/>
                <OwSelectField id="company-payment-group" label="Payment method group" value={paymentGroup}
                  options={Object.keys(PAYMENT_METHODS).map(v => ({value:v,label:v}))}
                  onChange={v => {const g=v as typeof paymentGroup;setPaymentGroup(g);setPaymentMethod(PAYMENT_METHODS[g][0]);}}/>
                <OwSelectField id="company-payment-method" label="Payment method" value={paymentMethod}
                  options={PAYMENT_METHODS[paymentGroup].map(v => ({value:v,label:v}))} onChange={setPaymentMethod}/>
                <Box sx={{display:'flex',flexWrap:'wrap',gap:1}}>
                  {(['PAID','PENDING','FAILED'] as const).map(outcome => <OwButton key={outcome}
                    intent={outcome==='PAID'?'primary':'secondary'} loading={companyPaymentMutation.isPending}
                    onClick={() => companyPaymentMutation.mutate(outcome)}>
                    {outcome==='PAID'?ct("Simulate successful payment","সফল পেমেন্ট অনুকরণ করুন","Симулирај успешно плаћање"):outcome==='PENDING'?ct("Simulate pending attempt","অপেক্ষমাণ প্রচেষ্টা অনুকরণ করুন","Симулирај покушај на чекању"):ct("Simulate failed attempt","ব্যর্থ প্রচেষ্টা অনুকরণ করুন","Симулирај неуспешан покушај")}
                  </OwButton>)}
                </Box>
              </>}
        </Stack>
      </OwSurfaceCard>}
      {/* Step 5: FM07 Simulated Payment, Demo Citizen Access & Serbia Handoff */}
      {activeStep === 5 && submissionMode !== 'COMPANY_REPRESENTATIVE' && draftRecord && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: OW09_SPACE.sectionGap }}>
          <OwSurfaceCard
            title={t('paymentStepShort')}
            subtitle={`${draftRecord.reference} · FEE-v2.1 · ${formatBdt(draftRecord.amountBdt)}`}
            collapsible
            collapsed={Boolean(collapsedSections.payment)}
            onToggleCollapsed={() => toggleSection('payment')}
            collapseAriaLabel={t('intakeCollapseSection')}
            expandAriaLabel={t('intakeExpandSection')}
          >
            <Stack spacing={3.5}>
              <PerApplicantFeeBreakdownCard breakdown={liveFeeBreakdown} />

              {draftRecord.provisioningStatus === 'PAID_PROVISIONING_PENDING' && (
                <Alert severity="warning">
                  {t('ow14ProvisioningPendingNotice')}
                </Alert>
              )}

              {draftRecord.paidStatus === 'FAILED' && (
                <Alert severity="error" data-testid="payment-failed-alert">
                  {t('paymentFailedNoCodeNotice')}
                </Alert>
              )}

              {draftRecord.paidStatus === 'PAID' ? (
                <Alert severity="success" data-testid="payment-settled-alert">
                  Payment order settled ({draftRecord.paymentHistory[0]?.receiptReference}). Single committed receipt issued — duplicate receipts are blocked.
                </Alert>
              ) : (
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <OwRadioGroupField
                      id="fm07-channel"
                      label="Payment channel"
                      row
                      value={paymentChannel}
                      onChange={(val) => setPaymentChannel(val as 'ONLINE' | 'BRANCH')}
                      options={[
                        { value: 'ONLINE', label: 'Online payment' },
                        { value: 'BRANCH', label: 'Dhaka Office counter (Branch)' },
                      ]}
                    />
                    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2, 1fr)' }, gap: 4 }}>
                      <OwSelectField
                        id="fm07-group"
                        label="Payment method group"
                        value={paymentGroup}
                        onChange={(val) => {
                          const nextGroup = val as 'MOBILE_BANKING' | 'CARD' | 'INTERNET_BANKING';
                          setPaymentGroup(nextGroup);
                          setPaymentMethod(PAYMENT_METHODS[nextGroup][0]);
                        }}
                        options={[
                          { value: 'MOBILE_BANKING', label: 'Mobile banking' },
                          { value: 'CARD', label: 'Debit / Credit card' },
                          { value: 'INTERNET_BANKING', label: 'Internet banking' },
                        ]}
                      />
                      <OwSelectField
                        id="fm07-method"
                        label="Payment method"
                        value={paymentMethod}
                        onChange={setPaymentMethod}
                        options={PAYMENT_METHODS[paymentGroup].map((m) => ({ value: m, label: m }))}
                      />
                    </Box>
                  </Box>

                  <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2 }}>
                    <OwButton
                      intent="primary"
                      loading={paymentMutation.isPending}
                      onClick={() => paymentMutation.mutate('PAID')}
                    >
                      {draftRecord.paidStatus === 'FAILED'
                        ? t('retrySuccessfulPayment')
                        : 'Simulate successful payment'}
                    </OwButton>
                    <OwButton
                      intent="secondary"
                      loading={paymentMutation.isPending}
                      onClick={() => paymentMutation.mutate('PENDING')}
                    >
                      Simulate pending attempt
                    </OwButton>
                    <OwButton
                      intent="secondary"
                      loading={paymentMutation.isPending}
                      onClick={() => paymentMutation.mutate('FAILED')}
                    >
                      Simulate failed attempt
                    </OwButton>
                  </Box>
                </Box>
              )}

              {draftRecord.paymentHistory.length > 0 && (
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.5 }}>
                    Payment attempts & committed receipts
                  </Typography>
                  {draftRecord.paymentHistory.map((p, idx) => (
                    <Box
                      key={p.paymentOrderId}
                      sx={{
                        py: 2,
                        borderTop: idx === 0 ? `1px solid ${OW09_COLORS.borderSubtle}` : 'none',
                        borderBottom: `1px solid ${OW09_COLORS.borderSubtle}`,
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 2,
                      }}
                    >
                      <Box>
                        <Typography variant="subtitle1" className="tabular-nums">
                          {p.paymentOrderId} · {formatBdt(p.amountBdt)}
                        </Typography>
                        <Typography variant="body2">
                          {p.channelLabel} · {p.selectedMethod ?? 'Simulated'} ·{' '}
                          {formatDateTime(p.recordedAt, 'Asia/Dhaka')}
                        </Typography>
                      </Box>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                        <OwStatusChip
                          label={formatStatusLabel(p.status, locale)}
                          tone={p.status === 'PAID' ? 'success' : p.status === 'FAILED' ? 'danger' : 'warning'}
                          size="compact"
                        />
                        {p.status === 'PENDING' && (
                          <OwButton
                            intent="secondary"
                            loading={checkPaymentStatusMutation.isPending}
                            onClick={() => checkPaymentStatusMutation.mutate(p.paymentOrderId)}
                          >
                            {t('retry')}
                          </OwButton>
                        )}
                        {p.status === 'PENDING' && p.attemptId && (
                          <OwButton
                            intent="secondary"
                            loading={cancelPaymentMutation.isPending}
                            onClick={() => cancelPaymentMutation.mutate(p.attemptId!)}
                          >
                            Cancel attempt
                          </OwButton>
                        )}
                        {p.receiptReference && (
                          <OwButton
                            intent="secondary"
                            onClick={async () => {
                              try {
                                const receiptRes = await adminApi.getCasePaymentReceipt(
                                  draftRecord.caseId,
                                );
                                const ref = receiptRes.data?.receiptReference ?? p.receiptReference!;
                                const verifiedAmount = receiptRes.data?.amountBdt ?? p.amountBdt;
                                setReceiptPreview({
                                  documentId: ref,
                                  title: `${t('viewReceipt')} · ${ref}`,
                                  documentType: 'Read-only committed payment receipt',
                                  versionLabel: p.feePolicyVersion,
                                  verificationLabel: formatStatusLabel('PAID', locale),
                                  verificationTone: 'success',
                                  issuedAt: formatDateTime(p.recordedAt, 'Asia/Dhaka'),
                                  canDownload: false,
                                  sections: [
                                    {
                                      heading: 'Payment details',
                                      body: `Reference: ${draftRecord.reference}\nApplicant: ${draftRecord.applicantName}\nOrder ID: ${p.paymentOrderId}\nReceipt reference: ${ref}\nAmount: ${formatBdt(verifiedAmount)}\nMethod: ${p.selectedMethod ?? p.channelLabel}`,
                                    },
                                  ],
                                });
                              } catch (err) {
                                notify(resolveLocalizedErrorMessage(err, t), 'error');
                              }
                            }}
                          >
                            {t('viewReceipt')}
                          </OwButton>
                        )}
                      </Box>
                    </Box>
                  ))}
                </Box>
              )}

              <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 2, pt: 1 }}>
                {draftRecord.submittingCompanyId ? (
                  <OwButton
                    data-testid="add-next-company-applicant"
                    intent="secondary"
                    startIcon={<PersonAddAlt1RoundedIcon />}
                    onClick={handleAddNextApplicantForCompany}
                  >
                    {t('addAnotherApplicantForCompany')}
                  </OwButton>
                ) : (
                  <span />
                )}
                <OwButton
                  intent="primary"
                  onClick={() => navigate(`/bangladesh/cases/${draftRecord.caseId}`)}
                >
                  Open case record
                </OwButton>
              </Box>
            </Stack>
          </OwSurfaceCard>

          <SimulationCitizenAccessCard
            viewingCaseId={draftRecord.caseId}
            record={draftRecord}
            simulationAccess={draftRecord.simulationCitizenAccess ?? null}
          />
        </Box>
      )}
          </Box>
        </Box>
      )}

        </Box>
      </Box>

      {/* Sticky Bottom Navigation Bar for Steps 0–4 */}
      {activeStep < 5 && (
        <Box
          component="footer"
          sx={{
            flexShrink: 0,
            backgroundColor: OW09_COLORS.surface,
            borderTop: `1px solid ${OW09_COLORS.borderSubtle}`,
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
                color: OW09_COLORS.secondaryText,
                fontWeight: 500,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {t('intakeStepOfTotal', {
                current: formatNumber(activeStep + 1),
                total: formatNumber(stepLabels.length),
              })}
              {` · ${stepLabels[activeStep] ?? ''}`}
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
                disabled={activeStep === 0}
                onClick={() => setActiveStep((prev) => Math.max(0, prev - 1))}
                sx={{ whiteSpace: 'nowrap', minHeight: 40 }}
              >
                {t('back')}
              </OwButton>
              {activeStep < 4 ? (
                <OwButton
                  intent="primary"
                  endIcon={<ArrowForwardRoundedIcon />}
                  data-testid="intake-next-step-btn"
                  onClick={handleNextStep}
                  sx={{ whiteSpace: 'nowrap', minHeight: 40 }}
                >
                  {t('intakeNextStepNamed', { step: stepLabels[activeStep + 1] ?? '' })}
                </OwButton>
              ) : (
                <OwButton
                  intent="primary"
                  startIcon={<CheckCircleRoundedIcon />}
                  loading={finalizeMutation.isPending || companyFinalizeMutation.isPending}
                  disabled={submissionMode === 'COMPANY_REPRESENTATIVE' && !companyReview.canFinalize}
                  onClick={handleFinalize}
                  sx={{ whiteSpace: 'nowrap', minHeight: 40 }}
                >
                  {t('bdAssistedFinalizeLock')}
                </OwButton>
              )}
            </Box>
          </Box>
        </Box>
      )}

      <OwConfirmDialog
        open={cancelDraftOpen}
        onClose={() => setCancelDraftOpen(false)}
        onConfirm={async (reason) => {
          await cancelDraftMutation.mutateAsync(reason);
        }}
        title="Cancel assisted draft application"
        description="This cancels the unlocked draft application prior to payment. Committed paid cases cannot be cancelled."
        confirmLabel="Cancel draft"
        cancelLabel={t('close')}
        requireReason={false}
        reasonLabel="Cancellation reason (optional)"
        intent="danger"
        loading={cancelDraftMutation.isPending}
      />

      <OwDocumentPreview
        open={Boolean(receiptPreview)}
        onClose={() => setReceiptPreview(null)}
        document={receiptPreview}
        onDownload={(docId) => notify(`Prepared download for ${docId}.`, 'info')}
      />
    </Box>
  );
};
