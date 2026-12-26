import Alert from '@mui/material/Alert';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { createScopedQueryKey } from '../../api/client/queryKeys';
import { createConnectedOfficeWorkflow, runOffice } from '../../api/office/officeWorkflow';
import { OwButton } from '../../design-system/components/OwButton';
import { OwSurfaceCard } from '../../design-system/components/OwSurfaceCard';
import { useLocalization } from '../../localization/LocalizationContext';
import { useAuth } from '../authentication/AuthContext';

export function OfficePendingNotices() {
  const { session } = useAuth();
  const { t, formatDateTime } = useLocalization();
  const navigate = useNavigate();
  const allowed = session?.activeRole === 'RS_DECIDER' || session?.activeRole === 'RS_FINAL' || session?.activeRole === 'RS_LEAD';
  const notices = useQuery({
    queryKey: createScopedQueryKey(session, 'serbia', 'office-pending-notices'),
    enabled: Boolean(session && allowed),
    refetchInterval: 60_000,
    queryFn: () => runOffice('OFFICE', async () => {
      const { client } = createConnectedOfficeWorkflow();
      const response = await client.pendingNotices();
      if (!Array.isArray(response.data) || response.data.some(n =>
        !/^[0-9a-f-]{36}$/i.test(n.caseId) || !n.eventId || !Number.isFinite(Date.parse(n.dueAt)))) {
        throw Error('INVALID_OFFICE_RESPONSE');
      }
      return response.data;
    }),
  });
  if (!allowed) return null;
  if (notices.isError) return <Alert severity="warning" action={
    <OwButton intent="secondary" size="small" onClick={() => void notices.refetch()}>{t('retry')}</OwButton>
  }>{t('officePendingLoadError')}</Alert>;
  if (!notices.data?.length) return null;
  return <OwSurfaceCard title={t('officePendingDueTitle')}>
    <Stack spacing={2}>
      <Typography variant="body2">{t('officePendingDueDescription')}</Typography>
      {notices.data.map(n => <Stack key={n.eventId} spacing={1} sx={{ alignItems: "flex-start" }}>
        <Typography variant="subtitle2">{t('officePendingCase')} · {n.caseId}</Typography>
        <Typography variant="body2">{formatDateTime(n.dueAt, 'Europe/Belgrade')}</Typography>
        {(session?.activeRole === 'RS_DECIDER' || session?.activeRole === 'RS_FINAL') && <OwButton intent="secondary" size="small"
          onClick={() => navigate('/serbia/cases/' + n.caseId)}>{t('officePendingOpen')}</OwButton>}
      </Stack>)}
    </Stack>
  </OwSurfaceCard>;
}
