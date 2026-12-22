import type {OfficeApiClient,OfficeView,OfficeEnvelope,LegalAssessment,TranslationRecord,OfficeCommandResult} from './office-client.mjs';
type Context={caseId:string;view:OfficeView;requestKey:string};
type Draft=Context&{uploadKeys?:Partial<Record<'english'|'serbian'|'bangla',string>>;
 files?:Partial<Record<'english'|'serbian'|'bangla',Blob>>;
 references?:Partial<Record<'english'|'serbian'|'bangla',string>>;
 text?:{enSummary?:string;srSummary?:string;banglaText?:string}};
export interface AdminOfficeAdapter{
 getLegalAssessment(caseId:string,locale:'EN'|'BN'):Promise<OfficeEnvelope<LegalAssessment>>;
 getTranslation(caseId:string,locale:'EN'|'BN'):Promise<OfficeEnvelope<TranslationRecord>>;
 saveLegalDraft(params:Draft):Promise<OfficeEnvelope<OfficeCommandResult>>;
 saveTranslationDraft(params:Draft):Promise<OfficeEnvelope<OfficeCommandResult>>;
 submitLegalAssessment(params:Context):Promise<OfficeEnvelope<OfficeCommandResult>>;
 submitTranslation(params:Context):Promise<OfficeEnvelope<OfficeCommandResult>>;
 submitCaseReferral(params:Context&{reason:string}):Promise<OfficeEnvelope<OfficeCommandResult>>;
 recordGovernmentDecision(params:Context&{outcome:'APPROVE'|'REJECT';provenance:string;evidenceNote:string;evidenceFileName?:string;sourceDecisionDate:string}):Promise<OfficeEnvelope<OfficeCommandResult>>;
}
export function createAdminOfficeAdapter(client:OfficeApiClient):AdminOfficeAdapter;
