import React, { useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import AppBar from '@mui/material/AppBar';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Divider from '@mui/material/Divider';
import Drawer from '@mui/material/Drawer';
import IconButton from '@mui/material/IconButton';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Select, { type SelectChangeEvent } from '@mui/material/Select';
import Toolbar from '@mui/material/Toolbar';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import AccountBalanceOutlinedIcon from '@mui/icons-material/AccountBalanceOutlined';
import AssignmentIndOutlinedIcon from '@mui/icons-material/AssignmentIndOutlined';
import AssignmentOutlinedIcon from '@mui/icons-material/AssignmentOutlined';
import BusinessOutlinedIcon from '@mui/icons-material/BusinessOutlined';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import DashboardOutlinedIcon from '@mui/icons-material/DashboardOutlined';
import EditNoteOutlinedIcon from '@mui/icons-material/EditNoteOutlined';
import GavelOutlinedIcon from '@mui/icons-material/GavelOutlined';
import HistoryOutlinedIcon from '@mui/icons-material/HistoryOutlined';
import LogoutIcon from '@mui/icons-material/Logout';
import MenuIcon from '@mui/icons-material/Menu';
import NoteAddOutlinedIcon from '@mui/icons-material/NoteAddOutlined';
import ScheduleOutlinedIcon from '@mui/icons-material/ScheduleOutlined';
import TranslateOutlinedIcon from '@mui/icons-material/TranslateOutlined';
import ViewQuiltOutlinedIcon from '@mui/icons-material/ViewQuiltOutlined';
import { Link as RouterLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { OW09_COLORS, OW09_LAYOUT, OW09_RADIUS } from '../../design-system/tokens/ow09Tokens';
import { BrandIdentity } from '../../design-system/components/BrandIdentity';
import { LanguageSelector } from '../../design-system/components/LanguageSelector';
import { useLocalization } from '../../localization/LocalizationContext';
import { useAuth } from '../../features/authentication/AuthContext';
import { OfficeClockNotices } from '../../features/office/OfficeClockNotices';
import { canPerformAction } from '../../features/authentication/permissions';
import type { AdminWorkspaceId } from '../../api/contracts/types';
import { formatStatusLabel } from '../../utilities/formatters';
import { getAppEnvironment } from '../configuration/env';

interface NavEntry {
  id: string;
  label: string;
  to: string;
  icon: React.ReactNode;
  exact?: boolean;
}

/**
 * Unified Responsive Admin Shell (FINAL R3 Section 7).
 * - 64px desktop header, 56px mobile header
 * - 248px desktop sidebar, collapsible to 64px when toggled
 * - 1440px max-width main content container with 24px desktop / 16px mobile gutter
 * - Role-authorized workspace navigation (never displays unauthorized destinations)
 */
export const AdminShell: React.FC = () => {
  const theme = useTheme();
  const isDesktop = useMediaQuery(theme.breakpoints.up('lg'));
  const { t, locale } = useLocalization();
  const { session, activeWorkspace, workspaceTransitioning, switchWorkspace, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const env = getAppEnvironment();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [accountAnchor, setAccountAnchor] = useState<null | HTMLElement>(null);

  const currentWorkspace: AdminWorkspaceId = useMemo(() => {
    if (location.pathname.startsWith('/serbia')) return 'serbia';
    if (location.pathname.startsWith('/administration')) return 'administration';
    if (location.pathname.startsWith('/bangladesh')) return 'bangladesh';
    return activeWorkspace ?? 'bangladesh';
  }, [activeWorkspace, location.pathname]);

  const navItems = useMemo<NavEntry[]>(() => {
    if (!session) return [];

    if (currentWorkspace === 'bangladesh') {
      const items: NavEntry[] = [
        {
          id: 'bd-queue',
          label: t('navBdDashboard'),
          to: '/bangladesh',
          icon: <AssignmentOutlinedIcon />,
          exact: true,
        },
      ];
      if (
        canPerformAction({
          session,
          action: 'BD_ASSISTED_CREATE',
          requiredOffice: 'BD',
        })
      ) {
        items.push({
          id: 'bd-assisted',
          label: t('navBdAssistedIntake'),
          to: '/bangladesh/assisted-intake',
          icon: <NoteAddOutlinedIcon />,
        });
      }
      if (
        canPerformAction({
          session,
          action: 'BD_TRANSLATION_EDIT',
          requiredOffice: 'BD',
        })
      ) {
        items.push({
          id: 'bd-translation',
          label: t('navBdTranslationQueue'),
          to: '/bangladesh/translation',
          icon: <TranslateOutlinedIcon />,
        });
      }
      if (
        canPerformAction({
          session,
          action: 'BD_RECORD_GOV_DECISION',
          requiredOffice: 'BD',
        })
      ) {
        items.push({
          id: 'bd-referrals',
          label: t('navBdReferralsQueue'),
          to: '/bangladesh/referrals',
          icon: <GavelOutlinedIcon />,
        });
      }
      return items;
    }

    if (currentWorkspace === 'serbia') {
      const items: NavEntry[] = [
        {
          id: 'rs-cases',
          label: t('navRsDashboard'),
          to: '/serbia',
          icon: <AssignmentOutlinedIcon />,
          exact: true,
        },
        {
          id: 'rs-employers',
          label: t('navRsEmployers'),
          to: '/serbia/employers',
          icon: <BusinessOutlinedIcon />,
        },
        {
          id: 'rs-escalations',
          label: t('navRsEscalations'),
          to: '/serbia/escalations',
          icon: <ScheduleOutlinedIcon />,
        },
      ];
      if (
        canPerformAction({
          session,
          action: 'RS_LEGAL_EDIT',
          requiredOffice: 'RS',
        })
      ) {
        items.push({
          id: 'rs-legal',
          label: t('navRsLegalQueue'),
          to: '/serbia/legal',
          icon: <GavelOutlinedIcon />,
        });
      }
      return items;
    }

    // Super Admin workspace navigation
    return [
      {
        id: 'admin-overview',
        label: t('navAdminOverview'),
        to: '/administration',
        icon: <DashboardOutlinedIcon />,
        exact: true,
      },
      {
        id: 'admin-staff',
        label: t('navAdminStaff'),
        to: '/administration/staff',
        icon: <AssignmentIndOutlinedIcon />,
      },
      {
        id: 'admin-corrections',
        label: t('navAdminCorrections'),
        to: '/administration/corrections',
        icon: <EditNoteOutlinedIcon />,
      },
      {
        id: 'admin-policies',
        label: t('navAdminPolicies'),
        to: '/administration/policies',
        icon: <GavelOutlinedIcon />,
      },
      {
        id: 'admin-audit',
        label: t('navAdminAudit'),
        to: '/administration/audit',
        icon: <HistoryOutlinedIcon />,
      },
      {
        id: 'admin-catalogue',
        label: t('navAdminCatalogue'),
        to: '/administration/catalogue',
        icon: <ViewQuiltOutlinedIcon />,
      },
    ];
  }, [currentWorkspace, session, t]);

  const drawerWidth = isDesktop
    ? sidebarCollapsed
      ? OW09_LAYOUT.sidebarCollapsedWidth
      : OW09_LAYOUT.sidebarDesktopWidth
    : OW09_LAYOUT.sidebarDesktopWidth;

  const handleWorkspaceChange = async (event: SelectChangeEvent<string>) => {
    const next = event.target.value as AdminWorkspaceId;
    setMobileDrawerOpen(false);
    const authorized = await switchWorkspace(next);
    if (authorized) {
      navigate(`/${next}`);
    }
  };

  const getWorkspaceLabel = (ws: AdminWorkspaceId) => {
    if (ws === 'bangladesh') return t('workspaceBangladesh');
    if (ws === 'serbia') return t('workspaceSerbia');
    return t('workspaceAdministration');
  };

  const isNavItemActive = (item: NavEntry) => {
    if (item.exact) {
      return location.pathname === item.to;
    }
    return location.pathname.startsWith(item.to);
  };

  const sidebarContent = (collapsed: boolean) => (
    <Box
      sx={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: OW09_COLORS.surface,
      }}
    >
      <Box
        sx={{
          height: { xs: OW09_LAYOUT.headerMobileHeight, lg: OW09_LAYOUT.headerDesktopHeight },
          px: collapsed ? 1.5 : 3,
          display: 'flex',
          alignItems: 'center',
          justifyContent: collapsed ? 'center' : 'flex-start',
          borderBottom: `1px solid ${OW09_COLORS.borderSubtle}`,
          overflow: 'hidden',
        }}
      >
        <BrandIdentity variant={collapsed ? 'compact' : 'sidebar'} />
      </Box>

      {!collapsed && session && session.authorizedWorkspaces.length > 1 && (
        <Box sx={{ px: 4, py: 3, borderBottom: `1px solid ${OW09_COLORS.borderSubtle}` }}>
          <Typography
            component="label"
            htmlFor="workspace-switch-select"
            variant="subtitle2"
            sx={{ display: 'block', mb: 1.5, color: OW09_COLORS.secondaryText }}
          >
            {t('workspaceSelector')}
          </Typography>
          <Select
            id="workspace-switch-select"
            fullWidth
            size="small"
            value={currentWorkspace}
            disabled={workspaceTransitioning}
            onChange={(e) => {
              void handleWorkspaceChange(e);
            }}
            inputProps={{ 'aria-label': t('workspaceSelector') }}
          >
            {session.authorizedWorkspaces.map((ws) => (
              <MenuItem key={ws} value={ws}>
                {getWorkspaceLabel(ws)}
              </MenuItem>
            ))}
          </Select>
        </Box>
      )}

      {!collapsed && session && session.authorizedWorkspaces.length === 1 && (
        <Box sx={{ px: 4, py: 3, borderBottom: `1px solid ${OW09_COLORS.borderSubtle}` }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <AccountBalanceOutlinedIcon fontSize="small" sx={{ color: OW09_COLORS.primary }} />
            <Typography variant="subtitle2" sx={{ color: OW09_COLORS.mainText }}>
              {getWorkspaceLabel(currentWorkspace)}
            </Typography>
          </Box>
        </Box>
      )}

      <Box component="nav" aria-label={getWorkspaceLabel(currentWorkspace)} sx={{ flex: 1, py: 3 }}>
        <List disablePadding sx={{ px: collapsed ? 1.5 : 3, display: 'flex', flexDirection: 'column', gap: 1 }}>
          {navItems.map((item) => {
            const active = isNavItemActive(item);
            const button = (
              <ListItemButton
                component={RouterLink}
                to={item.to}
                selected={active}
                onClick={() => setMobileDrawerOpen(false)}
                sx={{
                  minHeight: OW09_LAYOUT.controlMinHeight,
                  borderRadius: `${OW09_RADIUS.control}px`,
                  px: collapsed ? 2 : 3,
                  justifyContent: collapsed ? 'center' : 'flex-start',
                  color: active ? OW09_COLORS.primary : OW09_COLORS.mainText,
                  backgroundColor: active ? OW09_COLORS.primarySoft : 'transparent',
                  '&:hover': {
                    backgroundColor: active ? OW09_COLORS.primarySoft : OW09_COLORS.surfaceSubtle,
                  },
                  '&.Mui-selected': {
                    backgroundColor: OW09_COLORS.primarySoft,
                    color: OW09_COLORS.primary,
                    '&:hover': {
                      backgroundColor: OW09_COLORS.primarySoft,
                    },
                  },
                }}
              >
                <ListItemIcon
                  sx={{
                    minWidth: collapsed ? 0 : 36,
                    color: active ? OW09_COLORS.primary : OW09_COLORS.secondaryText,
                    justifyContent: 'center',
                  }}
                >
                  {item.icon}
                </ListItemIcon>
                {!collapsed && (
                  <ListItemText
                    primary={item.label}
                    slotProps={{
                      primary: {
                        noWrap: true,
                        sx: {
                          fontSize: '0.9375rem',
                          fontWeight: active ? 600 : 500,
                        },
                      },
                    }}
                  />
                )}
              </ListItemButton>
            );

            return (
              <ListItem key={item.id} disablePadding>
                {collapsed ? (
                  <Tooltip title={item.label} placement="right">
                    {button}
                  </Tooltip>
                ) : (
                  button
                )}
              </ListItem>
            );
          })}
        </List>
      </Box>

      {isDesktop && (
        <Box
          sx={{
            p: 2,
            borderTop: `1px solid ${OW09_COLORS.borderSubtle}`,
            display: 'flex',
            justifyContent: collapsed ? 'center' : 'flex-end',
          }}
        >
          <Tooltip title={collapsed ? t('expandSidebar') : t('collapseSidebar')}>
            <IconButton
              onClick={() => setSidebarCollapsed((prev) => !prev)}
              aria-label={collapsed ? t('expandSidebar') : t('collapseSidebar')}
              data-testid="sidebar-collapse-toggle"
            >
              {collapsed ? <ChevronRightIcon /> : <ChevronLeftIcon />}
            </IconButton>
          </Tooltip>
        </Box>
      )}
    </Box>
  );

  const initials = session?.fullName
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh', backgroundColor: OW09_COLORS.pageBackground }}>
      {isDesktop ? (
        <Drawer
          variant="permanent"
          data-testid="desktop-admin-sidebar"
          sx={{
            width: drawerWidth,
            flexShrink: 0,
            transition: 'width 180ms ease',
            '& .MuiDrawer-paper': {
              width: drawerWidth,
              boxSizing: 'border-box',
              borderRight: `1px solid ${OW09_COLORS.border}`,
              transition: 'width 180ms ease',
              overflowX: 'hidden',
            },
          }}
        >
          {sidebarContent(sidebarCollapsed)}
        </Drawer>
      ) : (
        <Drawer
          variant="temporary"
          open={mobileDrawerOpen}
          onClose={() => setMobileDrawerOpen(false)}
          ModalProps={{ keepMounted: true }}
          sx={{
            '& .MuiDrawer-paper': {
              width: OW09_LAYOUT.sidebarDesktopWidth,
              boxSizing: 'border-box',
            },
          }}
        >
          {sidebarContent(false)}
        </Drawer>
      )}

      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <AppBar
          position="sticky"
          elevation={0}
          sx={{
            backgroundColor: OW09_COLORS.surface,
            color: OW09_COLORS.mainText,
            borderBottom: `1px solid ${OW09_COLORS.border}`,
          }}
        >
          <Toolbar
            sx={{
              minHeight: {
                xs: `${OW09_LAYOUT.headerMobileHeight}px`,
                lg: `${OW09_LAYOUT.headerDesktopHeight}px`,
              },
              px: { xs: 3, lg: 6 },
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: { xs: 1.5, lg: 3 },
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: 1.5, sm: 2 }, minWidth: 0 }}>
              {!isDesktop && (
                <>
                  <IconButton
                    edge="start"
                    aria-label={t('openNavigation')}
                    onClick={() => setMobileDrawerOpen(true)}
                    sx={{ color: OW09_COLORS.mainText }}
                  >
                    <MenuIcon />
                  </IconButton>
                  <BrandIdentity variant="compact" data-testid="mobile-header-brand-identity" />
                </>
              )}
              <Typography
                variant="subtitle1"
                noWrap
                sx={{ fontWeight: 600, color: OW09_COLORS.mainText }}
              >
                {getWorkspaceLabel(currentWorkspace)}
              </Typography>
            </Box>

            <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexShrink: 0 }}>
              <LanguageSelector compact={!isDesktop} />

              {session && (
                <>
                  <IconButton
                    onClick={(e) => setAccountAnchor(e.currentTarget)}
                    aria-label={t('accountMenu')}
                    aria-haspopup="menu"
                    aria-expanded={Boolean(accountAnchor)}
                    sx={{ p: 1, gap: 2, borderRadius: `${OW09_RADIUS.control}px` }}
                  >
                    <Avatar
                      sx={{
                        width: 34,
                        height: 34,
                        backgroundColor: OW09_COLORS.primary,
                        fontSize: '0.875rem',
                        fontWeight: 600,
                      }}
                    >
                      {initials}
                    </Avatar>
                    <Box
                      sx={{
                        display: { xs: 'none', sm: 'flex' },
                        flexDirection: 'column',
                        alignItems: 'flex-start',
                        pr: 1,
                      }}
                    >
                      <Typography variant="subtitle2" sx={{ lineHeight: 1.2 }}>
                        {session.fullName}
                      </Typography>
                      <Typography variant="body2" sx={{ fontSize: '0.875rem', lineHeight: 1.2 }}>
                        {formatStatusLabel(session.activeRole, locale)}
                      </Typography>
                    </Box>
                  </IconButton>
                  <Menu
                    anchorEl={accountAnchor}
                    open={Boolean(accountAnchor)}
                    onClose={() => setAccountAnchor(null)}
                    anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                    transformOrigin={{ vertical: 'top', horizontal: 'right' }}
                  >
                    <Box sx={{ px: 4, py: 2.5 }}>
                      <Typography variant="subtitle2">{session.fullName}</Typography>
                      <Typography variant="body2">{session.email}</Typography>
                      <Typography variant="body2" sx={{ color: OW09_COLORS.primary, mt: 0.5 }}>
                        {formatStatusLabel(session.activeRole, locale)} ·{' '}
                        {formatStatusLabel(session.office, locale)}
                      </Typography>
                    </Box>
                    <Divider />
                    <MenuItem
                      onClick={async () => {
                        setAccountAnchor(null);
                        await signOut();
                        navigate('/login', { replace: true });
                      }}
                    >
                      <LogoutIcon fontSize="small" sx={{ mr: 2 }} />
                      {t('signOut')}
                    </MenuItem>
                  </Menu>
                </>
              )}
            </Box>
          </Toolbar>
        </AppBar>

        <Box
          component="main"
          sx={{
            flex: 1,
            width: '100%',
            maxWidth: `${OW09_LAYOUT.contentMaxWidth}px`,
            mx: 'auto',
            px: { xs: `${OW09_LAYOUT.gutterMobile}px`, lg: `${OW09_LAYOUT.gutterDesktop}px` },
            py: { xs: 4, lg: 6 },
            pb: 'calc(24px + env(safe-area-inset-bottom))',
          }}
        >
          {env.dataMode === 'fixtures' && (
            <Alert severity="info" sx={{ mb: 5 }}>
              {t('fixtureBanner')}
            </Alert>
          )}
          {env.dataMode !== 'fixtures' && <OfficeClockNotices />}
          <Outlet />
        </Box>
      </Box>
    </Box>
  );
};
