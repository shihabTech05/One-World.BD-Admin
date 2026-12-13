import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyAgingBand,
  formatBdtAmount,
  formatCount,
  formatDateTime12h,
  formatStatusLabel,
} from '../utilities/formatters';

test('formatBdtAmount renders ৳ with two decimal places in EN and BN', () => {
  assert.equal(formatBdtAmount(5500, 'en'), '৳ 5,500.00');
  assert.equal(formatBdtAmount(5500, 'bn'), '৳ ৫,৫০০.০০');
});

test('formatCount localizes digits cleanly', () => {
  assert.equal(formatCount(1240, 'en'), '1,240');
  assert.equal(formatCount(1240, 'bn'), '১,২৪০');
});

test('formatDateTime12h uses 12-hour AM/PM display', () => {
  const formatted = formatDateTime12h('2026-12-10T14:30:00Z', 'en', 'Europe/Belgrade');
  assert.match(formatted, /(am|pm)/i);
});

test('classifyAgingBand enforces FINAL R3 Section 28 aging thresholds', () => {
  assert.equal(classifyAgingBand(0), 'NORMAL');
  assert.equal(classifyAgingBand(1), 'YELLOW_1_9');
  assert.equal(classifyAgingBand(9), 'YELLOW_1_9');
  assert.equal(classifyAgingBand(10), 'ORANGE_10_14');
  assert.equal(classifyAgingBand(14), 'ORANGE_10_14');
  assert.equal(classifyAgingBand(15), 'RED_15_30');
  assert.equal(classifyAgingBand(30), 'RED_15_30');
  assert.equal(classifyAgingBand(31), 'ESCALATED_31_PLUS');
});

test('formatStatusLabel converts raw enum strings to sentence-case EN/BN labels', () => {
  assert.equal(formatStatusLabel('READY_FOR_TRANSFER', 'en'), 'Ready for transfer');
  assert.equal(formatStatusLabel('READY_FOR_TRANSFER', 'bn'), 'হস্তান্তরের জন্য প্রস্তুত');
  assert.equal(formatStatusLabel('CUSTOM_STATUS_CODE', 'en'), 'Custom status code');
});
