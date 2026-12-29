import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { OW09_COLORS } from '../design-system/tokens/ow09Tokens';
import {
  getContrastRatio,
  getWorkspaceCssVariableMap,
  OW09_VAR,
  resolveEffectiveWorkspaceTheme,
  resolveWorkspacePalette,
  WORKSPACE_PALETTES,
  type WorkspaceThemeId,
} from '../design-system/tokens/workspaceThemes';
import { createOwbdTheme } from '../design-system/theme/createOwbdTheme';

const ROOT = process.cwd();

test('Country workspace palettes are unmistakably distinct between Bangladesh and Serbia', () => {
  const bd = WORKSPACE_PALETTES.bangladesh;
  const rs = WORKSPACE_PALETTES.serbia;
  const adm = WORKSPACE_PALETTES.administration;

  // Bangladesh keeps Eucalyptus Forest Teal; Serbia uses Danube Sapphire Blue; Admin uses Sovereign Slate
  assert.equal(bd.primary, '#2D6A6A');
  assert.equal(rs.primary, '#284B8C');
  assert.equal(adm.primary, '#394960');

  assert.notEqual(bd.primary, rs.primary);
  assert.notEqual(bd.primaryHover, rs.primaryHover);
  assert.notEqual(bd.studioCanvas, rs.studioCanvas);
  assert.notEqual(bd.studioGuideBg, rs.studioGuideBg);
  assert.notEqual(bd.primarySelected, rs.primarySelected);
  assert.notEqual(rs.primary, rs.danger);
  assert.notEqual(rs.primary, rs.warning);
});

test('All workspace palettes satisfy WCAG AA (>= 4.5:1) contrast for text and primary actions', () => {
  const ids: WorkspaceThemeId[] = ['bangladesh', 'serbia', 'administration'];

  for (const id of ids) {
    const p = resolveWorkspacePalette(id);
    assert.ok(
      getContrastRatio(p.mainText, p.surface) >= 4.5,
      `${id}: mainText on surface must be >= 4.5`,
    );
    assert.ok(
      getContrastRatio(p.mainText, p.studioCanvas) >= 4.5,
      `${id}: mainText on studioCanvas must be >= 4.5`,
    );
    assert.ok(
      getContrastRatio(p.secondaryText, p.surface) >= 4.5,
      `${id}: secondaryText on surface must be >= 4.5`,
    );
    assert.ok(
      getContrastRatio(p.primary, p.surface) >= 4.5,
      `${id}: primary on surface must be >= 4.5`,
    );
    assert.ok(
      getContrastRatio(p.primaryHover, p.surface) >= 4.5,
      `${id}: primaryHover on surface must be >= 4.5`,
    );
    assert.ok(
      getContrastRatio('#FFFFFF', p.primary) >= 4.5,
      `${id}: white text on primary button must be >= 4.5`,
    );
    assert.ok(
      getContrastRatio('#FFFFFF', p.primaryHover) >= 4.5,
      `${id}: white text on primary hover button must be >= 4.5`,
    );
  }
});

test('resolveEffectiveWorkspaceTheme derives country theme from route, workspace, or role', () => {
  assert.equal(resolveEffectiveWorkspaceTheme({ pathname: '/bangladesh' }), 'bangladesh');
  assert.equal(resolveEffectiveWorkspaceTheme({ pathname: '/bangladesh/companies' }), 'bangladesh');
  assert.equal(resolveEffectiveWorkspaceTheme({ pathname: '/serbia' }), 'serbia');
  assert.equal(resolveEffectiveWorkspaceTheme({ pathname: '/serbia/cases/case-1' }), 'serbia');
  assert.equal(resolveEffectiveWorkspaceTheme({ pathname: '/administration/staff' }), 'administration');
  assert.equal(
    resolveEffectiveWorkspaceTheme({ pathname: '/login', activeWorkspace: 'serbia' }),
    'bangladesh',
  );
  assert.equal(
    resolveEffectiveWorkspaceTheme({ pathname: '/unauthorized', activeWorkspace: 'serbia' }),
    'bangladesh',
  );
  assert.equal(
    resolveEffectiveWorkspaceTheme({ pathname: '/', activeWorkspace: 'serbia' }),
    'serbia',
  );
  assert.equal(
    resolveEffectiveWorkspaceTheme({ pathname: '/profile', activeRole: 'RS_LEAD' }),
    'serbia',
  );
  assert.equal(
    resolveEffectiveWorkspaceTheme({ pathname: '/profile', activeRole: 'BD_INTAKE' }),
    'bangladesh',
  );
});

