import type { AppLocale } from '../../design-system/tokens/ow09Tokens';
import type { ApiEnvelope, LegalAssessmentRecord, TranslationRecord } from '../contracts/types';
import type { OfficeCommandResult, OfficeLocale, OfficeRole, OfficeView } from './office-client.mjs';
import { createConnectedOfficeWorkflow, officeCommandKey, officeEnvelope, officeUploadKey, requireOfficeView, runOffice } from './officeWorkflow';

export function readOfficeLegal(caseId: string, locale: OfficeLocale): Promise<ApiEnvelope<LegalAssessmentRecord>> {
  return runOffice('N01', async () => {
    const { client } = createConnectedOfficeWorkflow();
    const response = await client.legalView(caseId, locale);
    const view = response.data;
    const legal = view.legalAssessment;
    if (
      view.caseId !== caseId ||
      !legal ||
      legal.caseId !== caseId ||
      !legal.pinnedPhysicalReportFileId?.trim() ||
      !legal.pinnedPhysicalReportFileName?.trim() ||
      !legal.pinnedPhysicalReportDigest?.trim() ||
      !Number.isSafeInteger(legal.sourceVersion) ||
      legal.sourceVersion < 0 ||
      !Array.isArray(legal.enHistory) ||
      !Array.isArray(legal.srHistory)
    ) throw Error('INVALID_OFFICE_RESPONSE');
    return officeEnvelope('N01', response, { ...legal, officeView: view });
  });
}

export function readOfficeTranslation(caseId: string, locale: OfficeLocale): Promise<ApiEnvelope<TranslationRecord>> {
  return runOffice('N05', async () => {
    const { client } = createConnectedOfficeWorkflow();
    const response = await client.translationView(caseId, locale);
    const view = response.data;
    const tr = view.translationRecord;
    if (
      view.caseId !== caseId ||
      !tr ||
      tr.caseId !== caseId ||
      !tr.sourceLegalEnDigest?.trim() ||
      !tr.sourceLegalSrDigest?.trim() ||
      !tr.sourceLegalEnFileName?.trim() ||
      !tr.sourceLegalSrFileName?.trim() ||
      !Array.isArray(tr.history)
    ) throw Error('INVALID_OFFICE_RESPONSE');
    return officeEnvelope('N05', response, { ...tr, officeView: view });
  });
}

export function readOfficeReview(caseId: string, role: OfficeRole): Promise<ApiEnvelope<OfficeView>> {
  return runOffice('OFFICE', async () => {
    const { client } = createConnectedOfficeWorkflow();
    const response = await client.reviewView(caseId, role);
    if (response.data.caseId !== caseId || !response.data.previewDigest) throw Error('INVALID_OFFICE_RESPONSE');
    return officeEnvelope('OFFICE', response, response.data);
  });
}

type Context = { caseId: string; expectedRevision: number; sessionId: string; view?: OfficeView };

export function saveOfficeLegal(p: Context & { enSummary: string; srSummary: string; enFile?: File; srFile?: File }) {
  return runOffice('N02', async () => {
    const view = requireOfficeView(p.view, p.caseId, p.expectedRevision, 'N02');
    const { adapter } = createConnectedOfficeWorkflow();
    const files = { english: p.enFile, serbian: p.srFile };
    const uploadKeys = { ...(p.enFile ? { english: officeUploadKey(p.enFile) } : {}),
      ...(p.srFile ? { serbian: officeUploadKey(p.srFile) } : {}) };
    const text = { enSummary: p.enSummary, srSummary: p.srSummary };
    const requestKey = officeCommandKey(p.sessionId, 'N02', view, [text, uploadKeys]);
    return adapter.saveLegalDraft({ caseId: p.caseId, view, requestKey, files, uploadKeys, text });
  });
}

export function saveOfficeTranslation(p: Context & { banglaText: string; banglaFile?: File }) {
  return runOffice('N06', async () => {
    const view = requireOfficeView(p.view, p.caseId, p.expectedRevision, 'N06');
    const { adapter } = createConnectedOfficeWorkflow();
    const uploadKeys = p.banglaFile ? { bangla: officeUploadKey(p.banglaFile) } : {};
    const requestKey = officeCommandKey(p.sessionId, 'N06', view, [p.banglaText, uploadKeys]);
    return adapter.saveTranslationDraft({ caseId: p.caseId, view, requestKey, uploadKeys,
      files: { bangla: p.banglaFile }, text: { banglaText: p.banglaText } });
  });
}

