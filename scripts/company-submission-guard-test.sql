-- Run in one transaction. Only temporary fixtures are created.
DO $test$
DECLARE
 definition text := $definition$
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

$definition$;
 v uuid; slot text; rejected boolean; company boolean; represented boolean;
BEGIN
 create temp table office_intakes(version_id uuid,company_id uuid) on commit drop;
 create temp table application_document_versions(application_version_id uuid,slot_code text,document_id uuid) on commit drop;
 create temp table documents(id uuid,evidence_category text,valid boolean) on commit drop;
 create temp table test_versions(id uuid,case_id uuid,status text,representation_required boolean) on commit drop;
 execute $fn$create function pg_temp.case_document_valid(uuid,uuid,uuid) returns boolean language sql as
  'select coalesce((select valid from pg_temp.documents where id=$1),false)'$fn$;
 execute replace(definition,'owbd.','pg_temp.');
 execute 'create trigger guard before update on pg_temp.test_versions for each row execute function pg_temp.guard_office_submission()';
 foreach v in array array[md5('self')::uuid,md5('represented')::uuid,md5('company')::uuid,
   md5('missing-power')::uuid,md5('invalid-doc')::uuid,md5('no-representation')::uuid,md5('invalid-optional')::uuid] loop
  company:=v in (md5('company')::uuid,md5('no-representation')::uuid,md5('invalid-optional')::uuid);
  represented:=v not in (md5('self')::uuid,md5('no-representation')::uuid);
  insert into pg_temp.office_intakes values(v,case when company then md5('company-id')::uuid else null end);
  insert into pg_temp.test_versions values(v,md5('case')::uuid,'DRAFT',represented);
  foreach slot in array array['PASSPORT_SCAN','VISA_SCAN','INVITATION_LETTER','CONTRACT_LETTER','POWER_OF_ATTORNEY','AGENCY_LICENSE'] loop
   if slot='POWER_OF_ATTORNEY' and (not represented or v=md5('missing-power')::uuid) then continue; end if;
   if slot='AGENCY_LICENSE' and v<>md5('invalid-optional')::uuid then continue; end if;
   insert into pg_temp.documents values(md5(v::text||slot)::uuid,slot,
     not ((v=md5('invalid-doc')::uuid and slot='PASSPORT_SCAN') or slot='AGENCY_LICENSE'));
   insert into pg_temp.application_document_versions values(v,slot,md5(v::text||slot)::uuid);
  end loop;
  rejected:=false;
  begin
   update pg_temp.test_versions set status='SUBMITTED' where id=v;
  exception when sqlstate '22023' then rejected:=true;
  end;
  if rejected is distinct from (v in (md5('missing-power')::uuid,md5('invalid-doc')::uuid,
    md5('no-representation')::uuid,md5('invalid-optional')::uuid)) then
   raise exception 'Unexpected submission guard result: %',v;
  end if;
 end loop;
END $test$;
