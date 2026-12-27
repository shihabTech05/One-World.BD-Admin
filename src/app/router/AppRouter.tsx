import React, { Suspense, useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import type { AdminWorkspaceId, OfficeCode, ServerActionCode } from '../../api/contracts/types';
import { DEV_STAFF_PROFILES } from '../../api/client/fixtures';
import { getAppEnvironment } from '../configuration/env';
import { AdminShell } from '../layouts/AdminShell';
import { useAuth } from '../../features/authentication/AuthContext';
import { LoginPage } from '../../features/authentication/LoginPage';
import { NotFoundPage } from '../../features/authentication/NotFoundPage';
import { UnauthorizedPage } from '../../features/authentication/UnauthorizedPage';
import {
  canAccessWorkspace,
  canPerformAction,
  getDefaultWorkspaceRoute,
  getRoleWorkspace,
} from '../../features/authentication/permissions';
import { resolveRouterBasename } from '../../features/authentication/sessionSecurity';
import { useLocalization } from '../../localization/LocalizationContext';
import { OwErrorBoundary } from '../../shared/feedback/OwErrorBoundary';
import { WorkspaceThemeBridge } from '../providers/WorkspaceThemeBridge';

// Route-level code splitting (FINAL R3 Section 10 & 47)
const BangladeshDashboardPage = React.lazy(() =>
  import('../../features/bangladesh/BangladeshDashboardPage').then((m) => ({
    default: m.BangladeshDashboardPage,
  })),
);
const BangladeshCaseDetailPage = React.lazy(() =>
  import('../../features/bangladesh/BangladeshCaseDetailPage').then((m) => ({
    default: m.BangladeshCaseDetailPage,
  })),
);
const AssistedIntakePage = React.lazy(() =>
  import('../../features/bangladesh/AssistedIntakePage').then((m) => ({
    default: m.AssistedIntakePage,
  })),
);
const BangladeshCompaniesPage = React.lazy(() =>
  import('../../features/bangladesh/BangladeshCompaniesPage').then((m) => ({
    default: m.BangladeshCompaniesPage,
  })),
);
const SerbiaDashboardPage = React.lazy(() =>
  import('../../features/serbia/SerbiaDashboardPage').then((m) => ({
    default: m.SerbiaDashboardPage,
  })),
);
const SerbiaCaseDetailPage = React.lazy(() =>
  import('../../features/serbia/SerbiaCaseDetailPage').then((m) => ({
    default: m.SerbiaCaseDetailPage,
  })),
);
const SerbiaEmployersPage = React.lazy(() =>
  import('../../features/serbia/SerbiaEmployersPage').then((m) => ({
    default: m.SerbiaEmployersPage,
  })),
);
const SerbiaEscalationsPage = React.lazy(() =>
  import('../../features/serbia/SerbiaEscalationsPage').then((m) => ({
    default: m.SerbiaEscalationsPage,
  })),
);
const SuperAdminDashboardPage = React.lazy(() =>
  import('../../features/administration/SuperAdminDashboardPage').then((m) => ({
    default: m.SuperAdminDashboardPage,
  })),
);
const StaffAccessPage = React.lazy(() =>
  import('../../features/administration/StaffAccessPage').then((m) => ({
    default: m.StaffAccessPage,
  })),
);
const CorrectionsPage = React.lazy(() =>
  import('../../features/administration/CorrectionsPage').then((m) => ({
    default: m.CorrectionsPage,
  })),
);
const PoliciesCalendarPage = React.lazy(() =>
  import('../../features/administration/PoliciesCalendarPage').then((m) => ({
    default: m.PoliciesCalendarPage,
  })),
);
const ActivityAuditPage = React.lazy(() =>
  import('../../features/administration/ActivityAuditPage').then((m) => ({
    default: m.ActivityAuditPage,
  })),
);
const LegalQueuePage = React.lazy(() =>
  import('../../features/serbia/LegalQueuePage').then((m) => ({
    default: m.LegalQueuePage,
  })),
);
const LegalAssessmentPage = React.lazy(() =>
  import('../../features/serbia/LegalAssessmentPage').then((m) => ({
    default: m.LegalAssessmentPage,
  })),
);
const TranslationQueuePage = React.lazy(() =>
  import('../../features/bangladesh/TranslationQueuePage').then((m) => ({
    default: m.TranslationQueuePage,
  })),
);
const TranslationDetailPage = React.lazy(() =>
  import('../../features/bangladesh/TranslationDetailPage').then((m) => ({
    default: m.TranslationDetailPage,
  })),
);
const GovernmentReferralQueuePage = React.lazy(() =>
  import('../../features/bangladesh/GovernmentReferralQueuePage').then((m) => ({
    default: m.GovernmentReferralQueuePage,
  })),
);
const GovernmentDecisionPage = React.lazy(() =>
  import('../../features/bangladesh/GovernmentDecisionPage').then((m) => ({
    default: m.GovernmentDecisionPage,
  })),
);

/** Preserves :caseId, query string, and hash when redirecting guarded OW14 alias paths */
const AliasRedirect: React.FC<{ targetTemplate: string }> = ({ targetTemplate }) => {
  const { caseId } = useParams();
  const location = useLocation();
  const path = caseId ? targetTemplate.replace(':caseId', caseId) : targetTemplate;
  return <Navigate to={`${path}${location.search}${location.hash}`} replace />;
};

/**
 * Renders LoginPage immediately while replacing the URL with /login so React Router v7
 * transitions never expose an empty #root frame during sign-out or unauthenticated redirects.
 */
const LoginRedirect: React.FC<{ preserveFrom?: boolean }> = ({ preserveFrom = false }) => {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    navigate('/login', {
      replace: true,
      state: preserveFrom
        ? { from: location.pathname + location.search + location.hash }
        : undefined,
    });
  }, [location.hash, location.pathname, location.search, navigate, preserveFrom]);

  return <LoginPage />;
};

