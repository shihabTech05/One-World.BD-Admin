-- Agency licence verification is outside the assisted-intake submission flow.
-- Keep the required documents, company representation and attachment integrity checks.
CREATE OR REPLACE FUNCTION owbd.guard_office_submission()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if old.status='DRAFT' and new.status='SUBMITTED'
    and exists(select from owbd.office_intakes where version_id=new.id) then
  if exists(select from owbd.office_intakes where version_id=new.id and company_id is not null)
     and new.representation_required is distinct from true then
   raise exception 'OFFICE_DOCUMENTS_REQUIRED' using errcode='22023';
  end if;
  if not (array['PASSPORT_SCAN','VISA_SCAN','INVITATION_LETTER','CONTRACT_LETTER'] ||
     case when new.representation_required is true then array['POWER_OF_ATTORNEY'] else array[]::text[] end) <@
    coalesce((select array_agg(d.slot_code) from owbd.application_document_versions d
      where d.application_version_id=new.id),array[]::text[])
   or exists(select from owbd.application_document_versions l join owbd.documents d on l.document_id=d.id
    where l.application_version_id=new.id and (d.evidence_category is distinct from l.slot_code
      or not owbd.case_document_valid(d.id,new.case_id,new.id))) then
   raise exception 'OFFICE_DOCUMENTS_REQUIRED' using errcode='22023';
  end if;
 end if;
 return new;
end $function$;
