export type OfficeQueueRole='RS_LEGAL'|'RS_FINAL'|'RS_DECIDER'|'BD_TRANSLATOR'|'BD_GOV_RECORDER';
export type OfficeQueueRow={caseId:string;clientReference:string;applicantName:string;submittingCompanyName:string|null;
 verifiedEmployerName:string|null;receivedAt:string;stage:string;revision:number;physicalReportFileName:string|null;
 legalEnFileName:string|null;legalSrFileName:string|null;referralReason:string|null;
 legalStatus?:string;translationStatus?:string;decisionOutcome?:string;employerDeclaredName?:string};
export type OfficeQueuePage={items:OfficeQueueRow[];nextCursor:string|null};
export type BangladeshIntakeRole='BD_INTAKE'|'BD_REVIEWER'|'BD_LEAD';
export type BangladeshIntakeRow={submissionId?:string|null;caseId:string;reference:string;companyId:string|null;companyName:string|null;
 applicantName:string;status:string;revision:number;recordedAt:string;paid:boolean};
export type BangladeshIntakePage={items:BangladeshIntakeRow[];nextCursor:string|null};

export type OfficeLocale='EN'|'BN';
export type OfficeRole='RS_LEGAL'|'RS_FINAL'|'RS_DECIDER'|'BD_TRANSLATOR'|'BD_GOV_RECORDER';
export type OfficeAction='N02'|'N03'|'N04'|'N06'|'N07'|'N08'|'A42';
export type OfficeStage='LEGAL'|'FINAL'|'PENDING'|'TRANSLATION'|'GOVERNMENT'|'DECIDED';
export type OfficeEnvelope<T>={data:T;meta:{contractVersion:'1.1';requestId:string;serverTime:string;backendVersion?:string}};
export type OfficeFileSlot={fileId:string;linkId:string;fieldId:string;labelEn:string;labelBn:string;fileName:string;mimeType:string;sizeBytes:number;sha256:string;uploadedAt:string;uploadedBy:string;status:'VERIFIED'|'ATTACHED'|'REJECTED'};
export type LegalArtifactVersion={version:number;language:'EN'|'SR';fileName:string;digest:string;summaryText:string;uploadedAt:string;uploadedBy:string};
export type TranslationArtifactVersion={version:number;fileName:string;digest:string;textContent:string;sourceLegalEnDigest:string;sourceLegalSrDigest:string;uploadedAt:string;uploadedBy:string};
export type LegalAssessment={caseId:string;revision:number;status:'PENDING'|'DRAFT'|'SUBMITTED';pinnedPhysicalReportFileId:string;pinnedPhysicalReportFileName:string;pinnedPhysicalReportDigest:string;sourceVersion:number;enSummary:string;srSummary:string;enFile:OfficeFileSlot|null;srFile:OfficeFileSlot|null;enHistory:LegalArtifactVersion[];srHistory:LegalArtifactVersion[];submittedAt:string|null;submittedBy:string|null};
export type TranslationRecord={caseId:string;revision:number;status:'PENDING'|'DRAFT'|'SUBMITTED';sourceLegalEnDigest:string;sourceLegalSrDigest:string;sourceLegalEnFileName:string;sourceLegalSrFileName:string;sourceLegalEnSummary:string;sourceLegalSrSummary:string;banglaText:string;banglaFile:OfficeFileSlot|null;history:TranslationArtifactVersion[];submittedAt:string|null;submittedBy:string|null;staleSourceDetected:boolean};
export type OfficeView={
 caseId:string;companyId:string;profileVersionId:string;applicationVersionId:string;inspectionId:string;
 caseSummary?:{clientReference:string;applicantName:string;submittingCompanyName:string|null;verifiedEmployerName:string|null;receivedAt:string};
 referralReason?:string|null;physicalFile?:{fileId:string;fileName:string;sha256:string}|null;
 legalEnFile?:OfficeFileSlot|null;legalSrFile?:OfficeFileSlot|null;banglaFile?:OfficeFileSlot|null;
 stage:OfficeStage;revision:number;previewDigest:string;allowedActions:OfficeAction[];
 english?:string;serbian?:string;bangla?:string;referralId?:string;translationId?:string;dueAt?:string;
 options?:{id:string;code:string;seconds:number}[];locale?:OfficeLocale;legalAssessment?:LegalAssessment;translationRecord?:TranslationRecord;enSummary?:string;srSummary?:string;banglaText?:string;
};
export type OfficeCommandResult=Pick<OfficeView,'caseId'|'applicationVersionId'|'inspectionId'|'stage'|'revision'|'previewDigest'|'allowedActions'|'english'|'serbian'|'bangla'|'referralId'|'translationId'|'dueAt'>&{eventId:string;decisionId?:string};
export type VersionedCommand={expectedVersion:number;requestKey:string};
export type PreviewCommand=VersionedCommand&{previewDigest:string};
export type LegalFields=({english:string;serbian?:string}|{english?:string;serbian:string}|{enSummary:string;srSummary?:string}|{enSummary?:string;srSummary:string})&{enSummary?:string;srSummary?:string};
export type OfficeFile={fileId:string;sha256:string;sizeBytes:number;mimeType:'application/pdf'|'image/jpeg'|'image/png'};
export type OfficeRoleForDownload=OfficeRole|'BD_INTAKE';
export type OfficeIntakeContext={previewFee?:{version:string;subtotal:string;tax:string;total:string};consent:{version:string;titleEn:string;titleBn:string;bodyEn:string;bodyBn:string};countryVersion:string;geoVersion:string;references:{set:string;code:string;labelEn:string;labelBn:string;parentCode:string|null}[]};
export type OfficeCompany={id:string;profileId:string;registrationNumber:string;legalName:string;caseCount:number};
export type OfficeProfileResult={companyId:string;profileId:string;status?:string};
export type OfficeIntakeDocument={fileId:string;linkId:string;fieldId:string;filename:string;mimeType:string;sizeBytes:number;sha256:string;status:string;version:number};
export type OfficeIntakeResult={submissionId?:string|null;officeIntakeKind?:'COMPANY'|'INDIVIDUAL';submittingCompanyId?:string|null;caseId:string;applicationVersionId:string;revision:number;reference:string;status:string;entryChannel:string;fields:Record<string,unknown>;documents:OfficeIntakeDocument[];allowedActions:string[];current:boolean;contactRoute?:'EMAIL'|'PHONE'|null;receiptId?:string;officeAgencyLicense?:AgencyLicenseLink|null};
export type OfficePaymentView={orderId:string;revision:number;total:string;currency:string;orderStatus:string;receiptId?:string;attempt?:{attemptId:string;status:string};allowedActions:string[]};
export type OfficeDuty='RS_INSPECTION'|'RS_LEGAL'|'RS_DECISION'|'BD_TRANSLATOR'|'BD_GOV_RECORDER'|'RS_RELEASE';
export type OfficeAssignmentDirectory={caseId:string;caseRevision:number;duty:OfficeDuty;canChange:boolean;
 current:{assignmentId:string;revision:number;officerId:string;name:string}|null;candidates:{id:string;name:string}[]};
