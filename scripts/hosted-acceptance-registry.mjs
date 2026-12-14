/**
 * Shared Canonical ADM-121 Mandatory Hosted Acceptance Journey Registry (FINAL V1.3 R3 / V4.6).
 *
 * Single authoritative source of truth consumed by BOTH:
 * - scripts/release-gate.mjs (D10 mandatory release evidence validator)
 * - scripts/hosted-acceptance-handoff.mjs (ADM-121 live hosted acceptance handoff runner)
 *
 * Every release certification MUST account for all 16 unique mandatory journey IDs
 * with explicit PASS status and actual execution evidence.
 */

export const MANDATORY_HOSTED_JOURNEYS = Object.freeze([
  Object.freeze({
    id: 'J01_MANAGED_STAFF_SIGN_IN',
    name: 'Managed staff sign-in (A74 password grant + A78 /session/access)',
    operations: ['A74', 'A78'],
    automatedByRunner: true,
  }),
  Object.freeze({
    id: 'J02_BD_WORKSPACE_ACCESS',
    name: 'Bangladesh Office authorized workspace access',
    operations: ['A78', 'A21'],
    automatedByRunner: true,
  }),
  Object.freeze({
    id: 'J03_RS_WORKSPACE_ACCESS',
    name: 'Serbia Office authorized workspace access',
    operations: ['A78', 'A31'],
    automatedByRunner: true,
  }),
  Object.freeze({
    id: 'J04_SUPER_ADMIN_ACCESS',
    name: 'Super Admin authorized workspace access',
    operations: ['A78', 'A67'],
    automatedByRunner: true,
  }),
  Object.freeze({
    id: 'J05_WRONG_OFFICE_DENIAL',
    name: 'Wrong-office workspace denial (HTTP 403 FORBIDDEN)',
    operations: ['A21', 'A31', 'A67'],
    automatedByRunner: true,
  }),
  Object.freeze({
    id: 'J06_AUTHORITATIVE_QUEUES',
    name: 'Authoritative Bangladesh and Serbia queue retrieval',
    operations: ['A21', 'A31'],
    automatedByRunner: true,
  }),
  Object.freeze({
    id: 'J07_ASSISTED_APPLICATION',
    name: 'Staff-created Bangladesh assisted application draft, preview, and finalize',
    operations: ['A01', 'A02', 'A07', 'A08'],
    automatedByRunner: false,
  }),
  Object.freeze({
    id: 'J08_PRIVATE_DOCUMENT_LIFECYCLE',
    name: 'Private document binary upload (SHA-256) and opaque grant streaming',
    operations: ['A04', 'A05', 'A50', 'A71'],
    automatedByRunner: false,
  }),
  Object.freeze({
    id: 'J09_SIMULATED_PAYMENTS',
    name: 'Approved simulated payment order, attempt, settlement, and receipt',
    operations: ['A09', 'A10', 'A12', 'A14'],
    automatedByRunner: false,
  }),
  Object.freeze({
    id: 'J10_EVIDENCE_REQUEST_RESOLUTION',
    name: 'Structured FM15 evidence request issuance and response resolution',
    operations: ['A26', 'A28'],
    automatedByRunner: false,
  }),
  Object.freeze({
    id: 'J11_CROSS_OFFICE_TRANSFER',
    name: 'Bangladesh-to-Serbia transfer handoff and Serbia receipt acknowledgement',
    operations: ['A29', 'A30'],
    automatedByRunner: false,
  }),
  Object.freeze({
    id: 'J12_SERBIA_INSPECTION_DECISION',
    name: 'Serbia employer linking, 30-criterion inspection, FM19 access, lock, and decision',
    operations: ['A32', 'A34', 'A35', 'A37', 'A38', 'A40', 'A42'],
    automatedByRunner: false,
  }),
  Object.freeze({
    id: 'J13_REPORT_RELEASE_DISTRIBUTION',
    name: 'Canonical EN/BN verification report render, preview, release, and distribution',
    operations: ['A45', 'A46', 'A47', 'A51'],
    automatedByRunner: false,
  }),
  Object.freeze({
    id: 'J14_CITIZEN_VISIBILITY_SYNC',
    name: 'Released report visibility and withdrawal status synchronization',
    operations: ['A80', 'A48'],
    automatedByRunner: false,
  }),
  Object.freeze({
    id: 'J15_LOGOUT_AND_GRANT_REVOCATION',
    name: 'Authoritative A77 file-grant revocation ({} -> { accepted: true }) and provider sign-out',
    operations: ['A77', 'A50', 'A71'],
    automatedByRunner: true,
  }),
  Object.freeze({
    id: 'J16_PERSISTENT_SQL_VERIFICATION',
    name: 'Persistent PostgreSQL relational state verification for committed workflow records',
    operations: ['A60'],
    automatedByRunner: false,
  }),
]);

export const MANDATORY_HOSTED_JOURNEY_IDS = Object.freeze(
  MANDATORY_HOSTED_JOURNEYS.map((journey) => journey.id),
);

export const MANDATORY_HOSTED_JOURNEY_SET = new Set(MANDATORY_HOSTED_JOURNEY_IDS);
