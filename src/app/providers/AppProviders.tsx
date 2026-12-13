import React, { useMemo } from 'react';
import CssBaseline from '@mui/material/CssBaseline';
import { ThemeProvider } from '@mui/material/styles';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createOwbdTheme } from '../../design-system/theme/createOwbdTheme';
import { LocalizationProvider, useLocalization } from '../../localization/LocalizationContext';
import { AuthProvider } from '../../features/authentication/AuthContext';
import { NotificationProvider } from '../../shared/feedback/NotificationContext';
import { OwErrorBoundary } from '../../shared/feedback/OwErrorBoundary';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

const ThemedShellProviders: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { locale } = useLocalization();
  const theme = useMemo(() => createOwbdTheme(locale), [locale]);

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <OwErrorBoundary>
        <NotificationProvider>
          <AuthProvider>{children}</AuthProvider>
        </NotificationProvider>
      </OwErrorBoundary>
    </ThemeProvider>
  );
};

export const AppProviders: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return (
    <QueryClientProvider client={queryClient}>
      <LocalizationProvider>
        <ThemedShellProviders>{children}</ThemedShellProviders>
      </LocalizationProvider>
    </QueryClientProvider>
  );
};