export type OfficeLeadCasePage={items:{caseId:string;reference:string;applicantName:string;status:string;revision:number}[];nextCursor:string|null};
export type OfficeEscalation={taskId:string;caseId:string;reference:string;revision:number;taskRevision:number;
 dueAt:string;acknowledgeBy:string;designatedAdmin:string|null;acknowledgedAt:string|null;status:'OPEN'|'ACKNOWLEDGED';
 canDesignate:boolean;canAcknowledge:boolean};
export type OfficeEscalations={items:OfficeEscalation[];admins:{id:string;name:string}[]};
export type OfficeCompanySubmission={submissionId:string;state:'DRAFT'|'SUBMITTED'|'ORDERED'|'PAID';
 members:{caseId:string;versionId:string;reference:string;name:string;status:string;revision:number;amount:string}[];
 orderId?:string;addedCaseId?:string;total:string;currency:string;payment?:OfficePaymentView};
export interface OfficeApiClient{
 companySubmission(caseId:string,operation:'READ'|'ADD'|'FINALIZE'|'ORDER',args?:Record<string,unknown>):Promise<OfficeEnvelope<OfficeCompanySubmission>>;
 intakeContext():Promise<OfficeEnvelope<OfficeIntakeContext>>;
 intakeOptions(set:'passport_type'|'salary_currency',locale:OfficeLocale):Promise<OfficeEnvelope<{items:{code:string;label:string;enabled:boolean}[];nextCursor?:string}>>;
 paymentMethods(group:'MOBILE'|'BANKING'|'CARD'|'BRANCH',locale:OfficeLocale):Promise<OfficeEnvelope<{items:{code:string;label:string;enabled:boolean}[];nextCursor?:string}>>;
 readReceipt(caseId:string,locale:OfficeLocale):Promise<OfficeEnvelope<{receiptId:string;receiptRef:string;total:string;currency:string;issuedAt:string;isSimulated:boolean}>>;
 readIntake(caseId:string,locale:OfficeLocale):Promise<OfficeEnvelope<OfficeIntakeResult>>;
 saveIntakeForm(caseId:string,body:VersionedCommand&{formId:'FM03'|'FM04'|'FM05';fields:Record<string,unknown>;contactRoute?:'EMAIL'|'PHONE'}):Promise<OfficeEnvelope<OfficeIntakeResult>>;
 finalizeIntake(caseId:string,body:VersionedCommand&{consentVersion:string;consentAccepted:true}):Promise<OfficeEnvelope<OfficeIntakeResult>>;
 cancelIntake(caseId:string,body:VersionedCommand&{reason?:string}):Promise<OfficeEnvelope<OfficeIntakeResult>>;
 removeIntakeFile(linkId:string,revision:number,requestKey:string):Promise<OfficeEnvelope<{parentVersion:number}>>;
 downloadIntake(document:OfficeIntakeDocument,requestKey:string):Promise<Blob>;
 createPayment(caseId:string,body:VersionedCommand):Promise<OfficeEnvelope<OfficePaymentView>>;
 simulatePayment(orderId:string,body:VersionedCommand&{channel:'ONLINE'|'BRANCH';group?:'MOBILE'|'BANKING'|'CARD';method:string}):Promise<OfficeEnvelope<OfficePaymentView>>;
 paymentStatus(orderId:string):Promise<OfficeEnvelope<OfficePaymentView>>;
 cancelPayment(attemptId:string,body:VersionedCommand):Promise<OfficeEnvelope<OfficePaymentView>>;
 uploadIntake(version:string,revision:number,field:string,file:File,stageKey:string,attachKey:string):Promise<OfficeEnvelope<OfficeIntakeDocument&{parentVersion:number}>>;
 queue(role:OfficeQueueRole,query?:{after?:string;search?:string;signal?:AbortSignal}):Promise<OfficeEnvelope<OfficeQueuePage>>;
 bdIntakeQueue(role:BangladeshIntakeRole,query?:{after?:string;search?:string;signal?:AbortSignal}):Promise<OfficeEnvelope<BangladeshIntakePage>>;
 companies(query?:{after?:string;search?:string}):Promise<OfficeEnvelope<OfficeCompany[]>>;
 roster(company:string,after?:string):Promise<OfficeEnvelope<unknown>>;
 saveProfile(body:{fields:Record<string,string|null>;consentVersion:string;accepted:true;requestKey:string;companyId?:string;previousProfileId?:string}):Promise<OfficeEnvelope<OfficeProfileResult>>;
 confirmProfile(company:string,body:{profileId:string;registrationId:string;representativeId:string;consentVersion:string;requestKey:string}):Promise<OfficeEnvelope<OfficeProfileResult>>;
 createIntake(company:string,body:{profileId:string;authorityAccepted:true;requestKey:string}):Promise<OfficeEnvelope<OfficeIntakeResult>>;
 clockNotices(query?:{signal?:AbortSignal}):Promise<OfficeEnvelope<{caseId:string;reference:string;phase:'ORANGE'|'RED';dueAt:string;workMinutes:number}[]>>;
 escalations(mode:'ADMIN'|'LEAD'):Promise<OfficeEnvelope<OfficeEscalations>>;
 designateEscalation(task:string,body:{expectedRevision:number;requestKey:string;adminId:string;reason:string}):Promise<OfficeEnvelope<unknown>>;
 acknowledgeEscalation(task:string,body:{expectedRevision:number;requestKey:string}):Promise<OfficeEnvelope<unknown>>;
 leadCases(query?:{after?:string;search?:string}):Promise<OfficeEnvelope<OfficeLeadCasePage>>;
 assignmentDirectory(caseId:string,duty:OfficeDuty):Promise<OfficeEnvelope<OfficeAssignmentDirectory>>;
 changeAssignment(caseId:string,duty:OfficeDuty,body:{expectedRevision:number;requestKey:string;officerId:string;reason:string;priorId:string|null;priorRevision:number|null}):Promise<OfficeEnvelope<{assignmentId:string;previousAssignmentId?:string;caseRevision:number}>>;
 holdView(caseId:string):Promise<OfficeEnvelope<{caseId:string;caseRevision:number;versionId:string;holdId?:string;reason?:string;placedAt?:string;active:boolean;canHold:boolean}>>;
 holdCommand(caseId:string,release:boolean,body:{expectedRevision:number;requestKey:string;reason:string;holdId?:string}):Promise<OfficeEnvelope<unknown>>;
 pendingNotices():Promise<OfficeEnvelope<{caseId:string;eventId:string;dueAt:string;dueAtBelgrade:string;createdAt:string}[]>>;
 reviewView(caseId:string,role:OfficeRole):Promise<OfficeEnvelope<OfficeView>>;
 review(caseId:string,body:{expectedRevision:number;action:'ACCEPT'|'REJECT'|'PENDING';requestKey:string;previewDigest:string;reason?:string}):Promise<OfficeEnvelope<unknown>>;
 assign(caseId:string,body:{versionId:string;inspectionId:string;expectedRevision:number;role:'RS_LEGAL'|'BD_TRANSLATOR'|'BD_GOV_RECORDER';officerId:string;reason:string;requestKey:string}):Promise<OfficeEnvelope<{assignmentId:string}>>;
 legalView(caseId:string,locale:OfficeLocale):Promise<OfficeEnvelope<OfficeView>>;
 saveLegal(caseId:string,body:VersionedCommand&{fields:LegalFields}):Promise<OfficeEnvelope<OfficeCommandResult>>;
 submitLegal(caseId:string,body:PreviewCommand):Promise<OfficeEnvelope<OfficeCommandResult>>;
 refer(caseId:string,body:PreviewCommand&{reason:string}):Promise<OfficeEnvelope<OfficeCommandResult>>;
 translationView(caseId:string,locale:OfficeLocale):Promise<OfficeEnvelope<OfficeView>>;
 saveTranslation(caseId:string,body:VersionedCommand&{fields:{bangla:string;banglaText?:string}|{bangla?:string;banglaText:string}}):Promise<OfficeEnvelope<OfficeCommandResult>>;
 submitTranslation(caseId:string,body:PreviewCommand):Promise<OfficeEnvelope<OfficeCommandResult>>;
 recordGovernmentDecision(caseId:string,body:PreviewCommand&{outcome:'APPROVE'|'REJECT';provenance:string;evidenceNote:string;evidenceFileName?:string;sourceDecisionDate:string}):Promise<OfficeEnvelope<OfficeCommandResult>>;
 uploadRegistry(company:string,profile:string,slot:'REGISTRATION'|'REP_AUTH',key:string,file:Blob):Promise<OfficeEnvelope<OfficeFile>>;
 uploadReport(caseId:string,version:string,inspection:string,category:'LEGAL_EN'|'LEGAL_SR'|'TRANSLATION_BN',key:string,revision:number,referral:string|null,file:Blob):Promise<OfficeEnvelope<OfficeFile>>;
 download(fileId:string,role:OfficeRoleForDownload):Promise<Blob>;
}
export function createOfficeApiClient(config:{url:string;publicKey:string;getAccessToken:()=>Promise<string|null>;slug?:'owbd-api'|'owbd-api-candidate';fetchImpl?:typeof fetch}):OfficeApiClient;

