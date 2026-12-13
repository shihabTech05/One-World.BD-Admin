import React, { useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Divider from '@mui/material/Divider';
import Typography from '@mui/material/Typography';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { adminApi } from '../../api/endpoints/adminApi';
import { OwButton } from '../../design-system/components/OwButton';
import { OwPageHeader } from '../../design-system/components/OwPageHeader';
import { OwSurfaceCard } from '../../design-system/components/OwSurfaceCard';
import { useNotification } from '../../shared/feedback/NotificationContext';
import { OwCheckboxField } from '../../shared/forms/OwCheckboxField';
import { OwSelectField } from '../../shared/forms/OwSelectField';
import { OwTextField } from '../../shared/forms/OwTextField';
import { useLocalization } from '../../localization/LocalizationContext';
import { useAuth } from '../authentication/AuthContext';
import { validateAssistedIntake, type AssistedIntakeDraft } from '../../utilities/validation';

const INITIAL_DRAFT: AssistedIntakeDraft = {
  serviceType: 'Serbia Employment Verification',
  applicantFullName: '',
  passportNumber: '',
  dateOfBirth: '',
  phoneNumber: '',
  employerName: '',
  jobRole: '',
  monthlySalaryEur: '',
  passportScanAttached: false,
  offerLetterAttached: false,
};

/**
 * SC06-SC13 — Bangladesh-Assisted Intake reusing the identical Citizen form schema (FM02-FM06).
 */
export const AssistedIntakePage: React.FC = () => {
  const { t, formatBdt } = useLocalization();
  const { session } = useAuth();
  const { notify } = useNotification();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [draft, setDraft] = useState<AssistedIntakeDraft>(INITIAL_DRAFT);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const createMutation = useMutation({
    mutationFn: () => {
      if (!session) throw new Error('Authorized staff session required.');
      return adminApi.createAssistedApplication(draft, session);
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['bangladesh-queue'] });
      notify(`Created assisted application ${res.data?.reference ?? ''} (A01–A12).`, 'success');
      if (res.data) {
        navigate(`/bangladesh/cases/${res.data.caseId}`);
      } else {
        navigate('/bangladesh');
      }
    },
    onError: (err) => {
      notify(err instanceof Error ? err.message : 'Unable to submit assisted intake.', 'error');
    },
  });

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const result = validateAssistedIntake(draft);
    setErrors(result.errors);
    if (!result.valid) {
      return;
    }
    createMutation.mutate();
  };

  return (
    <Box>
      <OwPageHeader
        title={t('navBdAssistedIntake')}
        subtitle="Shared Citizen-parity intake schema (FM02–FM06). Staff cannot obtain citizen credentials or activation tokens."
        backLabel={t('back')}
        onBack={() => navigate('/bangladesh')}
        breadcrumbs={[
          { label: t('workspaceBangladesh'), to: '/bangladesh' },
          { label: t('navBdAssistedIntake') },
        ]}
      />

      <Box component="form" onSubmit={handleSubmit} noValidate sx={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
        <OwSurfaceCard title="FM02 — Service selection">
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 4 }}>
            <OwSelectField
              id="fm02-service-type"
              label="Verification service"
              value={draft.serviceType}
              onChange={(val) => setDraft((prev) => ({ ...prev, serviceType: val }))}
              required
              errorText={errors.serviceType}
              options={[
                { value: 'Serbia Employment Verification', label: 'Serbia Employment Verification' },
                { value: 'Serbia Skilled Trade Verification', label: 'Serbia Skilled Trade Verification' },
              ]}
            />
            <Box>
              <Typography variant="subtitle2">Standard fee snapshot (FEE-v2.1)</Typography>
              <Typography variant="h3" className="tabular-nums" sx={{ mt: 1.5 }}>
                {formatBdt(5500)}
              </Typography>
            </Box>
          </Box>
        </OwSurfaceCard>

        <OwSurfaceCard title="FM03 — Applicant and passport">
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 4 }}>
            <OwTextField
              id="fm03-full-name"
              label="Applicant full name (as on passport)"
              value={draft.applicantFullName}
              onChange={(e) => setDraft((prev) => ({ ...prev, applicantFullName: e.target.value }))}
              required
              errorText={errors.applicantFullName}
            />
            <OwTextField
              id="fm03-passport"
              label="Passport number"
              value={draft.passportNumber}
              onChange={(e) => setDraft((prev) => ({ ...prev, passportNumber: e.target.value }))}
              required
              errorText={errors.passportNumber}
            />
            <OwTextField
              id="fm03-dob"
              label="Date of birth"
              type="date"
              value={draft.dateOfBirth}
              onChange={(e) => setDraft((prev) => ({ ...prev, dateOfBirth: e.target.value }))}
              required
              errorText={errors.dateOfBirth}
            />
            <OwTextField
              id="fm03-phone"
              label="Verified applicant contact phone"
              type="tel"
              value={draft.phoneNumber}
              onChange={(e) => setDraft((prev) => ({ ...prev, phoneNumber: e.target.value }))}
              placeholder="+880 17XX-XXXXXX"
              required
              errorText={errors.phoneNumber}
            />
          </Box>
        </OwSurfaceCard>

        <OwSurfaceCard title="FM04 — Employer and employment">
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' }, gap: 4 }}>
            <OwTextField
              id="fm04-employer"
              label="Declared Serbian employer name"
              value={draft.employerName}
              onChange={(e) => setDraft((prev) => ({ ...prev, employerName: e.target.value }))}
              required
              errorText={errors.employerName}
            />
            <OwTextField
              id="fm04-role"
              label="Job role or trade"
              value={draft.jobRole}
              onChange={(e) => setDraft((prev) => ({ ...prev, jobRole: e.target.value }))}
              required
              errorText={errors.jobRole}
            />
            <OwTextField
              id="fm04-salary"
              label="Monthly salary (EUR)"
              type="number"
              value={draft.monthlySalaryEur}
              onChange={(e) => setDraft((prev) => ({ ...prev, monthlySalaryEur: e.target.value }))}
              required
              errorText={errors.monthlySalaryEur}
            />
          </Box>
        </OwSurfaceCard>

        <OwSurfaceCard title="FM05 — Supporting documents & FM06 — Finalize">
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            <Alert severity="info">
              Uploaded files are staged via session-bound grants (A04–A06) and never marked verified solely upon browser upload.
            </Alert>
            <OwCheckboxField
              id="fm05-passport-scan"
              label="Passport bio-page scan staged in authorized slot"
              checked={draft.passportScanAttached}
              onChange={(checked) => setDraft((prev) => ({ ...prev, passportScanAttached: checked }))}
              errorText={errors.passportScanAttached}
            />
            <OwCheckboxField
              id="fm05-offer-letter"
              label="Employment offer / contract staged in authorized slot"
              checked={draft.offerLetterAttached}
              onChange={(checked) => setDraft((prev) => ({ ...prev, offerLetterAttached: checked }))}
              errorText={errors.offerLetterAttached}
            />

            <Divider sx={{ my: 2 }} />

            <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 2 }}>
              <OwButton intent="secondary" onClick={() => navigate('/bangladesh')}>
                {t('cancel')}
              </OwButton>
              <OwButton type="submit" intent="primary" loading={createMutation.isPending}>
                Finalize assisted application
              </OwButton>
            </Box>
          </Box>
        </OwSurfaceCard>
      </Box>
    </Box>
  );
};
