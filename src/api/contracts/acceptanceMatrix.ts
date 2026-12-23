import { ADMIN_OPERATIONS_REGISTRY, type ApiOperationSpec } from './operationsRegistry';

export type AcceptanceBatchId = 'B01' | 'B02' | 'B03' | 'B04' | 'B05' | 'B06' | 'B07';

export type EvidenceBasedStatus =
  | 'PARTIAL'
  | 'IMPLEMENTED'
  | 'VERIFIED FRONTEND'
  | 'VERIFIED CONNECTED'
  | 'FAILED'
  | 'UNVERIFIED';

export type StageStatus =
  | 'NOT_STARTED'
  | 'PARTIAL'
  | 'IMPLEMENTED'
  | 'PASS'
  | 'FAIL'
  | 'BLOCKED'
  | 'SKIPPED'
  | 'NOT_APPLICABLE';

export interface AdmAcceptanceItem {
  itemId: string;
  batch: AcceptanceBatchId;
  area: string;
  requirement: string;
  references: string;
  frontendStatus: EvidenceBasedStatus;
  connectedApiStatus: EvidenceBasedStatus;
  linkedOperationIds?: readonly string[];
  evidenceRef?: string;
  sourceStatus?: StageStatus;
  localVerificationStatus?: StageStatus;
  contractReconciliationStatus?: StageStatus;
  hostedAcceptanceStatus?: StageStatus;
  productionReleaseStatus?: StageStatus;
  defectsTracked?: string[];
  hostedBlocker?: string;
}

const HOSTED_API_BLOCKER =
  'Production endpoint /functions/v1/owbd-api returns HTTP 404 NOT_FOUND and live Supabase anon/SQL/staff credentials are not provisioned in workspace.';

const OPERATIONS_BY_ID: ReadonlyMap<string, ApiOperationSpec> = new Map(
  ADMIN_OPERATIONS_REGISTRY.map((op) => [op.operationId, op]),
);

// Backend edge function routes whose Rev29 transport/contract has not yet been confirmed against live owbd-api
const BACKEND_ROUTE_CONTRACT_PENDING = new Set(['A76']);

/**
 * Authoritative ADM-01 through ADM-122 Acceptance & Traceability Matrix (FINAL R3 / V2.2 FINAL).
 * Uses honest evidence-based status discipline (D18 / D20):
 * - No batch-wide automatic PASS assignment: contractReconciliationStatus is derived from
 *   actual ADMIN_OPERATIONS_REGISTRY operation status, runtime validator wiring, and explicit evidenceRef.
 * - Pure frontend/design/tooling items with zero API operation dependencies report NOT_APPLICABLE
 *   with explicit justification in evidenceRef.
 * - Backend 404 / unverified Edge Function contracts report PARTIAL or BLOCKED honestly.
 */
