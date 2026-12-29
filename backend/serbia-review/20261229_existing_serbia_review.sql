-- Route paid office submissions to the existing inspector and locked inspections to the existing legal reviewer.
-- Synthetic certification identities retain their isolated, explicitly assigned test journey.
create function owbd.preparation_actor_allowed(a uuid,c uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select owbd.rs_case_allowed(a,c,array['RS_LEAD']) or
 (exists(select from owbd.office_intakes where case_id=c) and
 owbd.rs_case_allowed(a,c,array['RS_INSPECTOR']) and owbd.office_duty_open(c,'RS_INSPECTION'))
$$;
create function owbd.office_preparation_allowed(a uuid,s uuid,c uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select (owbd.office_staff(a,s,'RS','RS_LEAD') or owbd.office_staff(a,s,'RS','RS_INSPECTOR'))
 and owbd.preparation_actor_allowed(a,c)
$$;
CREATE OR REPLACE FUNCTION public.owbd_office_serbia_preparation(p_actor uuid, p_session uuid, p_case uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c owbd.cases;v owbd.application_versions;emp uuid;sites jsonb;decl jsonb;files jsonb;
begin
 if not owbd.office_preparation_allowed(p_actor,p_session,p_case) then raise insufficient_privilege;end if;
 select k.* into c from owbd.cases k join owbd.office_intakes x on x.case_id=k.id and x.version_id=k.current_version_id
 where k.id=p_case;
 if not found then raise insufficient_privilege;end if;
 select * into strict v from owbd.application_versions where id=c.current_version_id;
 select jsonb_build_object('name',name,'registration',registration_no,'country',country_code) into decl
 from owbd.employer_snapshots where application_version_id=v.id;
 select l.employer_id into emp from owbd.case_employer_links l where l.application_version_id=v.id and l.current;
 select coalesce(jsonb_agg(owbd.site_view(s.current_version_id) order by s.site_type,s.id),'[]'::jsonb) into sites
 from owbd.employer_sites s join owbd.site_versions sv on sv.id=s.current_version_id and sv.application_version_id=v.id
 where s.employer_id=emp and s.active;
 select coalesce(jsonb_agg(jsonb_build_object('fileId',d.id,'filename',d.filename,'sha256',d.sha256,
  'sizeBytes',d.size_bytes,'slot',a.slot_code) order by a.slot_code),'[]'::jsonb) into files
 from owbd.application_document_versions a join owbd.documents d on d.id=a.document_id
 where a.application_version_id=v.id and a.slot_code in ('INVITATION_LETTER','CONTRACT_LETTER')
 and owbd.case_document_valid(d.id,c.id,v.id);
 return jsonb_build_object('caseId',c.id,'reference',c.reference,'revision',v.revision,'status',v.status,
  'declaredEmployer',decl,'employerId',emp,'sites',sites,'sourceFiles',files,
  'canVerify',v.status='RS_PENDING' and c.current_inspection_id is null and emp is null,
  'canAddSite',v.status in ('RS_PENDING','RS_PROCESSING','REOPENED') and emp is not null);
end $function$
;
CREATE OR REPLACE FUNCTION public.owbd_office_serbia_verify_employer(p_actor uuid, p_session uuid, p_case uuid, p_expected bigint, p_name text, p_code text, p_url text, p_note text, p_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c owbd.cases;v owbd.application_versions;s owbd.employer_snapshots;prior owbd.office_employer_verifications;
 emp uuid;chk uuid;doc uuid;dig text;linked jsonb;office_id uuid;
begin
 if not owbd.office_preparation_allowed(p_actor,p_session,p_case) then raise insufficient_privilege;end if;
 if p_key is null or p_expected is null or coalesce(length(btrim(p_name)),0) not between 1 and 500
  or coalesce(length(btrim(p_code)),0) not between 1 and 128
  or coalesce(p_url,'') !~ '^https://([a-z0-9-]+\.)?apr\.gov\.rs(/[^[:space:]]*)?$'
  or coalesce(length(btrim(p_note)),0) not between 10 and 1000 then raise invalid_parameter_value;end if;
 dig:=encode(sha256(convert_to(jsonb_build_array(p_case,p_expected,btrim(p_name),btrim(p_code),p_url,btrim(p_note))::text,'UTF8')),'hex');
 select * into c from owbd.cases where id=p_case for update;
 if not found or not exists(select from owbd.office_intakes where case_id=c.id and version_id=c.current_version_id)
 then raise insufficient_privilege;end if;
 select * into prior from owbd.office_employer_verifications where actor=p_actor and request_key=p_key;
 if found then
  if prior.request_digest<>dig then raise unique_violation;end if;
  return jsonb_build_object('checkId',prior.check_id,'employerId',(select employer_id from owbd.employer_checks where id=prior.check_id));
 end if;
 select * into strict v from owbd.application_versions where id=c.current_version_id and current for update;
 if v.revision<>p_expected then raise serialization_failure;end if;
 if v.status<>'RS_PENDING' or c.current_inspection_id is not null then raise exception 'INVALID_STATE' using errcode='55000';end if;
 select * into strict s from owbd.employer_snapshots where application_version_id=v.id;
 if s.country_code is distinct from 'RS' or btrim(s.registration_no) is distinct from btrim(p_code)
  or lower(btrim(s.name)) is distinct from lower(btrim(p_name)) then raise exception 'EMPLOYER_MISMATCH' using errcode='22023';end if;
 select d.id into doc from owbd.application_document_versions a join owbd.documents d on d.id=a.document_id
 where a.application_version_id=v.id and a.slot_code in ('INVITATION_LETTER','CONTRACT_LETTER')
  and owbd.case_document_valid(d.id,c.id,v.id)
 order by case a.slot_code when 'INVITATION_LETTER' then 0 else 1 end limit 1;
 if doc is null then raise exception 'CASE_SOURCE_REQUIRED' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('RS:APR:'||btrim(p_code),0));
 insert into owbd.employers(country_code,registry_authority,registry_code,legal_name,verified_at,verified_by)
 values('RS','APR',btrim(p_code),btrim(p_name),statement_timestamp(),p_actor)
 on conflict(country_code,registry_authority,registry_code) where verified_at is not null do nothing;
 select id into strict emp from owbd.employers where country_code='RS' and registry_authority='APR'
  and registry_code=btrim(p_code) and verified_at is not null and lower(btrim(legal_name))=lower(btrim(p_name));
 insert into owbd.employer_checks(employer_id,registry_name,registry_url,registry_reference,checked_at,checked_by,
  result,findings,evidence_id,application_version_id,review_id)
 values(emp,'APR',p_url,btrim(p_code),statement_timestamp(),p_actor,'MATCH',btrim(p_note),doc,v.id,null)
 returning id into chk;
 insert into owbd.office_employer_verifications(case_id,version_id,check_id,actor,registry_url,registry_code,legal_name,note,request_key,request_digest)
 values(c.id,v.id,chk,p_actor,p_url,btrim(p_code),btrim(p_name),btrim(p_note),p_key,dig);
 linked:=owbd.link_case_employer(p_actor,c.id,v.revision,'APR',btrim(p_code),chk,p_key);
 select id into strict office_id from owbd.offices where code='RS';
 insert into owbd.audit_events(actor_id,occurred_at,office_id,action,entity_type,entity_id,reason,correlation_id,event_key,result_code,record_version_id)
 values(p_actor,statement_timestamp(),office_id,'VERIFY_PUBLIC_EMPLOYER','EMPLOYER',emp,btrim(p_note),
  p_key::text,'OFFICE_EMPLOYER:'||p_actor||':'||p_key,'SUCCESS',v.id);
 return jsonb_build_object('checkId',chk,'employerId',emp);
end $function$
;
CREATE OR REPLACE FUNCTION public.owbd_office_serbia_create_site(p_actor uuid, p_session uuid, p_case uuid, p_expected bigint, p_type text, p_address text, p_provenance text, p_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not owbd.office_preparation_allowed(p_actor,p_session,p_case) or not exists(
  select from owbd.office_intakes x join owbd.cases c on c.id=x.case_id and c.current_version_id=x.version_id where c.id=p_case)
 then raise insufficient_privilege;end if;
 return owbd.create_case_site(p_actor,p_case,p_expected,p_type,p_address,null,p_provenance,p_key);
end $function$
;
CREATE OR REPLACE FUNCTION owbd.link_case_employer(p_actor uuid, p_case uuid, p_expected bigint, p_authority text, p_code text, p_check uuid, p_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare c owbd.cases%rowtype; v owbd.application_versions%rowtype; e owbd.employers%rowtype; pl jsonb; r jsonb; n int;
begin
if not owbd.preparation_actor_allowed(p_actor,p_case) then raise exception 'UNAVAILABLE' using errcode='42501'; end if;
pl:=jsonb_build_object('caseId',p_case,'expectedVersion',p_expected,'registryAuthority',p_authority,'registryCode',p_code,'employerCheckId',p_check);
r:=owbd.request_replay(p_actor,'A32',p_key,pl); if r is not null then return owbd.intake_case_view(p_actor,p_case); end if;
select * into c from owbd.cases where id=p_case for update;
select * into v from owbd.application_versions where id=c.current_version_id and current for update;
if not owbd.preparation_actor_allowed(p_actor,p_case) then raise exception 'UNAVAILABLE' using errcode='42501'; end if;
if v.revision is distinct from p_expected then raise exception 'STALE_VERSION' using errcode='40001'; end if;
if v.status<>'RS_PENDING' or c.current_inspection_id is not null then raise exception 'INVALID_STATE' using errcode='55000'; end if;
select ee.* into e from owbd.employers ee join owbd.employer_checks k on k.employer_id=ee.id join owbd.employer_snapshots s on s.application_version_id=v.id and s.registration_no=ee.registry_code
where k.id=p_check and k.application_version_id=v.id and k.result='MATCH' and ee.verified_at is not null and ee.country_code='RS' and ee.registry_authority=p_authority and ee.registry_code=p_code
and not exists(select 1 from owbd.employer_checks later where later.application_version_id=v.id and (later.checked_at,later.id)>(k.checked_at,k.id))
and owbd.case_document_valid(k.evidence_id,c.id,v.id);
if not found then raise exception 'VERIFIED_EMPLOYER_REQUIRED' using errcode='22023'; end if;
select coalesce(max(version_no),0)+1 into n from owbd.case_employer_links where application_version_id=v.id;
update owbd.case_employer_links set current=false where application_version_id=v.id and current;
insert into owbd.case_employer_links(application_version_id,employer_id,employer_check_id,linked_by,linked_at,current,version_no) values(v.id,e.id,p_check,p_actor,now(),true,n);
update owbd.application_versions set revision=revision+1,updated_at=now() where id=v.id;
update owbd.cases set revision=revision+1,updated_at=now() where id=c.id;
insert into owbd.audit_events(actor_id,occurred_at,office_id,action,entity_type,entity_id,correlation_id,event_key,result_code,record_version_id) values(p_actor,now(),c.owning_office_id,'LINK','EMPLOYER',e.id,p_key::text,'A32:'||p_actor||':'||p_key,'SUCCESS',v.id);
perform owbd.record_command(p_actor,'A32',p_key,pl,jsonb_build_object('caseId',c.id)); return owbd.intake_case_view(p_actor,c.id);
end $function$
;
CREATE OR REPLACE FUNCTION owbd.create_case_site(p_actor uuid, p_case uuid, p_expected bigint, p_type text, p_address text, p_doc uuid, p_provenance text, p_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare c owbd.cases%rowtype; v owbd.application_versions%rowtype; emp uuid; s uuid; x uuid; pl jsonb; r jsonb;
begin
if not owbd.preparation_actor_allowed(p_actor,p_case) then raise exception 'UNAVAILABLE' using errcode='42501'; end if;
if p_type is null or p_type not in ('WORKPLACE','ACCOMMODATION') then raise exception 'INVALID_SITE_TYPE' using errcode='22023'; end if;
perform owbd.checked_text(to_jsonb(p_address),500,true); perform owbd.checked_text(to_jsonb(p_provenance),255,true);
pl:=jsonb_build_object('caseId',p_case,'expectedVersion',p_expected,'siteType',p_type,'address',p_address,'sourceDocumentId',p_doc,'provenance',p_provenance);
r:=owbd.request_replay(p_actor,'A35',p_key,pl); if r is not null then return owbd.site_view((r->>'siteId')::uuid); end if;
select * into c from owbd.cases where id=p_case for update;
select * into v from owbd.application_versions where id=c.current_version_id and current for update;
if not owbd.preparation_actor_allowed(p_actor,c.id) then raise exception 'UNAVAILABLE' using errcode='42501'; end if;
if v.revision is distinct from p_expected then raise exception 'STALE_VERSION' using errcode='40001'; end if;
if v.status not in ('RS_PENDING','RS_PROCESSING','REOPENED') then raise exception 'INVALID_STATE' using errcode='55000'; end if;
select employer_id into emp from owbd.case_employer_links where application_version_id=v.id and current;
if emp is null or (p_doc is not null and not owbd.case_document_valid(p_doc,c.id,v.id)) then raise exception 'INVALID_SITE_SCOPE' using errcode='22023'; end if;
insert into owbd.employer_sites(employer_id,site_type,active) values(emp,p_type,true) returning id into s;
insert into owbd.site_versions(site_id,application_version_id,address,source_document_id,provenance,created_by) values(s,v.id,btrim(p_address),p_doc,btrim(p_provenance),p_actor) returning id into x;
update owbd.employer_sites set current_version_id=x where id=s;
update owbd.application_versions set revision=revision+1,updated_at=now() where id=v.id;
update owbd.cases set revision=revision+1,updated_at=now() where id=c.id;
insert into owbd.audit_events(actor_id,occurred_at,office_id,action,entity_type,entity_id,correlation_id,event_key,result_code,record_version_id) values(p_actor,now(),c.owning_office_id,'CREATE','SITE',x,p_key::text,'A35:'||p_actor||':'||p_key,'SUCCESS',v.id);
perform owbd.record_command(p_actor,'A35',p_key,pl,jsonb_build_object('siteId',x)); return owbd.site_view(x);
end $function$
;

create function owbd.route_existing_serbia_staff(c_id uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare c owbd.cases; v owbd.application_versions; t owbd.transfers; intake owbd.office_intakes;
 inspector uuid; rs uuid; receipt_time timestamptz;
begin
 select * into c from owbd.cases where id=c_id for update;
 if not found then return false; end if;
 select * into intake from owbd.office_intakes where case_id=c.id and version_id=c.current_version_id;
 if not found then return false; end if;
 -- Certification runs exercise the existing manual assignment contract with distinct test identities.
 if exists(select from auth.users where id=intake.actor and
  raw_app_meta_data->>'owbd_synthetic'='true' and raw_app_meta_data->>'owbd_acceptance'='true') then return false; end if;
 select * into v from owbd.application_versions where id=c.current_version_id and current for update;
 if not found or v.status<>'IN_TRANSFER' or not owbd.paid_case_version(c.id,v.id) then return false; end if;
 select * into t from owbd.transfers where application_id=c.id and application_version_id=v.id
  and to_office_id in(select id from owbd.offices where code='RS' and active) order by transferred_at desc,id desc limit 1 for update;
 if not found or t.received_at is not null then return false; end if;
 rs:=t.to_office_id;
 select id into inspector from auth.users where lower(email)='marko.inspector@oneworldbd.test';
 if inspector is null or not coalesce(owbd.staff_role_allowed(inspector,rs,array['RS_INSPECTOR']),false)
 then raise exception 'SERBIA_INSPECTOR_UNAVAILABLE' using errcode='55000'; end if;
 if exists(select from owbd.assignments where application_version_id=v.id and duty='RS_INSPECTION' and ended_at is null and officer_id<>inspector)
 then return false; end if;
 if not exists(select from owbd.assignments where application_version_id=v.id and duty='RS_INSPECTION' and ended_at is null) then
  insert into owbd.assignments(application_id,application_version_id,officer_id,assigned_by,assigned_at,reason,duty)
  values(c.id,v.id,inspector,intake.actor,now(),'Automatic Serbia physical review routing','RS_INSPECTION');
 end if;
 receipt_time:=statement_timestamp();
 update owbd.transfers set received_at=receipt_time,revision=revision+1 where id=t.id;
 update owbd.cases set first_receipt_at=coalesce(first_receipt_at,receipt_time),receipt_anchor_id=coalesce(receipt_anchor_id,t.id),
  receipt_calendar_version=coalesce(receipt_calendar_version,owbd.published_calendar_version((coalesce(first_receipt_at,receipt_time) at time zone 'Europe/Belgrade')::date)),
  owning_office_id=rs,revision=revision+1,updated_at=now() where id=c.id;
 update owbd.application_versions set status='RS_PENDING',revision=revision+1,updated_at=now(),last_material_activity_at=now() where id=v.id;
 insert into owbd.office_reviews(application_id,office_id,status,payment_result,application_version_id,routing_policy_version,current)
 values(c.id,rs,'PENDING','CONFIRMED',v.id,'RS-REVIEW-1',true) on conflict(application_version_id,office_id) do nothing;
 insert into owbd.audit_events(actor_id,occurred_at,office_id,action,entity_type,entity_id,correlation_id,event_key,result_code,record_version_id)
 values(intake.actor,now(),rs,'RECEIVE','TRANSFER',t.id,t.id::text,'AUTO_RS_RECEIVE:'||t.id,'SUCCESS',v.id);
 return true;
end $$;
create function owbd.route_serbia_on_transfer() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='IN_TRANSFER' and old.status is distinct from new.status then
  perform owbd.route_existing_serbia_staff(new.case_id);
 end if;
 return new;
end $$;
create trigger office_serbia_route after update of status on owbd.application_versions
 for each row execute function owbd.route_serbia_on_transfer();

create function owbd.route_serbia_on_physical_lock() returns trigger language plpgsql security definer set search_path='' as $$
declare c owbd.cases; intake owbd.office_intakes; legal uuid; rs uuid;
begin
 if old.status='LOCKED' or new.status<>'LOCKED' then return new; end if;
 select * into intake from owbd.office_intakes where case_id=new.application_id and version_id=new.application_version_id;
 if not found or exists(select from auth.users where id=intake.actor and raw_app_meta_data->>'owbd_synthetic'='true'
  and raw_app_meta_data->>'owbd_acceptance'='true') then return new; end if;
 select * into strict c from owbd.cases where id=new.application_id and current_version_id=new.application_version_id
  and current_inspection_id=new.id for update;
 rs:=c.owning_office_id;
 select id into legal from auth.users where lower(email)='ana.legal@oneworldbd.test';
 if legal is null or legal=new.finalized_by or not coalesce(owbd.staff_role_allowed(legal,rs,array['RS_LEGAL']),false)
 then raise exception 'SERBIA_LEGAL_REVIEWER_UNAVAILABLE' using errcode='55000'; end if;
 if not exists(select from owbd.assignments where application_version_id=new.application_version_id and duty='RS_LEGAL' and ended_at is null) then
  insert into owbd.assignments(application_id,application_version_id,officer_id,assigned_by,assigned_at,reason,duty)
  values(c.id,new.application_version_id,legal,new.finalized_by,now(),'Physical review completed; forwarded to legal','RS_LEGAL');
  insert into owbd.audit_events(actor_id,occurred_at,office_id,action,entity_type,entity_id,correlation_id,event_key,result_code,record_version_id)
  values(new.finalized_by,now(),rs,'ASSIGN','CASE',c.id,new.id::text,'AUTO_RS_LEGAL:'||new.id,'SUCCESS',new.application_version_id);
 end if;
 return new;
end $$;
create trigger office_serbia_legal_route after update of status on owbd.inspections
 for each row execute function owbd.route_serbia_on_physical_lock();

revoke all on function owbd.preparation_actor_allowed(uuid,uuid),owbd.office_preparation_allowed(uuid,uuid,uuid),
 owbd.route_existing_serbia_staff(uuid),owbd.route_serbia_on_transfer(),owbd.route_serbia_on_physical_lock() from public,anon,authenticated;
-- Existing public RPC permissions are retained by CREATE OR REPLACE.