test('createOwbdTheme generates workspace-scoped MUI palettes while preserving 1-arg default', () => {
  const defaultTheme = createOwbdTheme('en');
  const bdTheme = createOwbdTheme('bn-BD', 'bangladesh');
  const rsTheme = createOwbdTheme('sr-Cyrl-RS', 'serbia');
  const admTheme = createOwbdTheme('en', 'administration');

  assert.equal(defaultTheme.palette.primary.main, '#2D6A6A');
  assert.equal(bdTheme.palette.primary.main, '#2D6A6A');
  assert.equal(rsTheme.palette.primary.main, '#284B8C');
  assert.equal(rsTheme.palette.background.default, WORKSPACE_PALETTES.serbia.studioCanvas);
  assert.equal(admTheme.palette.primary.main, '#394960');
});

test('Workspace CSS variable map populates all OW09_VAR properties cleanly', () => {
  const bdVars = getWorkspaceCssVariableMap(WORKSPACE_PALETTES.bangladesh);
  const rsVars = getWorkspaceCssVariableMap(WORKSPACE_PALETTES.serbia);

  assert.equal(bdVars['--ow-primary'], '#2D6A6A');
  assert.equal(rsVars['--ow-primary'], '#284B8C');
  assert.notEqual(bdVars['--ow-studio-canvas'], rsVars['--ow-studio-canvas']);
  assert.notEqual(bdVars['--ow-mobile-appbar-bg'], rsVars['--ow-mobile-appbar-bg']);
  assert.ok(OW09_VAR.primary.startsWith('var(--ow-primary'));
  assert.ok(OW09_VAR.studioCanvas.startsWith('var(--ow-studio-canvas'));
});

test('WorkspaceThemeBridge and AdminShell preserve dual emblems and immutable OW09_COLORS tokens', () => {
  assert.equal(OW09_COLORS.primary, '#2D6A6A');
  assert.equal(OW09_COLORS.danger, '#A83B3B');

  const routerSrc = fs.readFileSync(path.join(ROOT, 'src/app/router/AppRouter.tsx'), 'utf8');
  const shellSrc = fs.readFileSync(path.join(ROOT, 'src/app/layouts/AdminShell.tsx'), 'utf8');

  assert.ok(routerSrc.includes('WorkspaceThemeBridge'), 'AppRouter must wrap routes in WorkspaceThemeBridge');
  assert.ok(shellSrc.includes('data-workspace-theme'), 'AdminShell must expose data-workspace-theme attribute');
  assert.ok(shellSrc.includes('sidebar-workspace-badge'), 'AdminShell must render country workspace badge');
  assert.ok(shellSrc.includes('bangladesh-emblem.svg') && shellSrc.includes('serbia-coat-of-arms.svg'));
});

test('ConnectedAssistedIntakePage uses OW09_VAR workspace tokens and Studio UI parity layout', () => {
  const connectedSrc = fs.readFileSync(
    path.join(ROOT, 'src/features/bangladesh/ConnectedAssistedIntakePage.tsx'),
    'utf8',
  );

  assert.ok(connectedSrc.includes('OW09_VAR.pageBackground'));
  assert.ok(connectedSrc.includes('OW09_VAR.surface'));
  assert.ok(connectedSrc.includes('OW09_VAR.studioHairline'));
  assert.ok(connectedSrc.includes('OW09_VAR.cardShadow'));
  assert.ok(!connectedSrc.includes('#F4F7F7'), 'Must use OW09_VAR workspace tokens instead of hardcoded #F4F7F7');
  assert.ok(!connectedSrc.includes('#EDF6F5'), 'Must use OW09_VAR workspace tokens instead of hardcoded #EDF6F5');

  // Step 2 matches Studio 3-card collapsible layout + responsive 3-column grid
  assert.ok(connectedSrc.includes("toggleSection('identity')"));
  assert.ok(connectedSrc.includes("toggleSection('passport')"));
  assert.ok(connectedSrc.includes("toggleSection('contact')"));
  assert.ok(connectedSrc.includes("md: 'repeat(3, minmax(0, 1fr))'"));
  assert.ok(connectedSrc.includes("gridColumn: { xs: 'auto', sm: '1 / -1' }"));

  // Step 4 uses horizontal grid and OwStatusChip status indicators
  assert.ok(connectedSrc.includes("<IntakeAttachmentControl"));
  assert.ok(!connectedSrc.includes("Record a physical reference"));
  assert.ok(connectedSrc.includes('<OwStatusChip'));
  assert.ok(connectedSrc.includes('<InputLabel') && connectedSrc.includes('hiddenLabel'));
});