const RAW_ADM_ACCEPTANCE_MATRIX: readonly AdmAcceptanceItem[] = [
  // B01 — ADM-01–ADM-10: Auth, Session, Authorization, Config & Routing
  {
    itemId: 'ADM-01',
    batch: 'B01',
    area: 'Managed authentication',
    requirement: 'Integrate A74/A78 managed staff sign-in, reject invalid credentials/accounts, and never substitute sessionId for accessToken',
    references: 'SC20, A74, A78, managedAuthAdapter.ts',
    frontendStatus: 'VERIFIED FRONTEND',
    connectedApiStatus: 'UNVERIFIED',
    linkedOperationIds: ['A74', 'A78'],
    evidenceRef: 'b01AuthAndContracts.test.ts + v45ReleaseReadinessAndAuthClosure.test.ts (managed password grant + A78 /session/access)',
    defectsTracked: ['D01', 'D02', 'D05'],
    hostedBlocker: HOSTED_API_BLOCKER,
  },
  {
    itemId: 'ADM-02',
    batch: 'B01',
    area: 'Bearer token integration',
    requirement: 'Attach valid managed Bearer token on protected API calls, keep refreshToken volatile in memory only (D14), and reject empty or sessionId-substituted tokens',
    references: 'apiClient.ts, AuthContext.tsx, sessionSecurity.ts, A78',
    frontendStatus: 'VERIFIED FRONTEND',
    connectedApiStatus: 'UNVERIFIED',
    linkedOperationIds: ['A78'],
    evidenceRef: 'b01AuthAndContracts.test.ts + v2FinalDefectsAndPhase02.test.ts',
    defectsTracked: ['D04', 'D14'],
    hostedBlocker: HOSTED_API_BLOCKER,
  },
  {
    itemId: 'ADM-03',
    batch: 'B01',
    area: 'Session restoration',
    requirement: 'Restore and verify session on reload via A78 supporting flat/snake_case/nested A78 DTOs without discarding stored token on transient network outage',
    references: 'AuthContext.tsx, runtimeValidation.ts, LoginPage.tsx, A78',
    frontendStatus: 'VERIFIED FRONTEND',
    connectedApiStatus: 'UNVERIFIED',
    linkedOperationIds: ['A78'],
    evidenceRef: 'b01AuthAndContracts.test.ts + v2FinalDefectsAndPhase02.test.ts',
    defectsTracked: ['D01'],
    hostedBlocker: HOSTED_API_BLOCKER,
  },
  {
    itemId: 'ADM-04',
    batch: 'B01',
    area: 'Session expiry and revocation',
    requirement: 'Fail-closed expiresAt enforcement, 401/UNAUTHENTICATED/SESSION_EXPIRED/SESSION_REVOKED invalidation, active Blob URL revocation (D03), and stale request abort',
    references: 'apiClient.ts, AuthContext.tsx, sessionSecurity.ts, documentCrypto.ts',
    frontendStatus: 'VERIFIED FRONTEND',
    connectedApiStatus: 'UNVERIFIED',
    linkedOperationIds: ['A78'],
    evidenceRef: 'b01AuthAndContracts.test.ts + v2FinalDefectsAndPhase02.test.ts',
    defectsTracked: ['D03'],
    hostedBlocker: HOSTED_API_BLOCKER,
  },
  {
    itemId: 'ADM-05',
    batch: 'B01',
    area: 'Authoritative logout',
    requirement: 'Explicit logout revokes server session/grants via A77 and managed provider logout, revokes Blob URLs, aborts queries, clears local state, and surfaces localized warning if remote grant revocation fails',
    references: 'AdminShell.tsx, AuthContext.tsx, adminApi.ts, A77',
    frontendStatus: 'VERIFIED FRONTEND',
    connectedApiStatus: 'UNVERIFIED',
    linkedOperationIds: ['A77'],
    evidenceRef: 'v21FastTrackAcceptance.test.ts + v44SuperAdminClosure.test.ts + v45ReleaseReadinessAndAuthClosure.test.ts (exact A77 {} -> { accepted: boolean } + strict provider logout isolation)',
    defectsTracked: ['D03', 'D14'],
    hostedBlocker: HOSTED_API_BLOCKER,
  },
  {
    itemId: 'ADM-06',
    batch: 'B01',
    area: 'Workspace authorization',
    requirement: 'Strictly validate backend activeRole, office, and authorizedWorkspaces without local reconstruction; isolate TanStack Query keys by actor/session/workspace (D15)',
    references: 'AppRouter.tsx, AuthContext.tsx, permissions.ts, queryKeys.ts, A76',
    frontendStatus: 'VERIFIED FRONTEND',
    connectedApiStatus: 'UNVERIFIED',
    linkedOperationIds: ['A76', 'A78'],
    evidenceRef: 'b01AuthAndContracts.test.ts + v45ReleaseReadinessAndAuthClosure.test.ts + v46FinalReleaseIntegrityClosure.test.ts (A76 resolved via A78 GET /session/access projection; dedicated A76 route dependency recorded for backend owner)',
    defectsTracked: ['D01', 'D02', 'D15'],
    hostedBlocker: HOSTED_API_BLOCKER,
  },
  {
    itemId: 'ADM-07',
    batch: 'B01',
    area: 'Production login safety',
    requirement: 'Disable fixture quick-login profiles and credential prefill in production without mandatory MFA, device, or IP gates',
    references: 'LoginPage.tsx, env.ts, FINAL R3 Owner Decision',
    frontendStatus: 'VERIFIED FRONTEND',
    connectedApiStatus: 'UNVERIFIED',
    linkedOperationIds: [],
    evidenceRef: 'UI-only safety rule verified by envAndMatrix.test.ts + v23LoginRedesignAndBuild.test.ts + LoginPage.tsx',
  },
  {
    itemId: 'ADM-08',
    batch: 'B01',
    area: 'Production API configuration',
    requirement: 'Production builds fail closed on missing/candidate/unapproved API or Auth origins, enforce exact /functions/v1/owbd-api path (D24), enforce redirect:error, and pass mandatory hosted release gate (D05, D10)',
    references: 'env.ts, .env.example, apiClient.ts, scripts/release-gate.mjs, scripts/pages.mjs',
    frontendStatus: 'VERIFIED FRONTEND',
    connectedApiStatus: 'UNVERIFIED',
    linkedOperationIds: [],
    evidenceRef: 'envAndMatrix.test.ts + v21FastTrackAcceptance.test.ts + v23LoginRedesignAndBuild.test.ts (governed by env.ts, pages.mjs & release-gate.mjs)',
    defectsTracked: ['D04', 'D05', 'D10', 'D24'],
    hostedBlocker: HOSTED_API_BLOCKER,
  },
  {
    itemId: 'ADM-09',
    batch: 'B01',
    area: 'API contract reconciliation',
    requirement: 'Reconcile all 68 Admin-applicable FINAL R3 registry contracts (A01–A86, OW13-A10) with strict envelope/payload/request validation, revisions, and idempotency',
    references: 'operationsRegistry.ts, adminApi.ts, apiClient.ts, runtimeValidation.ts',
    frontendStatus: 'VERIFIED FRONTEND',
    connectedApiStatus: 'UNVERIFIED',
    linkedOperationIds: ADMIN_OPERATIONS_REGISTRY.map((op) => op.operationId),
    evidenceRef: '68/68 operations runtime-validated API_INTEGRATED with structured DTO schemas and explicit backend handoff dependencies (backend DTO/SQL/live acceptance unverified offline)',
    defectsTracked: ['D04', 'D12', 'D13', 'D21'],
    hostedBlocker: HOSTED_API_BLOCKER,
  },
  {
    itemId: 'ADM-10',
    batch: 'B01',
    area: 'Routing and refresh',
    requirement: 'Support GitHub Pages subpath basename, compiled route generation, safe deep-link login redirects, refresh/back-forward recovery, and /unauthorized guards',
    references: 'AppRouter.tsx, vite.config.ts, scripts/pages.mjs, scripts/smoke.cjs',
    frontendStatus: 'VERIFIED FRONTEND',
    connectedApiStatus: 'UNVERIFIED',
    linkedOperationIds: [],
    evidenceRef: 'Client routing requirement verified by b01AuthAndContracts.test.ts + smoke.cjs (not an API contract)',
    defectsTracked: ['D10'],
  },

  // B02 — ADM-11–ADM-30: Bangladesh Office Workflows
  {
    itemId: 'ADM-11',
    batch: 'B02',
    area: 'Bangladesh Queue',
    requirement: 'Paginated Bangladesh operations dashboard with KPI cards, localized status/source filters, and runtime-validated A21 queue payload',
    references: 'SC21, A21, BangladeshDashboardPage.tsx',
    frontendStatus: 'VERIFIED FRONTEND',
    connectedApiStatus: 'UNVERIFIED',
    linkedOperationIds: ['A21'],
    evidenceRef: 'adminApi.getBangladeshQueue + runtimeValidation + v22FunctionalJourneys test',
    defectsTracked: ['D12', 'D15', 'D17'],
    hostedBlocker: HOSTED_API_BLOCKER,
  },
  {
    itemId: 'ADM-12',
    batch: 'B02',
    area: 'Bangladesh Queue',
    requirement: 'Submitting Company grouping strip and case drill-down drawer with actor-scoped query keys',
    references: 'SC21, OwDrawer, BangladeshDashboardPage.tsx',
    frontendStatus: 'VERIFIED FRONTEND',
    connectedApiStatus: 'UNVERIFIED',
    linkedOperationIds: ['A21'],
    evidenceRef: 'adminApi.getBangladeshQueue + queryKeys.ts + BangladeshDashboardPage.tsx',
    defectsTracked: ['D15'],
    hostedBlocker: HOSTED_API_BLOCKER,
  },
  {
    itemId: 'ADM-13',
    batch: 'B02',
    area: 'Assisted Intake',
    requirement: 'Step 1 (FM02) service type, submission channel, and payment method wired to runtime-validated A01',
    references: 'SC24, FM02, A01, AssistedIntakePage.tsx',
    frontendStatus: 'VERIFIED FRONTEND',
    connectedApiStatus: 'UNVERIFIED',
    linkedOperationIds: ['A01'],
    evidenceRef: 'adminApi.saveAssistedDraft(A01) + validateCaseRecordPayload + intake journey test',
    defectsTracked: ['D12', 'D17'],
    hostedBlocker: HOSTED_API_BLOCKER,
  },
  {
    itemId: 'ADM-14',
    batch: 'B02',
    area: 'Assisted Intake',
    requirement: 'Step 2 (FM03) full applicant identity, A62-sourced cascading BD division/district (D16), and real SHA-256 portrait upload',
    references: 'SC24, FM03, A02, A62, AssistedIntakePage.tsx',
    frontendStatus: 'VERIFIED FRONTEND',
    connectedApiStatus: 'UNVERIFIED',
    linkedOperationIds: ['A02', 'A62'],
    evidenceRef: 'adminApi.getBangladeshIntakeReferenceData(A62) + saveAssistedDraft(A02) + Playwright cascading clearing',
    defectsTracked: ['D06', 'D16', 'D17'],
    hostedBlocker: HOSTED_API_BLOCKER,
  },
  {
    itemId: 'ADM-15',
    batch: 'B02',
    area: 'Assisted Intake',
    requirement: 'Conditional F-0017 other passport nationality when other passport selected',
    references: 'FM03, validation.ts, AssistedIntakePage.tsx',
    frontendStatus: 'VERIFIED FRONTEND',
    connectedApiStatus: 'UNVERIFIED',
    linkedOperationIds: [],
    evidenceRef: 'Client conditional validation rule verified by envAndMatrix.test.ts + validation.test.ts',
  },
  {
    itemId: 'ADM-16',
    batch: 'B02',
    area: 'Assisted Intake',
    requirement: 'Step 3 (FM04) employer declaration, Serbia work/accommodation details, and R7X01 toggle wired to runtime-validated A02',
    references: 'SC24, FM04, A02, AssistedIntakePage.tsx',
    frontendStatus: 'VERIFIED FRONTEND',
    connectedApiStatus: 'UNVERIFIED',
    linkedOperationIds: ['A02'],
    evidenceRef: 'adminApi.saveAssistedDraft(A02) + validateCaseRecordPayload + intake journey test',
    defectsTracked: ['D12', 'D17'],
    hostedBlocker: HOSTED_API_BLOCKER,
  },
  {
    itemId: 'ADM-17',
    batch: 'B02',
    area: 'Assisted Intake',
    requirement: 'Step 4 (FM05) real binary file uploaders (PDF/JPG/PNG ≤ 10 MiB, complete 64-char SHA-256, Rev29 A04 uploadUrl PUT, A05 attach) with A62-sourced slots and conditional POA F-0264',
    references: 'FM05, A04/A05/A06/A62, OwDocumentUploader.tsx, documentCrypto.ts',
    frontendStatus: 'VERIFIED FRONTEND',
    connectedApiStatus: 'UNVERIFIED',
    linkedOperationIds: ['A04', 'A05', 'A06', 'A62'],
    evidenceRef: 'v21FastTrackAcceptance.test.ts + Rev29 F04 stageAndAttachFile / removeFileLink journey test',
    defectsTracked: ['D06', 'D07', 'D09', 'D16'],
    hostedBlocker: HOSTED_API_BLOCKER,
  },
  {
    itemId: 'ADM-18',
    batch: 'B02',
    area: 'Assisted Intake',
    requirement: 'Step 5 (FM06) review summary, K01 mandatory declaration/consent, and draft save',
    references: 'FM06, A02/A07/A08, AssistedIntakePage.tsx',
    frontendStatus: 'VERIFIED FRONTEND',
    connectedApiStatus: 'UNVERIFIED',
    linkedOperationIds: ['A02', 'A07', 'A08'],
    evidenceRef: 'envAndMatrix.test.ts + intake finalize journey test (A08)',
    defectsTracked: ['D12'],
    hostedBlocker: HOSTED_API_BLOCKER,
  },
  {
    itemId: 'ADM-19',
    batch: 'B02',
    area: 'Assisted Intake',
    requirement: 'Reopen existing draft via route parameter and cancel draft with FM32 reason (A03)',
    references: 'FM32, A03, A17, AssistedIntakePage.tsx',
    frontendStatus: 'VERIFIED FRONTEND',
    connectedApiStatus: 'UNVERIFIED',
    linkedOperationIds: ['A03', 'A17'],
    evidenceRef: 'adminApi.getBangladeshCase(A17) + cancelAssistedDraft(A03) journey test',
    defectsTracked: ['D12', 'D15'],
    hostedBlocker: HOSTED_API_BLOCKER,
  },
  {
    itemId: 'ADM-20',
    batch: 'B02',
    area: 'Simulated Payment',
    requirement: 'Step 6 (FM07) approved simulated ONLINE & BRANCH payment intent/confirm/cancel with runtime validation (A08–A12)',
    references: 'SC53, FM07, A08–A12, adminApi.ts',
    frontendStatus: 'VERIFIED FRONTEND',
    connectedApiStatus: 'UNVERIFIED',
    linkedOperationIds: ['A08', 'A09', 'A10', 'A11', 'A12'],
    evidenceRef: 'runtimeValidation + payment intent/confirm/cancel journey test',
    defectsTracked: ['D12'],
    hostedBlocker: HOSTED_API_BLOCKER,
  },
  {
    itemId: 'ADM-21',
    batch: 'B02',
    area: 'Receipts',
    requirement: 'Committed payment receipt projection with verified binary preview and content hash (A14/A50/A71/A83)',
    references: 'SC53, OwDocumentPreview.tsx, A14, A50, A71, A83',
    frontendStatus: 'VERIFIED FRONTEND',
    connectedApiStatus: 'UNVERIFIED',
    linkedOperationIds: ['A14', 'A50', 'A71', 'A83'],
    evidenceRef: 'validatePaymentReceiptPayload + validateFileGrantPayload (no Date.now fallback) + binary retrieval test',
    defectsTracked: ['D08', 'D09', 'D12', 'D19'],
    hostedBlocker: HOSTED_API_BLOCKER,
  },
  {
    itemId: 'ADM-22',
    batch: 'B02',
    area: 'Bangladesh Case',
    requirement: 'Case detail header separating Submitting Company from Declared/Verified Employer with actor-scoped queries',
    references: 'SC22, OwCaseSummaryHeader, BangladeshCaseDetailPage.tsx',
    frontendStatus: 'VERIFIED FRONTEND',
    connectedApiStatus: 'UNVERIFIED',
    linkedOperationIds: ['A17', 'A68', 'A70'],
    evidenceRef: 'adminApi.getBangladeshCase(A17) + BangladeshCaseDetailPage.tsx',
    defectsTracked: ['D12', 'D15'],
    hostedBlocker: HOSTED_API_BLOCKER,
  },
  {
    itemId: 'ADM-23',
    batch: 'B02',
    area: 'Bangladesh Assignment',
    requirement: 'Queue officer assignment with mandatory reason and optimistic revision (A22/FM14)',
    references: 'SC22, FM14, A22, A23, BangladeshCaseDetailPage.tsx',
    frontendStatus: 'VERIFIED FRONTEND',
    connectedApiStatus: 'UNVERIFIED',
    linkedOperationIds: ['A22', 'A23'],
    evidenceRef: 'adminApi.assignBangladeshReviewer(A22) + claimNextBangladeshCase(A23) + case journey test',
    defectsTracked: ['D12'],
    hostedBlocker: HOSTED_API_BLOCKER,
  },
  {
    itemId: 'ADM-24',
    batch: 'B02',
    area: 'Evidence Review',
    requirement: 'Uploaded document review rows (FM09) with real A50+A71 authorized binary preview and zero synthetic .txt fabrication',
    references: 'SC22, FM09, A24/A50/A71, OwDocumentPreview.tsx',
    frontendStatus: 'VERIFIED FRONTEND',
    connectedApiStatus: 'UNVERIFIED',
    linkedOperationIds: ['A24', 'A50', 'A71'],
    evidenceRef: 'v2FinalDefectsAndPhase02.test.ts + v21FastTrackAcceptance.test.ts + F04 grant retrieval test',
    defectsTracked: ['D08', 'D09', 'D12', 'D19'],
    hostedBlocker: HOSTED_API_BLOCKER,
  },
  {
    itemId: 'ADM-25',
    batch: 'B02',
    area: 'Evidence Review',
    requirement: 'Structured identity (FM10), employer (FM11), and summary/internal notes (FM12) wired to runtime-validated A24',
    references: 'SC22, FM10–FM12, A24, BangladeshCaseDetailPage.tsx',
    frontendStatus: 'VERIFIED FRONTEND',
    connectedApiStatus: 'UNVERIFIED',
    linkedOperationIds: ['A24'],
    evidenceRef: 'adminApi.saveReviewCheck(A24) + structured review journey test',
    defectsTracked: ['D12'],
    hostedBlocker: HOSTED_API_BLOCKER,
  },
  {
    itemId: 'ADM-26',
    batch: 'B02',
    area: 'Evidence Requests',
    requirement: 'Issue structured FM15 evidence request with category, due date, and note (A26)',
    references: 'SC22, FM15, A26, BangladeshCaseDetailPage.tsx',
    frontendStatus: 'VERIFIED FRONTEND',
    connectedApiStatus: 'UNVERIFIED',
    linkedOperationIds: ['A26'],
    evidenceRef: 'adminApi.createEvidenceRequest(A26) + evidence request journey test',
    defectsTracked: ['D12'],
    hostedBlocker: HOSTED_API_BLOCKER,
  },
  {
    itemId: 'ADM-27',
    batch: 'B02',
    area: 'Evidence Resolution',
    requirement: 'Resolve applicant response as ACCEPTED or FOLLOW_UP_REQUIRED (A28)',
    references: 'SC22, A28, BangladeshCaseDetailPage.tsx',
    frontendStatus: 'VERIFIED FRONTEND',
    connectedApiStatus: 'UNVERIFIED',
    linkedOperationIds: ['A28'],
    evidenceRef: 'adminApi.resolveEvidenceRequest(A28) + evidence resolution journey test',
    defectsTracked: ['D12'],
    hostedBlocker: HOSTED_API_BLOCKER,
  },
  {
    itemId: 'ADM-28',
    batch: 'B02',
    area: 'Review Lifecycle',
    requirement: 'Complete review or reopen prior to Serbia receipt acknowledgement (A25)',
    references: 'SC22, A25, BangladeshCaseDetailPage.tsx',
    frontendStatus: 'VERIFIED FRONTEND',
    connectedApiStatus: 'UNVERIFIED',
    linkedOperationIds: ['A25'],
    evidenceRef: 'adminApi.transitionReviewState(A25) + review complete/reopen journey test',
    defectsTracked: ['D12'],
    hostedBlocker: HOSTED_API_BLOCKER,
  },
  {
    itemId: 'ADM-29',
    batch: 'B02',
    area: 'Transfer Handoff',
    requirement: 'Transfer paid locked case to Serbia Office with prerequisite validation & idempotency (A29/FM13)',
    references: 'SC23, FM13, A29, BangladeshCaseDetailPage.tsx',
    frontendStatus: 'VERIFIED FRONTEND',
    connectedApiStatus: 'UNVERIFIED',
    linkedOperationIds: ['A29'],
    evidenceRef: 'adminApi.transferCaseToSerbia(A29) + validation.test.ts + transfer handoff journey test',
    defectsTracked: ['D12'],
    hostedBlocker: HOSTED_API_BLOCKER,
  },
  {
    itemId: 'ADM-30',
    batch: 'B02',
    area: 'Released Reports',
    requirement: 'Read-only Released Report projection tab in Bangladesh Office case view (A80/A50/A71)',
    references: 'SC22, A80, BangladeshCaseDetailPage.tsx',
    frontendStatus: 'VERIFIED FRONTEND',
    connectedApiStatus: 'UNVERIFIED',
    linkedOperationIds: ['A80', 'A50', 'A71'],
    evidenceRef: 'v21FastTrackAcceptance.test.ts (validateReleasedReportPayload) + binary grant test',
    defectsTracked: ['D08', 'D19'],
    hostedBlocker: HOSTED_API_BLOCKER,
  },

  // B03 — ADM-31–ADM-63: Serbia Office Workflows (33/33 Frontend Verified; 26/26 Runtime-Validated API_INTEGRATED)
  { itemId: 'ADM-31', batch: 'B03', area: 'Serbia Queue', requirement: 'Serbia Office dashboard with pending, processing, escalations, and unlinked metrics (A31)', references: 'SC25, A31', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A31'], evidenceRef: 'v44SerbiaOfficeClosure.test.ts (A31 validateSerbiaQueuePayload + SC25 Chromium)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-32', batch: 'B03', area: 'Employer Grouping', requirement: 'Verified Employer Group register with drill-down drawer showing independent cases', references: 'SC26, SerbiaEmployersPage', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A31'], evidenceRef: 'v44SerbiaOfficeClosure.test.ts + SerbiaEmployersPage SC26 Chromium drill-down', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-33', batch: 'B03', area: 'Company Grouping', requirement: 'Separate Submitting Company filter and drill-down drawer distinct from Verified Employer', references: 'SC25, SerbiaDashboardPage', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A31'], evidenceRef: 'v44SerbiaOfficeClosure.test.ts + SerbiaDashboardPage SC25 separate company filter', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-34', batch: 'B03', area: 'Transfer Receipt', requirement: 'Explicit Receive Transfer acknowledgement (A30) for PENDING_RECEIPT cases', references: 'SC25, SC27, A30', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A30'], evidenceRef: 'v44SerbiaOfficeClosure.test.ts (A30 connected contract + revision/idempotency + fixture receive)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-35', batch: 'B03', area: 'Employer Linking', requirement: 'Link verified Serbian employer backed by registry authority, code, and employerCheckId (A32)', references: 'SC25, SC27, A32', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A32'], evidenceRef: 'v44SerbiaOfficeClosure.test.ts (A32 validateSerbiaCasePayload + employerCheckId)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-36', batch: 'B03', area: 'Duty Assignment', requirement: 'Assign Serbia officers separately by duty (RS_INSPECTOR / RS_DECIDER / RS_RELEASER · A33)', references: 'SC27, FM14, A33', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A33'], evidenceRef: 'v44SerbiaOfficeClosure.test.ts (A33 FM14 duty separation + mandatory reason guard)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-37', batch: 'B03', area: 'Processing Start', requirement: 'Start Serbia processing and initialize inspection attempt after employer link (A34)', references: 'SC27, A34', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A34'], evidenceRef: 'v44SerbiaOfficeClosure.test.ts (A34 unlinked-employer block + attempt initialization)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-38', batch: 'B03', area: 'Site Records', requirement: 'Create separate versioned WORKPLACE and ACCOMMODATION site records (A35)', references: 'SC27, A35', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A35'], evidenceRef: 'v44SerbiaOfficeClosure.test.ts (A35 separate site types + locked-inspection guard)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-39', batch: 'B03', area: 'Site Versioning', requirement: 'Create successor site version without mutating historical snapshots (A84)', references: 'SC27, A84', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A84'], evidenceRef: 'v44SerbiaOfficeClosure.test.ts (A84 immutable prior site snapshot + successor version)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-40', batch: 'B03', area: 'Site Provenance', requirement: 'Display site capacity, municipality, provenance, and lock status per version', references: 'SC27, SerbiaCaseDetailPage', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A36'], evidenceRef: 'v44SerbiaOfficeClosure.test.ts (A36 validateSiteListPayload + SerbiaCaseDetailPage Tab 0)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-41', batch: 'B03', area: 'Serbia Evidence', requirement: 'Issue Serbia-side structured evidence requests (A26 / FM15)', references: 'SC27, A26', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A26'], evidenceRef: 'v44SerbiaOfficeClosure.test.ts (A26 Serbia-office evidence request issuance)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-42', batch: 'B03', area: 'Serbia Evidence', requirement: 'Resolve Serbia evidence responses as ACCEPTED or FOLLOW_UP_REQUIRED (A28)', references: 'SC27, A28', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A28'], evidenceRef: 'v44SerbiaOfficeClosure.test.ts (A28 Serbia evidence response resolution)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-43', batch: 'B03', area: 'Inspection Header', requirement: 'FM16 inspection header linking inspector, attempt, workplace site, accommodation site, employer check', references: 'SC31, FM16, A37', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A37'], evidenceRef: 'v44SerbiaOfficeClosure.test.ts (A37 PATCH /inspections/{attemptId} header/criteria/evidence)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-44', batch: 'B03', area: 'Site Access (FM19)', requirement: 'Separate FM19 site access events (GRANTED/DENIED/UNCONFIRMED) per area with Europe/Belgrade visit time', references: 'SC31, FM19, A38', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A38'], evidenceRef: 'v44SerbiaOfficeClosure.test.ts (A38 FM19 access recording + non-GRANTED obstacle validation)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-45', batch: 'B03', area: 'Site Access Gate', requirement: 'Block inspection lock when any area lacks GRANTED access and actual visit timestamp', references: 'validation.ts, A38/A40', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A38', 'A40'], evidenceRef: 'envAndMatrix.test.ts + v44SerbiaOfficeClosure.test.ts (A38/A40 runtime validated)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-46', batch: 'B03', area: '30 Criteria — Employer', requirement: 'Exact 10 Employer criteria EM01–EM10 with bilingual labels and four standardized outcomes', references: 'SC31, FM17, fixtures.ts', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: [], evidenceRef: 'Client 30-criteria validation verified by envAndMatrix.test.ts' },
  { itemId: 'ADM-47', batch: 'B03', area: '30 Criteria — Workplace', requirement: 'Exact 10 Workplace criteria WO01–WO10 with evidence note enforcement on negative/N/A outcomes', references: 'SC31, FM17, validation.ts', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: [], evidenceRef: 'Client 30-criteria validation verified by envAndMatrix.test.ts + validation.test.ts' },
  { itemId: 'ADM-48', batch: 'B03', area: '30 Criteria — Accommodation', requirement: 'Exact 10 Accommodation criteria AC01–AC10 with live completion progress indicator', references: 'SC31, FM17, SerbiaInspectionPanel', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: [], evidenceRef: 'Client 30-criteria validation verified by envAndMatrix.test.ts' },
  { itemId: 'ADM-49', batch: 'B03', area: 'Inspection Uploads', requirement: 'FM18 real file upload slots for workplace photos, accommodation photos, field report, and optional files', references: 'SC31, FM18, OwDocumentUploader', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A04', 'A05'], evidenceRef: 'v44SerbiaOfficeClosure.test.ts + SerbiaInspectionPanel FM18 OwDocumentUploader slots F-0276/F-0277/F-0279/F-0281/F-0282', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-50', batch: 'B03', area: 'Inspection Validation', requirement: 'Pre-lock validation check dialog summarizing blocking criteria and access gaps (A39)', references: 'SC31, A39', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A39'], evidenceRef: 'v44SerbiaOfficeClosure.test.ts (A39 validateInspectionPreviewPayload + SerbiaInspectionPanel dialog)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-51', batch: 'B03', area: 'Inspection Locking', requirement: 'Lock validated inspection attempt (A40) and inspect immutable prior attempts in history drawer', references: 'SC31, A40, OwDrawer', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A40'], evidenceRef: 'v44SerbiaOfficeClosure.test.ts (A40 lock readiness gate + UNABLE_TO_VERIFY/incomplete block + history)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-52', batch: 'B03', area: 'Reinspection', requirement: 'Initiate authorized reinspection (A41) with mandatory reason preserving locked predecessor history', references: 'SC31, A41', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A41'], evidenceRef: 'v44SerbiaOfficeClosure.test.ts (A41 mandatory reason + preserved locked history attempt)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-53', batch: 'B03', area: 'Decision Binding', requirement: 'Prevent decision submission until inspection attempt is locked', references: 'SC35, FM20, A42', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A42'], evidenceRef: 'v44SerbiaOfficeClosure.test.ts (A42 rejects unlocked inspection with INSPECTION_NOT_LOCKED)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-54', batch: 'B03', area: 'Case Decision', requirement: 'Individual case decision (FM20/FM21) with outcome, result label, reason, and EN/BN explanations', references: 'SC35, FM20–FM21, A42', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A42'], evidenceRef: 'v44SerbiaOfficeClosure.test.ts (A42 connected idempotency/revision + individual decision commit)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-55', batch: 'B03', area: 'Bilingual Explanations', requirement: 'Require publishable EN and BN explanations for non-approved outcomes', references: 'adminApi.ts, A42', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A42'], evidenceRef: 'v44SerbiaOfficeClosure.test.ts (A42 rejects non-APPROVED missing EN/BN with BILINGUAL_EXPLANATION_REQUIRED)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-56', batch: 'B03', area: 'Automated Approval', requirement: 'Display positive-only automated approval eligibility and rule version (A69)', references: 'SC35, A69', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A69'], evidenceRef: 'v44SerbiaOfficeClosure.test.ts (A69 validateDecisionContextPayload + SerbiaCaseDetailPage Tab 3)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-57', batch: 'B03', area: 'Approval Veto', requirement: 'Authorized veto of positive-only automated approval with mandatory reason (A44)', references: 'SC35, A44', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A44'], evidenceRef: 'v44SerbiaOfficeClosure.test.ts (A44 mandatory reason + veto flag persistence)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-58', batch: 'B03', area: 'Report Render', requirement: 'Render canonical bilingual verification report snapshot bound to content hash (A45)', references: 'SC38, A45', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A45'], evidenceRef: 'v44SerbiaOfficeClosure.test.ts (A45 idempotent render + decision prerequisite guard)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-59', batch: 'B03', area: 'Report Preview', requirement: 'Authorized bilingual report preview and print/download projection (A46/A50/A86)', references: 'SC38, OwDocumentPreview', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A46', 'A50', 'A86'], evidenceRef: 'v44SerbiaOfficeClosure.test.ts (A46/A86 preview validators + zero fabricated metadata download)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-60', batch: 'B03', area: 'Report Release', requirement: 'Explicit Report Release (A47) distinct from decision commitment', references: 'SC38, A47', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A47'], evidenceRef: 'v44SerbiaOfficeClosure.test.ts (A47 idempotent release + 6-category distribution initialization)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-61', batch: 'B03', area: 'Report Withdrawal', requirement: 'Authorized report withdrawal with mandatory reason and versioned reissue path (A48)', references: 'SC38, A48', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A48'], evidenceRef: 'v44SerbiaOfficeClosure.test.ts (A48 mandatory reason + immediate status sync)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-62', batch: 'B03', area: 'Distribution Retry', requirement: 'Six-category distribution tracking and targeted delivery retry (A51/A52)', references: 'SC39, A51, A52', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A51', 'A52'], evidenceRef: 'v44SerbiaOfficeClosure.test.ts (A51 ledger + A52 FAILED-only retry guard)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-63', batch: 'B03', area: 'Escalations & SLA', requirement: 'Dedicated Serbia escalation register (A53) with 30/35/45-day bands and acknowledgement (A54)', references: 'SC40, A53/A54', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A53', 'A54'], evidenceRef: 'v44SerbiaOfficeClosure.test.ts (A53/A54 optimistic revision check + SC41 Chromium)', hostedBlocker: HOSTED_API_BLOCKER },

  // B04 — ADM-64–ADM-86: Super Admin Governance (23/23 Frontend Verified; 9/9 Runtime-Validated API_INTEGRATED)
  { itemId: 'ADM-64', batch: 'B04', area: 'Admin Overview', requirement: 'Super Admin dashboard aggregating active cases, tasks, escalations, deliveries, and policies', references: 'SC44, A67/A53/A60', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A67', 'A53', 'A60'], evidenceRef: 'v44SuperAdminClosure.test.ts (A67 overview validator + SC44 Chromium)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-65', batch: 'B04', area: 'Staff Creation', requirement: 'Create new staff assignment via FM26 modal starting in PENDING status (A58)', references: 'SC42, FM26, A58', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A58'], evidenceRef: 'v44SuperAdminClosure.test.ts (A58 FM26 PENDING status enforcement + validation)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-66', batch: 'B04', area: 'Staff Lifecycle', requirement: 'Update staff office, role, and lifecycle status with mandatory reason and revision check', references: 'SC42, FM26, A58', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A58'], evidenceRef: 'v44SuperAdminClosure.test.ts (A58 mandatory reason + expectedRevision + self-escalation block)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-67', batch: 'B04', area: 'Self-Escalation Guard', requirement: 'Prevent active actor from editing or escalating their own staff privileges', references: 'permissions.ts, StaffAccessPage', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: [], evidenceRef: 'Client/authorization rule verified by permissions.test.ts + v44SuperAdminClosure.test.ts' },
  { itemId: 'ADM-68', batch: 'B04', area: 'Company Recovery', requirement: 'Company representative recovery and revocation (OW13-A10) preserving single active rep', references: 'SC42, OW13-A10', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['OW13-A10'], evidenceRef: 'v44SuperAdminClosure.test.ts (OW13-A10 authority evidence + RECOVER/REVOKE lifecycle)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-69', batch: 'B04', area: 'Corrections Preview', requirement: 'Allowlisted locked-record correction preview with digest and server-derived impacts (A56)', references: 'SC45, FM22, A56', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A56'], evidenceRef: 'v44SuperAdminClosure.test.ts (A56 validateCorrectionPreviewPayload + previewDigest)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-70', batch: 'B04', area: 'Corrections Commit', requirement: 'Commit allowlisted revision with mandatory reason and immutable revision history ledger (A57)', references: 'SC45, FM22, A57', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A57'], evidenceRef: 'v44SuperAdminClosure.test.ts (A57 stale-revision reject + mandatory reason + history ledger)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-71', batch: 'B04', area: 'Fee Policy', requirement: 'Typed FM23 fee policy staging and lifecycle transitions without raw JSON', references: 'SC46, FM23, A59', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A59'], evidenceRef: 'v44SuperAdminClosure.test.ts (A59 FM23 typed staging + validatePolicyRecordPayload)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-72', batch: 'B04', area: 'Approval Policy', requirement: 'Typed FM24 positive-only automated approval policy staging and activation', references: 'SC46, FM24, A59', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A59'], evidenceRef: 'v44SuperAdminClosure.test.ts (A59 FM24 typed staging + lifecycle activation)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-73', batch: 'B04', area: 'Retention Policy', requirement: 'Typed FM30 retention policy administration without browser-side file deletion (A81 backend-only)', references: 'SC46, FM30, A59', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A59'], evidenceRef: 'v44SuperAdminClosure.test.ts + v24ClosureAndAcceptance.test.ts (FM30 policy only; A81 excluded)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-74', batch: 'B04', area: 'Route & Support Policy', requirement: 'Typed FM31 route enforcement and support channel settings versioning', references: 'SC46, FM31, A59', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A59'], evidenceRef: 'v44SuperAdminClosure.test.ts (A59 FM31 typed settings versioning)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-75', batch: 'B04', area: 'Policy Lifecycle', requirement: 'STAGED → VALIDATED → ACTIVE → RETIRED transitions preserving historical snapshots', references: 'SC46, A59', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A59'], evidenceRef: 'v44SuperAdminClosure.test.ts (A59 full STAGED→VALIDATED→ACTIVE→RETIRED progression)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-76', batch: 'B04', area: 'Working Calendar', requirement: 'Serbia working calendar (Europe/Belgrade) displaying working hours and published holidays', references: 'SC47, FM25, A59', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A59'], evidenceRef: 'v44SuperAdminClosure.test.ts (A59 validateWorkingCalendarPayload + Europe/Belgrade hours)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-77', batch: 'B04', area: 'Calendar Closures', requirement: 'Add Serbia public holidays / office closures (F-0533, K35–K37) and publish calendar version', references: 'SC47, FM25, A59', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A59'], evidenceRef: 'v44SuperAdminClosure.test.ts (A59 ADD_HOLIDAY + PUBLISH + stale-revision guard)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-78', batch: 'B04', area: 'Reference Data', requirement: 'List verified reference datasets with provenance, entry counts, and effective dates', references: 'SC48, FM28, A64', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A64'], evidenceRef: 'v44SuperAdminClosure.test.ts (A67 governance + A64 validateReferenceDatasetRecordPayload)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-79', batch: 'B04', area: 'Reference Lifecycle', requirement: 'Stage, publish, and retire verified reference datasets via A64', references: 'SC48, FM28, A64', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A64'], evidenceRef: 'v44SuperAdminClosure.test.ts (A64 provenance validation + STAGED→PUBLISHED→RETIRED)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-80', batch: 'B04', area: 'Bilingual CMS', requirement: 'Create and edit bilingual Citizen wellbeing articles (EN & BN titles, bodies, source URL)', references: 'SC49, FM29, A63', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A63'], evidenceRef: 'v44SuperAdminClosure.test.ts (A63 validateContentArticlePayload + create/edit)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-81', batch: 'B04', area: 'CMS Bilingual Gate', requirement: 'Enforce complete EN + BN title and body before transitioning article to PUBLISHED', references: 'adminApi.ts, FM29, A63', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A63'], evidenceRef: 'v44SuperAdminClosure.test.ts (A63 blocks missing BN/EN body on create & publish with BILINGUAL_REQUIRED)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-82', batch: 'B04', area: 'CMS Preview', requirement: 'Side-by-side EN/BN article preview drawer and archive/restore lifecycle', references: 'SC49, OwDrawer, A63', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A63'], evidenceRef: 'v44SuperAdminClosure.test.ts (A63 PUBLISHED→ARCHIVED→DRAFT lifecycle + SC49 preview drawer)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-83', batch: 'B04', area: 'Audit Ledger', requirement: 'Read-only redacted audit stream with category, search, and zero deletion controls (A60)', references: 'SC50, A60', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A60'], evidenceRef: 'v44SuperAdminClosure.test.ts (A60 validateAuditActivityListPayload + zero delete controls)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-84', batch: 'B04', area: 'Audit Purpose Scope', requirement: 'Purpose-scope filter narrowing A60 audit queries by operational purpose', references: 'SC50, ActivityAuditPage', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A60'], evidenceRef: 'v44SuperAdminClosure.test.ts (A60 category/purpose/search filtering)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-85', batch: 'B04', area: 'Audit Inspection', requirement: 'Redacted audit event detail drawer with contextual link to controlled corrections', references: 'SC50, OwDrawer', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A60'], evidenceRef: 'v44SuperAdminClosure.test.ts + ActivityAuditPage SC50 Chromium drawer', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-86', batch: 'B04', area: 'Operational Oversight', requirement: 'Failed report distribution visibility card and inline escalation acknowledgement in SC44', references: 'SC44, SuperAdminDashboardPage', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A51', 'A54'], evidenceRef: 'v44SuperAdminClosure.test.ts (SC44 failedDeliveries + inline A52/A54 actions + Chromium)', hostedBlocker: HOSTED_API_BLOCKER },

  // B05 — ADM-87–ADM-98: Design System, Shared Components, Localization, Responsive & Accessibility
  { itemId: 'ADM-87', batch: 'B05', area: 'Design System & National Branding', requirement: 'Approved Serbian blue OW09 MUI theme (#0D3F77, #092D56, #E7EEF6, #FFFFFF, #F5F7FA, #DCE2E9), Poppins + Noto Sans Bengali + Noto Sans Cyrillic, and shared BrandIdentity emblems', references: 'ow09Tokens.ts, createOwbdTheme.ts, BrandIdentity.tsx', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: [], evidenceRef: 'Design system UI rule (not an API contract); verified in browser & createOwbdTheme.ts', defectsTracked: ['D17'] },
  { itemId: 'ADM-88', batch: 'B05', area: 'Admin Shell', requirement: 'Unified responsive shell (248px desktop sidebar, 64px header, mobile drawer)', references: 'AdminShell.tsx', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: [], evidenceRef: 'UI shell rule (not an API contract); verified across 360-1920px viewports', defectsTracked: ['D17'] },
  { itemId: 'ADM-89', batch: 'B05', area: 'Shared Inputs', requirement: 'Centralized official MUI OwTextField (TextField + password toggle), OwSelectField (loading/empty), OwCheckboxField, OwAutocompleteField, and OwRadioGroupField across all forms', references: 'src/shared/forms/*', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: [], evidenceRef: 'Shared MUI component contract (not a backend API); verified by v21FastTrackAcceptance.test.ts', defectsTracked: ['D17'] },
  { itemId: 'ADM-90', batch: 'B05', area: 'Shared Overlays', requirement: 'Centralized OwDialog, OwConfirmDialog, and OwDrawer across all workspaces', references: 'src/shared/overlays/*', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: [], evidenceRef: 'Shared overlay UI contract (not a backend API); verified by tsc & browser check', defectsTracked: ['D17'] },
  { itemId: 'ADM-91', batch: 'B05', area: 'Shared Documents', requirement: 'Centralized OwDocumentUploader (complete 64-char SHA-256 + real uploadUrl PUT + MIME/10MiB guard) and OwDocumentPreview (real A50+A71 binary preview/download, zero .txt fabrication, ObjectURL revocation)', references: 'src/shared/documents/*, documentCrypto.ts', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A04', 'A05', 'A06', 'A50', 'A71'], evidenceRef: 'v21FastTrackAcceptance.test.ts + Rev29 upload/grant integration tests', defectsTracked: ['D03', 'D06', 'D07', 'D08', 'D09', 'D19'], hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-92', batch: 'B05', area: 'Shared Tables', requirement: 'Centralized OwDataTable using official MUI TextField search with clear button, filters, pagination, empty, loading, error/retry', references: 'OwDataTable.tsx, OwTableFilterBar.tsx, pagination.ts', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: [], evidenceRef: 'Shared table UI component (not a backend API); verified in browser across Bangladesh, Serbia & Super Admin workspaces', defectsTracked: ['D17'] },
  { itemId: 'ADM-93', batch: 'B05', area: 'Interaction States', requirement: 'Consistent loading spinners, disabled pending buttons, centralized localized error resolver (zero raw err.message leaks), snackbar feedback, and single OwErrorBoundary', references: 'NotificationContext, OwErrorBoundary, errorMessages.ts', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: [], evidenceRef: 'Client UX error handling rule verified by b01AuthAndContracts.test.ts + v2FinalDefectsAndPhase02.test.ts', defectsTracked: ['D17'] },
  { itemId: 'ADM-94', batch: 'B05', area: 'Three-Language Localization', requirement: 'Complete i18next EN / BN (bn-BD) / SR Cyrillic (sr-Cyrl-RS) parity with shared LanguageSelector, localized status filters, localized HTTP/API/config errors, persisted locale, <html lang>, and locale-aware formatting', references: 'LocalizationContext, LanguageSelector.tsx, errorMessages.ts, src/localization/*', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: [], evidenceRef: 'Client i18n parity verified by v21FastTrackAcceptance.test.ts + formatters.test.ts', defectsTracked: ['D17'] },
  { itemId: 'ADM-95', batch: 'B05', area: 'Production Copy', requirement: 'Production-safe UI copy free of internal developer jargon or stub warnings in connected mode', references: 'translations.ts, LoginPage.tsx', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: [], evidenceRef: 'Client UI copy verification (not an API contract); verified in v2FinalDefectsAndPhase02.test.ts' },
  { itemId: 'ADM-96', batch: 'B05', area: 'Typography', requirement: '16px base body text, 14px minimum ordinary UI text, tabular numerals on metrics and references', references: 'createOwbdTheme.ts, index.css', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: [], evidenceRef: 'Client typography token rule (not an API contract); verified in createOwbdTheme.ts & browser', defectsTracked: ['D17'] },
  { itemId: 'ADM-97', batch: 'B05', area: 'Responsiveness', requirement: 'Zero horizontal overflow across 360px, 390px, 768px, 1024px, 1440px, and 1920px viewports', references: 'AdminShell.tsx, OwDataTable.tsx', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: [], evidenceRef: 'Playwright 6-viewport scrollWidth verification (not an API contract)', defectsTracked: ['D17'] },
  { itemId: 'ADM-98', batch: 'B05', area: 'Accessibility', requirement: 'Semantic landmarks, accessible names on buttons/inputs, aria-describedby error linkage, password toggle aria-pressed, keyboard focus indicators (#005FCC)', references: 'All Ow* components', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: [], evidenceRef: 'MUI accessibility & ARIA checks in v21FastTrackAcceptance.test.ts (not an API contract)', defectsTracked: ['D17'] },

  // B06 — ADM-99–ADM-112: Exact API Contracts, Concurrency, Idempotency & Data Boundaries
  { itemId: 'ADM-99', batch: 'B06', area: 'Operations Registry', requirement: 'Individual traceability for every Admin-applicable FINAL R3 operation A01–A86 & OW13-A10 with runtime validation and honest unresolved SQL dependency reporting (D13, D21)', references: 'operationsRegistry.ts', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ADMIN_OPERATIONS_REGISTRY.map((op) => op.operationId), evidenceRef: 'b01AuthAndContracts.test.ts + v44SerbiaOfficeClosure.test.ts + v44SuperAdminClosure.test.ts (68/68 runtime validated, SQL deps unresolved)', defectsTracked: ['D13', 'D21'], hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-100', batch: 'B06', area: 'API Envelopes', requirement: 'Typed ApiEnvelope, operation-specific runtime validators (D12), and OwbdApiError handling structured server error codes', references: 'apiClient.ts, runtimeValidation.ts, types.ts', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A74', 'A78', 'A01', 'A04', 'A05', 'A21', 'A50', 'A62', 'A80'], evidenceRef: 'b01AuthAndContracts.test.ts + v2FinalDefectsAndPhase02.test.ts', defectsTracked: ['D01', 'D12', 'D19'], hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-101', batch: 'B06', area: 'Optimistic Locking', requirement: 'X-OWBD-Expected-Revision / expectedVersion attached on revision-guarded mutations', references: 'apiClient.ts, adminApi.ts', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A02', 'A03', 'A04', 'A05', 'A08', 'A22', 'A24', 'A25', 'A26', 'A28', 'A29'], evidenceRef: 'b01AuthAndContracts.test.ts + v22 Rev29 body tests', defectsTracked: ['D04'], hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-102', batch: 'B06', area: 'Idempotency', requirement: 'Deterministic Idempotency-Key / requestKey attached on payment, upload, transfer, and intake mutations', references: 'apiClient.ts, adminApi.ts', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A01', 'A04', 'A05', 'A08', 'A09', 'A10', 'A11', 'A29'], evidenceRef: 'b01AuthAndContracts.test.ts + v22 Rev29 requestKey tests', defectsTracked: ['D04'], hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-103', batch: 'B06', area: 'Operation Tracing', requirement: 'X-OWBD-Operation-Id and x-client-info tracing headers with optional CORS-safe header mode (D04)', references: 'apiClient.ts, env.ts', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A78', 'A21', 'A29'], evidenceRef: 'v2FinalDefectsAndPhase02.test.ts (header + CORS-safe transport tests)', defectsTracked: ['D04'], hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-104', batch: 'B06', area: 'Server Actions', requirement: 'UI action visibility honors server-returned allowedActions codes', references: 'types.ts, Bangladesh/Serbia Case Pages', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A17', 'A21'], evidenceRef: 'A17/A21 validated case & queue projections (BangladeshCaseDetailPage.tsx)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-105', batch: 'B06', area: 'No Fake Success', requirement: 'Connected mode never falls back to synthetic fixtures, fabricated SHA-256 digests, fabricated grant tokens (D19), or .txt document downloads', references: 'adminApi.ts, apiClient.ts, runtimeValidation.ts, OwDocumentPreview.tsx, AssistedIntakePage.tsx', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A04', 'A05', 'A50', 'A62', 'A71'], evidenceRef: 'v2FinalDefectsAndPhase02.test.ts + v21FastTrackAcceptance.test.ts + D19 check', defectsTracked: ['D06', 'D07', 'D08', 'D16', 'D19'], hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-106', batch: 'B06', area: 'No Local Database', requirement: 'Zero localStorage/IndexedDB persistence of operational case records or refresh tokens (D14)', references: 'adminApi.ts, AuthContext.tsx, sessionSecurity.ts', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: [], evidenceRef: 'Client storage security invariant verified by v2FinalDefectsAndPhase02.test.ts (D14)', defectsTracked: ['D14'] },
  { itemId: 'ADM-107', batch: 'B06', area: 'Entity Separation', requirement: 'Strict model separation between Submitting Company and Verified Serbian Employer', references: 'types.ts, OwCaseSummaryHeader.tsx', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: [], evidenceRef: 'TypeScript domain model separation (not a standalone endpoint)' },
  { itemId: 'ADM-108', batch: 'B06', area: 'Backend Boundary', requirement: 'Frontend-only scope preserved: no SQL, RLS, Edge Function, or Citizen repo modifications', references: 'Architecture Constraint', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: [], evidenceRef: 'Repository boundary discipline (no backend files modified)' },
  { itemId: 'ADM-109', batch: 'B06', area: 'Retention Boundary', requirement: 'Retention worker A81 remains backend-internal; UI exposes policy configuration only', references: 'PoliciesCalendarPage.tsx, operationsRegistry.ts, adminApi.ts', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A59'], evidenceRef: 'v24ClosureAndAcceptance.test.ts + v44SuperAdminClosure.test.ts (A81 excluded from registry/UI; A59 runtime validated)', hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-110', batch: 'B06', area: 'TanStack Query', requirement: 'Actor-, session-, and workspace-isolated TanStack Query keys (D15) and targeted cache invalidation after every mutation', references: 'src/api/client/queryKeys.ts, All workspace pages', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: [], evidenceRef: 'Client query-key isolation rule verified by v21FastTrackAcceptance.test.ts (D15)', defectsTracked: ['D15'] },
  { itemId: 'ADM-111', batch: 'B06', area: 'Strict TypeScript', requirement: 'Zero TypeScript compilation errors under strict mode with reproducible lockfile (D11)', references: 'tsconfig.json, bun.lock, npm run build', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: [], evidenceRef: 'Tooling/build invariant verified by bun.lock + tsc --noEmit + npm run build', defectsTracked: ['D11'] },
  { itemId: 'ADM-112', batch: 'B06', area: 'Clean Imports', requirement: 'Zero unused variables, missing imports, or TypeScript/ESLint syntax errors', references: 'npm run lint', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: [], evidenceRef: 'Tooling/lint invariant verified by npm run lint', defectsTracked: ['D11'] },

  // B07 — ADM-113–ADM-122: Testing, Verification, Traceability & Honest Sign-Off
  { itemId: 'ADM-113', batch: 'B07', area: 'Unit Tests — Permissions', requirement: 'Automated tests verifying workspace authorization and self-escalation denial', references: 'src/tests/permissions.test.ts', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: [], evidenceRef: 'Test suite verification (permissions.test.ts + b01AuthAndContracts.test.ts)' },
  { itemId: 'ADM-114', batch: 'B07', area: 'Unit Tests — Validation', requirement: 'Automated tests for FM02–FM06 intake, R7X01 POA, K01 consent, FM19 access gate, and 30 criteria', references: 'src/tests/validation.test.ts', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: [], evidenceRef: 'Test suite verification (validation.test.ts + envAndMatrix.test.ts)' },
  { itemId: 'ADM-115', batch: 'B07', area: 'Unit Tests — Formatters', requirement: 'Automated tests for EN/BN status labels, numerals, and Dhaka/Belgrade timezone formatting', references: 'src/tests/formatters.test.ts', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: [], evidenceRef: 'Test suite verification (formatters.test.ts)' },
  { itemId: 'ADM-116', batch: 'B07', area: 'Unit Tests — B01 & Environment', requirement: 'Automated tests verifying auth session security, D01–D24 defect regressions, real SHA-256/binary document flows, connected failure envelopes, subpath routing, and production fail-closed guard', references: 'src/tests/b01AuthAndContracts.test.ts, src/tests/envAndMatrix.test.ts, src/tests/v2FinalDefectsAndPhase02.test.ts, src/tests/v21FastTrackAcceptance.test.ts', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ['A01', 'A04', 'A05', 'A50', 'A71', 'A74', 'A78'], evidenceRef: 'All executed tests across src/tests/*.test.ts', defectsTracked: ['D01', 'D03', 'D04', 'D05', 'D06', 'D07', 'D08', 'D09', 'D10', 'D12', 'D13', 'D14', 'D15', 'D16', 'D17', 'D18', 'D19', 'D20', 'D21', 'D22', 'D23', 'D24'] },
  { itemId: 'ADM-117', batch: 'B07', area: 'Unit Tests — Matrix', requirement: 'Automated verification that all 122 items (ADM-01–ADM-122) are uniquely tracked with honest evidence-backed statuses', references: 'src/tests/envAndMatrix.test.ts', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: [], evidenceRef: 'Test suite verification (envAndMatrix.test.ts + D20 assertion)', defectsTracked: ['D18', 'D20'] },
  { itemId: 'ADM-118', batch: 'B07', area: 'Browser Verification', requirement: 'Headless Chromium verification of sign-in, email autocomplete profile autofill, password visibility toggle, session refresh persistence, deep-link redirect, logout, and zero console errors', references: 'Playwright Verification', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: [], evidenceRef: 'Browser E2E check in fixture mode + v23LoginRedesignAndBuild.test.ts (not an API contract)' },
  { itemId: 'ADM-119', batch: 'B07', area: 'Browser Verification', requirement: 'Visual & interactive check of Bangladesh Assisted Intake (A62 reference data, real PDF upload/SHA-256/preview), Bangladesh Case Detail, Serbia, and Super Admin workspaces', references: 'Playwright Verification', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: [], evidenceRef: 'Browser E2E check in fixture mode (not an API contract)' },
  { itemId: 'ADM-120', batch: 'B07', area: 'Browser Verification', requirement: 'Multi-width responsive reflow check (360px/390px/768px/1024px/1280px/1440px/1920px) and three-language EN / BN / SR Cyrillic live toggle & reload persistence verification', references: 'Playwright Verification, scripts/smoke.cjs', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: [], evidenceRef: 'Browser responsive & 3-language login/app check (not an API contract)' },
  { itemId: 'ADM-121', batch: 'B07', area: 'Connected Staging', requirement: 'Live connected API acceptance testing against deployed /functions/v1/owbd-api with authenticated staff credentials and SQL verification', references: 'Requires Live API Base URL & Auth, scripts/hosted-acceptance-registry.mjs, scripts/release-gate.mjs, scripts/hosted-acceptance-handoff.mjs', frontendStatus: 'PARTIAL', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: ADMIN_OPERATIONS_REGISTRY.map((op) => op.operationId), evidenceRef: 'Shared 16-journey registry, bound supplemental bundle validation & J15 post-revocation denial runner ready (v47FinalAcceptanceAndReleaseClosure.test.ts); blocked on live HTTP 404 from /functions/v1/owbd-api', defectsTracked: ['D10', 'D22', 'D23'], hostedBlocker: HOSTED_API_BLOCKER },
  { itemId: 'ADM-122', batch: 'B07', area: 'Release Governance', requirement: 'Consolidated ADM-01–ADM-122 audit register maintained in acceptanceMatrix.ts plus mandatory CI/Pages release gate blocking broken production deployments (D10, D18, D22, D23, D24)', references: 'src/api/contracts/acceptanceMatrix.ts, scripts/hosted-acceptance-registry.mjs, scripts/release-gate.mjs, .github/workflows/admin-pages.yml', frontendStatus: 'VERIFIED FRONTEND', connectedApiStatus: 'UNVERIFIED', linkedOperationIds: [], evidenceRef: 'Exact 40-char commit, per-journey timestamps, dist/version.json frontendVersion, live backendVersion cross-check & workflow evidence transport verified (v46/v47 tests)', defectsTracked: ['D10', 'D18', 'D20', 'D22', 'D23', 'D24'], hostedBlocker: HOSTED_API_BLOCKER },
];