export type PolicyFile={fileId:string;filename:string;sha256:string;sizeBytes:number;status?:string;mimeType?:string;language?:'EN'|'SR';fieldId?:string;linkId?:string;criterionId?:string};
export type AgencyLicense={id:string;number:string;issuer:string;validFrom:string;validUntil:string;version:number};
export type AgencyLicenseLink={linkId:string;agencyId:string;licenseId:string;licenseNumber:string;issuer:string;validFrom:string;validUntil:string;sha256:string;documentId:string};
export type AgencyLicenseDirectory={current:AgencyLicenseLink|null;licenses:AgencyLicense[]};
export type PolicyRole='RS_FINAL'|'RS_LEAD'|'RS_DECIDER'|'BD_TRANSLATOR'|'BD_GOV_RECORDER';
export type PolicyQueueKind='physical'|'government'|'release'|'referral'|'transfer';
export type PolicyQueueRow={caseId:string;reference:string;transferId?:string;sentAt?:string;applicantName?:string;status?:string;stage?:string;paused?:boolean;
 caseVersionRevision?:number;caseRevision?:number;revision?:number;inspectionId?:string;pending?:boolean;
 decisionId?:string;outcome?:string;summaryApproved?:boolean;reportId?:string;reportRevision?:number;reportStatus?:string};
