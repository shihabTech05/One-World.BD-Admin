import type { StaffRole } from './types';

export type OperationIntegrationStatus =
  | 'CONTRACT_READY_DEV_FIXTURE'
  | 'API_INTEGRATED'
  | 'BACKEND_PENDING';

export type HostedVerificationStatus = 'BLOCKED_BACKEND_404' | 'UNVERIFIED';
export type OperationTransportType = 'MANAGED_AUTH' | 'HTTP_API' | 'BINARY_STREAM';
export type OperationOfficeScope = 'GLOBAL' | 'BD' | 'RS' | 'BD_RS';
export type LocalVerificationStatus = 'PASS' | 'IMPLEMENTED';

export interface ApiOperationSpec {
  operationId: string;
  screenIds: string[];
  formIds: string[];
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  route: string;
  roles: StaffRole[];
  summary: string;
  status: OperationIntegrationStatus;
  transportType?: OperationTransportType;
  officeScope?: OperationOfficeScope;
  requestSchema?: string;
  responseSchema?: string;
  sqlDependency?: string;
  localVerification?: LocalVerificationStatus;
  runtimeValidated?: boolean;
  revisionGuarded?: boolean;
  idempotent?: boolean;
  hostedVerification?: HostedVerificationStatus;
}

const ALL_STAFF_ROLES: StaffRole[] = [
  'BD_INTAKE',
  'BD_REVIEWER',
  'BD_LEAD',
  'RS_INTAKE',
  'RS_LEAD',
  'RS_INSPECTOR',
  'RS_DECIDER',
  'RS_RELEASER',
  'SUPER_ADMIN',
];

const RUNTIME_VALIDATED_OPS = new Set([
  'A74',
  'A76',
  'A77',
  'A78',
  'A01',
  'A02',
  'A03',
  'A04',
  'A05',
  'A06',
  'A07',
  'A08',
  'A09',
  'A10',
  'A11',
  'A12',
  'A14',
  'A17',
  'A21',
  'A22',
  'A23',
  'A24',
  'A25',
  'A26',
  'A28',
  'A29',
  'A50',
  'A62',
  'A68',
  'A70',
  'A71',
  'A80',
  'A83',
]);

const REVISION_GUARDED_OPS = new Set([
  'A02',
  'A03',
  'A08',
  'A22',
  'A23',
  'A24',
  'A25',
  'A26',
  'A28',
  'A29',
  'A30',
  'A32',
  'A33',
  'A34',
  'A35',
  'A37',
  'A38',
  'A40',
  'A41',
  'A42',
  'A44',
  'A47',
  'A48',
  'A54',
  'A57',
  'A58',
  'A59',
  'A84',
  'OW13-A10',
]);

const IDEMPOTENT_OPS = new Set([
  'A01',
  'A04',
  'A05',
  'A08',
  'A09',
  'A10',
  'A11',
  'A29',
  'A30',
  'A40',
  'A42',
  'A45',
  'A47',
  'A52',
  'A57',
]);

/**
 * Canonical Admin-Applicable API Operation Registry (FINAL R3 / V2.0 FINAL).
 * Every Admin-applicable operation is listed individually (no grouped shorthand labels)
 * and reconciled to the exact FINAL R3 route contracts.
 * Excludes backend-internal workers (A13, A43, A55, A81, A82) and applicant-only routes.
 *
 * Status honesty (D13):
 * - API_INTEGRATED: frontend executes the real HTTP contract with strict envelope + runtime schema validation.
 * - CONTRACT_READY_DEV_FIXTURE: frontend executes the HTTP contract in connected mode and supports dev fixtures;
 *   operation-specific DTO validation belongs to B03/B04 phases.
 * - hostedVerification: BLOCKED_BACKEND_404 because canonical production endpoint /functions/v1/owbd-api returns HTTP 404.
 */
const RAW_OPERATIONS_REGISTRY: readonly Omit<
  ApiOperationSpec,
  'runtimeValidated' | 'revisionGuarded' | 'idempotent' | 'hostedVerification'
