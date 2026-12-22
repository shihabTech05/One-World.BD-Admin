import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  normalizeLocale,
  OW09_COLORS,
  OW09_FONTS,
  SUPPORTED_LOCALES,
} from '../design-system/tokens/ow09Tokens';
import { EN_TRANSLATIONS } from '../localization/locales/en';
import { BN_BD_TRANSLATIONS } from '../localization/locales/bn-BD';
import { SR_CYRL_RS_TRANSLATIONS } from '../localization/locales/sr-Cyrl-RS';
import { resolveConfigErrorTranslationKey } from '../localization/errorMessages';
import type { ConfigurationErrorCode } from '../app/configuration/env';
import {
  formatBdtAmount,
  formatCount,
  formatDateTime12h,
  formatStatusLabel,
} from '../utilities/formatters';

function collectSourceFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'tests' || entry.name === 'assets') continue;
      collectSourceFiles(full, acc);
    } else if (/\.(ts|tsx|css|svg|html)$/.test(entry.name)) {
      acc.push(full);
    }
  }
  return acc;
}

test('Task 01: approved soothing eucalyptus-mist palette tokens applied and zero obsolete hex references remain', () => {
  assert.equal(OW09_COLORS.primary, '#2D6A6A');
  assert.equal(OW09_COLORS.primaryHover, '#225353');
  assert.equal(OW09_COLORS.primarySoft, '#E7F1F0');
  assert.equal(OW09_COLORS.surface, '#FFFFFF');
  assert.equal(OW09_COLORS.pageBackground, '#F4F7F6');
  assert.equal(OW09_COLORS.border, '#D4E0DE');

  // Preserve harmonized semantic colors
  assert.equal(OW09_COLORS.success, '#266D50');
  assert.equal(OW09_COLORS.warning, '#8A5B14');
  assert.equal(OW09_COLORS.danger, '#A83B3B');

  const filesToScan = [
    ...collectSourceFiles('src'),
    'public/favicon.svg',
    'index.html',
  ];
  const obsoleteTokens = ['#0B6258', '#084B44', '#E6F2F0'];

  for (const file of filesToScan) {
    const content = fs.readFileSync(file, 'utf8');
    for (const token of obsoleteTokens) {
      assert.equal(
        content.toUpperCase().includes(token),
        false,
        `Obsolete green brand token ${token} found in ${file}`,
      );
    }
  }
});

test('Task 02: local verified national SVG emblems exist without external hotlinks or temporary OW text logos', () => {
  const bdSvg = fs.readFileSync('src/assets/emblems/bangladesh-emblem.svg', 'utf8');
  const rsSvg = fs.readFileSync('src/assets/emblems/serbia-coat-of-arms.svg', 'utf8');

  assert.match(bdSvg, /<svg[\s>]/i);
  assert.match(rsSvg, /<svg[\s>]/i);
  assert.equal(/<script|<image|xlink:href/i.test(bdSvg), false);
  assert.equal(/<script|<image|xlink:href/i.test(rsSvg), false);

  const filesToScan = [...collectSourceFiles('src'), 'public/favicon.svg'];
  for (const file of filesToScan) {
    const content = fs.readFileSync(file, 'utf8');
    assert.equal(
      />OW</.test(content),
      false,
      `Temporary OW text logo found in ${file}`,
    );
  }
});

