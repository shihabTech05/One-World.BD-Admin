-- Prevent individual endpoints from submitting or charging a grouped member.
create function owbd.guard_company_submission_write()
returns trigger language plpgsql security definer set search_path='' as $$
declare b uuid;
begin
 if tg_table_name='application_versions' then
  if old.status='DRAFT' and new.status='SUBMITTED' then
   select submission_id into b from owbd.office_company_submission_members where version_id=new.id;
  end if;
 else
  select submission_id into b from owbd.office_company_submission_members where version_id=new.application_version_id;
 end if;
 if b is not null and current_setting('owbd.company_submission',true) is distinct from b::text then
  raise exception 'COMPANY_SUBMISSION_REQUIRED' using errcode='55000';
 end if;
 return new;
end $$;
create trigger guard_company_submission_version before update of status on owbd.application_versions
 for each row execute function owbd.guard_company_submission_write();
create trigger guard_company_submission_order before insert on owbd.payment_orders
 for each row execute function owbd.guard_company_submission_write();
revoke all on function owbd.guard_company_submission_write() from public,anon,authenticated;

create or replace function public.owbd_office_company_submission(p_actor uuid,p_session uuid,p_case uuid,p_operation text,p_args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare b uuid; s owbd.office_company_submissions; m record; v jsonb; result jsonb; items jsonb; fee jsonb;
 n integer; ord uuid; route jsonb; cfg record; newcase jsonb; expected jsonb; consent text;
begin
 if current_user not in ('service_role','postgres') or jsonb_typeof(p_args) is distinct from 'object' then raise insufficient_privilege; end if;
 b:=owbd.office_submission_scope(p_actor,p_session,p_case);
 select * into strict s from owbd.office_company_submissions where id=b;
 if p_operation='ADD' then
  if s.state<>'DRAFT' or p_args->>'requestKey' is null or (select count(*) from jsonb_object_keys(p_args))<>1 then raise exception 'INVALID_STATE' using errcode='55000'; end if;
  newcase:=public.owbd_office_intake(p_actor,p_session,s.company_id,
   (select profile_id from owbd.office_intakes where case_id=b),true,(p_args->>'requestKey')::uuid);
  if not exists(select from owbd.office_company_submission_members where case_id=(newcase->>'caseId')::uuid) then
   insert into owbd.office_company_submission_members(case_id,version_id,submission_id,position)
   select (newcase->>'caseId')::uuid,(newcase->>'applicationVersionId')::uuid,b,coalesce(max(position),0)+1
   from owbd.office_company_submission_members where submission_id=b;
  elsif not exists(select from owbd.office_company_submission_members where case_id=(newcase->>'caseId')::uuid and submission_id=b) then
   raise exception 'REQUEST_KEY_CONFLICT' using errcode='22023';
  end if;
 elsif p_operation='FINALIZE' then
  if jsonb_typeof(p_args->'members') is distinct from 'array' or p_args->'consentAccepted' is distinct from 'true'::jsonb
   or jsonb_typeof(p_args->'consentVersion') is distinct from 'string'
   or (select count(*) from jsonb_object_keys(p_args))<>3 then raise invalid_parameter_value; end if;
  expected:=p_args->'members'; consent:=p_args->>'consentVersion';
  select count(*) into n from owbd.office_company_submission_members where submission_id=b;
  if jsonb_array_length(expected)<>n or (select count(distinct x->>'caseId') from jsonb_array_elements(expected) x)<>n then raise invalid_parameter_value; end if;
  if s.state='DRAFT' then
   perform set_config('owbd.company_submission',b::text,true);
   for m in select sm.*,v.revision,v.status from owbd.office_company_submission_members sm
     join owbd.cases c on c.id=sm.case_id and c.current_version_id=sm.version_id
     join owbd.application_versions v on v.id=sm.version_id
     where sm.submission_id=b order by sm.position
   loop
    if m.status<>'DRAFT' or not exists(select from jsonb_array_elements(expected) x
      where x->>'caseId'=m.case_id::text and x->>'revision'=m.revision::text) then
      raise exception 'STALE_VERSION' using errcode='40001'; end if;
    perform owbd.finalize_intake_case_core(p_actor,m.case_id,m.revision,consent,true,gen_random_uuid(),null);
   end loop;
   if (select count(*) from owbd.office_company_submission_members sm join owbd.cases c
     on c.id=sm.case_id and c.current_version_id=sm.version_id join owbd.application_versions av on av.id=sm.version_id
     where sm.submission_id=b and av.status='SUBMITTED')<>n then raise exception 'INVALID_STATE' using errcode='55000'; end if;
   update owbd.office_company_submissions set state='SUBMITTED' where id=b;
   perform set_config('owbd.company_submission','',true);
  elsif s.state not in ('SUBMITTED','ORDERED','PAID') then raise exception 'INVALID_STATE' using errcode='55000'; end if;
 elsif p_operation='ORDER' then
  if p_args<>'{}'::jsonb then raise invalid_parameter_value; end if;
  if s.state='SUBMITTED' then
   select count(*) into n from owbd.office_company_submission_members where submission_id=b;
   if exists(select from owbd.office_company_submission_members sm join owbd.cases c on c.id=sm.case_id
    join owbd.application_versions av on av.id=c.current_version_id where sm.submission_id=b
    and (c.current_version_id<>sm.version_id or av.status<>'SUBMITTED' or av.snapshot_digest is null)) then raise exception 'INVALID_STATE' using errcode='55000'; end if;
   fee:=owbd.office_submission_fee();
   select value,version_no into cfg from owbd.settings_versions where key='BD_REVIEW_ENABLED' and active and effective_from<=now() order by version_no desc limit 1;
   if found then
    if jsonb_typeof(cfg.value)<>'boolean' then raise exception 'INVALID_ROUTING_POLICY' using errcode='55000'; end if;
    route:=jsonb_build_object('reviewEnabled',(cfg.value::text)::boolean,'version',cfg.version_no::text);
   else route:=jsonb_build_object('reviewEnabled',false,'version','DEMO-DIRECT-1'); end if;
   perform set_config('owbd.company_submission',b::text,true);
   insert into owbd.payment_orders(application_id,application_version_id,fee_version,currency,subtotal,tax_total,total,status,created_at,expires_at,is_simulated,fee_snapshot,routing_policy_snapshot)
   select b,version_id,fee->>'version','BDT',(fee->>'subtotal')::numeric*n,(fee->>'tax')::numeric*n,(fee->>'total')::numeric*n,
    'OPEN',now(),now()+interval '30 minutes',true,
    jsonb_build_object('version',fee->>'version','perApplicant',fee,'count',n,'subtotal',((fee->>'subtotal')::numeric*n)::text,
      'tax',((fee->>'tax')::numeric*n)::text,'total',((fee->>'total')::numeric*n)::text),route
   from owbd.office_company_submission_members where case_id=b returning id into ord;
   if ord is null then raise exception 'INVALID_STATE' using errcode='55000'; end if;
   update owbd.application_versions av set status='AWAITING_PAYMENT',revision=revision+1,updated_at=now()
    from owbd.office_company_submission_members sm where sm.submission_id=b and sm.version_id=av.id;
   update owbd.office_company_submissions set state='ORDERED',order_id=ord where id=b;
   perform set_config('owbd.company_submission','',true);
  elsif s.state not in ('ORDERED','PAID') then raise exception 'INVALID_STATE' using errcode='55000'; end if;
 elsif p_operation<>'READ' or p_args<>'{}'::jsonb then raise invalid_parameter_value; end if;
 select * into strict s from owbd.office_company_submissions where id=b;
 fee:=case when s.order_id is null then owbd.office_submission_fee()
  else (select fee_snapshot->'perApplicant' from owbd.payment_orders where id=s.order_id) end;
 select coalesce(jsonb_agg(jsonb_build_object('caseId',sm.case_id,'versionId',sm.version_id,'reference',c.reference,
   'name',coalesce(a.full_name,''),'status',av.status,'revision',av.revision,'amount',fee->>'total')
   order by sm.position),'[]'::jsonb) into items
 from owbd.office_company_submission_members sm join owbd.cases c on c.id=sm.case_id
 join owbd.application_versions av on av.id=sm.version_id left join owbd.applicant_snapshots a on a.application_version_id=av.id
 where sm.submission_id=b;
 result:=jsonb_build_object('submissionId',b,'state',s.state,'members',items,'orderId',s.order_id,
   'total',((fee->>'total')::numeric*jsonb_array_length(items))::text,'currency','BDT');
 if s.order_id is not null then result:=result||jsonb_build_object('payment',owbd.simulated_order_view(s.order_id)); end if;
 if p_operation='ADD' then result:=result||jsonb_build_object('addedCaseId',newcase->>'caseId'); end if;
 return result;
end $$;
