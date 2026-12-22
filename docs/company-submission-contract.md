# Company submission and consolidated simulated payment

## Current limitation

The connected Office API exposes intake, finalization and payment by case ID. A company profile can have many cases and does not identify one submission. A company roster cannot safely be used as a payment membership list. The fixture workflow in this change supports grouped review and simulated settlement. Connected mode continues to use explicitly individual case operations until the following backend contract is implemented and verified.

The screenshot shows FEE-v2.1 at BDT 4,500 + 650 + 350 = 5,500 per applicant. The hosted active simulated schedule inspected on 2026-12-22 was DEMO-FEE-1, BDT 1,000 + 100 = 1,100. Resolve this policy mismatch before enabling connected consolidated payment. Preserve the existing individual schedule unless an authorized policy change explicitly covers it. Never charge the browser's calculated amount.

## Required server contract

Use an explicit submission ID, company/profile pin, owner and office scope. Store ordered membership with a unique case ID and a unique applicant slot per submission. A company may have multiple submissions. Authorize every read and write with the existing active Bangladesh intake session guard. Do not infer membership from company name, current selection, or all historical company cases.

- Create/read/update a draft submission, including stable case IDs, membership, revisions, document completeness, per-case consent and authoritative fee lines in minor units. Adding or removing a draft changes the total and revision. Preserve cancelled case history.
- Finalize with expected submission revision, exact membership and per-case revision/consent. Lock the submission and cases in deterministic order. Validate every case using existing intake rules. Reject duplicate passports, stale revisions and missing consent. Lock all cases and persist the fee snapshot in one transaction. Replays return the same result.
- Create a simulated group payment from the frozen membership and fee snapshot. Store a unique group order and one allocation to each case and its existing individual order. Return the submission reference, all case IDs, line items, currency and total. Verify sum of allocations equals the group total.
- Simulate success, pending and failure with a request key bound to the full request. Serialize competing attempts. A pending attempt must be resolved or cancelled before retry. Failure/cancellation issues no receipts or handoffs. Successful settlement commits all case allocations exactly once, issues separate receipts and invokes the existing per-case payment and downstream processing. Preserve independent Serbia cases and case-scoped Citizen access. Replays return the original result; conflicting request keys fail.
- Prevent individual payment or membership mutations from bypassing a locked group. Return explicit stale, pending, conflict and unauthorized errors. Keep individual walk-in flow unchanged.

## Acceptance before connected enablement

Run hosted SQL/API and Admin browser acceptance for one, two (Nasrin and Awlad), and at least three applicants. Add/remove before lock, review/edit each, invalidate consent after edits, reject missing consent and duplicate identity, and verify the exact frozen fee total. Exercise pending, cancellation, failure, retry, duplicate requests and concurrent settlement. Confirm one receipt per case, correct statuses, case isolation, and independent Serbia handoff. Bind evidence to the exact API and Admin versions.
