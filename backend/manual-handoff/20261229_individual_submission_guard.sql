-- Individual office intakes may have a representative without being company intakes.
-- Keep all document checks and the separate company license gate.
CREATE OR REPLACE FUNCTION owbd.guard_office_submission()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare link jsonb;
begin
 if old.status='DRAFT' and new.status='SUBMITTED' and exists(select from owbd.office_intakes where version_id=new.id) then
  if exists(select from owbd.office_intakes
   where version_id=new.id and company_id is null) then
   if not (array['PASSPORT_SCAN','VISA_SCAN','INVITATION_LETTER','CONTRACT_LETTER'] ||
      case when new.representation_required is true then array['POWER_OF_ATTORNEY'] else array[]::text[] end) <@
     coalesce((select array_agg(d.slot_code) from owbd.application_document_versions d
      where d.application_version_id=new.id),array[]::text[])
    or exists(select from owbd.application_document_versions l join owbd.documents d on l.document_id=d.id
     where l.application_version_id=new.id and (d.evidence_category is distinct from l.slot_code
      or not owbd.case_document_valid(d.id,new.case_id,new.id)))
   then raise exception 'OFFICE_DOCUMENTS_REQUIRED' using errcode='22023';end if;
   return new;
  end if;
  link:=owbd.office_case_license(new.case_id,new.id);
  if link is null or not owbd.office_license_current((link->>'licenseId')::uuid,(statement_timestamp() at time zone 'Asia/Dhaka')::date)
   or new.representation_required is not true
   or not owbd.office_slots_valid(array(select d.slot_code from owbd.application_document_versions d
     where d.application_version_id=new.id and d.slot_code<>'AGENCY_LICENSE')||array['AGENCY_LICENSE'])
   or exists(select from owbd.application_document_versions l join owbd.documents d on l.document_id=d.id
    where l.application_version_id=new.id and (d.evidence_category is distinct from l.slot_code
     or not owbd.case_document_valid(d.id,new.case_id,new.id)
     or (l.slot_code='AGENCY_LICENSE' and d.id is distinct from (link->>'documentId')::uuid)))
  then raise exception 'OFFICE_DOCUMENTS_REQUIRED' using errcode='22023';end if;
 end if;
 return new;
end $function$
;