function deriveContractReconciliationStatus(item: AdmAcceptanceItem): StageStatus {
  if (item.itemId === 'ADM-121') {
    return 'BLOCKED';
  }
  const opIds = item.linkedOperationIds ?? [];
  if (opIds.length === 0) {
    // Purely UI, design-system, validation, routing, or tooling requirement without an HTTP contract
    return 'NOT_APPLICABLE';
  }

  let hasPartial = false;
  for (const opId of opIds) {
    const spec = OPERATIONS_BY_ID.get(opId);
    if (!spec) {
      hasPartial = true;
      break;
    }
    if (BACKEND_ROUTE_CONTRACT_PENDING.has(opId)) {
      hasPartial = true;
      break;
    }
    if (spec.status !== 'API_INTEGRATED' || spec.runtimeValidated !== true) {
      hasPartial = true;
      break;
    }
  }

  if (hasPartial) {
    return 'PARTIAL';
  }

  // Every linked operation has an explicit runtime validator & connected API adapter + explicit evidenceRef
  return item.evidenceRef && item.evidenceRef.trim().length > 0 ? 'PASS' : 'PARTIAL';
}

export const ADM_ACCEPTANCE_MATRIX: readonly AdmAcceptanceItem[] = RAW_ADM_ACCEPTANCE_MATRIX.map(
  (item) => {
    const localVerificationStatus: StageStatus =
      item.itemId === 'ADM-121'
        ? 'BLOCKED'
        : item.frontendStatus === 'VERIFIED FRONTEND'
          ? 'PASS'
          : item.frontendStatus === 'PARTIAL'
            ? 'PARTIAL'
            : 'IMPLEMENTED';
    const contractReconciliationStatus = deriveContractReconciliationStatus(item);
    const hostedAcceptanceStatus: StageStatus =
      item.hostedBlocker || item.itemId === 'ADM-121' ? 'BLOCKED' : 'NOT_APPLICABLE';

    return {
      ...item,
      sourceStatus: item.itemId === 'ADM-121' ? 'PARTIAL' : 'IMPLEMENTED',
      localVerificationStatus,
      contractReconciliationStatus,
      hostedAcceptanceStatus,
      productionReleaseStatus: 'BLOCKED',
    };
  },
);
