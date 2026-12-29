-- Read-only checks against the deployed routing contract and existing assignments.
begin;
do $$
declare inspector uuid; legal uuid; rs uuid; c uuid;
begin
 select id into strict rs from owbd.offices where code='RS' and active;
 select id into strict inspector from auth.users where lower(email)='marko.inspector@oneworldbd.test';
 select id into strict legal from auth.users where lower(email)='ana.legal@oneworldbd.test';
 if inspector=legal or not owbd.staff_role_allowed(inspector,rs,array['RS_INSPECTOR'])
 or not owbd.staff_role_allowed(legal,rs,array['RS_LEGAL']) then raise exception 'REVIEWER_ROLE_INVALID';end if;
 if not exists(select from pg_trigger where tgrelid='owbd.application_versions'::regclass and tgname='office_serbia_route' and tgenabled='O')
 or not exists(select from pg_trigger where tgrelid='owbd.inspections'::regclass and tgname='office_serbia_legal_route' and tgenabled='O')
 then raise exception 'ROUTING_TRIGGER_DISABLED';end if;
 for c in select k.id from owbd.office_intakes x join auth.users u on u.id=x.actor
 join owbd.cases k on k.id=x.case_id and k.current_version_id=x.version_id
 join owbd.application_versions v on v.id=x.version_id
 where v.status='RS_PENDING' and k.current_inspection_id is null
 and owbd.paid_case_version(k.id,v.id) and coalesce(u.raw_app_meta_data->>'owbd_acceptance','false')<>'true'
 loop
  if not exists(select from owbd.assignments a where a.application_version_id=(select current_version_id from owbd.cases where id=c)
   and a.duty='RS_INSPECTION' and a.officer_id=inspector and a.ended_at is null)
  or not owbd.preparation_actor_allowed(inspector,c) or owbd.preparation_actor_allowed(legal,c)
  then raise exception 'PHYSICAL_REVIEW_ROUTING_INVALID';end if;
 end loop;
 if exists(select from owbd.office_intakes x join auth.users u on u.id=x.actor
 join owbd.cases k on k.id=x.case_id and k.current_version_id=x.version_id
 join owbd.application_versions v on v.id=x.version_id
 where v.status='IN_TRANSFER' and owbd.paid_case_version(k.id,v.id)
 and coalesce(u.raw_app_meta_data->>'owbd_acceptance','false')<>'true')
 then raise exception 'PAID_TRANSFER_NOT_ROUTED';end if;
end $$;
rollback;
