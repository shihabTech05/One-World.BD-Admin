import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { IntakeActionFooter } from '../features/bangladesh/IntakeActionFooter';

test('intake footer places Back before draft and continue actions', () => {
  const html = renderToStaticMarkup(React.createElement(IntakeActionFooter, {
    stepLabel: 'Step 2 of 6',
    backLabel: 'Back',
    saveLabel: 'Save draft',
    backDisabled: false,
    busy: false,
    onBack: () => {},
    onSave: () => {},
    children: React.createElement('button', null, 'Save and continue'),
  }));
  assert.ok(html.indexOf('Back') < html.indexOf('Save draft'));
  assert.ok(html.indexOf('Save draft') < html.indexOf('Save and continue'));
  assert.match(html, /<footer/);
});

test('footer retains final action and omits unavailable draft action', () => {
  const html = renderToStaticMarkup(React.createElement(IntakeActionFooter, {
    stepLabel: 'Review',
    backLabel: 'Back',
    saveLabel: 'Save draft',
    backDisabled: true,
    busy: false,
    onBack: () => {},
    children: React.createElement('button', null, 'Submit application'),
  }));
  assert.doesNotMatch(html, /Save draft/);
  assert.match(html, /Submit application/);
  assert.match(html, /disabled=""/);
});

test('both assisted intake implementations use the shared footer and leave guard', () => {
  for (const name of ['AssistedIntakePage', 'ConnectedAssistedIntakePage']) {
    const source = readFileSync(`src/features/bangladesh/${name}.tsx`, 'utf8');
    assert.match(source, /<IntakeActionFooter/);
    assert.match(source, /useIntakeLeaveGuard\(/);
    assert.match(source, /onClick=\{returnToQueue\}/);
    assert.doesNotMatch(source, /intake-close-studio|bdAssistedCancelDraft|tr\('Reload saved draft'/);
  }
});
