import React, { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Divider from '@mui/material/Divider';
import Step from '@mui/material/Step';
import StepLabel from '@mui/material/StepLabel';
import Stepper from '@mui/material/Stepper';
import Typography from '@mui/material/Typography';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { adminApi } from '../../api/endpoints/adminApi';
import { createScopedQueryKey, createScopedQueryPrefix } from '../../api/client/queryKeys';
import type {
  ApplicationIntakeSnapshot,
  BangladeshApplicationRecord,
  UploadedFileSlotRecord,
} from '../../api/contracts/types';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import AssignmentRoundedIcon from '@mui/icons-material/AssignmentRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import SaveRoundedIcon from '@mui/icons-material/SaveRounded';
import { OwButton } from '../../design-system/components/OwButton';
import { OwNextActionBanner } from '../../design-system/components/OwNextActionBanner';
import { OwPageHeader } from '../../design-system/components/OwPageHeader';
import { OwStatusChip } from '../../design-system/components/OwStatusChip';
import { OwSurfaceCard } from '../../design-system/components/OwSurfaceCard';
import { OW09_COLORS, OW09_RADIUS } from '../../design-system/tokens/ow09Tokens';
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
  const { t, locale, formatBdt, formatDateTime } = useLocalization();
  const { session } = useAuth();
  const { notify } = useNotification();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const canCreateAssisted = canPerformAction({
    session,
    action: 'BD_ASSISTED_CREATE',
    requiredOffice: 'BD',
  });

  const [activeStep, setActiveStep] = useState(0);
  const [draftCaseId, setDraftCaseId] = useState<string | undefined>(routeCaseId);
  const [draftRecord, setDraftRecord] = useState<BangladeshApplicationRecord | null>(null);
  const [snapshot, setSnapshot] = useState<ApplicationIntakeSnapshot>(DEFAULT_SNAPSHOT);
  const [documents, setDocuments] = useState<UploadedFileSlotRecord[]>([]);
  const [consentAccepted, setConsentAccepted] = useState(false); // K01 default unchecked
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [cancelDraftOpen, setCancelDraftOpen] = useState(false);

  // FM07 Simulated Payment controls
  const [paymentChannel, setPaymentChannel] = useState<'ONLINE' | 'BRANCH'>('ONLINE');
  const [paymentGroup, setPaymentGroup] = useState<'MOBILE_BANKING' | 'CARD' | 'INTERNET_BANKING'>(
    'MOBILE_BANKING',
  );
  const [paymentMethod, setPaymentMethod] = useState('bKash (Simulated)');
  const [receiptPreview, setReceiptPreview] = useState<DocumentPreviewMetadata | null>(null);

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
      if (rec.intakeSnapshot) {
        setSnapshot((prev) => ({ ...prev, ...rec.intakeSnapshot }));
      }
      setDocuments(rec.documents ?? []);
      if (rec.locked) {
        setActiveStep(5);
      }
    }
  }, [loadedDraft]);

  const updateField = <K extends keyof ApplicationIntakeSnapshot>(
    key: K,
    value: ApplicationIntakeSnapshot[K],
  ) => {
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
      return adminApi.createAndSimulatePayment({
        caseId: draftCaseId,
        channel: paymentChannel,
        methodGroup: paymentGroup,
        selectedMethod: paymentMethod,
        outcome,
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
      notify(`Authoritative payment status (A12): ${statusLabel}.`, 'info');
    },
    onError: (err) => {
      notify(resolveLocalizedErrorMessage(err, t), 'error');
    },
  });

  const stepLabels = [
    t('bdAssistedStep1'),
    t('bdAssistedStep2'),
    t('bdAssistedStep3'),
    t('bdAssistedStep4'),
    t('bdAssistedStep5'),
    t('bdAssistedStep6'),
  ];

  const handleNextStep = () => {
    if (activeStep <= 3) {
      const check = validateFullApplicationIntake(
        snapshot,
        documents,
        consentAccepted,
        activeStep as 0 | 1 | 2 | 3,
      );
      setErrors(check.errors);
      if (!check.valid) return;
      setActiveStep((prev) => prev + 1);
    }
  };

  const handleFinalize = () => {
    const check = validateFullApplicationIntake(snapshot, documents, consentAccepted);
    setErrors(check.errors);
    if (!check.valid) return;
    finalizeMutation.mutate();
  };

  const divisions = Object.keys(divisionsDistricts);
  const districts = divisionsDistricts[snapshot.division] ?? [];

  const handleAttachSlot = (record: UploadedFileSlotRecord) => {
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
    setDocuments((prev) => prev.filter((d) => d.linkId !== linkId));
  };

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

  return (
    <Box>
      <OwPageHeader
        title={
          draftRecord
            ? `${t('navBdAssistedIntake')} — ${draftRecord.reference}`
            : t('navBdAssistedIntake')
        }
        subtitle={t('bdPageSubtitle')}
        backLabel={t('back')}
        onBack={() => navigate('/bangladesh')}
        breadcrumbs={[
          { label: t('workspaceBangladesh'), to: '/bangladesh' },
          { label: t('navBdAssistedIntake') },
        ]}
        actions={
          <Box sx={{ display: 'flex', gap: 2 }}>
            {!isLocked && (
              <OwButton
                intent="secondary"
                startIcon={<SaveRoundedIcon />}
                loading={saveDraftMutation.isPending}
                onClick={() => saveDraftMutation.mutate()}
              >
                {t('bdAssistedSaveDraft')}
              </OwButton>
            )}
            {draftCaseId && !isLocked && (
              <OwButton intent="text" onClick={() => setCancelDraftOpen(true)}>
                {t('bdAssistedCancelDraft')}
              </OwButton>
            )}
          </Box>
        }
      />

      <OwNextActionBanner
        eyebrow={`${t('guideProgress')}: ${activeStep + 1} / ${stepLabels.length}`}
        title={t('wfIntakeBannerTitle')}
        description={t('wfIntakeBannerDesc')}
        tone={draftRecord?.paidStatus === 'PAID' ? 'success' : 'primary'}
        icon={<AssignmentRoundedIcon sx={{ fontSize: 22 }} />}
      />

      {routeCaseId && loadedDraftError && (
        <Alert
          severity="error"
          sx={{ mb: 4 }}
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
        <Alert severity="info" sx={{ mb: 4 }}>
          {t('loadingOptions')}
        </Alert>
      )}

      <Box sx={{ mb: 5 }}>
        <OwSurfaceCard>
          <Box sx={{ overflowX: 'auto', pb: { xs: 1, md: 0 } }}>
            <Stepper
              activeStep={activeStep}
              alternativeLabel
              sx={{ minWidth: { xs: 680, md: '100%' } }}
            >
              {stepLabels.map((label, idx) => (
                <Step key={label} completed={idx < activeStep || (idx === 5 && draftRecord?.paidStatus === 'PAID')}>
                  <StepLabel>{label}</StepLabel>
                </Step>
              ))}
            </Stepper>
          </Box>
        </OwSurfaceCard>
      </Box>

      {/* Step 0: FM02 Service Selection */}
      {activeStep === 0 && (
        <OwSurfaceCard
          title={t('bdAssistedStep1')}
          subtitle="Select destination country, verification service, and employment basis."
        >
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2, 1fr)' }, gap: 4 }}>
            <OwSelectField
              id="fm02-country"
              label="Destination country"
              value={snapshot.destinationCountry}
              onChange={(val) => updateField('destinationCountry', val)}
              disabled
              required
              errorText={errors.destinationCountry}
              options={[{ value: 'Serbia', label: 'Republic of Serbia' }]}
            />
            <OwSelectField
              id="fm02-service-type"
              label="Verification service"
              value={snapshot.serviceType}
              onChange={(val) => updateField('serviceType', val)}
              disabled
              required
              errorText={errors.serviceType}
              options={[
                { value: 'Serbia Employment Verification', label: 'Serbia Employment Verification' },
              ]}
            />
            <Box sx={{ gridColumn: { xs: 'auto', md: 'span 2' } }}>
              <OwRadioGroupField
                id="fm02-employment-basis"
                label="Employment basis"
                row
                value={snapshot.employmentBasis}
                onChange={(val) => updateField('employmentBasis', val)}
                disabled
                required
                errorText={errors.employmentBasis}
                options={[
                  { value: 'Direct Employer Contract', label: 'Direct Employer Contract' },
                ]}
              />
            </Box>
          </Box>
          <Box
            sx={{
              mt: 5,
              p: 4,
              borderRadius: `${OW09_RADIUS.control}px`,
              backgroundColor: OW09_COLORS.surfaceSubtle,
              border: `1px solid ${OW09_COLORS.border}`,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 2,
            }}
          >
            <Box>
              <Typography variant="subtitle2">Active fee schedule snapshot (FEE-v2.1)</Typography>
              <Typography variant="body2">
                Fee amount is pinned automatically at application finalization.
              </Typography>
            </Box>
            <Typography variant="h2" className="tabular-nums" sx={{ color: OW09_COLORS.primary }}>
              {formatBdt(5500)}
            </Typography>
          </Box>
        </OwSurfaceCard>
      )}

      {/* Step 1: FM03 Applicant, Passport, Contact & Cascading Address */}
      {activeStep === 1 && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <OwSurfaceCard title={t('bdAssistedStep2')}>
            {session && (
              <Box sx={{ mb: 5 }}>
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
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' }, gap: 4 }}>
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

          <OwSurfaceCard title="Passport details">
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' }, gap: 4 }}>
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

          <OwSurfaceCard title="Contact & residential address">
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' }, gap: 4 }}>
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
        >
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' }, gap: 4 }}>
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
            <Box sx={{ gridColumn: { xs: 'auto', md: 'span 3' } }}>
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

      {/* Step 3: FM05 Fixed Supporting Document Slots (Real Upload) */}
      {activeStep === 3 && (
        <OwSurfaceCard
          title={t('bdAssistedStep4')}
          subtitle="Upload PDF, JPG, or PNG files (max 10 MiB each). Files are staged with SHA-256 verification and never auto-marked verified."
        >
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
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
            {session &&
              documentSlots.map((slot) => {
                const isReq =
                  slot.required ||
                  Boolean(slot.conditionalOnRepresentative && snapshot.representativeActing);
                return (
                  <OwDocumentUploader
                    key={slot.fieldId}
                    fieldId={slot.fieldId}
                    label={resolveLocalizedRecordLabel(locale, {
                      en: slot.labelEn,
                      bn: slot.labelBn,
                    })}
                    labelEn={slot.labelEn}
                    labelBn={slot.labelBn}
                    required={isReq}
                    caseId={draftCaseId}
                    actor={session}
                    files={documents.filter((d) => d.fieldId === slot.fieldId)}
                    errorText={errors[slot.fieldId]}
                    onAttached={handleAttachSlot}
                    onRemoved={handleRemoveSlot}
                  />
                );
              })}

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

      {/* Step 4: FM06 Canonical Read-Only Preview & Explicit K01 Consent */}
      {activeStep === 4 && (
        <OwSurfaceCard
          title={t('bdAssistedStep5')}
          subtitle="Verify all applicant, employer, and document details carefully. Finalizing locks this application version for payment."
        >
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2, 1fr)' }, gap: 4, mb: 5 }}>
            <Box sx={{ p: 4, borderRadius: `${OW09_RADIUS.control}px`, backgroundColor: OW09_COLORS.surfaceSubtle }}>
              <Typography variant="subtitle2">Applicant & passport</Typography>
              <Typography variant="body1" sx={{ mt: 1, fontWeight: 600 }}>
                {snapshot.givenNames} {snapshot.surname}
              </Typography>
              <Typography variant="body2">
                Passport: {snapshot.passportNumber} ({snapshot.passportType}) · DOB: {snapshot.dateOfBirth}
              </Typography>
              <Typography variant="body2">
                Contact: {snapshot.applicantMobile} {snapshot.applicantEmail ? `· ${snapshot.applicantEmail}` : ''}
              </Typography>
              <Typography variant="body2">
                Address: {snapshot.addressLine}, {snapshot.district}, {snapshot.division}, {snapshot.addressCountry}
              </Typography>
            </Box>
            <Box sx={{ p: 4, borderRadius: `${OW09_RADIUS.control}px`, backgroundColor: OW09_COLORS.surfaceSubtle }}>
              <Typography variant="subtitle2">Employer & offer</Typography>
              <Typography variant="body1" sx={{ mt: 1, fontWeight: 600 }}>
                {snapshot.employerLegalName}
              </Typography>
              <Typography variant="body2">{snapshot.employerRegisteredAddress}</Typography>
              <Typography variant="body2">
                Role: {snapshot.jobTitle} · Salary: {snapshot.monthlySalary} {snapshot.salaryCurrency}/month
              </Typography>
              <Typography variant="body2">
                Attached documents: {documents.length} file(s)
              </Typography>
            </Box>
          </Box>

          <Divider sx={{ my: 4 }} />

          <OwCheckboxField
            id="fm06-consent-k01"
            label="I confirm that the applicant has reviewed these details and explicitly consented to private employment verification processing by One World.BD."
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

      {/* Step 5: FM07 Approved Simulated Payment & Receipt (A09–A14) */}
      {activeStep === 5 && draftRecord && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <OwSurfaceCard
            title={t('bdAssistedStep6')}
            subtitle={`Locked case ${draftRecord.reference} · Fee schedule FEE-v2.1 · Amount ${formatBdt(draftRecord.amountBdt)}`}
          >
            <Alert severity="info" sx={{ mb: 4 }}>
              Internal payment simulation flow per FINAL R3. Committed payment orders are authoritative and read-only after settlement.
            </Alert>

            {draftRecord.provisioningStatus === 'PAID_PROVISIONING_PENDING' && (
              <Alert severity="warning" sx={{ mb: 4 }}>
                {t('ow14ProvisioningPendingNotice')}
              </Alert>
            )}

            {draftRecord.paidStatus === 'PAID' ? (
              <Alert severity="success" sx={{ mb: 4 }}>
                Payment order settled ({draftRecord.paymentHistory[0]?.receiptReference}). This case is now eligible in the Bangladesh Office queue.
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
                    Simulate successful payment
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
              <Box sx={{ mt: 5, display: 'flex', flexDirection: 'column', gap: 2.5 }}>
                <Typography variant="subtitle1">Payment attempts & committed receipts</Typography>
                {draftRecord.paymentHistory.map((p) => (
                  <Box
                    key={p.paymentOrderId}
                    sx={{
                      p: 3.5,
                      borderRadius: `${OW09_RADIUS.control}px`,
                      border: `1px solid ${OW09_COLORS.border}`,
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
                          {t('retry')} / A12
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
                                documentType: 'Read-only committed payment receipt (A14)',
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

            <Box sx={{ mt: 5, display: 'flex', justifyContent: 'flex-end' }}>
              <OwButton
                intent="primary"
                onClick={() => navigate(`/bangladesh/cases/${draftRecord.caseId}`)}
              >
                Open case record
              </OwButton>
            </Box>
          </OwSurfaceCard>
        </Box>
      )}

      {/* Navigation Footer for Steps 0–4 */}
      {activeStep < 5 && (
        <Box sx={{ mt: 5, display: 'flex', justifyContent: 'space-between', gap: 2 }}>
          <OwButton
            intent="secondary"
            startIcon={<ArrowBackRoundedIcon />}
            disabled={activeStep === 0}
            onClick={() => setActiveStep((prev) => Math.max(0, prev - 1))}
          >
            {t('back')}
          </OwButton>
          <Box sx={{ display: 'flex', gap: 2 }}>
            {activeStep < 4 ? (
              <OwButton
                intent="primary"
                endIcon={<ArrowForwardRoundedIcon />}
                onClick={handleNextStep}
              >
                {t('bdAssistedContinue')}
              </OwButton>
            ) : (
              <OwButton
                intent="primary"
                startIcon={<CheckCircleRoundedIcon />}
                loading={finalizeMutation.isPending}
                onClick={handleFinalize}
              >
                {t('bdAssistedFinalizeLock')}
              </OwButton>
            )}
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
