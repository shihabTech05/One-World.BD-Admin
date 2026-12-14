import type { ApplicationIntakeSnapshot } from '../../api/contracts/types';

export type AssistedIntakeFormId = 'FM02' | 'FM03' | 'FM04' | 'FM05';
export type CanonicalIntakeFieldValue = string | string[] | null;

export interface SerializedAssistedIntakeForm {
  formId: AssistedIntakeFormId;
  fields: Record<string, CanonicalIntakeFieldValue>;
  contactRoute?: 'EMAIL' | 'PHONE';
}

const COUNTRY_CODE_BY_LABEL: Record<string, string> = {
  bangladesh: 'BD',
  bangladeshi: 'BD',
  serbia: 'RS',
  serbian: 'RS',
  'republic of serbia': 'RS',
};

const DIVISION_CODE_BY_LABEL: Record<string, string> = {
  barisal: 'PBD-D01',
  barishal: 'PBD-D01',
  chattagram: 'PBD-D02',
  chattogram: 'PBD-D02',
  dhaka: 'PBD-D03',
  khulna: 'PBD-D04',
  mymensingh: 'PBD-D05',
  rajshahi: 'PBD-D06',
  rangpur: 'PBD-D07',
  sylhet: 'PBD-D08',
};

const DISTRICT_CODE_BY_LABEL: Record<string, string> = {
  barguna: 'PBD-D01-01',
  barisal: 'PBD-D01-02',
  barishal: 'PBD-D01-02',
  bhola: 'PBD-D01-03',
  jhalokati: 'PBD-D01-04',
  patuakhali: 'PBD-D01-05',
  piropur: 'PBD-D01-06',
  pirojpur: 'PBD-D01-06',
  bandarban: 'PBD-D02-01',
  brahmanbaria: 'PBD-D02-02',
  chandpur: 'PBD-D02-03',
  chattogram: 'PBD-D02-04',
  chattagram: 'PBD-D02-04',
  comilla: 'PBD-D02-05',
  cumilla: 'PBD-D02-05',
  coxsbazar: 'PBD-D02-06',
  "cox's bazar": 'PBD-D02-06',
  'cox’s bazar': 'PBD-D02-06',
  feni: 'PBD-D02-07',
  khagrachhari: 'PBD-D02-08',
  lakshmipur: 'PBD-D02-09',
  noakhali: 'PBD-D02-10',
  rangamati: 'PBD-D02-11',
  dhaka: 'PBD-D03-01',
  faridpur: 'PBD-D03-02',
  gazipur: 'PBD-D03-03',
  gopalganj: 'PBD-D03-04',
  kishoreganj: 'PBD-D03-05',
  madaripur: 'PBD-D03-06',
  manikganj: 'PBD-D03-07',
  munshiganj: 'PBD-D03-08',
  narayanganj: 'PBD-D03-09',
  narsingdi: 'PBD-D03-10',
  rajbari: 'PBD-D03-11',
  shariatpur: 'PBD-D03-12',
  tangail: 'PBD-D03-13',
  bagerhat: 'PBD-D04-01',
  chuadanga: 'PBD-D04-02',
  jashore: 'PBD-D04-03',
  jessore: 'PBD-D04-03',
  jhenaidah: 'PBD-D04-04',
  khulna: 'PBD-D04-05',
  kushtia: 'PBD-D04-06',
  magura: 'PBD-D04-07',
  meherpur: 'PBD-D04-08',
  narail: 'PBD-D04-09',
  satkhira: 'PBD-D04-10',
  jamalpur: 'PBD-D05-01',
  mymensingh: 'PBD-D05-02',
  netrokona: 'PBD-D05-03',
  sherpur: 'PBD-D05-04',
  bogura: 'PBD-D06-01',
  bogra: 'PBD-D06-01',
  chapainawabganj: 'PBD-D06-02',
  joypurhat: 'PBD-D06-03',
  naogaon: 'PBD-D06-04',
  natore: 'PBD-D06-05',
  pabna: 'PBD-D06-06',
  rajshahi: 'PBD-D06-07',
  sirajganj: 'PBD-D06-08',
  dinajpur: 'PBD-D07-01',
  gaibandha: 'PBD-D07-02',
  kurigram: 'PBD-D07-03',
  lalmonirhat: 'PBD-D07-04',
  nilphamari: 'PBD-D07-05',
  panchagarh: 'PBD-D07-06',
  rangpur: 'PBD-D07-07',
  thakurgaon: 'PBD-D07-08',
  habiganj: 'PBD-D08-01',
  moulvibazar: 'PBD-D08-02',
  sunamganj: 'PBD-D08-03',
  sylhet: 'PBD-D08-04',
};

