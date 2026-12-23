export interface CompanyRegistryFormValues {
  legalName: string;
  registrationCode: string;
  tradeLicenseNumber: string;
  recruitingLicenseNumber: string;
  contactPerson: string;
  contactEmail: string;
  contactPhone: string;
  address: string;
  district: string;
}

export type CompanyRegistryFieldErrors = Partial<
  Record<keyof CompanyRegistryFormValues, 'required' | 'emailInvalid' | 'phoneInvalid'>
>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateCompanyRegistryForm(
  form: CompanyRegistryFormValues,
): CompanyRegistryFieldErrors {
  const errors: CompanyRegistryFieldErrors = {};
  const requiredKeys: (keyof CompanyRegistryFormValues)[] = [
    'legalName',
    'registrationCode',
    'tradeLicenseNumber',
    'recruitingLicenseNumber',
    'contactPerson',
    'contactEmail',
    'contactPhone',
    'district',
    'address',
  ];

  for (const key of requiredKeys) {
    if (!form[key].trim()) {
      errors[key] = 'required';
    }
  }

  const email = form.contactEmail.trim();
  if (email && !EMAIL_PATTERN.test(email)) {
    errors.contactEmail = 'emailInvalid';
  }

  const digits = form.contactPhone.replace(/[^0-9]/g, '');
  if (form.contactPhone.trim() && digits.length < 6) {
    errors.contactPhone = 'phoneInvalid';
  }

  return errors;
}

export function hasCompanyRegistryErrors(errors: CompanyRegistryFieldErrors): boolean {
  return Object.keys(errors).length > 0;
}
