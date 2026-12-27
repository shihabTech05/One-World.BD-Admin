import React, { useEffect, useMemo, useRef, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Divider from '@mui/material/Divider';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import UploadFileRoundedIcon from '@mui/icons-material/UploadFileRounded';
import { useMutation, useQuery } from '@tanstack/react-query';
import { adminApi } from '../../api/endpoints/adminApi';
import { createScopedQueryKey } from '../../api/client/queryKeys';
import type { CompanyRegistryRecord } from '../../api/contracts/types';
import type { OfficeApiClient, OfficeCompany } from '../../api/office/office-client.mjs';
import { runOffice } from '../../api/office/officeWorkflow';
import { OwButton } from '../../design-system/components/OwButton';
import { OW09_COLORS, OW09_RADIUS, OW09_SPACE } from '../../design-system/tokens/ow09Tokens';
import { intakeText } from '../../localization/connectedIntake';
import { resolveLocalizedErrorMessage } from '../../localization/errorMessages';
import { useLocalization } from '../../localization/LocalizationContext';
import { useNotification } from '../../shared/feedback/NotificationContext';
import { OwCheckboxField } from '../../shared/forms/OwCheckboxField';
import { OwSelectField } from '../../shared/forms/OwSelectField';
import { OwTextField } from '../../shared/forms/OwTextField';
import { OwDrawer } from '../../shared/overlays/OwDrawer';
import { resolveLocalizedRecordLabel } from '../../utilities/formatters';
import { useAuth } from '../authentication/AuthContext';
import {
  type CompanyRegistryFieldErrors,
  type CompanyRegistryFormValues,
  hasCompanyRegistryErrors,
  validateCompanyRegistryForm,
} from './companyRegistryValidation';

const EMPTY_FIXTURE_FORM: CompanyRegistryFormValues = {
  legalName: '',
  registrationCode: '',
  tradeLicenseNumber: '',
  recruitingLicenseNumber: '',
  contactPerson: '',
  contactEmail: '',
  contactPhone: '',
  address: '',
  district: 'Dhaka',
};

const CONNECTED_PROFILE_ROWS = [
  ['OW13-F02', 'Company legal name', 'প্রতিষ্ঠানের নিবন্ধিত নাম', 'text', true],
  ['OW13-F03', 'Registration country', 'নিবন্ধনের দেশ', 'country', true],
  ['OW13-F04', 'Registration number', 'প্রতিষ্ঠানের নিবন্ধন নম্বর', 'text', true],
  ['OW13-F21', 'Registration authority', 'নিবন্ধনকারী কর্তৃপক্ষ', 'text', true],
  ['OW13-F05', 'Tax identifier', 'কর শনাক্তকরণ নম্বর', 'text', false],
  ['OW13-F07', 'Registered address', 'নিবন্ধিত ঠিকানা', 'text', true],
  ['OW13-F08', 'Division', 'বিভাগ', 'division', true],
  ['OW13-F09', 'District', 'জেলা', 'district', true],
  ['OW13-F10', 'Postal code', 'পোস্ট কোড', 'text', false],
  ['OW13-F11', 'Company email', 'প্রতিষ্ঠানের ইমেইল', 'text', false],
  ['OW13-F12', 'Company phone', 'প্রতিষ্ঠানের ফোন', 'text', false],
  ['OW13-F13', 'Representative name', 'প্রতিনিধির নাম', 'text', true],
  ['OW13-F14', 'Designation', 'পদবি', 'text', false],
  ['OW13-F15', 'Representative email', 'প্রতিনিধির ইমেইল', 'text', false],
  ['OW13-F16', 'Representative mobile', 'প্রতিনিধির মোবাইল', 'text', false],
] as const;

const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getFileKey(map: WeakMap<File, string>, file: File): string {
  let id = map.get(file);
  if (!id) {
    id = crypto.randomUUID();
    map.set(file, id);
  }
  return id;
}

export interface CompanyRegistryDrawerProps {
  open: boolean;
  mode: 'fixtures' | 'connected';
  onClose: () => void;
  editingCompany?: CompanyRegistryRecord | null;
  editingConnectedCompany?: OfficeCompany | null;
  connectedClient?: OfficeApiClient;
  onFixtureSaved?: (company: CompanyRegistryRecord) => void;
  onConnectedSaved?: (company: OfficeCompany) => void;
}

export const CompanyRegistryDrawer: React.FC<CompanyRegistryDrawerProps> = ({
  open,
  mode,
  onClose,
  editingCompany = null,
  editingConnectedCompany = null,
  connectedClient,
  onFixtureSaved,
  onConnectedSaved,
}) => {
  const { t, locale } = useLocalization();
  const { session } = useAuth();
  const { notify } = useNotification();
  const tr = (en: string, bn: string) => intakeText(locale, en, bn);
  const lang = ({ en: 'EN', 'bn-BD': 'BN', 'sr-Cyrl-RS': 'EN' } as const)[locale];

  // Fixture form state
  const [fixtureForm, setFixtureForm] = useState<CompanyRegistryFormValues>(EMPTY_FIXTURE_FORM);
  const [fixtureFieldErrors, setFixtureFieldErrors] = useState<CompanyRegistryFieldErrors>({});

  // Connected profile form state
  const [profileFields, setProfileFields] = useState<Record<string, string>>({ 'OW13-F03': 'BD' });
  const [registryFiles, setRegistryFiles] = useState<Partial<Record<'REGISTRATION' | 'REP_AUTH', File>>>({});
  const [consent, setConsent] = useState(false);
  const [savedProfile, setSavedProfile] = useState<{ companyId: string; profileId: string } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const keysRef = useRef(new Map<string, string>());
  const fileKeysRef = useRef(new WeakMap<File, string>());

  const getRequestKey = (name: string, value: unknown) => {
    const identity = JSON.stringify([session?.sessionId, name, value]);
    let existing = keysRef.current.get(identity);
    if (!existing) {
      existing = crypto.randomUUID();
      keysRef.current.set(identity, existing);
    }
    return existing;
  };

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    setFixtureFieldErrors({});
    if (mode === 'fixtures') {
      if (editingCompany) {
        setFixtureForm({
          legalName: editingCompany.legalName,
          registrationCode: editingCompany.registrationCode,
          tradeLicenseNumber: editingCompany.tradeLicenseNumber,
          recruitingLicenseNumber: editingCompany.recruitingLicenseNumber,
          contactPerson: editingCompany.contactPerson,
          contactEmail: editingCompany.contactEmail,
          contactPhone: editingCompany.contactPhone,
          address: editingCompany.address,
          district: editingCompany.district,
        });
      } else {
        setFixtureForm(EMPTY_FIXTURE_FORM);
      }
      return;
    }

    setSavedProfile(null);
    setRegistryFiles({});
    setConsent(false);
    keysRef.current.clear();
    if (editingConnectedCompany) {
      setProfileFields({
        'OW13-F02': editingConnectedCompany.legalName,
        'OW13-F03': 'BD',
        'OW13-F04': editingConnectedCompany.registrationNumber,
      });
    } else {
      setProfileFields({ 'OW13-F03': 'BD' });
    }
  }, [open, mode, editingCompany, editingConnectedCompany]);

  const contextQuery = useQuery({
    queryKey: createScopedQueryKey(session, 'bangladesh', 'office-intake-context', lang),
    enabled: Boolean(session) && open && mode === 'connected' && Boolean(connectedClient),
    queryFn: async () => {
      if (!connectedClient) throw Error('UNAVAILABLE');
      const res = await runOffice('OFFICE_CONTEXT', () => connectedClient.intakeContext());
      return res.data;
    },
  });

  const fixtureMutation = useMutation({
    mutationFn: () => {
      if (!session) throw new Error('Authorized session required.');
      return adminApi.saveBangladeshCompany({
        companyId: editingCompany?.companyId,
        ...fixtureForm,
        actor: session,
      });
    },
    onSuccess: (response) => {
      notify(editingCompany ? t('companySavedUpdated') : t('companySavedCreated'), 'success');
      if (response.data) onFixtureSaved?.(response.data);
      onClose();
    },
    onError: (err) => {
      const msg = resolveLocalizedErrorMessage(err, t, 'errorOperationSaveFailed');
      setFormError(msg);
      notify(msg, 'error');
    },
  });

  const connectedMutation = useMutation({
    mutationFn: async () => {
      const ctx = contextQuery.data;
      if (!connectedClient || !ctx) throw Error('TEMPORARILY_UNAVAILABLE');

      const missingRequired = CONNECTED_PROFILE_ROWS.some(
        ([id, , , kind, required]) =>
          required &&
          (kind !== 'division' && kind !== 'district' || profileFields['OW13-F03'] === 'BD') &&
          !profileFields[id]?.trim(),
      );
      if (missingRequired || !consent || !registryFiles.REGISTRATION || !registryFiles.REP_AUTH) {
        throw Error('VALIDATION_FAILED');
      }

      for (const file of [registryFiles.REGISTRATION, registryFiles.REP_AUTH]) {
        if (
          !['application/pdf', 'image/jpeg', 'image/png'].includes(file.type) ||
          file.size < 1 ||
          file.size > 10_485_760
        ) {
          throw Error('VALIDATION_FAILED');
        }
      }

      let currentSaved = savedProfile;
      if (!currentSaved) {
        const fields: Record<string, string | null> = {};
        for (const [id] of CONNECTED_PROFILE_ROWS) {
          fields[id] = profileFields[id]?.trim() || null;
        }
        currentSaved = (
          await connectedClient.saveProfile({
            fields,
            consentVersion: ctx.consent.version,
            accepted: true,
            requestKey: getRequestKey('profile', [
              fields,
              ctx.consent.version,
              editingConnectedCompany?.id ?? null,
              editingConnectedCompany?.profileId ?? null,
            ]),
            ...(editingConnectedCompany
              ? {
                  companyId: editingConnectedCompany.id,
                  previousProfileId: editingConnectedCompany.profileId,
                }
              : {}),
          })
        ).data;
        if (!uuidRegex.test(currentSaved.companyId) || !uuidRegex.test(currentSaved.profileId)) {
          throw Error('INVALID_RESPONSE');
        }
        setSavedProfile(currentSaved);
      }

      const regFile = registryFiles.REGISTRATION;
      const repFile = registryFiles.REP_AUTH;
      const reg = (
        await connectedClient.uploadRegistry(
          currentSaved.companyId,
          currentSaved.profileId,
          'REGISTRATION',
          getRequestKey('registry-registration', [
            currentSaved.profileId,
            getFileKey(fileKeysRef.current, regFile),
          ]),
          regFile,
        )
      ).data;
      const rep = (
        await connectedClient.uploadRegistry(
          currentSaved.companyId,
          currentSaved.profileId,
          'REP_AUTH',
          getRequestKey('registry-representative', [
            currentSaved.profileId,
            getFileKey(fileKeysRef.current, repFile),
          ]),
          repFile,
        )
      ).data;
      if (!uuidRegex.test(reg.fileId) || !uuidRegex.test(rep.fileId)) {
        throw Error('INVALID_RESPONSE');
      }

      await connectedClient.confirmProfile(currentSaved.companyId, {
        profileId: currentSaved.profileId,
        registrationId: reg.fileId,
        representativeId: rep.fileId,
        consentVersion: ctx.consent.version,
        requestKey: getRequestKey('confirm', [
          currentSaved.profileId,
          reg.fileId,
          rep.fileId,
          ctx.consent.version,
        ]),
      });

      const createdCompany: OfficeCompany = {
        id: currentSaved.companyId,
        profileId: currentSaved.profileId,
        legalName: profileFields['OW13-F02']?.trim() ?? '',
        registrationNumber: profileFields['OW13-F04']?.trim() ?? '',
        caseCount: editingConnectedCompany?.caseCount ?? 0,
      };
      return createdCompany;
    },
    onSuccess: (company) => {
      notify(editingConnectedCompany ? t('companySavedUpdated') : t('companySavedCreated'), 'success');
      onConnectedSaved?.(company);
      onClose();
    },
    onError: (err) => {
      const msg = resolveLocalizedErrorMessage(err, t, 'errorOperationSaveFailed');
      setFormError(msg);
      notify(msg, 'error');
    },
  });

  const getFixtureFieldErrorText = (field: keyof CompanyRegistryFormValues): string | undefined => {
    const code = fixtureFieldErrors[field];
    if (!code) return undefined;
    if (code === 'emailInvalid') return t('companyEmailInvalid');
    if (code === 'phoneInvalid') return t('companyPhoneInvalid');
    return t('companyFieldRequired');
  };

  const refOptions = useMemo(() => {
    const refs = contextQuery.data?.references ?? [];
    return (setName: string, parentCode?: string) =>
      refs
        .filter((item) => item.set === setName && (!parentCode || item.parentCode === parentCode))
        .map((item) => ({
          value: item.code,
          label: resolveLocalizedRecordLabel(locale, { en: item.labelEn, bn: item.labelBn }),
        }));
  }, [contextQuery.data?.references, locale]);

  const updateProfileField = (id: string, value: string) => {
    setProfileFields((prev) => {
      const next = { ...prev, [id]: value };
      if (id === 'OW13-F03' && value !== 'BD') {
        next['OW13-F08'] = '';
        next['OW13-F09'] = '';
      }
      if (id === 'OW13-F08') {
        next['OW13-F09'] = '';
      }
      return next;
    });
    setConsent(false);
    setFormError(null);
  };

  const handleSubmit = () => {
    if (mode === 'fixtures') {
      const errs = validateCompanyRegistryForm(fixtureForm);
      setFixtureFieldErrors(errs);
      if (hasCompanyRegistryErrors(errs)) {
        setFormError(t('errorValidationFailed'));
        return;
      }
      setFormError(null);
      fixtureMutation.mutate();
      return;
    }
    setFormError(null);
    connectedMutation.mutate();
  };

  const isEditing = mode === 'fixtures' ? Boolean(editingCompany) : Boolean(editingConnectedCompany);
  const isBusy = fixtureMutation.isPending || connectedMutation.isPending;

  return (
    <OwDrawer
      open={open}
      onClose={isBusy ? () => undefined : onClose}
      title={isEditing ? t('ow14EditCompany') : t('ow14AddCompany')}
      subtitle={t('ow14CompanyRegistrySubtitle')}
      width={680}
      dataTestId="company-registry-drawer"
      footer={
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', width: '100%', gap: OW09_SPACE.inlineGap }}>
          <OwButton intent="secondary" disabled={isBusy} onClick={onClose}>
            {t('cancel')}
          </OwButton>
          <OwButton
            intent="primary"
            loading={isBusy}
            disabled={mode === 'connected' && (!contextQuery.data || contextQuery.isError)}
            data-testid="company-registry-save-btn"
            onClick={handleSubmit}
          >
            {isEditing ? t('save') : t('ow14AddCompany')}
          </OwButton>
        </Box>
      }
    >
      <Stack spacing={3}>
        {formError && <Alert severity="error">{formError}</Alert>}

        {mode === 'connected' && editingConnectedCompany && (
          <Alert severity="info">{t('companyConnectedEditHint')}</Alert>
        )}

        {mode === 'fixtures' ? (
          <Box
            sx={{
              p: OW09_SPACE.cardPad,
              borderRadius: `${OW09_RADIUS.card}px`,
              border: `1px solid ${OW09_COLORS.studioHairline}`,
              backgroundColor: OW09_COLORS.surfaceSubtle,
              display: 'flex',
              flexDirection: 'column',
              gap: OW09_SPACE.controlGap,
            }}
          >
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
                gap: OW09_SPACE.controlGap,
              }}
            >
              <OwTextField
                id="comp-legal-name"
                label={t('companyLegalNameLabel')}
                value={fixtureForm.legalName}
                onChange={(e) => {
                  setFixtureForm((p) => ({ ...p, legalName: e.target.value }));
                  setFixtureFieldErrors((prev) => ({ ...prev, legalName: undefined }));
                }}
                errorText={getFixtureFieldErrorText('legalName')}
                required
              />
              <OwTextField
                id="comp-reg-code"
                label={t('companyRegCodeLabel')}
                value={fixtureForm.registrationCode}
                onChange={(e) => {
                  setFixtureForm((p) => ({ ...p, registrationCode: e.target.value }));
                  setFixtureFieldErrors((prev) => ({ ...prev, registrationCode: undefined }));
                }}
                errorText={getFixtureFieldErrorText('registrationCode')}
                required
              />
              <OwTextField
                id="comp-trade-license"
                label={t('companyTradeLicenseLabel')}
                value={fixtureForm.tradeLicenseNumber}
                onChange={(e) => {
                  setFixtureForm((p) => ({ ...p, tradeLicenseNumber: e.target.value }));
                  setFixtureFieldErrors((prev) => ({ ...prev, tradeLicenseNumber: undefined }));
                }}
                errorText={getFixtureFieldErrorText('tradeLicenseNumber')}
                required
              />
              <OwTextField
                id="comp-rl-license"
                label={t('companyRlLicenseLabel')}
                value={fixtureForm.recruitingLicenseNumber}
                onChange={(e) => {
                  setFixtureForm((p) => ({ ...p, recruitingLicenseNumber: e.target.value }));
                  setFixtureFieldErrors((prev) => ({ ...prev, recruitingLicenseNumber: undefined }));
                }}
                errorText={getFixtureFieldErrorText('recruitingLicenseNumber')}
                required
              />
              <OwTextField
                id="comp-contact-person"
                label={t('companyContactPersonLabel')}
                value={fixtureForm.contactPerson}
                onChange={(e) => {
                  setFixtureForm((p) => ({ ...p, contactPerson: e.target.value }));
                  setFixtureFieldErrors((prev) => ({ ...prev, contactPerson: undefined }));
                }}
                errorText={getFixtureFieldErrorText('contactPerson')}
                required
              />
              <OwTextField
                id="comp-contact-email"
                label={t('companyContactEmailLabel')}
                type="email"
                value={fixtureForm.contactEmail}
                onChange={(e) => {
                  setFixtureForm((p) => ({ ...p, contactEmail: e.target.value }));
                  setFixtureFieldErrors((prev) => ({ ...prev, contactEmail: undefined }));
                }}
                errorText={getFixtureFieldErrorText('contactEmail')}
                required
              />
              <OwTextField
                id="comp-contact-phone"
                label={t('companyContactPhoneLabel')}
                value={fixtureForm.contactPhone}
                onChange={(e) => {
                  setFixtureForm((p) => ({ ...p, contactPhone: e.target.value }));
                  setFixtureFieldErrors((prev) => ({ ...prev, contactPhone: undefined }));
                }}
                errorText={getFixtureFieldErrorText('contactPhone')}
                required
              />
              <OwTextField
                id="comp-district"
                label={t('companyDistrictLabel')}
                value={fixtureForm.district}
                onChange={(e) => {
                  setFixtureForm((p) => ({ ...p, district: e.target.value }));
                  setFixtureFieldErrors((prev) => ({ ...prev, district: undefined }));
                }}
                errorText={getFixtureFieldErrorText('district')}
                required
              />
            </Box>
            <OwTextField
              id="comp-address"
              label={t('companyAddressLabel')}
              value={fixtureForm.address}
              onChange={(e) => {
                setFixtureForm((p) => ({ ...p, address: e.target.value }));
                setFixtureFieldErrors((prev) => ({ ...prev, address: undefined }));
              }}
              errorText={getFixtureFieldErrorText('address')}
              required
            />
          </Box>
        ) : contextQuery.isLoading ? (
          <Typography variant="body2" sx={{ color: OW09_COLORS.secondaryText }}>
            {t('loadingOptions')}
          </Typography>
        ) : contextQuery.isError ? (
          <Alert
            severity="error"
            action={
              <OwButton intent="text" onClick={() => void contextQuery.refetch()}>
                {t('retry')}
              </OwButton>
            }
          >
            {tr(
              'Request could not be completed. Check the saved version and retry.',
              'অনুরোধ সম্পন্ন হয়নি। আবার চেষ্টা করুন।',
            )}
          </Alert>
        ) : (
          <Stack spacing={2.5}>
            <Box
              sx={{
                p: OW09_SPACE.cardPad,
                borderRadius: `${OW09_RADIUS.card}px`,
                border: `1px solid ${OW09_COLORS.studioHairline}`,
                backgroundColor: OW09_COLORS.surfaceSubtle,
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
                gap: OW09_SPACE.controlGap,
              }}
            >
              {CONNECTED_PROFILE_ROWS.map(([id, en, bn, kind, required]) => {
                if ((kind === 'division' || kind === 'district') && profileFields['OW13-F03'] !== 'BD') {
                  return null;
                }
                const value = profileFields[id] ?? '';
                const label = tr(en, bn);
                const opts =
                  kind === 'country'
                    ? refOptions('project_country')
                    : kind === 'division'
                      ? refOptions('project_division')
                      : kind === 'district'
                        ? refOptions('project_district', profileFields['OW13-F08'] ?? '')
                        : [];

                return kind !== 'text' ? (
                  <OwSelectField
                    key={id}
                    id={`drawer-${id}`}
                    label={label}
                    value={value}
                    options={opts}
                    required={required}
                    disabled={isBusy || Boolean(savedProfile) || (kind === 'district' && !profileFields['OW13-F08'])}
                    onChange={(nextValue) => updateProfileField(id, nextValue)}
                  />
                ) : (
                  <OwTextField
                    key={id}
                    id={`drawer-${id}`}
                    label={label}
                    value={value}
                    required={required}
                    disabled={isBusy || Boolean(savedProfile)}
                    onChange={(e) => updateProfileField(id, e.target.value)}
                  />
                );
              })}
            </Box>

            <Box
              sx={{
                p: OW09_SPACE.cardPad,
                borderRadius: `${OW09_RADIUS.card}px`,
                border: `1px solid ${OW09_COLORS.studioHairline}`,
                backgroundColor: OW09_COLORS.surface,
                display: 'flex',
                flexDirection: 'column',
                gap: OW09_SPACE.controlGap,
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <UploadFileRoundedIcon sx={{ fontSize: 18, color: OW09_COLORS.primary }} />
                <Typography variant="subtitle2" sx={{ fontWeight: 700, color: OW09_COLORS.mainText }}>
                  {tr('Documents', 'নথি')}
                </Typography>
              </Box>
              {(['REGISTRATION', 'REP_AUTH'] as const).map((slot) => {
                const slotLabel =
                  slot === 'REGISTRATION'
                    ? tr('Registration document', 'নিবন্ধন নথি')
                    : tr('Representative authorization', 'প্রতিনিধির অনুমোদন');
                const selectedFile = registryFiles[slot];
                return (
                  <Box
                    key={slot}
                    sx={{
                      p: '12px 14px',
                      borderRadius: `${OW09_RADIUS.control}px`,
                      border: `1px dashed ${selectedFile ? OW09_COLORS.primary : OW09_COLORS.border}`,
                      backgroundColor: selectedFile ? OW09_COLORS.studioTintedSurface : OW09_COLORS.surfaceSubtle,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '6px',
                    }}
                  >
                    <Typography variant="body2" sx={{ fontWeight: 600, color: OW09_COLORS.mainText }}>
                      {slotLabel} *
                    </Typography>
                    <input
                      aria-label={slotLabel}
                      type="file"
                      accept="application/pdf,image/jpeg,image/png"
                      disabled={isBusy}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) setRegistryFiles((prev) => ({ ...prev, [slot]: file }));
                      }}
                    />
                    {selectedFile && (
                      <Typography variant="caption" sx={{ color: OW09_COLORS.primary, fontWeight: 500 }}>
                        {selectedFile.name}
                      </Typography>
                    )}
                  </Box>
                );
              })}

              {contextQuery.data?.consent && (
                <>
                  <Divider sx={{ borderColor: OW09_COLORS.studioHairline }} />
                  <Box sx={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <Typography variant="subtitle2" sx={{ fontWeight: 700, color: OW09_COLORS.mainText }}>
                      {resolveLocalizedRecordLabel(locale, {
                        en: contextQuery.data.consent.titleEn,
                        bn: contextQuery.data.consent.titleBn,
                      })}
                    </Typography>
                    <Typography variant="body2" sx={{ color: OW09_COLORS.secondaryText }}>
                      {resolveLocalizedRecordLabel(locale, {
                        en: contextQuery.data.consent.bodyEn,
                        bn: contextQuery.data.consent.bodyBn,
                      })}
                    </Typography>
                    <OwCheckboxField
                      id="company-registry-consent"
                      label={tr('Accept the published company consent', 'প্রকাশিত প্রতিষ্ঠানের সম্মতিতে সম্মতি দিন')}
                      checked={consent}
                      onChange={setConsent}
                      disabled={isBusy}
                    />
                  </Box>
                </>
              )}
            </Box>
          </Stack>
        )}
      </Stack>
    </OwDrawer>
  );
};
