import React from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { BrandIdentity } from '../../design-system/components/BrandIdentity';
import { OwButton } from '../../design-system/components/OwButton';
import { OW09_COLORS, OW09_RADIUS } from '../../design-system/tokens/ow09Tokens';
import i18n from '../../localization/i18n';

interface OwErrorBoundaryState {
  hasError: boolean;
}

/**
 * Shared Route Error Boundary (ADM-92 / Task 06).
 * Displays translated, actionable recovery UI without exposing raw technical errors or stack traces.
 * Preserves diagnostic error details exclusively in development / monitoring logs.
 */
export class OwErrorBoundary extends React.Component<
  { children: React.ReactNode },
  OwErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): OwErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    if (import.meta.env.DEV) {
      // Diagnostic telemetry stays in dev console only; never rendered in user UI
      console.error('[OwErrorBoundary]', error, info.componentStack);
    }
  }

  handleReset = () => {
    this.setState({ hasError: false });
  };

  render() {
    if (this.state.hasError) {
      return (
        <Box
          sx={{
            p: 6,
            maxWidth: 640,
            mx: 'auto',
            my: 10,
            backgroundColor: OW09_COLORS.surface,
            border: `1px solid ${OW09_COLORS.border}`,
            borderRadius: `${OW09_RADIUS.card}px`,
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          <BrandIdentity variant="header" showAdminTag />
          <Typography variant="h2" component="h1">
            {i18n.t('errorBoundaryTitle')}
          </Typography>
          <Alert severity="error">{i18n.t('errorBoundaryMessage')}</Alert>
          <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
            <OwButton intent="primary" onClick={this.handleReset}>
              {i18n.t('retry')}
            </OwButton>
            <OwButton
              intent="secondary"
              onClick={() => window.location.assign(import.meta.env.BASE_URL)}
            >
              {i18n.t('errorBoundaryReturn')}
            </OwButton>
          </Box>
        </Box>
      );
    }

    return this.props.children;
  }
}
