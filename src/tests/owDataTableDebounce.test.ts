import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  DEFAULT_SEARCH_DEBOUNCE_MS,
  createSearchDebounceController,
} from '../shared/tables/searchDebounce';

const ROOT = path.resolve(import.meta.dirname, '../..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function createFakeClock() {
  let now = 0;
  let nextId = 1;
  const tasks = new Map<number, { runAt: number; callback: () => void }>();

  const timers = {
    setTimeout(callback: () => void, ms: number) {
      const id = nextId++;
      tasks.set(id, { runAt: now + ms, callback });
      return id;
    },
    clearTimeout(handle: unknown) {
      tasks.delete(handle as number);
    },
  };

  const advance = (ms: number) => {
    const target = now + ms;
    while (true) {
      let earliestId: number | null = null;
      let earliestAt = Infinity;
      for (const [id, task] of tasks.entries()) {
        if (task.runAt <= target && task.runAt < earliestAt) {
          earliestAt = task.runAt;
          earliestId = id;
        }
      }
      if (earliestId === null) break;
      const task = tasks.get(earliestId)!;
      tasks.delete(earliestId);
      now = task.runAt;
      task.callback();
    }
    now = target;
  };

  return {
    timers,
    advance,
    pendingCount: () => tasks.size,
  };
}

test('OwDataTable debounce: defaults to 300ms and coalesces rapid keystrokes', () => {
  assert.equal(DEFAULT_SEARCH_DEBOUNCE_MS, 300);
  const clock = createFakeClock();
  const emitted: string[] = [];
  const locals: string[] = [];

  const controller = createSearchDebounceController({
    initialValue: '',
    onChange: (value) => emitted.push(value),
    onLocalValueChange: (value) => locals.push(value),
    timers: clock.timers,
  });

  controller.handleInput('d');
  clock.advance(100);
  controller.handleInput('dh');
  clock.advance(150);
  controller.handleInput('dhaka');

  assert.equal(controller.getLocalValue(), 'dhaka');
  assert.deepEqual(locals, ['d', 'dh', 'dhaka']);
  assert.deepEqual(emitted, []);
  assert.equal(controller.hasPending(), true);
  assert.equal(clock.pendingCount(), 1);

  clock.advance(299);
  assert.deepEqual(emitted, []);

  clock.advance(1);
  assert.deepEqual(emitted, ['dhaka']);
  assert.equal(controller.hasPending(), false);
  assert.equal(clock.pendingCount(), 0);
});

test('OwDataTable debounce: supports custom delay, dynamic delay changes, and 0ms immediate mode', () => {
  const clock = createFakeClock();
  const emitted: string[] = [];

  const controller = createSearchDebounceController({
    initialValue: '',
    delayMs: 120,
    onChange: (value) => emitted.push(value),
    timers: clock.timers,
  });

  controller.handleInput('bel');
  clock.advance(119);
  assert.deepEqual(emitted, []);
  clock.advance(1);
  assert.deepEqual(emitted, ['bel']);

  controller.setDelay(50);
  controller.handleInput('belgrade');
  clock.advance(49);
  assert.deepEqual(emitted, ['bel']);
  clock.advance(1);
  assert.deepEqual(emitted, ['bel', 'belgrade']);

  controller.setDelay(0);
  controller.handleInput('novi sad');
  assert.deepEqual(emitted, ['bel', 'belgrade', 'novi sad']);
  assert.equal(clock.pendingCount(), 0);
});

test('OwDataTable debounce: syncs external searchValue changes and cancels stale timers without clobbering unchanged props', () => {
  const clock = createFakeClock();
  const emitted: string[] = [];

  const controller = createSearchDebounceController({
    initialValue: 'initial',
    onChange: (value) => emitted.push(value),
    timers: clock.timers,
  });

  controller.handleInput('initial-updated');
  assert.equal(controller.getLocalValue(), 'initial-updated');
  assert.equal(controller.hasPending(), true);

  // Re-syncing the unchanged prop value must not cancel active typing.
  controller.syncExternalValue('initial');
  assert.equal(controller.getLocalValue(), 'initial-updated');
  assert.equal(controller.hasPending(), true);

  // An external filter reset updates searchValue and cancels the stale timer.
  controller.syncExternalValue('');
  assert.equal(controller.getLocalValue(), '');
  assert.equal(controller.hasPending(), false);
  assert.equal(clock.pendingCount(), 0);

  clock.advance(500);
  assert.deepEqual(emitted, []);
});