const RouteLoadingFallback: React.FC = () => {
  const { t } = useLocalization();
  return (
    <Box
      sx={{
        py: 16,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <CircularProgress size={32} aria-label={t('loadingWorkspaceAria')} />
    </Box>
  );
};

const WorkspaceGuard: React.FC<{
  workspace: AdminWorkspaceId;
  children: React.ReactNode;
}> = ({ workspace, children }) => {
  const {
    session,
    initializing,
    activeWorkspace,
    workspaceTransitioning,
    switchWorkspace,
  } = useAuth();
  const [transitionDenied, setTransitionDenied] = useState(false);

  const scopeAligned = Boolean(
    session &&
      activeWorkspace === workspace &&
      getRoleWorkspace(session.activeRole) === workspace,
  );

  useEffect(() => {
    setTransitionDenied(false);
  }, [workspace, session?.staffId, session?.activeRole]);

  useEffect(() => {
    let active = true;
    if (
      !initializing &&
      session &&
      canAccessWorkspace(session, workspace) &&
      !scopeAligned
    ) {
      void switchWorkspace(workspace).then((authorized) => {
        if (active && !authorized) {
          setTransitionDenied(true);
        }
      });
    }
    return () => {
      active = false;
    };
  }, [initializing, scopeAligned, session, switchWorkspace, workspace]);

  if (initializing) {
    return <RouteLoadingFallback />;
  }

  if (!session) {
    return <LoginRedirect preserveFrom />;
  }

  if (!canAccessWorkspace(session, workspace) || transitionDenied) {
    return <Navigate to="/unauthorized" replace />;
  }

  // Block destination workspace rendering until authoritative A76 scope reconciliation completes
  if (workspaceTransitioning || !scopeAligned) {
    return <RouteLoadingFallback />;
  }

  return <>{children}</>;
};

const ActionGuard: React.FC<{
  action: ServerActionCode;
  requiredOffice?: OfficeCode;
  children: React.ReactNode;
}> = ({ action, requiredOffice, children }) => {
  const { session } = useAuth();
  if (!canPerformAction({ session, action, requiredOffice })) {
    return <Navigate to="/unauthorized" replace />;
  }
  return <>{children}</>;
};

const RootRedirect: React.FC = () => {
  const { session, initializing, signInWithFixtureProfile } = useAuth();
  const location = useLocation();
  const env = getAppEnvironment();

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (
      !initializing &&
      !session &&
      !env.isProductionBuild &&
      env.dataMode === 'fixtures' &&
      params.get('autostart') === '1'
    ) {
      signInWithFixtureProfile(DEV_STAFF_PROFILES[0]);
    }
  }, [env.dataMode, env.isProductionBuild, initializing, location.search, session, signInWithFixtureProfile]);

  if (initializing) {
    return <RouteLoadingFallback />;
  }

  if (!session) {
    return <LoginRedirect />;
  }
  return <Navigate to={getDefaultWorkspaceRoute(session)} replace />;
};

const CatchAllRoute: React.FC = () => {
  const { session, initializing } = useAuth();

  if (initializing) {
    return <RouteLoadingFallback />;
  }

  if (!session) {
    return <LoginRedirect />;
  }

  return <NotFoundPage />;
};

