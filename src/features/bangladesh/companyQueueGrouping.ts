import type { BangladeshIntakeRow } from '../../api/office/office-client.mjs';

export type CompanyQueueRow = BangladeshIntakeRow & { applicants: BangladeshIntakeRow[] };

export function groupCompanyQueue(rows: readonly BangladeshIntakeRow[], search = ''): CompanyQueueRow[] {
  const groups = new Map<string, BangladeshIntakeRow[]>();
  for (const row of rows) {
    // Legacy cases without a submission ID are independent applications.
    const key = row.submissionId ? 'submission:' + row.submissionId : 'case:' + row.caseId;
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  const query = search.trim().toLocaleLowerCase();
  return Array.from(groups.values()).flatMap(applicants => {
    if (query && !applicants.some(row =>
      [row.reference, row.applicantName, row.companyName ?? ''].some(value => value.toLocaleLowerCase().includes(query)))) return [];
    const first = applicants.find(row => row.caseId === row.submissionId) ?? applicants[0];
    const statuses = new Set(applicants.map(row => row.status));
    return [{...first, applicants, paid: applicants.every(row => row.paid),
      status: statuses.size === 1 ? first.status : 'MIXED'}];
  });
}