test('OwDataTable debounce: clearNow cancels pending input and emits empty string immediately', () => {
  const clock = createFakeClock();
  const emitted: string[] = [];

  const controller = createSearchDebounceController({
    initialValue: 'case-1',
    onChange: (value) => emitted.push(value),
    timers: clock.timers,
  });

  controller.handleInput('case-123');
  assert.equal(controller.hasPending(), true);

  controller.clearNow();
  assert.equal(controller.getLocalValue(), '');
  assert.equal(controller.hasPending(), false);
  assert.equal(clock.pendingCount(), 0);
  assert.deepEqual(emitted, ['']);

  clock.advance(500);
  assert.deepEqual(emitted, ['']);
});

test('OwDataTable debounce: dispose cancels pending callback on unmount', () => {
  const clock = createFakeClock();
  const emitted: string[] = [];

  const controller = createSearchDebounceController({
    initialValue: '',
    onChange: (value) => emitted.push(value),
    timers: clock.timers,
  });

  controller.handleInput('orphan-search');
  assert.equal(controller.hasPending(), true);

  controller.dispose();
  assert.equal(controller.hasPending(), false);
  assert.equal(clock.pendingCount(), 0);

  clock.advance(1000);
  assert.deepEqual(emitted, []);
});

test('OwDataTable debounce: callback replacement invokes latest callback and tolerates undefined', () => {
  const clock = createFakeClock();
  const firstCalls: string[] = [];
  const secondCalls: string[] = [];

  const controller = createSearchDebounceController({
    initialValue: '',
    onChange: (value) => firstCalls.push(value),
    timers: clock.timers,
  });

  controller.handleInput('employer-a');
  controller.setCallback((value) => secondCalls.push(value));
  clock.advance(300);

  assert.deepEqual(firstCalls, []);
  assert.deepEqual(secondCalls, ['employer-a']);

  controller.handleInput('employer-b');
  controller.setCallback(undefined);
  clock.advance(300);

  assert.deepEqual(firstCalls, []);
  assert.deepEqual(secondCalls, ['employer-a']);
});

test('OwDataTable and queue registers preserve debounce wiring, page resets, and pagination', () => {
  const dataTableSrc = readRepoFile('src/shared/tables/OwDataTable.tsx');
  assert.match(dataTableSrc, /searchDebounceMs\s*=\s*DEFAULT_SEARCH_DEBOUNCE_MS/);
  assert.match(dataTableSrc, /createSearchDebounceController/);
  assert.match(dataTableSrc, /syncExternalValue\(searchValue\)/);
  assert.match(dataTableSrc, /setCallback\(onSearchChange\)/);
  assert.match(dataTableSrc, /setDelay\(searchDebounceMs\)/);
  assert.match(dataTableSrc, /dispose\(\)/);
  assert.match(dataTableSrc, /clearNow\(\)/);
  assert.match(dataTableSrc, /\[10,\s*20,\s*50\]/);

  const pageResetRegisters = [
    'src/features/bangladesh/BangladeshDashboardPage.tsx',
    'src/features/bangladesh/BangladeshCompaniesPage.tsx',
    'src/features/bangladesh/TranslationQueuePage.tsx',
    'src/features/bangladesh/GovernmentReferralQueuePage.tsx',
    'src/features/serbia/SerbiaDashboardPage.tsx',
    'src/features/serbia/SerbiaEmployersPage.tsx',
    'src/features/serbia/LegalQueuePage.tsx',
    'src/features/administration/ActivityAuditPage.tsx',
  ];

  for (const relPath of pageResetRegisters) {
    const src = readRepoFile(relPath);
    assert.match(
      src,
      /onSearchChange=\{\([\s\S]*?\)\s*=>\s*\{[\s\S]*?setPage\(0\)/,
      `${relPath} must reset pagination to page 0 when search changes`,
    );
  }

  const employersSrc = readRepoFile('src/features/serbia/SerbiaEmployersPage.tsx');
  assert.match(
    employersSrc,
    /rows=\{filtered\.slice\(page \* 10, page \* 10 \+ 10\)\}/,
    'SerbiaEmployersPage must slice filtered rows by page',
  );
});
