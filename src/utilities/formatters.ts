import type { AgingBand } from '../api/contracts/types';
import type { AppLocale } from '../design-system/tokens/ow09Tokens';

const BENGALI_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'] as const;

export function toLocaleDigits(input: string, locale: AppLocale): string {
  if (locale !== 'bn') return input;
  return input.replace(/[0-9]/g, (digit) => BENGALI_DIGITS[Number(digit)] ?? digit);
}

/**
 * Formats Bangladeshi Taka with ৳ symbol and exactly two decimal places (FINAL R3 Section 42).
 */
export function formatBdtAmount(amount: number, locale: AppLocale): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safeAmount);
  return `৳ ${toLocaleDigits(formatted, locale)}`;
}

/**
 * Formats counts using locale numerals.
 */
export function formatCount(value: number, locale: AppLocale): string {
  const formatted = new Intl.NumberFormat('en-US').format(value);
  return toLocaleDigits(formatted, locale);
}

/**
 * Formats timestamps in 12-hour AM/PM display with approved timezone rules
 * (Asia/Dhaka for Bangladesh Office, Europe/Belgrade for Serbia Office).
 */
export function formatDateTime12h(
  isoString: string,
  locale: AppLocale,
  timeZone: 'Asia/Dhaka' | 'Europe/Belgrade' = 'Asia/Dhaka',
): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }

  const formatter = new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone,
  });

  return formatter.format(date);
}

export function formatShortDate(
  isoString: string,
  locale: AppLocale,
  timeZone: 'Asia/Dhaka' | 'Europe/Belgrade' = 'Asia/Dhaka',
): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }
  return new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone,
  }).format(date);
}

/**
 * Classifies server age in days into approved FINAL R3 Section 28 aging bands:
 * - Days 1-9: yellow aging warning
 * - Days 10-14: orange reminder on eligible working days
 * - Days 15-30: red reminder every three working hours
 * - Day 31 onward: Admin escalation
 */
export function classifyAgingBand(ageDays: number): AgingBand {
  if (ageDays >= 31) return 'ESCALATED_31_PLUS';
  if (ageDays >= 15) return 'RED_15_30';
  if (ageDays >= 10) return 'ORANGE_10_14';
  if (ageDays >= 1) return 'YELLOW_1_9';
  return 'NORMAL';
}