export const AppRouter: React.FC = () => {
  const basename = resolveRouterBasename(import.meta.env.BASE_URL);

  return (
    <BrowserRouter basename={basename}>
      <OwErrorBoundary>
        <WorkspaceThemeBridge>
          <Suspense fallback={<RouteLoadingFallback />}>
          <Routes>
            <Route path="/" element={<RootRedirect />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/unauthorized" element={<UnauthorizedPage />} />

            {/* Authorized Bangladesh Office Workspace */}
            <Route
              path="/bangladesh"
              element={
                <WorkspaceGuard workspace="bangladesh">
                  <AdminShell />
                </WorkspaceGuard>
              }
            >
              <Route index element={<BangladeshDashboardPage />} />
              <Route path="companies" element={<BangladeshCompaniesPage />} />
              <Route
                path="assisted-intake"
                element={
                  <ActionGuard action="BD_ASSISTED_CREATE" requiredOffice="BD">
                    <AssistedIntakePage />
                  </ActionGuard>
                }
              />
              <Route
                path="assisted-intake/individual"
                element={
                  <ActionGuard action="BD_ASSISTED_CREATE" requiredOffice="BD">
                    <AssistedIntakePage />
                  </ActionGuard>
                }
              />
              <Route
                path="assisted-intake/individual/:caseId"
                element={
                  <ActionGuard action="BD_ASSISTED_CREATE" requiredOffice="BD">
                    <AssistedIntakePage />
                  </ActionGuard>
                }
              />
              <Route
                path="assisted-intake/company"
                element={
                  <ActionGuard action="BD_ASSISTED_CREATE" requiredOffice="BD">
                    <AssistedIntakePage />
                  </ActionGuard>
                }
              />
              <Route
                path="assisted-intake/company/:caseId"
                element={
                  <ActionGuard action="BD_ASSISTED_CREATE" requiredOffice="BD">
                    <AssistedIntakePage />
                  </ActionGuard>
                }
              />
              <Route
                path="assisted-intake/:caseId"
                element={
                  <ActionGuard action="BD_ASSISTED_CREATE" requiredOffice="BD">
                    <AssistedIntakePage />
                  </ActionGuard>
                }
              />
              <Route path="cases/:caseId" element={<BangladeshCaseDetailPage />} />
              <Route
                path="translation"
                element={
                  <ActionGuard action="BD_TRANSLATION_EDIT" requiredOffice="BD">
                    <TranslationQueuePage />
                  </ActionGuard>
                }
              />
              <Route
                path="cases/:caseId/translation"
                element={
                  <ActionGuard action="BD_TRANSLATION_EDIT" requiredOffice="BD">
                    <TranslationDetailPage />
                  </ActionGuard>
                }
              />
              <Route
                path="referrals"
                element={
                  <ActionGuard action="BD_RECORD_GOV_DECISION" requiredOffice="BD">
                    <GovernmentReferralQueuePage />
                  </ActionGuard>
                }
              />
              <Route
                path="cases/:caseId/government-decision"
                element={
                  <ActionGuard action="BD_RECORD_GOV_DECISION" requiredOffice="BD">
                    <GovernmentDecisionPage />
                  </ActionGuard>
                }
              />
            </Route>

            {/* Authorized Serbia Office Workspace */}
            <Route
              path="/serbia"
              element={
                <WorkspaceGuard workspace="serbia">
                  <AdminShell />
                </WorkspaceGuard>
              }
            >
              <Route index element={<SerbiaDashboardPage />} />
              <Route path="employers" element={<SerbiaEmployersPage />} />
              <Route path="escalations" element={<SerbiaEscalationsPage />} />
              <Route
                path="legal"
                element={
                  <ActionGuard action="RS_LEGAL_EDIT" requiredOffice="RS">
                    <LegalQueuePage />
                  </ActionGuard>
                }
              />
              <Route
                path="cases/:caseId/legal"
                element={
                  <ActionGuard action="RS_LEGAL_EDIT" requiredOffice="RS">
                    <LegalAssessmentPage />
                  </ActionGuard>
                }
              />
              <Route path="cases/:caseId" element={<SerbiaCaseDetailPage />} />
            </Route>

            {/* Guarded OW14 shorthand alias redirects preserving caseId, search, and hash */}
            <Route path="/rs/legal" element={<AliasRedirect targetTemplate="/serbia/legal" />} />
            <Route
              path="/rs/cases/:caseId/legal"
              element={<AliasRedirect targetTemplate="/serbia/cases/:caseId/legal" />}
            />
            <Route path="/bd/translation" element={<AliasRedirect targetTemplate="/bangladesh/translation" />} />
            <Route
              path="/bd/cases/:caseId/translation"
              element={<AliasRedirect targetTemplate="/bangladesh/cases/:caseId/translation" />}
            />
            <Route path="/bd/referrals" element={<AliasRedirect targetTemplate="/bangladesh/referrals" />} />
            <Route
              path="/bd/cases/:caseId/government-decision"
              element={<AliasRedirect targetTemplate="/bangladesh/cases/:caseId/government-decision" />}
            />

            {/* Authorized Super Admin Workspace */}
            <Route
              path="/administration"
              element={
                <WorkspaceGuard workspace="administration">
                  <AdminShell />
                </WorkspaceGuard>
              }
            >
              <Route index element={<SuperAdminDashboardPage />} />
              <Route path="staff" element={<StaffAccessPage />} />
              <Route path="corrections" element={<CorrectionsPage />} />
              <Route path="policies" element={<PoliciesCalendarPage />} />
              <Route path="audit" element={<ActivityAuditPage />} />
            </Route>

            <Route path="*" element={<CatchAllRoute />} />
          </Routes>
          </Suspense>
        </WorkspaceThemeBridge>
      </OwErrorBoundary>
    </BrowserRouter>
  );
};
