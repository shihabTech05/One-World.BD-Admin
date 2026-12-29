-- Run in one transaction. Temporary fixtures exercise the installed guard without
-- modifying any applicant, payment or office records.
do $test$
declare definition text; case_id uuid := md5('test-case')::uuid;
  individual uuid := md5('individual')::uuid; company uuid := md5('company')::uuid;
  version_id uuid; slot text; rejected boolean;
begin
  create temp table office_intakes(version_id uuid,company_id uuid) on commit drop;
  create temp table application_document_versions(application_version_id uuid,slot_code text,document_id uuid) on commit drop;
  create temp table documents(id uuid,evidence_category text,valid boolean) on commit drop;
  create temp table test_versions(id uuid,case_id uuid,status text,representation_required boolean) on commit drop;
  execute $fn$create function pg_temp.case_document_valid(uuid,uuid,uuid) returns boolean language sql as
    'select coalesce((select valid from pg_temp.documents where id=$1),false)'$fn$;
  execute $fn$create function pg_temp.office_case_license(uuid,uuid) returns jsonb language sql as 'select null::jsonb'$fn$;
  execute $fn$create function pg_temp.office_license_current(uuid,date) returns boolean language sql as 'select false'$fn$;
  execute $fn$create function pg_temp.office_slots_valid(text[]) returns boolean language sql as 'select false'$fn$;
  select replace(pg_get_functiondef('owbd.guard_office_submission()'::regprocedure),'owbd.','pg_temp.') into definition;
  execute definition;
  execute 'create trigger guard before update on pg_temp.test_versions for each row execute function pg_temp.guard_office_submission()';

  -- A self-applicant and an individual with a representative both submit.
  foreach version_id in array array[md5('self')::uuid,md5('represented')::uuid,md5('missing-power')::uuid,md5('invalid-doc')::uuid,md5('company')::uuid] loop
    insert into pg_temp.office_intakes values(version_id,case when version_id=md5('company')::uuid then company else null end);
    insert into pg_temp.test_versions values(version_id,case_id,'DRAFT',version_id<>md5('self')::uuid);
    foreach slot in array array['PASSPORT_SCAN','VISA_SCAN','INVITATION_LETTER','CONTRACT_LETTER','POWER_OF_ATTORNEY'] loop
      if slot='POWER_OF_ATTORNEY' and version_id in (md5('self')::uuid,md5('missing-power')::uuid) then continue; end if;
      insert into pg_temp.documents values(md5(version_id::text||slot)::uuid,slot,
        not (version_id=md5('invalid-doc')::uuid and slot='PASSPORT_SCAN'));
      insert into pg_temp.application_document_versions values(version_id,slot,md5(version_id::text||slot)::uuid);
    end loop;
    rejected:=false;
    begin
      update pg_temp.test_versions set status='SUBMITTED' where id=version_id;
    exception when sqlstate '22023' then rejected:=true;
    end;
    if rejected is distinct from (version_id in (md5('missing-power')::uuid,md5('invalid-doc')::uuid,md5('company')::uuid)) then
      raise exception 'Unexpected guard result for test version %',version_id;
    end if;
  end loop;
end $test$;
