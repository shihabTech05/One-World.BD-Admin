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
import AccountBalanceRoundedIcon from '@mui/icons-material/AccountBalanceRounded';
import BadgeRoundedIcon from '@mui/icons-material/BadgeRounded';
import BalanceRoundedIcon from '@mui/icons-material/BalanceRounded';
import BusinessRoundedIcon from '@mui/icons-material/BusinessRounded';
import EditNoteRoundedIcon from '@mui/icons-material/EditNoteRounded';
import GavelRoundedIcon from '@mui/icons-material/GavelRounded';
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded';
import InboxRoundedIcon from '@mui/icons-material/InboxRounded';
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded';
import LogoutRoundedIcon from '@mui/icons-material/LogoutRounded';
import MenuRoundedIcon from '@mui/icons-material/MenuRounded';
import PostAddRoundedIcon from '@mui/icons-material/PostAddRounded';
import RuleFolderRoundedIcon from '@mui/icons-material/RuleFolderRounded';
import ScheduleRoundedIcon from '@mui/icons-material/ScheduleRounded';
import SpaceDashboardRoundedIcon from '@mui/icons-material/SpaceDashboardRounded';
import TranslateRoundedIcon from '@mui/icons-material/TranslateRounded';
import ViewSidebarRoundedIcon from '@mui/icons-material/ViewSidebarRounded';
import WidgetsRoundedIcon from '@mui/icons-material/WidgetsRounded';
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
 * Unified Responsive Studio Admin Shell.
 * - Cool-slate canvas (#EDF2F7) framing a floating rounded navigation panel
 * - Clean top header bar with workspace pill, language switch, and account menu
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
          icon: <InboxRoundedIcon />,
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
          icon: <PostAddRoundedIcon />,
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
          icon: <TranslateRoundedIcon />,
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
          icon: <BalanceRoundedIcon />,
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
          icon: <InboxRoundedIcon />,
          exact: true,
        },
        {
          id: 'rs-employers',
          label: t('navRsEmployers'),
          to: '/serbia/employers',
          icon: <BusinessRoundedIcon />,
        },
        {
          id: 'rs-escalations',
          label: t('navRsEscalations'),
          to: '/serbia/escalations',
          icon: <ScheduleRoundedIcon />,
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
          icon: <GavelRoundedIcon />,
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
        icon: <SpaceDashboardRoundedIcon />,
        exact: true,
      },
      {
        id: 'admin-staff',
        label: t('navAdminStaff'),
        to: '/administration/staff',
        icon: <BadgeRoundedIcon />,
      },
      {
        id: 'admin-corrections',
        label: t('navAdminCorrections'),
        to: '/administration/corrections',
        icon: <EditNoteRoundedIcon />,
      },
      {
        id: 'admin-policies',
        label: t('navAdminPolicies'),
        to: '/administration/policies',
        icon: <RuleFolderRoundedIcon />,
      },
      {
        id: 'admin-audit',
        label: t('navAdminAudit'),
        to: '/administration/audit',
        icon: <HistoryRoundedIcon />,
      },
      {
        id: 'admin-catalogue',
        label: t('navAdminCatalogue'),
        to: '/administration/catalogue',
        icon: <WidgetsRoundedIcon />,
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
      {/* Top Sidebar Header with Integrated Panel Toggle */}
      <Box
        sx={{
          minHeight: OW09_LAYOUT.headerDesktopHeight,
          px: collapsed ? 1.5 : 3.5,
          py: 2,
          display: 'flex',
          flexDirection: collapsed ? 'column' : 'row',
          alignItems: 'center',
          justifyContent: collapsed ? 'center' : 'space-between',
          gap: collapsed ? 1.5 : 1,
          borderBottom: `1px solid ${OW09_COLORS.studioHairline}`,
          overflow: 'hidden',
        }}
      >
        <BrandIdentity variant={collapsed ? 'compact' : 'sidebar'} />
        {isDesktop && (
          <Tooltip title={collapsed ? t('expandSidebar') : t('collapseSidebar')} placement="right">
            <IconButton
              size="small"
              onClick={() => setSidebarCollapsed((prev) => !prev)}
              aria-label={collapsed ? t('expandSidebar') : t('collapseSidebar')}
              data-testid="sidebar-collapse-toggle"
              sx={{
                color: OW09_COLORS.secondaryText,
                borderRadius: '10px',
                '&:hover': {
                  backgroundColor: OW09_COLORS.studioTintedSurface,
                  color: OW09_COLORS.primary,
                },
              }}
            >
              <ViewSidebarRoundedIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        )}
      </Box>

      {/* Workspace Switcher Card */}
      {!collapsed && session && session.authorizedWorkspaces.length > 1 && (
        <Box
          sx={{
            mx: 3,
            mt: 3,
            p: 2.5,
            borderRadius: `${OW09_RADIUS.studioTile}px`,
            backgroundColor: OW09_COLORS.studioTintedSurface,
            border: `1px solid ${OW09_COLORS.studioHairline}`,
          }}
        >
          <Typography
            component="label"
            htmlFor="workspace-switch-select"
            variant="caption"
            sx={{
              display: 'block',
              mb: 1.5,
              color: OW09_COLORS.secondaryText,
              fontWeight: 600,
              letterSpacing: '0.02em',
            }}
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
            sx={{
              backgroundColor: OW09_COLORS.surface,
              borderRadius: '10px',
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
        <Box
          sx={{
            mx: 3,
            mt: 3,
            px: 3,
            py: 2.25,
            borderRadius: `${OW09_RADIUS.studioTile}px`,
            backgroundColor: OW09_COLORS.studioTintedSurface,
            border: `1px solid ${OW09_COLORS.studioHairline}`,
            display: 'flex',
            alignItems: 'center',
            gap: 2,
          }}
        >
          <AccountBalanceRoundedIcon sx={{ fontSize: 18, color: OW09_COLORS.primary }} />
          <Typography variant="subtitle2" sx={{ color: OW09_COLORS.mainText, fontWeight: 600 }}>
            {getWorkspaceLabel(currentWorkspace)}
          </Typography>
        </Box>
      )}

      {/* Navigation Links */}
      <Box component="nav" aria-label={getWorkspaceLabel(currentWorkspace)} sx={{ flex: 1, py: 3.5 }}>
        {!collapsed && (
          <Typography
            variant="caption"
            sx={{
              display: 'block',
              px: 4,
              mb: 1.5,
              color: OW09_COLORS.secondaryText,
              fontWeight: 600,
              letterSpacing: '0.03em',
            }}
          >
            {t('navSectionWorkspace')}
          </Typography>
        )}
        <List disablePadding sx={{ px: collapsed ? 1.5 : 2.5, display: 'flex', flexDirection: 'column', gap: 1 }}>
          {navItems.map((item) => {
            const active = isNavItemActive(item);
            const button = (
              <ListItemButton
                component={RouterLink}
                to={item.to}
                selected={active}
                onClick={() => setMobileDrawerOpen(false)}
                sx={{
                  minHeight: 44,
                  borderRadius: '12px',
                  px: collapsed ? 1.5 : 2.75,
                  justifyContent: collapsed ? 'center' : 'flex-start',
                  color: active ? OW09_COLORS.primary : OW09_COLORS.mainText,
                  backgroundColor: active ? OW09_COLORS.studioGuideBg : 'transparent',
                  transition: 'background-color 140ms ease, color 140ms ease',
                  '&:hover': {
                    backgroundColor: active ? OW09_COLORS.studioTileHover : OW09_COLORS.studioTintedSurface,
                  },
                  '&.Mui-selected': {
                    backgroundColor: OW09_COLORS.studioGuideBg,
                    color: OW09_COLORS.primary,
                    '&:hover': {
                      backgroundColor: OW09_COLORS.studioTileHover,
                    },
                  },
                }}
              >
                <ListItemIcon
                  sx={{
                    minWidth: collapsed ? 0 : 34,
                    color: active ? OW09_COLORS.primary : OW09_COLORS.secondaryText,
                    justifyContent: 'center',
                    '& svg': { fontSize: 20 },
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
                          fontSize: '0.9rem',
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
    </Box>
  );

  const initials = session?.fullName
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh', backgroundColor: OW09_COLORS.studioCanvas }}>
      {isDesktop ? (
        <Drawer
          variant="permanent"
          data-testid="desktop-admin-sidebar"
          sx={{
            width: drawerWidth + 12,
            flexShrink: 0,
            transition: 'width 180ms ease',
            '& .MuiDrawer-paper': {
              width: drawerWidth,
              m: '12px 0 12px 12px',
              height: 'calc(100vh - 24px)',
              boxSizing: 'border-box',
              borderRadius: `${OW09_RADIUS.studioPanel}px`,
              border: `1px solid ${OW09_COLORS.studioHairline}`,
              boxShadow: OW09_LAYOUT.cardShadow,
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
              borderTopRightRadius: `${OW09_RADIUS.studioPanel}px`,
              borderBottomRightRadius: `${OW09_RADIUS.studioPanel}px`,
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
            backgroundColor: 'rgba(237, 242, 247, 0.88)',
            backdropFilter: 'blur(10px)',
            color: OW09_COLORS.mainText,
            borderBottom: `1px solid ${OW09_COLORS.studioHairline}`,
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
            <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: 1.5, sm: 2.5 }, minWidth: 0 }}>
              {!isDesktop && (
                <>
                  <IconButton
                    edge="start"
                    aria-label={t('openNavigation')}
                    onClick={() => setMobileDrawerOpen(true)}
                    sx={{ color: OW09_COLORS.mainText }}
                  >
                    <MenuRoundedIcon />
                  </IconButton>
                  <BrandIdentity variant="compact" data-testid="mobile-header-brand-identity" />
                </>
              )}
              <Box
                sx={{
                  px: 2.5,
                  py: 1,
                  borderRadius: '10px',
                  backgroundColor: OW09_COLORS.surface,
                  border: `1px solid ${OW09_COLORS.studioHairline}`,
                  display: { xs: 'none', sm: 'flex' },
                  alignItems: 'center',
                  gap: 1.5,
                  minWidth: 0,
                }}
              >
                <AccountBalanceRoundedIcon sx={{ fontSize: 16, color: OW09_COLORS.primary, flexShrink: 0 }} />
                <Typography
                  variant="subtitle2"
                  noWrap
                  sx={{ fontWeight: 600, color: OW09_COLORS.mainText }}
                >
                  {getWorkspaceLabel(currentWorkspace)}
                </Typography>
              </Box>
            </Box>

            <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexShrink: 0 }}>
              <Box
                sx={{
                  backgroundColor: OW09_COLORS.surface,
                  borderRadius: '10px',
                  border: `1px solid ${OW09_COLORS.studioHairline}`,
                }}
              >
                <LanguageSelector compact={!isDesktop} />
              </Box>

              {session && (
                <>
                  <IconButton
                    onClick={(e) => setAccountAnchor(e.currentTarget)}
                    aria-label={t('accountMenu')}
                    aria-haspopup="menu"
                    aria-expanded={Boolean(accountAnchor)}
                    sx={{
                      py: 0.75,
                      px: 1.25,
                      gap: 1.75,
                      borderRadius: '12px',
                      backgroundColor: OW09_COLORS.surface,
                      border: `1px solid ${OW09_COLORS.studioHairline}`,
                      '&:hover': {
                        backgroundColor: OW09_COLORS.studioTintedSurface,
                      },
                    }}
                  >
                    <Avatar
                      sx={{
                        width: 32,
                        height: 32,
                        backgroundColor: OW09_COLORS.primary,
                        fontSize: '0.8125rem',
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
                      }}
                    >
                      <Typography variant="subtitle2" sx={{ lineHeight: 1.2, fontSize: '0.85rem' }}>
                        {session.fullName}
                      </Typography>
                      <Typography variant="caption" sx={{ fontSize: '0.74rem', lineHeight: 1.2 }}>
                        {formatStatusLabel(session.activeRole, locale)}
                      </Typography>
                    </Box>
                    <KeyboardArrowDownRoundedIcon
                      sx={{ fontSize: 18, color: OW09_COLORS.secondaryText, display: { xs: 'none', sm: 'block' } }}
                    />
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
                      <Typography variant="body2" sx={{ color: OW09_COLORS.primary, mt: 0.5, fontWeight: 500 }}>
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
                      <LogoutRoundedIcon fontSize="small" sx={{ mr: 2 }} />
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
            py: { xs: 4, lg: 5 },
            pb: 'calc(24px + env(safe-area-inset-bottom))',
          }}
        >
          {env.dataMode === 'fixtures' && (
            <Alert severity="info" sx={{ mb: 4 }}>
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

