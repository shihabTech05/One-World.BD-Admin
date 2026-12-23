import type { AgingBand } from '../api/contracts/types';
import { normalizeLocale, type AppLocale } from '../design-system/tokens/ow09Tokens';

const BENGALI_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'] as const;

export type FormatLocaleInput = AppLocale | 'bn' | string;

export function toLocaleDigits(input: string, locale: FormatLocaleInput): string {
  if (normalizeLocale(locale) !== 'bn-BD') return input;
  return input.replace(/[0-9]/g, (digit) => BENGALI_DIGITS[Number(digit)] ?? digit);
}

/**
 * Formats Bangladeshi Taka with ৳ symbol and exactly two decimal places (FINAL R3 Section 42).
 * Supports English (en), Bangla (bn-BD), and Serbian Cyrillic (sr-Cyrl-RS).
 */
export function formatBdtAmount(amount: number, locale: FormatLocaleInput): string {
  const normalized = normalizeLocale(locale);
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  if (normalized === 'sr-Cyrl-RS') {
    const formatted = new Intl.NumberFormat('sr-Cyrl-RS', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(safeAmount);
    return `৳ ${formatted}`;
  }
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safeAmount);
  return `৳ ${toLocaleDigits(formatted, normalized)}`;
}

/**
 * Formats counts using locale numerals and grouping.
 */
export function formatCount(value: number, locale: FormatLocaleInput): string {
  const normalized = normalizeLocale(locale);
  if (normalized === 'sr-Cyrl-RS') {
    return new Intl.NumberFormat('sr-Cyrl-RS').format(value);
  }
  const formatted = new Intl.NumberFormat('en-US').format(value);
  return toLocaleDigits(formatted, normalized);
}

/**
 * Formats timestamps in 12-hour AM/PM (EN/BN) or locale-native display (SR Cyrillic)
 * with approved timezone rules (Asia/Dhaka for Bangladesh Office, Europe/Belgrade for Serbia Office).
 */
export function formatDateTime12h(
  isoString: string,
  locale: FormatLocaleInput,
  timeZone: 'Asia/Dhaka' | 'Europe/Belgrade' = 'Asia/Dhaka',
): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }

  const normalized = normalizeLocale(locale);
  const intlLocale =
    normalized === 'bn-BD'
      ? 'bn-BD'
      : normalized === 'sr-Cyrl-RS'
        ? 'sr-Cyrl-RS'
        : 'en-GB';

  const formatter = new Intl.DateTimeFormat(intlLocale, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: normalized !== 'sr-Cyrl-RS',
    timeZone,
  });

  return formatter.format(date);
}

