import React from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { OwButton } from '../../design-system/components/OwButton';
import { OW09_COLORS, OW09_RADIUS } from '../../design-system/tokens/ow09Tokens';

interface OwErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

/**
 * Shared Route Error Boundary (ADM-92) so unexpected client errors degrade safely
 * without breaking the entire application shell.
 */
export class OwErrorBoundary extends React.Component<
  { children: React.ReactNode },
  OwErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): OwErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected interface error occurred.',
    };
  }

  handleReset = () => {
    this.setState({ hasError: false, errorMessage: '' });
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
          <Typography variant="h2" component="h1">
            Unable to display this view
          </Typography>
          <Alert severity="error">{this.state.errorMessage}</Alert>
          <Box sx={{ display: 'flex', gap: 2 }}>
            <OwButton intent="primary" onClick={this.handleReset}>
              Try again
            </OwButton>
            <OwButton intent="secondary" onClick={() => window.location.assign(import.meta.env.BASE_URL)}>
              Return to workspace
            </OwButton>
          </Box>
        </Box>
      );
    }

    return this.props.children;
  }
}
