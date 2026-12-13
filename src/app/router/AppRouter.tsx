import React, { Suspense, useEffect } from 'react';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import type { AdminWorkspaceId } from '../../api/contracts/types';
import { DEV_STAFF_PROFILES } from '../../api/client/fixtures';
import { getAppEnvironment } from '../configuration/env';
import { AdminShell } from '../layouts/AdminShell';
import { useAuth } from '../../features/authentication/AuthContext';
import { LoginPage } from '../../features/authentication/LoginPage';
import { UnauthorizedPage } from '../../features/authentication/UnauthorizedPage';
import {
  canAccessWorkspace,
  getDefaultWorkspaceRoute,
} from '../../features/authentication/permissions';
import { OwErrorBoundary } from '../../shared/feedback/OwErrorBoundary';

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
const ComponentCataloguePage = React.lazy(() =>
  import('../../features/administration/ComponentCataloguePage').then((m) => ({
    default: m.ComponentCataloguePage,
  })),
);

const RouteLoadingFallback: React.FC = () => (
  <Box
    sx={{
      py: 16,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
    }}
  >
    <CircularProgress size={32} aria-label="Loading workspace view" />
  </Box>
);

const WorkspaceGuard: React.FC<{
  workspace: AdminWorkspaceId;
  children: React.ReactNode;
}> = ({ workspace, children }) => {
  const { session, initializing, activeWorkspace, switchWorkspace } = useAuth();
  const location = useLocation();

  useEffect(() => {
    if (session && canAccessWorkspace(session, workspace) && activeWorkspace !== workspace) {
      switchWorkspace(workspace);
    }
  }, [activeWorkspace, session, switchWorkspace, workspace]);

  if (initializing) {
    return <RouteLoadingFallback />;
  }

  if (!session) {
    return <Navigate to="/login" state={{ from: location.pathname + location.search + location.hash }} replace />;
  }

  if (!canAccessWorkspace(session, workspace)) {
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
    return <Navigate to="/login" replace />;
  }
  return <Navigate to={getDefaultWorkspaceRoute(session)} replace />;
};

export const AppRouter: React.FC = () => {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <OwErrorBoundary>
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
              <Route path="assisted-intake" element={<AssistedIntakePage />} />
              <Route path="assisted-intake/:caseId" element={<AssistedIntakePage />} />
              <Route path="cases/:caseId" element={<BangladeshCaseDetailPage />} />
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
              <Route path="cases/:caseId" element={<SerbiaCaseDetailPage />} />
            </Route>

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
              <Route path="catalogue" element={<ComponentCataloguePage />} />
            </Route>

            <Route path="*" element={<RootRedirect />} />
          </Routes>
        </Suspense>
      </OwErrorBoundary>
    </BrowserRouter>
  );
};