const ENUM_LABELS: Record<string, { en: string; bn: string }> = {
  AWAITING_PAYMENT: { en: 'Awaiting payment', bn: 'পেমেন্ট অপেক্ষমাণ' },
  PENDING_REVIEW: { en: 'Pending review', bn: 'পর্যালোচনা অপেক্ষমাণ' },
  IN_REVIEW: { en: 'In review', bn: 'পর্যালোচনাধীন' },
  EVIDENCE_REQUESTED: { en: 'Evidence requested', bn: 'প্রমাণ চাওয়া হয়েছে' },
  READY_FOR_TRANSFER: { en: 'Ready for transfer', bn: 'হস্তান্তরের জন্য প্রস্তুত' },
  TRANSFERRED: { en: 'Transferred', bn: 'হস্তান্তরিত' },
  UNLINKED_EMPLOYER: { en: 'Unlinked employer', bn: 'সংযুক্তহীন নিয়োগকর্তা' },
  READY_FOR_INSPECTION: { en: 'Ready for inspection', bn: 'পরিদর্শনের জন্য প্রস্তুত' },
  INSPECTION_IN_PROGRESS: { en: 'Inspection in progress', bn: 'পরিদর্শন চলমান' },
  INSPECTION_LOCKED: { en: 'Inspection locked', bn: 'পরিদর্শন লকড' },
  DECISION_COMMITTED: { en: 'Decision committed', bn: 'সিদ্ধান্ত গৃহীত' },
  REPORT_RELEASED: { en: 'Report released', bn: 'প্রতিবেদন প্রকাশিত' },
  REPORT_WITHDRAWN: { en: 'Report withdrawn', bn: 'প্রতিবেদন প্রত্যাহৃত' },
  SELF_SERVICE: { en: 'Self-service', bn: 'স্ব-সেবা' },
  BD_ASSISTED: { en: 'BD assisted', bn: 'বিডি সহায়তা' },
  COMPANY_ASSISTED: { en: 'Company assisted', bn: 'কোম্পানি সহায়তা' },
  PAID: { en: 'Paid', bn: 'পরিশোধিত' },
  UNPAID: { en: 'Unpaid', bn: 'অপরিশোধিত' },
  PENDING: { en: 'Pending', bn: 'অপেক্ষমাণ' },
  FAILED: { en: 'Failed', bn: 'ব্যর্থ' },
  OPEN: { en: 'Open', bn: 'খোলা' },
  RESPONDED: { en: 'Responded', bn: 'উত্তর দেওয়া হয়েছে' },
  CLOSED: { en: 'Closed', bn: 'বন্ধ' },
  WORKPLACE: { en: 'Workplace site', bn: 'কর্মস্থল সাইট' },
  ACCOMMODATION: { en: 'Accommodation site', bn: 'আবাসন সাইট' },
  DELIVERED_SIMULATED: { en: 'Delivered (simulated)', bn: 'বিতরণকৃত (সিমুলেটেড)' },
  QUEUED: { en: 'Queued', bn: 'সারিবদ্ধ' },
  RETRYING: { en: 'Retrying', bn: 'পুনরায় চেষ্টা চলছে' },
  APPLICANT: { en: 'Applicant', bn: 'আবেদনকারী' },
  EMPLOYER: { en: 'Verified Serbian employer', bn: 'যাচাইকৃত সার্বীয় নিয়োগকর্তা' },
  SUBMITTING_COMPANY: { en: 'Submitting company', bn: 'দাখিলকারী কোম্পানি' },
  MINISTRY: { en: 'Ministry', bn: 'মন্ত্রণালয়' },
  BMET: { en: 'BMET', bn: 'বিএমইটি' },
  EMBASSY_ROME: { en: 'Embassy Rome', bn: 'রোম দূতাবাস' },
  ACTIVE: { en: 'Active', bn: 'সক্রিয়' },
  REVOKED: { en: 'Revoked', bn: 'বাতিলকৃত' },
  SUSPENDED: { en: 'Suspended', bn: 'স্থগিত' },
  STAGED: { en: 'Staged', bn: 'প্রস্তুতকৃত' },
  VALIDATED: { en: 'Validated', bn: 'যাচাইকৃত' },
  RETIRED: { en: 'Retired', bn: 'অবসরপ্রাপ্ত' },
  PUBLISHED: { en: 'Published', bn: 'প্রকাশিত' },
  DRAFT: { en: 'Draft', bn: 'খসড়া' },
  ARCHIVED: { en: 'Archived', bn: 'সংরক্ষিত' },
  AUTH: { en: 'Authentication', bn: 'প্রমাণীকরণ' },
  REVIEW: { en: 'Evidence review', bn: 'প্রমাণ পর্যালোচনা' },
  TRANSFER: { en: 'Transfer', bn: 'হস্তান্তর' },
  INSPECTION: { en: 'Inspection', bn: 'পরিদর্শন' },
  DECISION: { en: 'Decision', bn: 'সিদ্ধান্ত' },
  REPORT: { en: 'Report & distribution', bn: 'প্রতিবেদন ও বিতরণ' },
  GOVERNANCE: { en: 'Governance', bn: 'প্রশাসন ও নীতি' },
  API_INTEGRATED: { en: 'API integrated', bn: 'এপিআই সংযুক্ত' },
  CONTRACT_READY_DEV_FIXTURE: { en: 'Contract ready (dev fixture)', bn: 'চুক্তি প্রস্তুত (ডেভ ফিক্সচার)' },
  TYPED_CONTRACT_READY: { en: 'Typed contract ready', bn: 'টাইপড চুক্তি প্রস্তুত' },
  'VERIFIED FRONTEND': { en: 'Verified frontend', bn: 'যাচাইকৃত ফ্রন্টএন্ড' },
  'VERIFIED CONNECTED': { en: 'Verified connected', bn: 'যাচাইকৃত সংযুক্ত' },
  IMPLEMENTED: { en: 'Implemented', bn: 'বাস্তবায়িত' },
  PARTIAL: { en: 'Partial', bn: 'আংশিক' },
  UNVERIFIED: { en: 'Unverified', bn: 'অযাচাইকৃত' },
};

/**
 * Formats raw UPPER_SNAKE_CASE backend enums into clean sentence-case bilingual UI labels (OW09).
 */
export function formatStatusLabel(raw: string, locale: AppLocale = 'en'): string {
  const mapped = ENUM_LABELS[raw];
  if (mapped) {
    return mapped[locale];
  }
  const normalized = raw.replace(/_/g, ' ').trim().toLowerCase();
  if (!normalized) return raw;
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}
