import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { OW09_LAYOUT, OW09_SPACE } from '../design-system/tokens/ow09Tokens.ts';

function readSource(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

test('OW09_SPACE exposes unified breathing-room pixel tokens', () => {
  assert.equal(OW09_LAYOUT.gutterDesktop, 32);
  assert.equal(OW09_SPACE.sectionGap, '24px');
  assert.equal(OW09_SPACE.gridGap, '20px');
  assert.equal(OW09_SPACE.cellX, '10px');
  assert.equal(OW09_SPACE.cellEdgeX, '18px');
  assert.equal(OW09_SPACE.cellY, '14px');
  assert.equal(OW09_SPACE.sidebarCardGap, '12px');
});

test('OwDataTable uses OW09_SPACE instead of cramped 12px 6px cell padding', () => {
  const src = readSource('src/shared/tables/OwDataTable.tsx');
  assert.ok(src.includes('OW09_SPACE.cellX'), 'OwDataTable must use OW09_SPACE.cellX');
  assert.ok(src.includes('OW09_SPACE.cellEdgeX'), 'OwDataTable must use OW09_SPACE.cellEdgeX');
  assert.ok(!src.includes("padding: '12px 6px'"), 'Cramped 12px 6px cell override must stay removed');
});

test('AdminShell, OwTableFilterBar, OwSurfaceCard, and AssistedIntakePage consume OW09_SPACE', () => {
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
