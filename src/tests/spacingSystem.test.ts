import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { OW09_LAYOUT, OW09_SPACE } from '../design-system/tokens/ow09Tokens.ts';

function readSource(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

test('OW09_SPACE exposes generous unified breathing-room pixel tokens', () => {
  assert.equal(OW09_LAYOUT.gutterDesktop, 32);
  assert.equal(OW09_SPACE.sectionGap, '28px');
  assert.equal(OW09_SPACE.gridGap, '20px');
  assert.equal(OW09_SPACE.cellX, '16px');
  assert.equal(OW09_SPACE.cellEdgeX, '24px');
  assert.equal(OW09_SPACE.cellY, '16px');
  assert.equal(OW09_SPACE.headCellY, '14px');
  assert.equal(OW09_SPACE.controlGap, '16px');
  assert.equal(OW09_SPACE.sidebarCardGap, '14px');
});

test('OwDataTable uses unified OW09_SPACE cell padding and supports header tabs and collapsible filters', () => {
  const src = readSource('src/shared/tables/OwDataTable.tsx');
  assert.ok(src.includes('OW09_SPACE.cellX'), 'OwDataTable must use OW09_SPACE.cellX');
  assert.ok(src.includes('OW09_SPACE.cellEdgeX'), 'OwDataTable must use OW09_SPACE.cellEdgeX');
  assert.ok(!src.includes("padding: '12px 6px'"), 'Cramped 12px 6px cell override must stay removed');
  assert.ok(src.includes('tabs?: OwTableTabDefinition[]'), 'OwDataTable must support inline tabs');
  assert.ok(src.includes('collapsibleFilters = true'), 'OwDataTable must default to collapsible filters');

  const filterBarSrc = readSource('src/shared/tables/OwTableFilterBar.tsx');
  assert.ok(filterBarSrc.includes('role="tablist"'), 'OwTableFilterBar must expose semantic tablist');
  assert.ok(filterBarSrc.includes('table-filter-toggle-btn'), 'OwTableFilterBar must expose Filter toggle');
  assert.ok(filterBarSrc.includes('table-filter-panel'), 'OwTableFilterBar must expose collapsible filter panel');
});

test('Dashboard queues adopt unified table-card header, tabs, and horizontal metric cards', () => {
  const bdSrc = readSource('src/features/bangladesh/BangladeshDashboardPage.tsx');
  assert.ok(bdSrc.includes('tabs={statusTabs}'), 'Bangladesh queue must wire inline status tabs');
  assert.ok(bdSrc.includes('bd-toggle-summary-btn'), 'Bangladesh queue must offer Hide/Show summary toggle');
  assert.ok(bdSrc.includes('VisibilityOutlinedIcon'), 'Bangladesh queue must include eye-icon view button');
  assert.ok(!bdSrc.includes('maxWidth: 128'), 'Cramped 128px applicant cell truncation must stay removed');

  const rsSrc = readSource('src/features/serbia/SerbiaDashboardPage.tsx');
  assert.ok(rsSrc.includes('tabs={statusTabs}'), 'Serbia queue must wire inline status tabs');
  assert.ok(rsSrc.includes('rs-toggle-summary-btn'), 'Serbia queue must offer Hide/Show summary toggle');

  const metricSrc = readSource('src/design-system/components/OwMetricCard.tsx');
  assert.ok(metricSrc.includes("flexDirection: 'row'"), 'OwMetricCard must use compact horizontal layout');
});

test('Core shell, overlays, cards, and intake components consume OW09_SPACE', () => {
  for (const file of [
    'src/app/layouts/AdminShell.tsx',
    'src/shared/tables/OwTableFilterBar.tsx',
    'src/design-system/components/OwSurfaceCard.tsx',
    'src/design-system/components/OwMetricCard.tsx',
    'src/design-system/components/OwPageHeader.tsx',
    'src/shared/overlays/OwDialog.tsx',
    'src/shared/overlays/OwDrawer.tsx',
    'src/features/bangladesh/AssistedIntakePage.tsx',
    'src/features/bangladesh/CompanyBatchPanel.tsx',
    'src/features/bangladesh/ApplyAsSelector.tsx',
  ]) {
    const src = readSource(file);
    assert.ok(src.includes('OW09_SPACE'), `${file} must import and consume OW09_SPACE`);
  }
});