>[] = [
  // Authentication & Session (B01)
  {
    operationId: 'A74',
    screenIds: ['SC20'],
    formIds: [],
    method: 'POST',
    route: '/auth/staff/sign-in',
    roles: ALL_STAFF_ROLES,
    summary: 'Managed staff sign-in with verified credentials (no mandatory MFA/device/IP gate per FINAL R3)',
    status: 'API_INTEGRATED',
  },
  {
    operationId: 'A76',
    screenIds: ['SC20'],
    formIds: [],
    method: 'POST',
    route: '/auth/staff/session',
    roles: ALL_STAFF_ROLES,
    summary: 'Validate active managed staff role, office, and session scope',
    status: 'API_INTEGRATED',
  },
  {
    operationId: 'A77',
    screenIds: ['SC20'],
    formIds: [],
    method: 'POST',
    route: '/auth/sign-out',
    roles: ALL_STAFF_ROLES,
    summary: 'Authoritative managed sign-out revoking session and active file grants',
    status: 'API_INTEGRATED',
  },
  {
    operationId: 'A78',
    screenIds: ['SC20'],
    formIds: [],
    method: 'GET',
    route: '/session/access',
    roles: ALL_STAFF_ROLES,
    summary: 'Restore and verify current authorized staff session, roles, and workspaces',
    status: 'API_INTEGRATED',
  },

  // Bangladesh Assisted Intake & Shared Case/File Operations (B02)
  {
    operationId: 'A01',
    screenIds: ['SC06'],
    formIds: ['FM02'],
    method: 'POST',
    route: '/cases',
    roles: ['BD_INTAKE', 'BD_LEAD'],
    summary: 'Create Bangladesh-assisted draft case using identical Citizen schema',
    status: 'API_INTEGRATED',
  },
  {
    operationId: 'A02',
    screenIds: ['SC06', 'SC07', 'SC08', 'SC09'],
    formIds: ['FM02', 'FM03', 'FM04', 'FM05'],
    method: 'PATCH',
    route: '/cases/{caseId}/draft',
    roles: ['BD_INTAKE', 'BD_LEAD'],
    summary: 'Save typed assisted draft form step with optimistic revision check',
    status: 'API_INTEGRATED',
  },
  {
    operationId: 'A03',
    screenIds: ['SC06', 'SC10'],
    formIds: ['FM32'],
    method: 'POST',
    route: '/cases/{caseId}/cancel',
    roles: ['BD_INTAKE', 'BD_LEAD'],
    summary: 'Cancel eligible assisted draft application with optional reason',
    status: 'API_INTEGRATED',
  },
  {
    operationId: 'A04',
    screenIds: ['SC07', 'SC09', 'SC30', 'SC31', 'SC32'],
    formIds: ['FM03', 'FM05', 'FM18'],
    method: 'POST',
    route: '/uploads/stage',
    roles: ['BD_INTAKE', 'BD_REVIEWER', 'BD_LEAD', 'RS_LEAD', 'RS_INSPECTOR', 'RS_DECIDER'],
    summary: 'Stage authorized document or inspection evidence upload with complete 64-char SHA-256 digest and real binary upload',
    status: 'API_INTEGRATED',
  },
  {
    operationId: 'A05',
    screenIds: ['SC07', 'SC09', 'SC30', 'SC31', 'SC32'],
    formIds: ['FM03', 'FM05', 'FM18'],
    method: 'POST',
    route: '/uploads/{stageId}/attach',
    roles: ['BD_INTAKE', 'BD_REVIEWER', 'BD_LEAD', 'RS_LEAD', 'RS_INSPECTOR', 'RS_DECIDER'],
    summary: 'Attach verified staged upload to exact case, review, or inspection slot',
    status: 'API_INTEGRATED',
  },
  {
    operationId: 'A06',
    screenIds: ['SC07', 'SC09', 'SC30', 'SC31', 'SC32'],
    formIds: ['FM03', 'FM05', 'FM18'],
    method: 'DELETE',
    route: '/uploads/{linkId}',
    roles: ['BD_INTAKE', 'BD_REVIEWER', 'BD_LEAD', 'RS_LEAD', 'RS_INSPECTOR', 'RS_DECIDER'],
    summary: 'Remove editable working file link while leaving locked versions immutable',
    status: 'API_INTEGRATED',
  },
  {
    operationId: 'A07',
    screenIds: ['SC10'],
    formIds: ['FM06'],
    method: 'GET',
    route: '/cases/{caseId}/preview',
    roles: ['BD_INTAKE', 'BD_LEAD'],
    summary: 'Load canonical read-only application snapshot preview before lock',
    status: 'API_INTEGRATED',
  },
  {
    operationId: 'A08',
    screenIds: ['SC10'],
    formIds: ['FM06'],
    method: 'POST',
    route: '/cases/{caseId}/finalize',
    roles: ['BD_INTAKE', 'BD_LEAD'],
    summary: 'Finalize and lock assisted application version with versioned consent',
    status: 'API_INTEGRATED',
  },
  {
    operationId: 'A09',
    screenIds: ['SC11'],
    formIds: ['FM07'],
    method: 'POST',
    route: '/payments/{caseId}/order',
    roles: ['BD_INTAKE', 'BD_LEAD'],
    summary: 'Create payment order pinned to locked application version and fee schedule',
    status: 'API_INTEGRATED',
  },
  {
    operationId: 'A10',
    screenIds: ['SC11', 'SC12'],
    formIds: ['FM07'],
    method: 'POST',
    route: '/orders/{orderId}/simulate',
    roles: ['BD_INTAKE', 'BD_LEAD'],
    summary: 'Execute approved internal simulated payment attempt by channel/group/method',
    status: 'API_INTEGRATED',
  },
  {
    operationId: 'A11',
    screenIds: ['SC12'],
    formIds: ['FM07'],
    method: 'POST',
    route: '/attempts/{attemptId}/cancel',
    roles: ['BD_INTAKE', 'BD_LEAD'],
    summary: 'Cancel pending simulated payment attempt',
    status: 'API_INTEGRATED',
  },
  {
    operationId: 'A12',
    screenIds: ['SC12'],
    formIds: ['FM07'],
    method: 'GET',
    route: '/orders/{orderId}/status',
    roles: ['BD_INTAKE', 'BD_LEAD'],
    summary: 'Retrieve authoritative payment order and settlement status',
    status: 'API_INTEGRATED',
  },
  {
    operationId: 'A14',
    screenIds: ['SC13', 'SC53'],
    formIds: [],
    method: 'GET',
    route: '/cases/{caseId}/receipt',
    roles: ['BD_INTAKE', 'BD_REVIEWER', 'BD_LEAD'],
    summary: 'Retrieve committed read-only payment receipt artifact',
    status: 'API_INTEGRATED',
  },
  {
    operationId: 'A17',
    screenIds: ['SC22', 'SC27'],
    formIds: [],
    method: 'GET',
    route: '/cases/{caseId}',
    roles: ['BD_INTAKE', 'BD_REVIEWER', 'BD_LEAD', 'RS_INTAKE', 'RS_LEAD', 'RS_INSPECTOR', 'RS_DECIDER', 'RS_RELEASER'],
    summary: 'Retrieve role-safe canonical case snapshot projection',
    status: 'API_INTEGRATED',
  },

  // Bangladesh Office Operations (B02)
  {
    operationId: 'A21',
    screenIds: ['SC21', 'OW13-S10'],
    formIds: [],
    method: 'GET',
    route: '/bd/queue',
    roles: ['BD_INTAKE', 'BD_REVIEWER', 'BD_LEAD'],
    summary: 'Authorized Bangladesh Office queue with source, company, routing, and status filters',
    status: 'API_INTEGRATED',
  },
  {
    operationId: 'A22',
    screenIds: ['SC24'],
    formIds: ['FM14'],
    method: 'POST',
    route: '/bd/reviews/{reviewId}/assign',
    roles: ['BD_LEAD'],
    summary: 'Assign Bangladesh review officer with mandatory reason and revision check',
    status: 'API_INTEGRATED',
  },
  {
    operationId: 'A23',
    screenIds: ['SC24', 'SC29'],
    formIds: [],
    method: 'POST',
    route: '/reviews/{reviewId}/evidence',
    roles: ['BD_REVIEWER', 'BD_LEAD', 'RS_LEAD'],
    summary: 'Record structured 10-category evidence review verification item',
    status: 'API_INTEGRATED',
  },
  {
    operationId: 'A24',
    screenIds: ['SC24', 'SC29'],
    formIds: ['FM09', 'FM10', 'FM11', 'FM12'],
    method: 'POST',
    route: '/reviews/{reviewId}/checks',
    roles: ['BD_REVIEWER', 'BD_LEAD', 'RS_LEAD'],
    summary: 'Save FM09 document check, FM10 identity check, FM11 employer check, or FM12 summary',
    status: 'API_INTEGRATED',
  },
  {
    operationId: 'A25',
    screenIds: ['SC24'],
    formIds: [],
    method: 'POST',
    route: '/bd/reviews/{reviewId}/state',
    roles: ['BD_REVIEWER', 'BD_LEAD'],
    summary: 'Complete Bangladesh review or authorize lead reopening before Serbia receipt',
    status: 'API_INTEGRATED',
  },
  {
    operationId: 'A26',
    screenIds: ['SC24', 'SC29'],
    formIds: ['FM15'],
    method: 'POST',
    route: '/reviews/{reviewId}/requests',
    roles: ['BD_REVIEWER', 'BD_LEAD', 'RS_LEAD', 'RS_INSPECTOR', 'RS_DECIDER'],
    summary: 'Issue structured FM15 evidence request to applicant',
    status: 'API_INTEGRATED',
  },
  {
    operationId: 'A28',
    screenIds: ['SC24', 'SC29'],
    formIds: [],
    method: 'POST',
    route: '/requests/{requestId}/resolve',
    roles: ['BD_REVIEWER', 'BD_LEAD', 'RS_LEAD', 'RS_INSPECTOR', 'RS_DECIDER'],
    summary: 'Review applicant evidence response and commit resolution disposition',
    status: 'API_INTEGRATED',
  },
  {
    operationId: 'A29',
    screenIds: ['SC23'],
    formIds: ['FM13'],
    method: 'POST',
    route: '/handoff/{caseId}',
    roles: ['BD_REVIEWER', 'BD_LEAD'],
    summary: 'Commit eligible paid locked case handoff to Serbia Office (idempotent)',
    status: 'API_INTEGRATED',
  },
  {
    operationId: 'A68',
    screenIds: ['SC22', 'SC24'],
    formIds: [],
    method: 'GET',
    route: '/reviews/{reviewId}',
    roles: ['BD_REVIEWER', 'BD_LEAD', 'RS_LEAD'],
    summary: 'Fetch assigned office review details, evidence checks, and requests',
    status: 'API_INTEGRATED',
  },
  {
    operationId: 'A70',
    screenIds: ['SC24', 'SC29'],
    formIds: [],
    method: 'GET',
    route: '/cases/{caseId}/requests',
    roles: ['BD_REVIEWER', 'BD_LEAD', 'RS_LEAD', 'RS_INSPECTOR', 'RS_DECIDER'],
    summary: 'List structured action requests and applicant responses for scoped case',
    status: 'API_INTEGRATED',
  },
  {
    operationId: 'A83',
    screenIds: ['SC53'],
    formIds: [],
    method: 'GET',
    route: '/bd/cases/{caseId}/payments',
    roles: ['BD_INTAKE', 'BD_REVIEWER', 'BD_LEAD'],
    summary: 'Read-only committed payment attempts, orders, and receipts for Bangladesh case',
    status: 'API_INTEGRATED',
  },

  // Serbia Office Operations (B03)
  {
    operationId: 'A30',
    screenIds: ['SC25', 'SC27'],
    formIds: [],
    method: 'POST',
    route: '/handoff/{transferId}/receive',
    roles: ['RS_INTAKE', 'RS_LEAD'],
    summary: 'Acknowledge receipt of transferred paid Bangladesh case into Serbia queue',
    status: 'CONTRACT_READY_DEV_FIXTURE',
  },
  {
    operationId: 'A31',
    screenIds: ['SC25', 'SC26', 'OW13-S11'],
    formIds: [],
    method: 'GET',
    route: '/rs/queue',
    roles: ['RS_INTAKE', 'RS_LEAD', 'RS_INSPECTOR', 'RS_DECIDER', 'RS_RELEASER'],
    summary: 'Authorized Serbia Office queue with verified employer grouping and separate company filter',
    status: 'CONTRACT_READY_DEV_FIXTURE',
  },
  {
    operationId: 'A32',
    screenIds: ['SC26', 'SC27'],
    formIds: [],
    method: 'POST',
    route: '/rs/cases/{caseId}/link-employer',
    roles: ['RS_LEAD'],
    summary: 'Link case to verified Serbian employer identity backed by registry evidence check',
    status: 'CONTRACT_READY_DEV_FIXTURE',
  },
  {
    operationId: 'A33',
    screenIds: ['SC27'],
    formIds: ['FM14'],
    method: 'POST',
    route: '/rs/cases/{caseId}/assign',
    roles: ['RS_LEAD'],
    summary: 'Assign Serbia officer by authorized role and duty (inspector/decider/releaser)',
    status: 'CONTRACT_READY_DEV_FIXTURE',
  },
  {
    operationId: 'A34',
    screenIds: ['SC27'],
    formIds: [],
    method: 'POST',
    route: '/rs/cases/{caseId}/start',
    roles: ['RS_INTAKE', 'RS_INSPECTOR', 'RS_LEAD'],
    summary: 'Commence Serbia case processing and initialize draft inspection attempt',
    status: 'CONTRACT_READY_DEV_FIXTURE',
  },
  {
    operationId: 'A35',
    screenIds: ['SC28'],
    formIds: [],
    method: 'POST',
    route: '/rs/cases/{caseId}/sites',
    roles: ['RS_LEAD'],
    summary: 'Create separate workplace or accommodation site version with provenance',
    status: 'CONTRACT_READY_DEV_FIXTURE',
  },
  {
    operationId: 'A36',
    screenIds: ['SC28', 'SC30'],
    formIds: [],
    method: 'GET',
    route: '/rs/cases/{caseId}/sites',
    roles: ['RS_LEAD', 'RS_INSPECTOR'],
    summary: 'List versioned workplace and accommodation sites for case and verified employer',
    status: 'CONTRACT_READY_DEV_FIXTURE',
  },
  {
    operationId: 'A84',
    screenIds: ['SC28'],
    formIds: [],
    method: 'POST',
    route: '/rs/cases/{caseId}/sites/{siteId}/revise',
    roles: ['RS_LEAD'],
    summary: 'Create successor site version without overwriting locked historical site snapshots',
    status: 'CONTRACT_READY_DEV_FIXTURE',
  },
  {
    operationId: 'A37',
    screenIds: ['SC30', 'SC31', 'SC32', 'SC33'],
    formIds: ['FM16', 'FM17', 'FM18'],
    method: 'PATCH',
    route: '/inspections/{attemptId}',
    roles: ['RS_INSPECTOR'],
    summary: 'Save inspection header (FM16), 30 criterion outcomes (FM17), and findings (FM18)',
    status: 'CONTRACT_READY_DEV_FIXTURE',
  },
  {
    operationId: 'A38',
    screenIds: ['SC30', 'SC31', 'SC32'],
    formIds: ['FM19'],
    method: 'POST',
    route: '/inspections/{attemptId}/access',
    roles: ['RS_INSPECTOR'],
    summary: 'Record separate FM19 area site access outcome and actual Europe/Belgrade visit time',
    status: 'CONTRACT_READY_DEV_FIXTURE',
  },
  {
    operationId: 'A39',
    screenIds: ['SC34'],
    formIds: [],
    method: 'GET',
    route: '/inspections/{attemptId}/preview',
    roles: ['RS_INSPECTOR', 'RS_LEAD', 'RS_DECIDER'],
    summary: 'Retrieve authoritative inspection validation summary and historical attempt preview',
    status: 'CONTRACT_READY_DEV_FIXTURE',
  },
  {
    operationId: 'A79',
    screenIds: ['SC30', 'SC34'],
    formIds: [],
    method: 'GET',
    route: '/cases/{caseId}/inspection',
    roles: ['RS_INSPECTOR', 'RS_LEAD', 'RS_DECIDER', 'RS_RELEASER'],
    summary: 'Retrieve current inspection attempt, findings, access events, and prior attempt history',
    status: 'CONTRACT_READY_DEV_FIXTURE',
  },
  {
    operationId: 'A40',
    screenIds: ['SC34'],
    formIds: [],
    method: 'POST',
    route: '/inspections/{attemptId}/lock',
    roles: ['RS_INSPECTOR', 'RS_LEAD'],
    summary: 'Lock validated 30-criterion inspection attempt preventing further direct edits',
    status: 'CONTRACT_READY_DEV_FIXTURE',
  },
  {
    operationId: 'A41',
    screenIds: ['SC34'],
    formIds: ['FM14'],
    method: 'POST',
    route: '/inspections/{attemptId}/reinspect',
    roles: ['RS_LEAD'],
    summary: 'Initiate authorized reinspection attempt preserving predecessor locked history',
    status: 'CONTRACT_READY_DEV_FIXTURE',
  },
  {
    operationId: 'A42',
    screenIds: ['SC36'],
    formIds: ['FM20'],
    method: 'POST',
    route: '/decisions',
    roles: ['RS_DECIDER'],
    summary: 'Submit individual case decision bound to locked inspection attempt',
    status: 'CONTRACT_READY_DEV_FIXTURE',
  },
  {
    operationId: 'A69',
    screenIds: ['SC36', 'SC37'],
    formIds: [],
    method: 'GET',
    route: '/cases/{caseId}/decision',
    roles: ['RS_DECIDER', 'RS_RELEASER', 'RS_LEAD'],
    summary: 'Retrieve staff-only decision context and automated positive-only evaluation',
    status: 'CONTRACT_READY_DEV_FIXTURE',
  },
  {
    operationId: 'A44',
    screenIds: ['SC37'],
    formIds: [],
    method: 'POST',
    route: '/decisions/{caseId}/veto',
    roles: ['RS_LEAD', 'RS_DECIDER'],
    summary: 'Veto positive-only automated approval evaluation with mandatory reason',
    status: 'CONTRACT_READY_DEV_FIXTURE',
  },
  {
    operationId: 'A45',
    screenIds: ['SC38'],
    formIds: [],
    method: 'POST',
    route: '/reports/render',
    roles: ['RS_RELEASER'],
    summary: 'Trigger backend rendering of canonical ten-section EN/BN verification report artifact',
    status: 'CONTRACT_READY_DEV_FIXTURE',
  },
  {
    operationId: 'A46',
    screenIds: ['SC38'],
    formIds: [],
    method: 'GET',
    route: '/reports/{reportId}/preview',
    roles: ['RS_RELEASER'],
    summary: 'Preview private backend-rendered report artifact before release',
    status: 'CONTRACT_READY_DEV_FIXTURE',
  },
  {
    operationId: 'A86',
    screenIds: ['SC38'],
    formIds: ['FM21'],
    method: 'GET',
    route: '/cases/{caseId}/report-preview-context',
    roles: ['RS_RELEASER'],
    summary: 'Retrieve draft EN/BN publishable explanation context for release verification',
    status: 'CONTRACT_READY_DEV_FIXTURE',
  },
  {
    operationId: 'A47',
    screenIds: ['SC38', 'SC52'],
    formIds: ['FM21'],
    method: 'POST',
    route: '/reports/{reportId}/release',
    roles: ['RS_RELEASER'],
    summary: 'Release canonical EN/BN verification report bound to decision and content hash',
    status: 'CONTRACT_READY_DEV_FIXTURE',
  },
  {
    operationId: 'A48',
    screenIds: ['SC38'],
    formIds: [],
    method: 'POST',
    route: '/reports/{reportId}/withdraw',
    roles: ['RS_RELEASER'],
    summary: 'Withdraw released report with mandatory reason and immediate status sync',
    status: 'CONTRACT_READY_DEV_FIXTURE',
  },
  {
    operationId: 'A80',
    screenIds: ['SC22', 'SC38'],
    formIds: [],
    method: 'GET',
    route: '/cases/{caseId}/released-report',
    roles: ['BD_REVIEWER', 'BD_LEAD', 'RS_INTAKE', 'RS_LEAD', 'RS_INSPECTOR', 'RS_DECIDER', 'RS_RELEASER'],
    summary: 'Read authorized current released verification report projection and withdrawal state',
    status: 'API_INTEGRATED',
  },
  {
    operationId: 'A50',
    screenIds: ['SC22', 'SC38', 'SC53'],
    formIds: [],
    method: 'POST',
    route: '/files/{fileId}/grant',
    roles: ALL_STAFF_ROLES,
    summary: 'Issue session-bound opaque file grant (<=5 min) after authorization check',
    status: 'API_INTEGRATED',
  },
  {
    operationId: 'A71',
    screenIds: ['SC22', 'SC38', 'SC53'],
    formIds: [],
    method: 'GET',
    route: '/files/grants/{opaqueToken}',
    roles: ALL_STAFF_ROLES,
    summary: 'Redeem session-bound opaque grant to stream authorized document or report bytes',
    status: 'API_INTEGRATED',
  },
  {
    operationId: 'A51',
    screenIds: ['SC39'],
    formIds: [],
    method: 'GET',
    route: '/cases/{caseId}/distribution',
    roles: ['RS_RELEASER', 'RS_LEAD', 'SUPER_ADMIN'],
    summary: 'Read six-category report distribution ledger from authoritative delivery events',
    status: 'CONTRACT_READY_DEV_FIXTURE',
  },
  {
    operationId: 'A52',
    screenIds: ['SC39'],
    formIds: [],
    method: 'POST',
    route: '/distribution/{deliveryId}/retry',
    roles: ['RS_LEAD', 'RS_RELEASER', 'SUPER_ADMIN'],
    summary: 'Retry eligible failed report delivery attempt',
    status: 'CONTRACT_READY_DEV_FIXTURE',
  },
  {
    operationId: 'A53',
    screenIds: ['SC41', 'SC44'],
    formIds: [],
    method: 'GET',
    route: '/escalations',
    roles: ['RS_LEAD', 'RS_DECIDER', 'SUPER_ADMIN'],
    summary: 'Dedicated server-derived aging and escalation register (Europe/Belgrade calendar)',
    status: 'CONTRACT_READY_DEV_FIXTURE',
  },
  {
    operationId: 'A54',
    screenIds: ['SC41', 'SC44'],
    formIds: [],
    method: 'POST',
    route: '/escalations/{taskId}/ack',
    roles: ['RS_LEAD', 'SUPER_ADMIN'],
    summary: 'Acknowledge escalation task with optimistic revision check and audit trail',
    status: 'CONTRACT_READY_DEV_FIXTURE',
  },

  // Super Admin Governance, Corrections, Policies, Reference & CMS (B04)
  {
    operationId: 'A56',
    screenIds: ['SC45'],
    formIds: ['FM22'],
    method: 'POST',
    route: '/admin/corrections/{recordId}/preview',
    roles: ['SUPER_ADMIN'],
    summary: 'Preview allowlisted locked-record correction diff, digest, and server-derived impact',
    status: 'CONTRACT_READY_DEV_FIXTURE',
  },
  {
    operationId: 'A57',
    screenIds: ['SC45'],
    formIds: ['FM22'],
    method: 'POST',
    route: '/admin/corrections/{recordId}/revise',
    roles: ['SUPER_ADMIN'],
    summary: 'Commit allowlisted revision bound to preview digest, expected revision, and mandatory reason',
    status: 'CONTRACT_READY_DEV_FIXTURE',
  },
  {
    operationId: 'A58',
    screenIds: ['SC42'],
    formIds: ['FM26'],
    method: 'POST',
    route: '/admin/access/{subjectId}',
    roles: ['SUPER_ADMIN'],
    summary: 'Manage staff account lifecycle and office role grants without self-escalation',
    status: 'CONTRACT_READY_DEV_FIXTURE',
  },
  {
    operationId: 'OW13-A10',
    screenIds: ['SC42'],
    formIds: [],
    method: 'POST',
    route: '/companies/{companyId}/membership/action',
    roles: ['SUPER_ADMIN'],
    summary: 'Authorized company representative recovery or revocation with verified authority evidence',
    status: 'CONTRACT_READY_DEV_FIXTURE',
  },
  {
    operationId: 'A59',
    screenIds: ['SC46', 'SC47'],
    formIds: ['FM23', 'FM24', 'FM25', 'FM30', 'FM31'],
    method: 'POST',
    route: '/admin/policies/{policyId}/version',
    roles: ['SUPER_ADMIN'],
    summary: 'Stage, validate, activate, or retire typed policies and working calendar versions',
    status: 'CONTRACT_READY_DEV_FIXTURE',
  },
  {
    operationId: 'A60',
    screenIds: ['SC44', 'SC50'],
    formIds: [],
    method: 'GET',
    route: '/admin/activity',
    roles: ['SUPER_ADMIN'],
    summary: 'Purpose-limited read-only redacted operational audit activity ledger',
    status: 'CONTRACT_READY_DEV_FIXTURE',
  },
  {
    operationId: 'A62',
    screenIds: ['SC07', 'SC08', 'SC48'],
    formIds: [],
    method: 'GET',
    route: '/reference/{set}',
    roles: ALL_STAFF_ROLES,
    summary: 'Read published bilingual reference datasets (countries, BD divisions/districts, FM05 slots, municipalities)',
    status: 'API_INTEGRATED',
  },
  {
    operationId: 'A63',
    screenIds: ['SC49'],
    formIds: ['FM29'],
    method: 'POST',
    route: '/admin/content',
    roles: ['SUPER_ADMIN'],
    summary: 'Create, edit, publish, or archive bilingual Citizen wellbeing CMS content',
    status: 'CONTRACT_READY_DEV_FIXTURE',
  },
  {
    operationId: 'A64',
    screenIds: ['SC48'],
    formIds: ['FM28'],
    method: 'POST',
    route: '/admin/reference',
    roles: ['SUPER_ADMIN'],
    summary: 'Stage, publish, or retire verified bilingual reference dataset versions',
    status: 'CONTRACT_READY_DEV_FIXTURE',
  },
  {
    operationId: 'A67',
    screenIds: ['SC42', 'SC44', 'SC46', 'SC47', 'SC48', 'SC49'],
    formIds: [],
    method: 'GET',
    route: '/admin/config/{kind}',
    roles: ['SUPER_ADMIN'],
    summary: 'Retrieve allowlisted governance configuration registers (staff, policies, calendars, CMS, reference)',
    status: 'CONTRACT_READY_DEV_FIXTURE',
  },
] as const;

