import React, { useLayoutEffect, useMemo } from 'react';
import { ThemeProvider } from '@mui/material/styles';
import { useLocation } from 'react-router-dom';
import { createOwbdTheme } from '../../design-system/theme/createOwbdTheme';
import {
  getWorkspaceCssVariableMap,
  resolveEffectiveWorkspaceTheme,
  resolveWorkspacePalette,
} from '../../design-system/tokens/workspaceThemes';
import { useAuth } from '../../features/authentication/AuthContext';
import { useLocalization } from '../../localization/LocalizationContext';

/**
 * Applies country/workspace palette CSS variables to the document root and provides
 * a workspace-scoped Material UI ThemeProvider to descendant admin views.
 */
export const WorkspaceThemeBridge: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { locale } = useLocalization();
  const { session, activeWorkspace } = useAuth();
  const location = useLocation();

  const workspaceThemeId = resolveEffectiveWorkspaceTheme({
    pathname: location.pathname,
    activeWorkspace,
    activeRole: session?.activeRole,
  });

  const theme = useMemo(
    () => createOwbdTheme(locale, workspaceThemeId),
    [locale, workspaceThemeId],
  );

  useLayoutEffect(() => {
    const root = document.documentElement;
    const palette = resolveWorkspacePalette(workspaceThemeId);
    const vars = getWorkspaceCssVariableMap(palette);

    root.dataset.workspaceTheme = workspaceThemeId;
    for (const [prop, val] of Object.entries(vars)) {
      root.style.setProperty(prop, val);
    }

    return () => {
      delete root.dataset.workspaceTheme;
      for (const prop of Object.keys(vars)) {
        root.style.removeProperty(prop);
      }
    };
  }, [workspaceThemeId]);

  return <ThemeProvider theme={theme}>{children}</ThemeProvider>;
};
