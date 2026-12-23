import type { BangladeshIntakeRole, BangladeshIntakeRow, OfficeApiClient } from './office-client.mjs';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function readBangladeshIntakeQueue(
  client: Pick<OfficeApiClient, 'bdIntakeQueue'>, role: BangladeshIntakeRole, search: string,
): Promise<BangladeshIntakeRow[]> {
  const rows: BangladeshIntakeRow[] = [];
  const seen = new Set<string>();
  let after: string | undefined;
  do {
    const page = (await client.bdIntakeQueue(role, { search, after })).data;
    if (!page || !Array.isArray(page.items) || page.items.some(row =>
      !uuid.test(row.caseId) || !Number.isSafeInteger(row.revision) ||
      typeof row.reference !== 'string' || typeof row.applicantName !== 'string' ||
      typeof row.status !== 'string' || typeof row.paid !== 'boolean' ||
      typeof row.recordedAt !== 'string' || Number.isNaN(Date.parse(row.recordedAt)))) throw Error('INVALID_RESPONSE');
    rows.push(...page.items);
    if (page.nextCursor !== null && (!uuid.test(page.nextCursor) || seen.has(page.nextCursor))) throw Error('INVALID_RESPONSE');
    after = page.nextCursor ?? undefined;
    if (after) seen.add(after);
  } while (after);
  // The server cursor is ordered by ID. Present the complete result newest first.
  return rows.sort((a,b)=>Date.parse(b.recordedAt)-Date.parse(a.recordedAt));
}