export type InspectionView={inspectionId:string;applicationVersionId:string;revision:number;attemptNo:number;status:string;
 fields:Record<string,string|null>;access:{area:string;result:string;actualVisitAt:string;note?:string}[];
 criteria:{criterionId:string;result?:string;comment?:string;evidenceId?:string;revision:number}[];
 evidence:PolicyFile[];allowedActions:string[]};
export type PhysicalContext={caseId:string;reference:string;caseVersionRevision:number;canStart:boolean;attested:boolean;
 sites:{id:string;type:string;address:string}[];criterionLabels:{id:string;en:string;bn:string;area:string}[];inspection:InspectionView|null};
export type ReferralException={caseId:string;reference:string;revision:number;stage:string;referralId:string;referralReason:string;
 sources:PolicyFile[];requestId?:string;requestReason?:string;resolution?:string;resolutionReason?:string;canRequest:boolean;canResolve:boolean};
export type SerbiaPreparation={caseId:string;reference:string;revision:number;status:string;
 declaredEmployer:{name:string;registration:string;country:string}|null;employerId?:string;
 sites:{siteId:string;type:string;address:string}[];sourceFiles:(PolicyFile&{slot:string})[];canVerify:boolean;canAddSite:boolean};
export type GovernmentCorrection={caseId:string;caseRevision:number;decisionId:string;sourceDecisionDate:string;
 provenance:string;evidenceNote:string;outcome:'APPROVED'|'NOT_APPROVED';proposalId?:string;proposedOutcome?:string;
 proposedSourceDate?:string;proposedProvenance?:string;proposedNote?:string;proposedReason?:string;previewDigest:string;allowedActions:string[]};
