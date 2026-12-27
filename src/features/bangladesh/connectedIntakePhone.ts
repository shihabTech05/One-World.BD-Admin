/**
 * Accept common Bangladesh mobile formats while sending the E.164 form
 * required by the intake API. Other countries must include their country code.
 */
export function normalizeIntakePhone(value: string): string {
  const trimmed = value.trim().replace(/[০-৯]/g, (digit) => String(digit.charCodeAt(0) - 0x09e6));
  if (!/^[+0-9\s().-]*$/.test(trimmed)) return trimmed;
  let compact = trimmed.replace(/[\s().-]/g, '');
  if (/^01[3-9]\d{8}$/.test(compact)) return '+88' + compact;
  if (/^8801[3-9]\d{8}$/.test(compact)) return '+' + compact;
  if (compact.startsWith('00')) compact = '+' + compact.slice(2);
  return compact;
}

export function isValidIntakePhone(value: string): boolean {
  return /^\+[0-9]{7,15}$/.test(normalizeIntakePhone(value));
}
