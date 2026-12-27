import React, { useMemo, useState } from 'react';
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
import AddCircleOutlineRoundedIcon from '@mui/icons-material/AddCircleOutlineRounded';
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
import PersonOutlineRoundedIcon from '@mui/icons-material/PersonOutlineRounded';
import RuleFolderRoundedIcon from '@mui/icons-material/RuleFolderRounded';
import ScheduleRoundedIcon from '@mui/icons-material/ScheduleRounded';
import SpaceDashboardRoundedIcon from '@mui/icons-material/SpaceDashboardRounded';
import TranslateRoundedIcon from '@mui/icons-material/TranslateRounded';
import ViewSidebarRoundedIcon from '@mui/icons-material/ViewSidebarRounded';
import { Link as RouterLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import bangladeshEmblemUrl from '../../assets/emblems/bangladesh-emblem.svg';
import serbiaCoatOfArmsUrl from '../../assets/emblems/serbia-coat-of-arms.svg';
import { OW09_COLORS, OW09_LAYOUT, OW09_RADIUS, OW09_SPACE } from '../../design-system/tokens/ow09Tokens';
import { OW09_VAR } from '../../design-system/tokens/workspaceThemes';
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

const cardSurfaceSx = {
  backgroundColor: OW09_VAR.surface,
  borderRadius: `${OW09_RADIUS.studioPanel}px`,
  border: `1px solid ${OW09_VAR.studioHairline}`,
  boxShadow: OW09_VAR.cardShadow,
};

const utilityRowButtonSx = {
  width: '100%',
  display: 'flex',
  alignItems: 'center',
  gap: '12px',
  px: '14px',
  py: '12px',
  minHeight: 44,
  borderRadius: '10px',
  border: 'none',
  backgroundColor: 'transparent',
  color: OW09_VAR.mainText,
  fontFamily: 'inherit',
  fontSize: '0.875rem',
  fontWeight: 500,
  textAlign: 'left',
  cursor: 'pointer',
  transition: 'background-color 140ms ease, color 140ms ease',
  '&:hover': {
    backgroundColor: OW09_VAR.studioTintedSurface,
  },
  '&:focus-visible': {
    outline: `2px solid ${OW09_VAR.primary}`,
    outlineOffset: -2,
  },
};

/**
 * Modular Floating Card Admin Shell.
 * - Brand card, primary action split-menu (+ Assisted intake), main navigation card,
 *   and bottom utility card (Profile, Language, Sign out) on One World.BD teal tokens.
 * - Removes duplicate desktop top chrome so operational queues get clean vertical focus.
 * - Role-authorized workspace navigation (never displays unauthorized destinations).
 */
export const AdminShell: React.FC = () => {
  const theme = useTheme();
  const isDesktop = useMediaQuery(theme.breakpoints.up('lg'));
  const { t, locale } = useLocalization();
  const { session, activeWorkspace, workspaceTransitioning, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const env = getAppEnvironment();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [accountAnchor, setAccountAnchor] = useState<null | HTMLElement>(null);
  const [intakeMenuAnchor, setIntakeMenuAnchor] = useState<null | HTMLElement>(null);

  const currentWorkspace: AdminWorkspaceId = useMemo(() => {
    if (location.pathname.startsWith('/serbia')) return 'serbia';
    if (location.pathname.startsWith('/administration')) return 'administration';
    if (location.pathname.startsWith('/bangladesh')) return 'bangladesh';
    return activeWorkspace ?? 'bangladesh';
  }, [activeWorkspace, location.pathname]);

  const canCreateAssisted =
    currentWorkspace === 'bangladesh' &&
    Boolean(session) &&
    canPerformAction({
      session,
      action: 'BD_ASSISTED_CREATE',
      requiredOffice: 'BD',
    });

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
        {
          id: 'bd-companies',
          label: t('ow14OpenCompanyRegistry'),
          to: '/bangladesh/companies',
          icon: <BusinessRoundedIcon />,
        },
      ];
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
    ];
  }, [currentWorkspace, session, t]);

  const drawerWidth = isDesktop
    ? sidebarCollapsed
      ? OW09_LAYOUT.sidebarCollapsedWidth
      : OW09_LAYOUT.sidebarDesktopWidth
    : OW09_LAYOUT.sidebarDesktopWidth;

  const handleWorkspaceChange = (event: SelectChangeEvent<string>) => {
    const next = event.target.value as AdminWorkspaceId;
    setMobileDrawerOpen(false);
    if (next === currentWorkspace) {
      return;
    }
    navigate(`/${next}`);
  };

  const getWorkspaceLabel = (ws: AdminWorkspaceId) => {
    if (ws === 'bangladesh') return t('workspaceBangladesh');
    if (ws === 'serbia') return t('workspaceSerbia');
    return t('workspaceAdministration');
  };

  const renderWorkspaceMark = (ws: AdminWorkspaceId, size = 18) => {
    if (ws === 'bangladesh') {
      return (
        <Box
          component="img"
          src={bangladeshEmblemUrl}
          alt=""
          aria-hidden="true"
          sx={{ width: size, height: size, objectFit: 'contain', flexShrink: 0 }}
        />
      );
    }
    if (ws === 'serbia') {
      return (
        <Box
          component="img"
          src={serbiaCoatOfArmsUrl}
          alt=""
          aria-hidden="true"
          sx={{ width: size, height: size, objectFit: 'contain', flexShrink: 0 }}
        />
      );
    }
    return <AccountBalanceRoundedIcon sx={{ fontSize: size, color: OW09_VAR.primary, flexShrink: 0 }} />;
  };

  const isNavItemActive = (item: NavEntry) => {
    if (item.exact) {
      return location.pathname === item.to;
    }
    return location.pathname.startsWith(item.to);
  };

  const initials = session?.fullName
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const handleLaunchIntake = (mode: 'individual' | 'company') => {
    setIntakeMenuAnchor(null);
    setMobileDrawerOpen(false);
    navigate(`/bangladesh/assisted-intake/${mode}`);
  };

  const handleSignOut = async () => {
    setAccountAnchor(null);
    setMobileDrawerOpen(false);
    await signOut();
    navigate('/login', { replace: true });
  };

  const sidebarContent = (collapsed: boolean) => (
    <Box
      sx={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        gap: OW09_SPACE.sidebarCardGap,
      }}
    >
      {/* Card 1: Brand Identity & Collapse Toggle */}
      <Box
        sx={{
          ...cardSurfaceSx,
          px: collapsed ? '10px' : '16px',
          py: collapsed ? '12px' : '14px',
          display: 'flex',
          flexDirection: collapsed ? 'column' : 'row',
          alignItems: 'center',
          justifyContent: collapsed ? 'center' : 'space-between',
          gap: collapsed ? '10px' : '8px',
          flexShrink: 0,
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
                color: OW09_VAR.secondaryText,
                borderRadius: '10px',
                border: `1px solid ${OW09_VAR.studioHairline}`,
                width: 34,
                height: 34,
                flexShrink: 0,
                '&:hover': {
                  backgroundColor: OW09_VAR.studioTintedSurface,
                  color: OW09_VAR.primary,
                  borderColor: OW09_VAR.studioActiveBorder,
                },
              }}
            >
              <ViewSidebarRoundedIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        )}
      </Box>

      {/* Prominent Primary Action Dropdown (+ Assisted intake ▾) */}
      {canCreateAssisted && (
        <Box sx={{ flexShrink: 0 }}>
          {collapsed ? (
            <Tooltip title={t('navBdAssistedIntake')} placement="right">
              <Box
                component="button"
                type="button"
                data-testid="sidebar-assisted-intake-btn"
                aria-label={t('navBdAssistedIntake')}
                aria-haspopup="menu"
                aria-expanded={Boolean(intakeMenuAnchor)}
                onClick={(e: React.MouseEvent<HTMLElement>) => setIntakeMenuAnchor(e.currentTarget)}
                sx={{
                  width: '100%',
                  minHeight: 48,
                  borderRadius: '14px',
                  border: 'none',
                  backgroundColor: OW09_VAR.primary,
                  color: '#FFFFFF',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  boxShadow: OW09_VAR.ctaShadow,
                  transition: 'background-color 140ms ease, transform 120ms ease',
                  '&:hover': { backgroundColor: OW09_VAR.primaryHover },
                  '&:focus-visible': {
                    outline: `2px solid ${OW09_VAR.primary}`,
                    outlineOffset: 2,
                  },
                }}
              >
                <AddCircleOutlineRoundedIcon />
              </Box>
            </Tooltip>
          ) : (
            <Box
              component="button"
              type="button"
              data-testid="sidebar-assisted-intake-btn"
              aria-haspopup="menu"
              aria-expanded={Boolean(intakeMenuAnchor)}
              onClick={(e: React.MouseEvent<HTMLElement>) => setIntakeMenuAnchor(e.currentTarget)}
              sx={{
                width: '100%',
                minHeight: 48,
                px: '18px',
                borderRadius: '14px',
                border: 'none',
                backgroundColor: OW09_VAR.primary,
                color: '#FFFFFF',
                fontFamily: 'inherit',
                fontSize: '0.9375rem',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '10px',
                cursor: 'pointer',
                boxShadow: OW09_VAR.ctaShadow,
                transition: 'background-color 140ms ease, box-shadow 140ms ease',
                '&:hover': {
                  backgroundColor: OW09_VAR.primaryHover,
                  boxShadow: OW09_VAR.ctaShadowHover,
                },
                '&:focus-visible': {
                  outline: `2px solid ${OW09_VAR.primary}`,
                  outlineOffset: 2,
                },
              }}
            >
              <AddCircleOutlineRoundedIcon sx={{ fontSize: 20 }} />
              <span>{t('navBdAssistedIntake')}</span>
              <KeyboardArrowDownRoundedIcon
                sx={{
                  fontSize: 19,
                  ml: '2px',
                  transform: intakeMenuAnchor ? 'rotate(180deg)' : 'none',
                  transition: 'transform 160ms ease',
                }}
              />
            </Box>
          )}
          <Menu
            anchorEl={intakeMenuAnchor}
            open={Boolean(intakeMenuAnchor)}
            onClose={() => setIntakeMenuAnchor(null)}
            anchorOrigin={{ vertical: 'bottom', horizontal: collapsed ? 'right' : 'left' }}
            transformOrigin={{ vertical: 'top', horizontal: 'left' }}
            slotProps={{
              list: {
                sx: { py: '6px', display: 'flex', flexDirection: 'column', gap: '4px', px: '6px' },
              },
              paper: {
                'data-testid': 'sidebar-assisted-intake-menu',
                sx: {
                  mt: collapsed ? 0 : '10px',
                  ml: collapsed ? '12px' : 0,
                  width: collapsed ? 232 : drawerWidth,
                  minWidth: collapsed ? 232 : drawerWidth,
                  borderRadius: '14px',
                  border: `1px solid ${OW09_VAR.studioActiveBorder}`,
                  boxShadow: OW09_VAR.menuShadow,
                },
              } as React.ComponentProps<typeof Menu>['slotProps'] extends { paper?: infer P }
                ? P
                : never,
            }}
          >
            <MenuItem
              data-testid="sidebar-intake-individual"
              onClick={() => handleLaunchIntake('individual')}
              sx={{ py: '12px', px: '14px', borderRadius: '10px', gap: '12px', minHeight: 44 }}
            >
              <PersonOutlineRoundedIcon sx={{ fontSize: 20, color: OW09_VAR.primary }} />
              <Typography variant="body2" sx={{ fontWeight: 600, color: OW09_VAR.mainText }}>
                {t('intakeModeIndividualMeta')}
              </Typography>
            </MenuItem>
            <MenuItem
              data-testid="sidebar-intake-company"
              onClick={() => handleLaunchIntake('company')}
              sx={{ py: '12px', px: '14px', borderRadius: '10px', gap: '12px', minHeight: 44 }}
            >
              <BusinessRoundedIcon sx={{ fontSize: 20, color: OW09_VAR.primary }} />
              <Typography variant="body2" sx={{ fontWeight: 600, color: OW09_VAR.mainText }}>
                {t('intakeModeCompanyMeta')}
              </Typography>
            </MenuItem>
          </Menu>
        </Box>
      )}

      {/* Card 2: Workspace Selector & Navigation List */}
      <Box
        sx={{
          ...cardSurfaceSx,
          flex: 1,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          overflowY: 'auto',
          py: collapsed ? '12px' : '18px',
        }}
      >
        {!collapsed && session && session.authorizedWorkspaces.length > 1 && (
          <Box
            sx={{
              px: '16px',
              pb: '16px',
              mb: '12px',
              borderBottom: `1px solid ${OW09_VAR.studioHairline}`,
            }}
          >
            <Typography
              component="label"
              htmlFor="workspace-switch-select"
              variant="caption"
              sx={{
                display: 'block',
                mb: '8px',
                color: OW09_VAR.secondaryText,
                fontWeight: 600,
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
              onChange={handleWorkspaceChange}
              renderValue={(selected) => {
                const ws = selected as AdminWorkspaceId;
                return (
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                    {renderWorkspaceMark(ws, 17)}
                    <Typography variant="body2" noWrap sx={{ fontWeight: 600, color: OW09_VAR.primary }}>
                      {getWorkspaceLabel(ws)}
                    </Typography>
                  </Box>
                );
              }}
              sx={{
                backgroundColor: OW09_VAR.studioGuideBg,
                borderRadius: '12px',
                fontSize: '0.875rem',
                fontWeight: 600,
                '& .MuiOutlinedInput-notchedOutline': {
                  borderColor: OW09_VAR.studioGuideBorder,
                },
              }}
              inputProps={{ 'aria-label': t('workspaceSelector') }}
            >
              {session.authorizedWorkspaces.map((ws) => (
                <MenuItem key={ws} value={ws} sx={{ gap: '10px' }}>
                  {renderWorkspaceMark(ws, 17)}
                  <span>{getWorkspaceLabel(ws)}</span>
                </MenuItem>
              ))}
            </Select>
          </Box>
        )}

        {!collapsed && session && session.authorizedWorkspaces.length === 1 && (
          <Box
            sx={{
              px: '14px',
              pb: '14px',
              mb: '12px',
              borderBottom: `1px solid ${OW09_VAR.studioHairline}`,
            }}
          >
            <Box
              data-testid="sidebar-workspace-badge"
              sx={{
                px: '12px',
                py: '10px',
                borderRadius: '12px',
                backgroundColor: OW09_VAR.studioGuideBg,
                border: `1px solid ${OW09_VAR.studioGuideBorder}`,
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
              }}
            >
              {renderWorkspaceMark(currentWorkspace, 19)}
              <Typography variant="subtitle2" noWrap sx={{ color: OW09_VAR.primary, fontWeight: 700 }}>
                {getWorkspaceLabel(currentWorkspace)}
              </Typography>
            </Box>
          </Box>
        )}

        {collapsed && session && (
          <Tooltip title={getWorkspaceLabel(currentWorkspace)} placement="right">
            <Box
              data-testid="sidebar-workspace-badge"
              sx={{
                mx: '10px',
                mb: '10px',
                py: '8px',
                borderRadius: '12px',
                backgroundColor: OW09_VAR.studioGuideBg,
                border: `1px solid ${OW09_VAR.studioGuideBorder}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {renderWorkspaceMark(currentWorkspace, 20)}
            </Box>
          </Tooltip>
        )}

        <Box component="nav" aria-label={getWorkspaceLabel(currentWorkspace)} sx={{ flex: 1 }}>
          <List
            disablePadding
            sx={{
              px: collapsed ? '10px' : '14px',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
            }}
          >
            {navItems.map((item) => {
              const active = isNavItemActive(item);
              const button = (
                <ListItemButton
                  component={RouterLink}
                  to={item.to}
                  selected={active}
                  onClick={() => setMobileDrawerOpen(false)}
                  sx={{
                    position: 'relative',
                    overflow: 'hidden',
                    minHeight: 44,
                    borderRadius: '12px',
                    px: collapsed ? '10px' : '16px',
                    justifyContent: collapsed ? 'center' : 'flex-start',
                    border: active ? `1px solid ${OW09_VAR.studioActiveBorder}` : '1px solid transparent',
                    color: active ? OW09_VAR.primary : OW09_VAR.mainText,
                    backgroundColor: active ? OW09_VAR.studioGuideBg : 'transparent',
                    transition: 'background-color 140ms ease, color 140ms ease, border-color 140ms ease',
                    '&::before': active
                      ? {
                          content: '""',
                          position: 'absolute',
                          left: 0,
                          top: 8,
                          bottom: 8,
                          width: 3,
                          borderRadius: '0 3px 3px 0',
                          backgroundColor: OW09_VAR.primary,
                        }
                      : undefined,
                    '&:hover': {
                      backgroundColor: active
                        ? OW09_VAR.studioTileHover
                        : OW09_VAR.studioTintedSurface,
                    },
                    '&.Mui-selected': {
                      backgroundColor: OW09_VAR.studioGuideBg,
                      color: OW09_VAR.primary,
                      '&:hover': {
                        backgroundColor: OW09_VAR.studioTileHover,
                      },
                    },
                  }}
                >
                  <ListItemIcon
                    sx={{
                      minWidth: collapsed ? 0 : 34,
                      color: active ? OW09_VAR.primary : OW09_VAR.secondaryText,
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
                          sx: {
                            fontSize: '0.9rem',
                            fontWeight: active ? 600 : 500,
                            lineHeight: 1.25,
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

      {/* Card 3: Bottom Utilities (Profile, Language, Sign out) */}
      <Box
        sx={{
          ...cardSurfaceSx,
          p: collapsed ? '10px' : '10px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: collapsed ? 'center' : 'stretch',
          gap: '4px',
          flexShrink: 0,
        }}
      >
        {session && (
          collapsed ? (
            <Tooltip title={`${session.fullName} · ${formatStatusLabel(session.activeRole, locale)}`} placement="right">
              <IconButton
                onClick={(e) => setAccountAnchor(e.currentTarget)}
                aria-label={t('accountMenu')}
                sx={{ width: 40, height: 40, p: 0 }}
              >
                <Avatar
                  sx={{
                    width: 36,
                    height: 36,
                    backgroundColor: OW09_VAR.primary,
                    fontSize: '0.8rem',
                    fontWeight: 600,
                  }}
                >
                  {initials}
                </Avatar>
              </IconButton>
            </Tooltip>
          ) : (
            <Box
              component="button"
              type="button"
              aria-label={t('accountMenu')}
              aria-haspopup="menu"
              aria-expanded={Boolean(accountAnchor)}
              onClick={(e: React.MouseEvent<HTMLElement>) => setAccountAnchor(e.currentTarget)}
              sx={{ ...utilityRowButtonSx, py: '10px' }}
            >
              <Avatar
                sx={{
                  width: 30,
                  height: 30,
                  backgroundColor: OW09_VAR.primary,
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  flexShrink: 0,
                }}
              >
                {initials}
              </Avatar>
              <Box sx={{ minWidth: 0, flex: 1 }}>
                <Typography
                  variant="body2"
                  noWrap
                  sx={{ fontWeight: 600, color: OW09_VAR.mainText, lineHeight: 1.2 }}
                >
                  {session.fullName}
                </Typography>
                <Typography
                  variant="caption"
                  noWrap
                  sx={{ color: OW09_VAR.secondaryText, display: 'block', lineHeight: 1.2, mt: 0.15 }}
                >
                  {formatStatusLabel(session.activeRole, locale)}
                </Typography>
              </Box>
            </Box>
          )
        )}

        <LanguageSelector variant={collapsed ? 'icon' : 'sidebar-row'} />

        {session && (
          collapsed ? (
            <Tooltip title={t('signOut')} placement="right">
              <IconButton
                onClick={() => void handleSignOut()}
                aria-label={t('signOut')}
                sx={{
                  width: 40,
                  height: 40,
                  borderRadius: '10px',
                  border: `1px solid ${OW09_VAR.studioHairline}`,
                  color: OW09_VAR.secondaryText,
                  '&:hover': {
                    color: OW09_COLORS.danger,
                    backgroundColor: '#FEF2F2',
                  },
                }}
              >
                <LogoutRoundedIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          ) : (
            <Box
              component="button"
              type="button"
              data-testid="sidebar-sign-out-btn"
              onClick={() => void handleSignOut()}
              sx={{
                ...utilityRowButtonSx,
                color: OW09_VAR.mainText,
                '&:hover': {
                  backgroundColor: '#FEF2F2',
                  color: OW09_COLORS.danger,
                },
              }}
            >
              <LogoutRoundedIcon sx={{ fontSize: 19, color: 'inherit', flexShrink: 0 }} />
              <span>{t('signOut')}</span>
            </Box>
          )
        )}
      </Box>
    </Box>
  );

  return (
    <Box
      data-workspace-theme={currentWorkspace}
      sx={{ display: 'flex', minHeight: '100vh', backgroundColor: OW09_VAR.studioCanvas }}
    >
      <Box
        component="a"
        href="#main-content"
        sx={{
          position: 'fixed',
          top: -9999,
          left: 16,
          zIndex: 1500,
          px: 2,
          py: 1.25,
          minHeight: 44,
          display: 'inline-flex',
          alignItems: 'center',
          borderRadius: '10px',
          backgroundColor: OW09_VAR.primary,
          color: '#FFFFFF',
          fontWeight: 600,
          fontSize: '0.875rem',
          textDecoration: 'none',
          boxShadow: '0 4px 12px rgba(0, 0, 0, 0.18)',
          '&:focus-visible': {
            top: 16,
            outline: `2px solid ${OW09_VAR.surface}`,
            outlineOffset: 2,
          },
        }}
      >
        {t('skipToMainContent')}
      </Box>
      {isDesktop ? (
        <Drawer
          variant="permanent"
          data-testid="desktop-admin-sidebar"
          sx={{
            width: drawerWidth + 20,
            flexShrink: 0,
            transition: 'width 180ms ease',
            '& .MuiDrawer-paper': {
              width: drawerWidth,
              m: '20px 0 20px 20px',
              height: 'calc(100vh - 40px)',
              boxSizing: 'border-box',
              backgroundColor: 'transparent',
              border: 'none',
              boxShadow: 'none',
              transition: 'width 180ms ease',
              overflow: 'visible',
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
              width: OW09_LAYOUT.sidebarDesktopWidth + 24,
              maxWidth: '88vw',
              boxSizing: 'border-box',
              backgroundColor: OW09_VAR.studioCanvas,
              p: '12px',
              border: 'none',
            },
          }}
        >
          {sidebarContent(false)}
        </Drawer>
      )}

      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        {/* Slim Mobile Top Header (desktop uses the floating sidebar utility card instead) */}
        {!isDesktop && (
          <AppBar
            position="sticky"
            elevation={0}
            sx={{
              backgroundColor: OW09_VAR.mobileAppBarBg,
              backdropFilter: 'blur(10px)',
              color: OW09_VAR.mainText,
              borderBottom: `1px solid ${OW09_VAR.studioHairline}`,
            }}
          >
            <Toolbar
              sx={{
                minHeight: `${OW09_LAYOUT.headerMobileHeight}px`,
                px: '16px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: OW09_SPACE.inlineGap,
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, minWidth: 0 }}>
                <IconButton
                  edge="start"
                  aria-label={t('openNavigation')}
                  onClick={() => setMobileDrawerOpen(true)}
                  sx={{ color: OW09_VAR.mainText }}
                >
                  <MenuRoundedIcon />
                </IconButton>
                <BrandIdentity variant="compact" data-testid="mobile-header-brand-identity" />
              </Box>

              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexShrink: 0 }}>
                <Box
                  sx={{
                    backgroundColor: OW09_VAR.surface,
                    borderRadius: '10px',
                    border: `1px solid ${OW09_VAR.studioHairline}`,
                    flexShrink: 0,
                  }}
                >
                  <LanguageSelector compact />
                </Box>
                {session && (
                  <IconButton
                    onClick={(e) => setAccountAnchor(e.currentTarget)}
                    aria-label={t('accountMenu')}
                    aria-haspopup="menu"
                    aria-expanded={Boolean(accountAnchor)}
                    data-testid="mobile-account-menu-btn"
                    sx={{ width: 40, height: 40, p: 0, flexShrink: 0 }}
                  >
                    <Avatar
                      sx={{
                        width: 34,
                        height: 34,
                        backgroundColor: OW09_VAR.primary,
                        fontSize: '0.78rem',
                        fontWeight: 700,
                      }}
                    >
                      {initials}
                    </Avatar>
                  </IconButton>
                )}
              </Box>
            </Toolbar>
          </AppBar>
        )}

        <Box
          component="main"
          id="main-content"
          tabIndex={-1}
          sx={{
            flex: 1,
            width: '100%',
            maxWidth: `${OW09_LAYOUT.contentMaxWidth}px`,
            mx: 'auto',
            px: OW09_SPACE.pageX,
            py: OW09_SPACE.pageY,
            pb: { xs: 'calc(32px + env(safe-area-inset-bottom))', lg: '40px' },
            '&:focus': { outline: 'none' },
          }}
        >
          {env.dataMode !== 'fixtures' && <OfficeClockNotices />}
          <Outlet />
        </Box>
      </Box>

      {/* Account details popover (shared across expanded & collapsed sidebar) */}
      {session && (
        <Menu
          anchorEl={accountAnchor}
          open={Boolean(accountAnchor)}
          onClose={() => setAccountAnchor(null)}
          anchorOrigin={
            isDesktop
              ? { vertical: 'top', horizontal: 'right' }
              : { vertical: 'bottom', horizontal: 'right' }
          }
          transformOrigin={
            isDesktop
              ? { vertical: 'bottom', horizontal: 'left' }
              : { vertical: 'top', horizontal: 'right' }
          }
          slotProps={{
            list: { sx: { py: 0 } },
            paper: {
              sx: {
                ml: isDesktop ? '16px' : 0,
                mt: isDesktop ? 0 : '8px',
                minWidth: 264,
                maxWidth: 'calc(100vw - 24px)',
                borderRadius: '14px',
                border: `1px solid ${OW09_VAR.studioHairline}`,
                boxShadow: OW09_VAR.menuShadow,
                overflow: 'hidden',
              },
            } as React.ComponentProps<typeof Menu>['slotProps'] extends { paper?: infer P }
              ? P
              : never,
          }}
        >
          <Box sx={{ px: '20px', py: '16px' }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 700, color: OW09_VAR.mainText }}>
              {session.fullName}
            </Typography>
            <Typography variant="body2" sx={{ color: OW09_VAR.secondaryText, mt: '4px' }}>
              {session.email}
            </Typography>
            <Typography variant="caption" sx={{ color: OW09_VAR.primary, mt: '8px', display: 'block', fontWeight: 600 }}>
              {formatStatusLabel(session.activeRole, locale)} · {formatStatusLabel(session.office, locale)}
            </Typography>
          </Box>
          <Divider sx={{ borderColor: OW09_VAR.studioHairline }} />
          <MenuItem
            onClick={() => void handleSignOut()}
            sx={{ px: '20px', py: '12px', gap: '12px', my: '4px', mx: '6px', borderRadius: '10px' }}
          >
            <LogoutRoundedIcon fontSize="small" />
            {t('signOut')}
          </MenuItem>
        </Menu>
      )}
    </Box>
  );
};