export type PublicSummary={caseId:string;caseReference:string;caseRevision:number;decisionId:string;outcome:string;decidedAt:string;
 englishFileId:string;serbianFileId:string;englishFile:PolicyFile;serbianFile:PolicyFile;summary?:{en:string;bn:string};approvedAt?:string;previewDigest:string;canApprove:boolean};
export interface OfficeApiClient{
 agencyLicenses(caseId:string,agency:string):Promise<OfficeEnvelope<AgencyLicenseDirectory>>;
 linkAgencyLicense(caseId:string,body:VersionedCommand&{agencyId:string;profileId:string;verified:true;licenseId?:string;documentId?:string;number?:string;issuer?:string;validFrom?:string;validUntil?:string}):Promise<OfficeEnvelope<{linkId:string;revision:number}>>;
 policyQueue(kind:PolicyQueueKind,query?:{after?:string;search?:string;role?:PolicyRole;signal?:AbortSignal}):Promise<OfficeEnvelope<{items:PolicyQueueRow[];nextCursor:string|null}>>;
 receiveTransfer(transferId:string,body:VersionedCommand):Promise<OfficeEnvelope<{transferId:string;revision:number;status:string}>>;
 physical(caseId:string):Promise<OfficeEnvelope<PhysicalContext>>;
 startPhysical(caseId:string,body:VersionedCommand):Promise<OfficeEnvelope<PhysicalContext>>;
 attestPhysical(caseId:string,body:VersionedCommand&{inspectionId:string;fileId:string;confirmed:true}):Promise<OfficeEnvelope<PhysicalContext>>;
 saveInspection(inspection:string,body:VersionedCommand&{formId:'FM16'|'FM17'|'FM18';criterionId?:string;fields:Record<string,unknown>}):Promise<OfficeEnvelope<InspectionView>>;
 recordAccess(inspection:string,body:VersionedCommand&{area:string;result:string;actualVisitAt:string;note?:string}):Promise<OfficeEnvelope<InspectionView>>;
 lockInspection(inspection:string,body:VersionedCommand):Promise<OfficeEnvelope<InspectionView>>;
 uploadInspection(inspection:string,revision:number,field:string,file:File,stageKey:string,attachKey:string,scope?:{criterionId?:string;area?:string}):Promise<OfficeEnvelope<PolicyFile&{parentVersion:number}>>;
 referralException(caseId:string,role:PolicyRole):Promise<OfficeEnvelope<ReferralException>>;
 reviewReferral(caseId:string,role:PolicyRole,body:{expectedRevision:number;requestKey:string;action:'REQUEST'|'UPHOLD'|'RETURN';reason:string;requestId?:string}):Promise<OfficeEnvelope<unknown>>;
 serbiaPreparation(caseId:string):Promise<OfficeEnvelope<SerbiaPreparation>>;
 verifyEmployer(caseId:string,body:VersionedCommand&{name:string;code:string;url:string;note:string}):Promise<OfficeEnvelope<unknown>>;
 addSite(caseId:string,body:VersionedCommand&{type:'WORKPLACE'|'ACCOMMODATION';address:string;provenance:string}):Promise<OfficeEnvelope<unknown>>;
 governmentCorrection(caseId:string):Promise<OfficeEnvelope<GovernmentCorrection>>;
 correctGovernment(caseId:string,body:{expectedRevision:number;requestKey:string;previewDigest:string;action:'PROPOSE'|'APPROVE';proposalId?:string;outcome?:'APPROVED'|'NOT_APPROVED';sourceDecisionDate?:string;provenance?:string;note?:string;reason?:string}):Promise<OfficeEnvelope<unknown>>;
 publicSummary(caseId:string):Promise<OfficeEnvelope<PublicSummary>>;
 approveSummary(caseId:string,body:{expectedRevision:number;requestKey:string;previewDigest:string;summary:{en:string;bn:string}}):Promise<OfficeEnvelope<unknown>>;
 policyFile(caseId:string,kind:'physical'|'referral-exception'|'serbia-preparation'|'public-summary',file:PolicyFile|{language:'EN'|'SR';sizeBytes:number;sha256:string},role?:PolicyRole):Promise<Blob>;
 renderReport(body:{decisionId:string;locale:'EN'|'BN';requestKey:string}):Promise<OfficeEnvelope<{reportId:string;fileId:string;status:string}>>;
 reportPreview(report:string,locale:'EN'|'BN'):Promise<OfficeEnvelope<{reportId:string;revision:number;fields:Record<string,unknown>;status:string;publicExplanation?:{en:string;bn:string};[key:string]:unknown}>>;
 releaseReport(report:string,body:VersionedCommand&{expectedDecisionId:string;publicExplanation?:{en:string;bn:string}}):Promise<OfficeEnvelope<unknown>>;
}

