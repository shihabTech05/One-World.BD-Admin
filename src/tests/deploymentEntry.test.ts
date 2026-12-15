import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { prepareEntryHtml } from '../../scripts/entry-html.ts';

const source = readFileSync('index.html', 'utf8');

test('Legacy Pages source is inert and displays an explicit unavailable state', () => {
  assert.match(source, /Application unavailable/);
  assert.doesNotMatch(source, /<script[^>]+src=/);
  assert.doesNotMatch(source, /%BASE_URL%/);
  assert.match(source, /rel="icon" type="image\/svg\+xml" href="data:image\/svg\+xml,/);
});

test('Vite entry activates the existing React root without legacy notice', () => {
  const compiledInput = prepareEntryHtml(source);
  assert.equal((compiledInput.match(/<script type="module" src="\/src\/main\.tsx"><\/script>/g) || []).length, 1);
  assert.match(compiledInput, /<div id="root">/);
  assert.doesNotMatch(compiledInput, /Application unavailable|OWBD_UNBUILT_NOTICE|OWBD_VITE_ENTRY/);
});

test('Missing or duplicate entry markers fail closed', () => {
  const marker = '<!-- OWBD_VITE_ENTRY -->';
  assert.throws(() => prepareEntryHtml(source.replace(marker, '')));
  assert.throws(() => prepareEntryHtml(source + marker));
});
