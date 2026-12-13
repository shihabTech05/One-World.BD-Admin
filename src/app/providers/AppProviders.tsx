import React, { useMemo } from 'react';
import CssBaseline from '@mui/material/CssBaseline';
import { ThemeProvider } from '@mui/material/styles';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createOwbdTheme } from '../../design-system/theme/createOwbdTheme';
import { LocalizationProvider, useLocalization } from '../../localization/LocalizationContext';
import { AuthProvider } from '../../features/authentication/AuthContext';
import { NotificationProvider } from '../../shared/feedback/NotificationContext';
import { OwButton } from '../../design-system/components/OwButton';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <Box sx={{ p: 8, maxWidth: 600, mx: 'auto', textAlign: 'center' }}>
          <Typography variant="h2" gutterBottom>
            Unexpected application error
          </Typography>
          <Typography variant="body1" sx={{ mb: 4 }}>
            {this.state.message || 'An unexpected rendering issue occurred.'}
          </Typography>
          <OwButton intent="primary" onClick={() => window.location.reload()}>
            Reload Admin
          </OwButton>
        </Box>
      );
    }
    return this.props.children;
  }
}

const ThemedShellProviders: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { locale } = useLocalization();
  const theme = useMemo(() => createOwbdTheme(locale), [locale]);

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <NotificationProvider>
        <AuthProvider>{children}</AuthProvider>
      </NotificationProvider>
    </ThemeProvider>
  );
};

export const AppProviders: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return (
    <AppErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <LocalizationProvider>
          <ThemedShellProviders>{children}</ThemedShellProviders>
        </LocalizationProvider>
      </QueryClientProvider>
    </AppErrorBoundary>
  );
};