export type OfficeEvidenceRole='RS_LEAD'|'RS_INSPECTOR'|'RS_DECIDER';
export type OfficeEvidenceRequest={requestId:string;caseId:string;revision:number;type:'INFORMATION'|'DOCUMENT';
 documentType?:string;instructions:{en:string;bn:string};dueAt?:string;status:string;issuedAt:string;
 responses:{responseId:string;text?:string;document?:{fileId:string;filename:string};status:string;submittedAt:string;
 responseVersion?:number;intakeVersionId?:string;supersedesResponseId?:string}[];
 allowedActions:string[]};
export type OfficeEvidenceContext={caseId:string;reviewId:string;reviewRevision:number;canIssue:boolean;
 clientIssued:boolean;items:OfficeEvidenceRequest[];nextCursor:string|null};
export type OfficeEvidenceFields={'F-0464':'INFORMATION'|'DOCUMENT';'F-0465'?:string;
 'F-0466':{en:string;bn:string};'F-0467'?:string};
export type OfficeEvidenceCommand={action:'ISSUE';expectedRevision:number;requestKey:string;fields:OfficeEvidenceFields}|
 {action:'RESOLVE';expectedRevision:number;requestKey:string;requestId:string;disposition:'ACCEPT'|'REJECT'|'CANCEL'|'SUPERSEDE';reason?:string};
