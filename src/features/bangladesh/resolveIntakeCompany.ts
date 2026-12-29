import type { OfficeCompany } from '../../api/office/office-client.mjs';

export async function resolveIntakeCompany(
  companyId: string,
  selected: OfficeCompany | null,
  list: (after?: string) => Promise<OfficeCompany[]>,
): Promise<OfficeCompany> {
  if (selected?.id === companyId) return selected;
  let after: string | undefined;
  const seen = new Set<string>();
  while (true) {
    const rows = await list(after);
    const match = rows.find(row => row.id === companyId);
    if (match) return match;
    if (rows.length < 20) throw Error('COMPANY_NOT_FOUND');
    const next = rows[rows.length - 1].id;
    if (seen.has(next)) throw Error('INVALID_RESPONSE');
    seen.add(next);
    after = next;
  }
}