test('Task 03: three-language architecture maintains 100% key parity across EN, BN (bn-BD), and SR Cyrillic (sr-Cyrl-RS)', () => {
  assert.deepEqual(
    SUPPORTED_LOCALES.map((l) => l.code),
    ['en', 'bn-BD', 'sr-Cyrl-RS'],
  );
  assert.equal(normalizeLocale('en'), 'en');
  assert.equal(normalizeLocale('bn'), 'bn-BD');
  assert.equal(normalizeLocale('bn-BD'), 'bn-BD');
  assert.equal(normalizeLocale('sr'), 'sr-Cyrl-RS');
  assert.equal(normalizeLocale('sr-Cyrl-RS'), 'sr-Cyrl-RS');

  assert.match(OW09_FONTS.en, /Poppins/);
  assert.match(OW09_FONTS['bn-BD'], /Noto Sans Bengali/);
  assert.match(OW09_FONTS['sr-Cyrl-RS'], /Noto Sans/);

  const enKeys = Object.keys(EN_TRANSLATIONS).sort();
  const bnKeys = Object.keys(BN_BD_TRANSLATIONS).sort();
  const srKeys = Object.keys(SR_CYRL_RS_TRANSLATIONS).sort();

  assert.deepEqual(bnKeys, enKeys, 'Bangla dictionary keys must match English 1:1');
  assert.deepEqual(srKeys, enKeys, 'Serbian Cyrillic dictionary keys must match English 1:1');

  for (const key of enKeys) {
    const enVal = EN_TRANSLATIONS[key as keyof typeof EN_TRANSLATIONS];
    const bnVal = BN_BD_TRANSLATIONS[key as keyof typeof BN_BD_TRANSLATIONS];
    const srVal = SR_CYRL_RS_TRANSLATIONS[key as keyof typeof SR_CYRL_RS_TRANSLATIONS];
    assert.ok(enVal.trim().length > 0, `Empty EN value for ${key}`);
    assert.ok(bnVal.trim().length > 0, `Empty BN value for ${key}`);
    assert.ok(srVal.trim().length > 0, `Empty SR value for ${key}`);
  }

  // Verify authentic Serbian Cyrillic script is used (not Latin fallback)
  assert.match(SR_CYRL_RS_TRANSLATIONS.loginTitle, /[\u0400-\u04FF]/);
  assert.match(SR_CYRL_RS_TRANSLATIONS.workspaceSerbia, /[\u0400-\u04FF]/);
  assert.match(SR_CYRL_RS_TRANSLATIONS.authLogoutServerRevocationFailed, /[\u0400-\u04FF]/);
  assert.match(SR_CYRL_RS_TRANSLATIONS.unauthorizedTitle, /[\u0400-\u04FF]/);
});

test('Task 03: locale-aware formatting supports EN, BN (bn-BD), and Serbian Cyrillic (sr-Cyrl-RS)', () => {
  assert.equal(formatBdtAmount(5500, 'en'), '৳ 5,500.00');
  assert.equal(formatBdtAmount(5500, 'bn-BD'), '৳ ৫,৫০০.০০');
  assert.match(formatBdtAmount(5500, 'sr-Cyrl-RS'), /^৳\s*5[.,]500[.,]00$/);

  assert.equal(formatCount(1240, 'en'), '1,240');
  assert.equal(formatCount(1240, 'bn-BD'), '১,২৪০');
  assert.match(formatCount(1240, 'sr-Cyrl-RS'), /^1[.,\s\u00A0]?240$/);

  assert.equal(formatStatusLabel('READY_FOR_TRANSFER', 'en'), 'Ready for transfer');
  assert.equal(formatStatusLabel('READY_FOR_TRANSFER', 'bn-BD'), 'হস্তান্তরের জন্য প্রস্তুত');
  assert.match(formatStatusLabel('READY_FOR_TRANSFER', 'sr-Cyrl-RS'), /[\u0400-\u04FF]/);

  const srDate = formatDateTime12h('2026-12-10T14:30:00Z', 'sr-Cyrl-RS', 'Europe/Belgrade');
  assert.ok(srDate.length > 5);
});

test('V1.4 Task 05: zero raw err.message UI leaks, single OwErrorBoundary, and localized config error codes across EN/BN/SR', () => {
  const filesToScan = collectSourceFiles('src').filter(
    (f) => f.endsWith('.ts') || f.endsWith('.tsx'),
  );

  for (const file of filesToScan) {
    const content = fs.readFileSync(file, 'utf8');
    assert.equal(
      /instanceof Error \? [a-zA-Z0-9_]+\.message/.test(content),
      false,
      `Raw error.message UI display found in ${file}`,
    );
    assert.equal(
      /class AppErrorBoundary/.test(content),
      false,
      `Duplicate AppErrorBoundary found in ${file}`,
    );
  }

  const configCodes: ConfigurationErrorCode[] = [
    'MISSING_PROD_API_URL',
    'INVALID_API_URL',
    'EMBEDDED_CREDENTIALS',
    'URL_HAS_QUERY_OR_HASH',
    'INSECURE_API_PROTOCOL',
    'CANDIDATE_ENDPOINT_FORBIDDEN',
  ];

  for (const code of configCodes) {
    const key = resolveConfigErrorTranslationKey(code);
    assert.ok(EN_TRANSLATIONS[key].trim().length > 0);
    assert.match(BN_BD_TRANSLATIONS[key], /[\u0980-\u09FF]/);
    assert.match(SR_CYRL_RS_TRANSLATIONS[key], /[\u0400-\u04FF]/);
  }
});