function textOrNull(value: string): string | null {
  const valueText = value.trim();
  return valueText.length > 0 ? valueText : null;
}

function referenceCode(value: string, aliases: Record<string, string>): string | null {
  const valueText = textOrNull(value);
  if (!valueText) return null;
  const key = valueText.toLocaleLowerCase().replace(/\\s+/g, ' ');
  return aliases[key] ?? valueText;
}

function countryCode(value: string): string | null {
  return referenceCode(value, COUNTRY_CODE_BY_LABEL);
}

function divisionCode(value: string): string | null {
  return referenceCode(value, DIVISION_CODE_BY_LABEL);
}

function districtCode(value: string): string | null {
  return referenceCode(value, DISTRICT_CODE_BY_LABEL);
}

function nationalityCodes(value: string): string[] {
  const valueText = textOrNull(value);
  if (!valueText) return [];
  return valueText
    .split(/[;,]/)
    .map((part) => countryCode(part))
    .filter((code): code is string => Boolean(code));
}

function passportTypeCode(value: string): string | null {
  const valueText = textOrNull(value);
  if (!valueText) return null;
  // The existing UI calls the canonical SERVICE choice "Official Passport".
  return valueText === 'OFFICIAL' ? 'SERVICE' : valueText;
}

/**
 * Serializes Admin's intake view model into the same canonical FieldMap forms
 * used by A02. FM02 identifiers are server-fixed and do not come from editable
 * workspace aliases. The server owns F-0329 and R7X01, so neither is written.
 */
export function serializeAssistedIntakeSnapshot(
  snapshot: ApplicationIntakeSnapshot,
): SerializedAssistedIntakeForm[] {
  const addressCountry = countryCode(snapshot.addressCountry);
  const bangladeshAddress = addressCountry === 'BD';
  const passportType = passportTypeCode(snapshot.passportType);

  return [
    {
      formId: 'FM02',
      fields: {
        'F-0029': 'RS',
        'F-0320': 'RS_EMPLOYMENT',
        'F-0321': 'EMPLOYMENT_CONTRACT',
      },
    },
    {
      formId: 'FM03',
      contactRoute: snapshot.contactRoute,
      fields: {
        'F-0005': textOrNull(snapshot.givenNames),
        'F-0003': textOrNull(snapshot.surname),
        'F-0004': textOrNull(snapshot.surnameAtBirth),
        'F-0710': textOrNull(snapshot.nameInBangla),
        'F-0006': textOrNull(snapshot.dateOfBirth),
        'F-0008': textOrNull(snapshot.placeOfBirth),
        'F-0009': countryCode(snapshot.countryOfBirth),
        'F-0011': countryCode(snapshot.nationalityAtBirth),
        'F-0010': nationalityCodes(snapshot.currentNationalities),
        'F-0016': passportType,
        'F-0017': passportType === 'OTHER' ? textOrNull(snapshot.otherPassportType) : null,
        'F-0018': textOrNull(snapshot.passportNumber),
        'F-0217': countryCode(snapshot.passportIssuingCountry),
        'F-0019': textOrNull(snapshot.passportIssuingAuthority),
        'F-0107': textOrNull(snapshot.placeOfPassportIssue),
        'F-0020': textOrNull(snapshot.passportIssueDate),
        'F-0021': textOrNull(snapshot.passportExpiryDate),
        'F-0068': textOrNull(snapshot.applicantMobile),
        'F-0069': textOrNull(snapshot.applicantEmail),
        'F-0336': addressCountry,
        'F-0330': bangladeshAddress ? divisionCode(snapshot.division) : null,
        'F-0331': bangladeshAddress ? districtCode(snapshot.district) : null,
        'F-0334': textOrNull(snapshot.postalCode),
        'F-0335': textOrNull(snapshot.addressLine),
      },
    },
    {
      formId: 'FM04',
      fields: {
        'F-0091': textOrNull(snapshot.employerLegalName),
        'F-0122': textOrNull(snapshot.employerRegistrationNumber),
        'F-0244': textOrNull(snapshot.employerTaxIdentifier),
        'F-0123': textOrNull(snapshot.employerRegisteredAddress),
        'F-0137': textOrNull(snapshot.employerContactPerson),
        'F-0139': textOrNull(snapshot.employerContactPhone),
        'F-0140': textOrNull(snapshot.employerContactEmail),
        'F-0110': textOrNull(snapshot.jobTitle),
        'F-0111': textOrNull(snapshot.monthlySalary),
        'F-0799': textOrNull(snapshot.salaryCurrency),
      },
    },
    {
      formId: 'FM05',
      fields: {
        'F-0267': textOrNull(snapshot.applicationComments),
      },
    },
  ];
}