export function submitOfficeDraft(p: Context, action: 'N03' | 'N07') {
  return runOffice(action, async () => {
    const view = requireOfficeView(p.view, p.caseId, p.expectedRevision, action);
    const { adapter } = createConnectedOfficeWorkflow();
    const params = { caseId: p.caseId, view, requestKey: officeCommandKey(p.sessionId, action, view, null) };
    return action === 'N03' ? adapter.submitLegalAssessment(params) : adapter.submitTranslation(params);
  });
}

export function submitOfficeReview(p: Context & {
  action: 'A42' | 'N04' | 'N08'; decision?: 'ACCEPT' | 'REJECT' | 'PENDING';
  comment?: string; policy?: string; outcome?: 'APPROVE' | 'REJECT'; provenance?: string;
  evidenceNote?: string; evidenceFileName?: string; sourceDecisionDate?: string;
}): Promise<ApiEnvelope<OfficeCommandResult>> {
  return runOffice(p.action, async () => {
    const view = requireOfficeView(p.view, p.caseId, p.expectedRevision, p.action);
    const { client, adapter } = createConnectedOfficeWorkflow();
    const fields = [p.decision, p.comment, p.policy, p.outcome, p.provenance, p.evidenceNote, p.evidenceFileName, p.sourceDecisionDate];
    const requestKey = officeCommandKey(p.sessionId, p.action, view, fields);
    let response;
    if (p.action === 'A42') {
      if (!p.decision) throw Error('VALIDATION_FAILED');
      response = await client.review(p.caseId, { expectedRevision: view.revision, action: p.decision, requestKey,
        previewDigest: view.previewDigest, ...(p.decision === 'REJECT' ? { reason: p.comment?.trim() ?? '' } : {}) });
    } else if (p.action === 'N04') {
      response = await adapter.submitCaseReferral({ caseId: p.caseId, view, requestKey, reason: p.comment ?? '' });
    } else {
      if (!p.outcome || !p.provenance || !p.evidenceNote || !p.sourceDecisionDate) throw Error('VALIDATION_FAILED');
      response = await adapter.recordGovernmentDecision({ caseId: p.caseId, view, requestKey,
        outcome: p.outcome, provenance: p.provenance, evidenceNote: p.evidenceNote,
        evidenceFileName: p.evidenceFileName, sourceDecisionDate: p.sourceDecisionDate });
    }
    const result = response.data as OfficeCommandResult;
    if (result.caseId !== p.caseId || !Number.isSafeInteger(result.revision) || !result.eventId) throw Error('INVALID_OFFICE_RESPONSE');
    return officeEnvelope(p.action, response, result);
  });
}

import type { OfficeQueueRole, OfficeQueueRow } from './office-client.mjs';

export function readOfficeQueue(role: OfficeQueueRole, signal?: AbortSignal): Promise<ApiEnvelope<OfficeQueueRow[]>> {
  return runOffice('OFFICE', async () => {
    const { client } = createConnectedOfficeWorkflow();
    const items: OfficeQueueRow[] = [];
    const seen = new Set<string>();
    const seenCaseIds = new Set<string>();
    let after: string | undefined;
    for (;;) {
      const response = await client.queue(role, { after, signal });
      const page = response.data;
      if (!Array.isArray(page.items) || page.items.some(row => !row.caseId || typeof row.clientReference !== 'string' ||
          typeof row.applicantName !== 'string' || typeof row.receivedAt !== 'string')) throw Error('INVALID_OFFICE_RESPONSE');
      for (const row of page.items) {
        if (seenCaseIds.has(row.caseId)) throw Error('INVALID_OFFICE_RESPONSE');
        seenCaseIds.add(row.caseId);
      }
      items.push(...page.items);
      if (!page.nextCursor) return officeEnvelope('OFFICE', response, items);
      if (seen.has(page.nextCursor) || page.items.length === 0) throw Error('INVALID_OFFICE_RESPONSE');
      seen.add(page.nextCursor);
      after = page.nextCursor;
    }
  });
}

export function downloadOfficeFile(fileId: string, fileName: string, role: OfficeRole): Promise<void> {
  return runOffice('OFFICE', async () => {
    const { client } = createConnectedOfficeWorkflow();
    const blob = await client.download(fileId, role);
    const url = URL.createObjectURL(blob);
    try {
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } finally {
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  });
}

const OFFICE_LOCALES: Record<AppLocale, OfficeLocale> = { en: 'EN', 'bn-BD': 'BN', 'sr-Cyrl-RS': 'EN' };
export function officeLocaleFor(locale: AppLocale): OfficeLocale { return OFFICE_LOCALES[locale]; }
