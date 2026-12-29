-- Complete routing for already received cases with no active reviewer.
do $$ declare x record; reviewer uuid; rs uuid; begin
 select id into strict rs from owbd.offices where code='RS' and active;
 select id into strict reviewer from auth.users where lower(email)='marko.inspector@oneworldbd.test';
 if not owbd.staff_role_allowed(reviewer,rs,array['RS_INSPECTOR']) then raise insufficient_privilege;end if;
 for x in select c.id,v.id version_id,i.actor from owbd.office_intakes i join auth.users u on u.id=i.actor
 join owbd.cases c on c.id=i.case_id and c.current_version_id=i.version_id
 join owbd.application_versions v on v.id=i.version_id
 where v.status='RS_PENDING' and c.current_inspection_id is null and owbd.paid_case_version(c.id,v.id)
 and coalesce(u.raw_app_meta_data->>'owbd_acceptance','false')<>'true'
 and not exists(select from owbd.assignments a where a.application_version_id=v.id and a.duty='RS_INSPECTION' and a.ended_at is null)
 order by c.id for update of c
 loop
  insert into owbd.assignments(application_id,application_version_id,officer_id,assigned_by,assigned_at,reason,duty)
  values(x.id,x.version_id,reviewer,x.actor,now(),'Automatic Serbia physical review routing','RS_INSPECTION');
  insert into owbd.audit_events(actor_id,occurred_at,office_id,action,entity_type,entity_id,correlation_id,event_key,result_code,record_version_id)
  values(x.actor,now(),rs,'ASSIGN','CASE',x.id,x.id::text,'AUTO_RS_INSPECTION:'||x.version_id,'SUCCESS',x.version_id);
 end loop;
 select id into strict reviewer from auth.users where lower(email)='ana.legal@oneworldbd.test';
 if not owbd.staff_role_allowed(reviewer,rs,array['RS_LEGAL']) then raise insufficient_privilege;end if;
 for x in select c.id,v.id version_id,j.id inspection_id,j.finalized_by from owbd.office_intakes i
 join auth.users u on u.id=i.actor join owbd.cases c on c.id=i.case_id and c.current_version_id=i.version_id
 join owbd.application_versions v on v.id=i.version_id join owbd.inspections j on j.id=c.current_inspection_id and j.current
 where j.status='LOCKED' and owbd.office_duty_open(c.id,'RS_LEGAL')
 and coalesce(u.raw_app_meta_data->>'owbd_acceptance','false')<>'true'
 and not exists(select from owbd.assignments a where a.application_version_id=v.id and a.duty='RS_LEGAL' and a.ended_at is null)
 order by c.id for update of c
 loop
  if reviewer=x.finalized_by then raise insufficient_privilege;end if;
  insert into owbd.assignments(application_id,application_version_id,officer_id,assigned_by,assigned_at,reason,duty)
  values(x.id,x.version_id,reviewer,x.finalized_by,now(),'Physical review completed; forwarded to legal','RS_LEGAL');
  insert into owbd.audit_events(actor_id,occurred_at,office_id,action,entity_type,entity_id,correlation_id,event_key,result_code,record_version_id)
  values(x.finalized_by,now(),rs,'ASSIGN','CASE',x.id,x.inspection_id::text,'AUTO_RS_LEGAL:'||x.inspection_id,'SUCCESS',x.version_id);
 end loop;
end $$;