export function formatShortDate(
  isoString: string,
  locale: FormatLocaleInput,
  timeZone: 'Asia/Dhaka' | 'Europe/Belgrade' = 'Asia/Dhaka',
): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }
  const normalized = normalizeLocale(locale);
  const intlLocale =
    normalized === 'bn-BD'
      ? 'bn-BD'
      : normalized === 'sr-Cyrl-RS'
        ? 'sr-Cyrl-RS'
        : 'en-GB';

  return new Intl.DateTimeFormat(intlLocale, {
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

const ENUM_LABELS: Record<string, Record<AppLocale, string>> = {
  SUBMITTED: {en:'Submitted','bn-BD':'জমা হয়েছে','sr-Cyrl-RS':'Поднето'},
  BD_REVIEW: {en:'Bangladesh review','bn-BD':'বাংলাদেশে পর্যালোচনা','sr-Cyrl-RS':'Преглед у Бангладешу'},
  IN_TRANSFER: {en:'In transfer','bn-BD':'হস্তান্তর চলছে','sr-Cyrl-RS':'У преносу'},
  RS_PENDING: {en:'Pending Serbia review','bn-BD':'সার্বিয়ায় পর্যালোচনা অপেক্ষমাণ','sr-Cyrl-RS':'Чека преглед у Србији'},
  RS_PROCESSING: {en:'In Serbia review','bn-BD':'সার্বিয়ায় পর্যালোচনাধীন','sr-Cyrl-RS':'У прегледу у Србији'},
  RELEASED: {en:'Released','bn-BD':'প্রকাশিত','sr-Cyrl-RS':'Објављено'},

  AWAITING_PAYMENT: {
    en: 'Awaiting payment',
    'bn-BD': 'পেমেন্ট অপেক্ষমাণ',
    'sr-Cyrl-RS': 'Чека плаћање',
  },
  PENDING_REVIEW: {
    en: 'Pending review',
    'bn-BD': 'পর্যালোচনা অপেক্ষমাণ',
    'sr-Cyrl-RS': 'Чека преглед',
  },
  IN_REVIEW: {
    en: 'In review',
    'bn-BD': 'পর্যালোচনাধীন',
    'sr-Cyrl-RS': 'У прегледу',
  },
  EVIDENCE_REQUESTED: {
    en: 'Evidence requested',
    'bn-BD': 'প্রমাণ চাওয়া হয়েছে',
    'sr-Cyrl-RS': 'Тражени докази',
  },
  READY_FOR_TRANSFER: {
    en: 'Ready for transfer',
    'bn-BD': 'হস্তান্তরের জন্য প্রস্তুত',
    'sr-Cyrl-RS': 'Спремно за пренос',
  },
  TRANSFERRED: {
    en: 'Transferred',
    'bn-BD': 'হস্তান্তরিত',
    'sr-Cyrl-RS': 'Пренето',
  },
  CANCELLED_DRAFT: {
    en: 'Cancelled draft',
    'bn-BD': 'বাতিলকৃত খসড়া',
    'sr-Cyrl-RS': 'Отказан нацрт',
  },
  PENDING_RECEIPT: {
    en: 'Pending receipt',
    'bn-BD': 'গ্রহণের অপেক্ষায়',
    'sr-Cyrl-RS': 'Чека пријем',
  },
  UNLINKED_EMPLOYER: {
    en: 'Unlinked employer',
    'bn-BD': 'সংযুক্তহীন নিয়োগকর্তা',
    'sr-Cyrl-RS': 'Неповезан послодавац',
  },
  IN_PROCESSING: {
    en: 'In processing',
    'bn-BD': 'প্রক্রিয়াধীন',
    'sr-Cyrl-RS': 'У обради',
  },
  READY_FOR_INSPECTION: {
    en: 'Ready for inspection',
    'bn-BD': 'পরিদর্শনের জন্য প্রস্তুত',
    'sr-Cyrl-RS': 'Спремно за инспекцију',
  },
  INSPECTION_IN_PROGRESS: {
    en: 'Inspection in progress',
    'bn-BD': 'পরিদর্শন চলমান',
    'sr-Cyrl-RS': 'Инспекција у току',
  },
  INSPECTION_LOCKED: {
    en: 'Inspection locked',
    'bn-BD': 'পরিদর্শন লকড',
    'sr-Cyrl-RS': 'Инспекција закључана',
  },
  DECISION_PENDING: {
    en: 'Decision pending',
    'bn-BD': 'সিদ্ধান্ত অপেক্ষমাণ',
    'sr-Cyrl-RS': 'Чека одлуку',
  },
  DECIDED: {
    en: 'Decided',
    'bn-BD': 'সিদ্ধান্ত গৃহীত',
    'sr-Cyrl-RS': 'Одлучено',
  },
  DECISION_COMMITTED: {
    en: 'Decision committed',
    'bn-BD': 'সিদ্ধান্ত গৃহীত',
    'sr-Cyrl-RS': 'Одлука потврђена',
  },
  REPORT_RELEASED: {
    en: 'Report released',
    'bn-BD': 'প্রতিবেদন প্রকাশিত',
    'sr-Cyrl-RS': 'Извештај објављен',
  },
  REPORT_WITHDRAWN: {
    en: 'Report withdrawn',
    'bn-BD': 'প্রতিবেদন প্রত্যাহৃত',
    'sr-Cyrl-RS': 'Извештај повучен',
  },
  LEGAL_REVIEW_PENDING: {
    en: 'Legal review pending',
    'bn-BD': 'আইনি পর্যালোচনা অপেক্ষমাণ',
    'sr-Cyrl-RS': 'Чека правну проверу',
  },
  LEGAL_IN_PROGRESS: {
    en: 'Legal review in progress',
    'bn-BD': 'আইনি পর্যালোচনা চলমান',
    'sr-Cyrl-RS': 'Правна провера у току',
  },
  PENDING_HOLD: {
    en: 'Pending hold',
    'bn-BD': 'স্থগিত (অপেক্ষমাণ)',
    'sr-Cyrl-RS': 'Привремено на чекању',
  },
  REFERRED_TO_GOV: {
    en: 'Referred to government',
    'bn-BD': 'সরকারে প্রেরিত',
    'sr-Cyrl-RS': 'Упућено влади',
  },
  TRANSLATION_PENDING: {
    en: 'Translation pending',
    'bn-BD': 'বাংলা অনুবাদ অপেক্ষমাণ',
    'sr-Cyrl-RS': 'Чека превод на бенгалски',
  },
  GOV_DECISION_PENDING: {
    en: 'Ministry decision pending',
    'bn-BD': 'মন্ত্রণালয়ের সিদ্ধান্ত অপেক্ষমাণ',
    'sr-Cyrl-RS': 'Чека одлуку министарства',
  },
  PAID_PROVISIONING_PENDING: {
    en: 'Paid — provisioning pending',
    'bn-BD': 'পরিশোধিত — অ্যাক্সেস প্রক্রিয়াধীন',
    'sr-Cyrl-RS': 'Плаћено — налог на чекању',
  },
  PROVISIONED: {
    en: 'Provisioned',
    'bn-BD': 'সক্রিয়কৃত',
    'sr-Cyrl-RS': 'Активирано',
  },
  ACCEPT: {
    en: 'Accept',
    'bn-BD': 'গ্রহণ করুন',
    'sr-Cyrl-RS': 'Прихвати',
  },
  REJECT: {
    en: 'Reject',
    'bn-BD': 'প্রত্যাখ্যান করুন',
    'sr-Cyrl-RS': 'Одбиј',
  },
  GOV_APPROVED: {
    en: 'Approved (simulated)',
    'bn-BD': 'অনুমোদিত (সিমুলেটেড)',
    'sr-Cyrl-RS': 'Одобрено (симулирано)',
  },
  GOV_REJECTED: {
    en: 'Rejected (simulated)',
    'bn-BD': 'প্রত্যাখ্যাত (সিমুলেটেড)',
    'sr-Cyrl-RS': 'Одбијено (симулирано)',
  },
  APPROVED: {
    en: 'Approved',
    'bn-BD': 'অনুমোদিত',
    'sr-Cyrl-RS': 'Одобрено',
  },
  NOT_APPROVED: {
    en: 'Not approved',
    'bn-BD': 'অননুমোদিত',
    'sr-Cyrl-RS': 'Није одобрено',
  },
  ADDITIONAL_EVIDENCE_REQUIRED: {
    en: 'Additional evidence required',
    'bn-BD': 'অতিরিক্ত প্রমাণ প্রয়োজন',
    'sr-Cyrl-RS': 'Потребни додатни докази',
  },
  SELF_SERVICE: {
    en: 'Self-service',
    'bn-BD': 'স্ব-সেবা',
    'sr-Cyrl-RS': 'Самостално',
  },
  BD_ASSISTED: {
    en: 'BD assisted',
    'bn-BD': 'বিডি সহায়তা',
    'sr-Cyrl-RS': 'Подршка Бангладеша',
  },
  COMPANY_ASSISTED: {
    en: 'Company assisted',
    'bn-BD': 'কোম্পানি সহায়তা',
    'sr-Cyrl-RS': 'Подршка компаније',
  },
  PAID: {
    en: 'Paid',
    'bn-BD': 'পরিশোধিত',
    'sr-Cyrl-RS': 'Плаћено',
  },
  UNPAID: {
    en: 'Unpaid',
    'bn-BD': 'অপরিশোধিত',
    'sr-Cyrl-RS': 'Неплаћено',
  },
  PENDING: {
    en: 'Pending',
    'bn-BD': 'অপেক্ষমাণ',
    'sr-Cyrl-RS': 'На чекању',
  },
  FAILED: {
    en: 'Failed',
    'bn-BD': 'ব্যর্থ',
    'sr-Cyrl-RS': 'Неуспешно',
  },
  OPEN: {
    en: 'Open',
    'bn-BD': 'খোলা',
    'sr-Cyrl-RS': 'Отворено',
  },
  RESPONDED: {
    en: 'Responded',
    'bn-BD': 'উত্তর দেওয়া হয়েছে',
    'sr-Cyrl-RS': 'Одговорено',
  },
  RESOLVED: {
    en: 'Resolved',
    'bn-BD': 'সমাধানকৃত',
    'sr-Cyrl-RS': 'Решено',
  },
  CLOSED: {
    en: 'Closed',
    'bn-BD': 'বন্ধ',
    'sr-Cyrl-RS': 'Затворено',
  },
  WORKPLACE: {
    en: 'Workplace site',
    'bn-BD': 'কর্মস্থল সাইট',
    'sr-Cyrl-RS': 'Локација радног места',
  },
  ACCOMMODATION: {
    en: 'Accommodation site',
    'bn-BD': 'আবাসন সাইট',
    'sr-Cyrl-RS': 'Локација смештаја',
  },
  DELIVERED_SIMULATED: {
    en: 'Delivered (simulated)',
    'bn-BD': 'বিতরণকৃত (সিমুলেটেড)',
    'sr-Cyrl-RS': 'Испоручено (симулирано)',
  },
  QUEUED: {
    en: 'Queued',
    'bn-BD': 'সারিবদ্ধ',
    'sr-Cyrl-RS': 'У реду',
  },
  RETRYING: {
    en: 'Retrying',
    'bn-BD': 'পুনরায় চেষ্টা চলছে',
    'sr-Cyrl-RS': 'Поновни покушај',
  },
  WITHDRAWN: {
    en: 'Withdrawn',
    'bn-BD': 'প্রত্যাহৃত',
    'sr-Cyrl-RS': 'Повучено',
  },
  APPLICANT: {
    en: 'Applicant',
    'bn-BD': 'আবেদনকারী',
    'sr-Cyrl-RS': 'Подносилац',
  },
  CLIENT: {
    en: 'Client',
    'bn-BD': 'ক্লায়েন্ট',
    'sr-Cyrl-RS': 'Клијент',
  },
  EMPLOYER: {
    en: 'Verified Serbian employer',
    'bn-BD': 'যাচাইকৃত সার্বীয় নিয়োগকর্তা',
    'sr-Cyrl-RS': 'Верификовани послодавац у Србији',
  },
  SUBMITTING_COMPANY: {
    en: 'Submitting company',
    'bn-BD': 'দাখিলকারী কোম্পানি',
    'sr-Cyrl-RS': 'Компанија подносилац',
  },
  MINISTRY: {
    en: 'Ministry',
    'bn-BD': 'মন্ত্রণালয়',
    'sr-Cyrl-RS': 'Министарство',
  },
  BMET: {
    en: 'BMET',
    'bn-BD': 'বিএমইটি',
    'sr-Cyrl-RS': 'BMET',
  },
  EMBASSY_ROME: {
    en: 'Embassy Rome',
    'bn-BD': 'রোম দূতাবাস',
    'sr-Cyrl-RS': 'Амбасада у Риму',
  },
  BANGLADESH_OFFICE: {
    en: 'Bangladesh Office',
    'bn-BD': 'বাংলাদেশ অফিস',
    'sr-Cyrl-RS': 'Канцеларија у Бангладешу',
  },
  SERBIA_OFFICE: {
    en: 'Serbia Office',
    'bn-BD': 'সার্বিয়া অফিস',
    'sr-Cyrl-RS': 'Канцеларија у Србији',
  },
  OWBD: {
    en: 'One World.BD',
    'bn-BD': 'ওয়ান ওয়ার্ল্ড.বিডি',
    'sr-Cyrl-RS': 'One World.BD',
  },
  BD_MINISTRY: {
    en: 'Bangladesh Ministry',
    'bn-BD': 'বাংলাদেশ মন্ত্রণালয়',
    'sr-Cyrl-RS': 'Министарство Бангладеша',
  },
  RS_OFFICE: {
    en: 'Serbia Office',
    'bn-BD': 'সার্বিয়া অফিস',
    'sr-Cyrl-RS': 'Канцеларија у Србији',
  },
  ARCHIVE: {
    en: 'Archive',
    'bn-BD': 'আর্কাইভ',
    'sr-Cyrl-RS': 'Архива',
  },
  ACTIVE: {
    en: 'Active',
    'bn-BD': 'সক্রিয়',
    'sr-Cyrl-RS': 'Активан',
  },
  INACTIVE: {
    en: 'Inactive',
    'bn-BD': 'নিষ্ক্রিয়',
    'sr-Cyrl-RS': 'Неактиван',
  },
  REVOKED: {
    en: 'Revoked',
    'bn-BD': 'বাতিলকৃত',
    'sr-Cyrl-RS': 'Опозван',
  },
  SUSPENDED: {
    en: 'Suspended',
    'bn-BD': 'স্থগিত',
    'sr-Cyrl-RS': 'Суспендован',
  },
  STAGED: {
    en: 'Staged',
    'bn-BD': 'প্রস্তুতকৃত',
    'sr-Cyrl-RS': 'Припремљено',
  },
  VALIDATED: {
    en: 'Validated',
    'bn-BD': 'যাচাইকৃত',
    'sr-Cyrl-RS': 'Валидирано',
  },
  RETIRED: {
    en: 'Retired',
    'bn-BD': 'অবসরপ্রাপ্ত',
    'sr-Cyrl-RS': 'Повучено из употребе',
  },
  PUBLISHED: {
    en: 'Published',
    'bn-BD': 'প্রকাশিত',
    'sr-Cyrl-RS': 'Објављено',
  },
  DRAFT: {
    en: 'Draft',
    'bn-BD': 'খসড়া',
    'sr-Cyrl-RS': 'Нацрт',
  },
  ARCHIVED: {
    en: 'Archived',
    'bn-BD': 'সংরক্ষিত',
    'sr-Cyrl-RS': 'Архивирано',
  },
  AUTH: {
    en: 'Authentication',
    'bn-BD': 'প্রমাণীকরণ',
    'sr-Cyrl-RS': 'Аутентификација',
  },
  REVIEW: {
    en: 'Evidence review',
    'bn-BD': 'প্রমাণ পর্যালোচনা',
    'sr-Cyrl-RS': 'Преглед доказа',
  },
  TRANSFER: {
    en: 'Transfer',
    'bn-BD': 'হস্তান্তর',
    'sr-Cyrl-RS': 'Пренос',
  },
  INSPECTION: {
    en: 'Inspection',
    'bn-BD': 'পরিদর্শন',
    'sr-Cyrl-RS': 'Инспекција',
  },
  DECISION: {
    en: 'Decision',
    'bn-BD': 'সিদ্ধান্ত',
    'sr-Cyrl-RS': 'Одлука',
  },
  REPORT: {
    en: 'Report & distribution',
    'bn-BD': 'প্রতিবেদন ও বিতরণ',
    'sr-Cyrl-RS': 'Извештај и дистрибуција',
  },
  GOVERNANCE: {
    en: 'Governance',
    'bn-BD': 'প্রশাসন ও নীতি',
    'sr-Cyrl-RS': 'Управљање',
  },
  API_INTEGRATED: {
    en: 'API integrated',
    'bn-BD': 'এপিআই সংযুক্ত',
    'sr-Cyrl-RS': 'API интегрисано',
  },
  CONTRACT_READY_DEV_FIXTURE: {
    en: 'Contract ready (dev fixture)',
    'bn-BD': 'চুক্তি প্রস্তুত (ডেভ ফিক্সচার)',
    'sr-Cyrl-RS': 'Уговор спреман (развојни подаци)',
  },
  BACKEND_PENDING: {
    en: 'Backend pending',
    'bn-BD': 'ব্যাকএন্ড অপেক্ষমাণ',
    'sr-Cyrl-RS': 'Чека сервер',
  },
  TYPED_CONTRACT_READY: {
    en: 'Typed contract ready',
    'bn-BD': 'টাইপড চুক্তি প্রস্তুত',
    'sr-Cyrl-RS': 'Типизирани уговор спреман',
  },
  'VERIFIED FRONTEND': {
    en: 'Verified frontend',
    'bn-BD': 'যাচাইকৃত ফ্রন্টএন্ড',
    'sr-Cyrl-RS': 'Верификован фронтенд',
  },
  'VERIFIED CONNECTED': {
    en: 'Verified connected',
    'bn-BD': 'যাচাইকৃত সংযুক্ত',
    'sr-Cyrl-RS': 'Верификовано повезано',
  },
  IMPLEMENTED: {
    en: 'Implemented',
    'bn-BD': 'বাস্তবায়িত',
    'sr-Cyrl-RS': 'Имплементирано',
  },
  PARTIAL: {
    en: 'Partial',
    'bn-BD': 'আংশিক',
    'sr-Cyrl-RS': 'Делимично',
  },
  UNVERIFIED: {
    en: 'Unverified',
    'bn-BD': 'অযাচাইকৃত',
    'sr-Cyrl-RS': 'Неверификовано',
  },
  BD_INTAKE: {
    en: 'Bangladesh intake officer',
    'bn-BD': 'বাংলাদেশ ইনটেক কর্মকর্তা',
    'sr-Cyrl-RS': 'Службеник за пријем (Бангладеш)',
  },
  BD_REVIEWER: {
    en: 'Bangladesh reviewer',
    'bn-BD': 'বাংলাদেশ পর্যালোচক',
    'sr-Cyrl-RS': 'Прегледач (Бангладеш)',
  },
  BD_LEAD: {
    en: 'Bangladesh office lead',
    'bn-BD': 'বাংলাদেশ অফিস প্রধান',
    'sr-Cyrl-RS': 'Руководилац канцеларије (Бангладеш)',
  },
  RS_INTAKE: {
    en: 'Serbia intake officer',
    'bn-BD': 'সার্বিয়া ইনটেক কর্মকর্তা',
    'sr-Cyrl-RS': 'Службеник за пријем (Србија)',
  },
  RS_LEAD: {
    en: 'Serbia office lead',
    'bn-BD': 'সার্বিয়া অফিস প্রধান',
    'sr-Cyrl-RS': 'Руководилац канцеларије (Србија)',
  },
  RS_INSPECTOR: {
    en: 'Serbia field inspector',
    'bn-BD': 'সার্বিয়া ক্ষেত্র পরিদর্শক',
    'sr-Cyrl-RS': 'Теренски инспектор (Србија)',
  },
  RS_DECIDER: {
    en: 'Serbia decision officer',
    'bn-BD': 'সার্বিয়া সিদ্ধান্ত কর্মকর্তা',
    'sr-Cyrl-RS': 'Службеник за одлуке (Србија)',
  },
  RS_RELEASER: {
    en: 'Serbia report releaser',
    'bn-BD': 'সার্বিয়া প্রতিবেদন প্রকাশক',
    'sr-Cyrl-RS': 'Службеник за објаву извештаја (Србија)',
  },
  RS_LEGAL: {
    en: 'Serbia legal assessor',
    'bn-BD': 'সার্বিয়া আইনি মূল্যায়ক',
    'sr-Cyrl-RS': 'Правни проценитељ (Србија)',
  },
  RS_FINAL: {
    en: 'Serbia final checker',
    'bn-BD': 'সার্বিয়া চূড়ান্ত যাচাইকারী',
    'sr-Cyrl-RS': 'Коначни контролор (Србија)',
  },
  BD_TRANSLATOR: {
    en: 'Bangladesh translator',
    'bn-BD': 'বাংলাদেশ অনুবাদক',
    'sr-Cyrl-RS': 'Преводилац (Бангладеш)',
  },
  BD_GOV_RECORDER: {
    en: 'Bangladesh gov decision recorder',
    'bn-BD': 'সরকারি সিদ্ধান্ত লিপিবদ্ধকারী',
    'sr-Cyrl-RS': 'Евидентичар одлука владе (Бангладеш)',
  },
  SUPER_ADMIN: {
    en: 'Super Admin',
    'bn-BD': 'সুপার অ্যাডমিন',
    'sr-Cyrl-RS': 'Супер администратор',
  },
  BD: {
    en: 'Bangladesh Office',
    'bn-BD': 'বাংলাদেশ অফিস',
    'sr-Cyrl-RS': 'Канцеларија у Бангладешу',
  },
  RS: {
    en: 'Serbia Office',
    'bn-BD': 'সার্বিয়া অফিস',
    'sr-Cyrl-RS': 'Канцеларија у Србији',
  },
  GLOBAL: {
    en: 'Global Administration',
    'bn-BD': 'বৈশ্বিক প্রশাসন',
    'sr-Cyrl-RS': 'Глобална администрација',
  },
};

/**
 * Formats raw UPPER_SNAKE_CASE backend enums into clean sentence-case EN/BN/SR UI labels (OW09).
 */
export function formatStatusLabel(raw: string, locale: FormatLocaleInput = 'en'): string {
  const normalized = normalizeLocale(locale);
  const mapped = ENUM_LABELS[raw];
  if (mapped) {
    return mapped[normalized];
  }
  const clean = raw.replace(/_/g, ' ').trim().toLowerCase();
  if (!clean) return raw;
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

/**
 * Resolves a localized record label across all three supported platform languages:
 * English (en), Bangla (bn-BD), and Serbian Cyrillic (sr-Cyrl-RS).
 * Falls back cleanly to English when a backend record omits Serbian Cyrillic content.
 */
export function resolveLocalizedRecordLabel(
  locale: FormatLocaleInput,
  labels: { en: string; bn?: string | null; sr?: string | null },
): string {
  const normalized = normalizeLocale(locale);
  if (normalized === 'bn-BD') {
    return labels.bn?.trim() || labels.en;
  }
  if (normalized === 'sr-Cyrl-RS') {
    return labels.sr?.trim() || labels.en;
  }
  return labels.en;
}