function inferTransportType(operationId: string): OperationTransportType {
  if (operationId === 'A74') return 'MANAGED_AUTH';
  if (operationId === 'A71') return 'BINARY_STREAM';
  return 'HTTP_API';
}

function inferOfficeScope(roles: StaffRole[]): OperationOfficeScope {
  const hasBd = roles.some((r) => r.startsWith('BD_'));
  const hasRs = roles.some((r) => r.startsWith('RS_'));
  const hasSuper = roles.includes('SUPER_ADMIN');
  if (hasSuper || (hasBd && hasRs)) return hasSuper ? 'GLOBAL' : 'BD_RS';
  if (hasBd) return 'BD';
  if (hasRs) return 'RS';
  return 'GLOBAL';
}

function inferSqlDependency(operationId: string): string {
  if (['A74', 'A76', 'A77', 'A78'].includes(operationId)) {
    return 'auth.users + staff_accounts + staff_sessions + file_grants';
  }
  if (['A04', 'A05', 'A06', 'A50', 'A71'].includes(operationId)) {
    return 'private_storage_objects + case_file_links + file_grants';
  }
  if (['A09', 'A10', 'A11', 'A12', 'A14', 'A83'].includes(operationId)) {
    return 'payment_orders + payment_attempts + payment_receipts + fee_schedules';
  }
  if (['A62', 'A64'].includes(operationId)) {
    return 'reference_datasets + reference_dataset_versions';
  }
  if (['A58', 'A59', 'A60', 'A63', 'A67', 'OW13-A10'].includes(operationId)) {
    return 'governance_policies + working_calendars + audit_activity_ledger + cms_articles';
  }
  return 'cases + case_revisions + reviews + inspections + reports + audit_events';
}

export const ADMIN_OPERATIONS_REGISTRY: readonly ApiOperationSpec[] =
  RAW_OPERATIONS_REGISTRY.map((spec) => {
    const isRuntimeValidated = RUNTIME_VALIDATED_OPS.has(spec.operationId);
    return {
      ...spec,
      transportType: inferTransportType(spec.operationId),
      officeScope: inferOfficeScope(spec.roles),
      requestSchema: `${spec.operationId}:${spec.method}:${spec.route}`,
      responseSchema: isRuntimeValidated
        ? `runtimeValidation:${spec.operationId}`
        : `ApiEnvelope:${spec.operationId}`,
      sqlDependency: inferSqlDependency(spec.operationId),
      localVerification: spec.status === 'API_INTEGRATED' ? 'PASS' : 'IMPLEMENTED',
      runtimeValidated: isRuntimeValidated,
      revisionGuarded: REVISION_GUARDED_OPS.has(spec.operationId),
      idempotent: IDEMPOTENT_OPS.has(spec.operationId),
      hostedVerification: 'BLOCKED_BACKEND_404',
    };
  });