export interface OfficeApiClient{
 evidenceContext(caseId:string,role:OfficeEvidenceRole,after?:string):Promise<OfficeEnvelope<OfficeEvidenceContext>>;
 evidenceCommand(caseId:string,role:OfficeEvidenceRole,body:OfficeEvidenceCommand):Promise<OfficeEnvelope<OfficeEvidenceRequest>>;
 evidenceFile(caseId:string,role:OfficeEvidenceRole,fileId:string):Promise<Blob>;
}

export type SimulatedIntakeSlot='F-0260'|'F-0261'|'F-0262'|'F-0263'|'F-0264'|'OW14-F01'|'OW14-F02'|'OW14-F03';
export type SimulatedIntakeOperation='A02'|'A03'|'A07'|'A08'|'A09'|'A10'|'A11'|'A12'|'A14'|'A17'|'A83';
export type SimulatedReferenceResult='ACCEPTED'|'REJECTED';
export type SimulatedReferenceRecord={fileId:string;linkId?:string;fieldId:SimulatedIntakeSlot;reference:string;result:SimulatedReferenceResult;previousFileId?:string;recordedAt?:string;parentVersion?:number};
export type SimulatedReferencesResponse={references:SimulatedReferenceRecord[];parentVersion:number};
export type SimulatedAccessResponse={caseId:string;receipt?:string;receiptRef?:string;receiptReference?:string;receiptId?:string;loginCode:string;expiresAt:string;isSimulated?:boolean};
export type SimulatedReviewCategory=
 |'INSPECTION_REPORT'|'WORKPLACE_PHOTO'|'ACCOMMODATION_PHOTO'
 |'EM01'|'EM02'|'EM03'|'EM04'|'EM05'|'EM06'|'EM07'|'EM08'|'EM09'|'EM10'
 |'WO01'|'WO02'|'WO03'|'WO04'|'WO05'|'WO06'|'WO07'|'WO08'|'WO09'|'WO10'
 |'AC01'|'AC02'|'AC03'|'AC04'|'AC05'|'AC06'|'AC07'|'AC08'|'AC09'|'AC10'
 |'LEGAL_EN'|'LEGAL_SR'|'TRANSLATION_BN';
export type SimulatedReviewReferenceResponse={fileId:string;simulatedReference:string;category?:SimulatedReviewCategory;parentVersion?:number};
export type SimulatedReportPrepareResponse={reportId:string;revision?:number;status:string;decisionId?:string;isSimulated?:boolean};
export interface OfficeApiClient{
 createIndividualIntake(body:{authorityAccepted:true;requestKey:string}):Promise<OfficeEnvelope<OfficeIntakeResult>>;
 intakeCommand<T=unknown>(caseId:string,body:{operation:SimulatedIntakeOperation;args:Record<string,unknown>;resourceId?:string}):Promise<OfficeEnvelope<T>>;
 recordSimulatedReference(caseId:string,body:{expectedVersion:number;fieldId:SimulatedIntakeSlot;reference:string;result:SimulatedReferenceResult;requestKey:string;previousFileId?:string}):Promise<OfficeEnvelope<SimulatedReferenceRecord>>;
 simulatedReferences(caseId:string):Promise<OfficeEnvelope<SimulatedReferencesResponse>>;
 issueManualAccess(caseId:string,body:{requestKey:string}):Promise<OfficeEnvelope<{caseId:string;receiptId:string;loginCode:string;expiresAt:string}>>;
 issueSimulatedAccess(caseId:string,body:{requestKey:string}):Promise<OfficeEnvelope<SimulatedAccessResponse>>;
 recordSimulatedReviewReference(caseId:string,body:{inspectionId:string;expectedVersion:number;category:SimulatedReviewCategory;reference:string;requestKey:string}):Promise<OfficeEnvelope<SimulatedReviewReferenceResponse>>;
 prepareSimulatedReport(caseId:string,body:{decisionId:string;expectedVersion:number;requestKey:string}):Promise<OfficeEnvelope<SimulatedReportPrepareResponse>>;
}
