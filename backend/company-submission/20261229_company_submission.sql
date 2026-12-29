-- Company submissions group independently processed cases under one simulated payment.
create table owbd.office_company_submissions (
 id uuid primary key references owbd.cases(id),
 company_id uuid not null references owbd.companies(id),
 actor uuid not null references owbd.staff_profiles(user_id),
 state text not null default 'DRAFT' check(state in ('DRAFT','SUBMITTED','ORDERED','PAID')),
 order_id uuid unique references owbd.payment_orders(id),
 created_at timestamptz not null default now()
);
create table owbd.office_company_submission_members (
 case_id uuid primary key references owbd.cases(id),
 version_id uuid not null unique references owbd.application_versions(id),
 submission_id uuid not null references owbd.office_company_submissions(id),
 position integer not null check(position>0),
 unique(submission_id,position)
);
alter table owbd.office_company_submissions enable row level security;
alter table owbd.office_company_submission_members enable row level security;
revoke all on owbd.office_company_submissions,owbd.office_company_submission_members from public,anon,authenticated;
grant all on owbd.office_company_submissions,owbd.office_company_submission_members to service_role;

create function owbd.office_submission_scope(p_actor uuid,p_session uuid,p_case uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare b uuid; co uuid;
begin
 if not owbd.office_staff(p_actor,p_session,'BD','BD_INTAKE') then raise insufficient_privilege; end if;
 select i.company_id into co from owbd.office_intakes i join owbd.cases c on c.id=i.case_id and c.current_version_id=i.version_id
 where i.case_id=p_case and i.actor=p_actor;
 if co is null then raise insufficient_privilege; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_case::text,0));
 select submission_id into b from owbd.office_company_submission_members where case_id=p_case;
 if b is null then
  if not exists(select from owbd.cases c join owbd.application_versions v on v.id=c.current_version_id
    where c.id=p_case and v.status='DRAFT') then raise exception 'INVALID_STATE' using errcode='55000'; end if;
  insert into owbd.office_company_submissions(id,company_id,actor) values(p_case,co,p_actor);
  insert into owbd.office_company_submission_members(case_id,version_id,submission_id,position)
  select c.id,c.current_version_id,p_case,1 from owbd.cases c where c.id=p_case;
  b:=p_case;
 end if;
 perform 1 from owbd.office_company_submissions where id=b and company_id=co and actor=p_actor for update;
 if not found then raise insufficient_privilege; end if;
 return b;
end $$;

create function owbd.office_submission_fee()
returns jsonb language plpgsql stable set search_path='' as $$
declare f record; base numeric; tax numeric; components jsonb;
begin
 select schedule_version into f from owbd.fee_schedules where service_id='RS_EMPLOYMENT' and country_id='RS'
  and active and is_simulated and effective_from<=current_date and (effective_to is null or effective_to>=current_date)
  group by schedule_version order by max(version_no) desc,schedule_version desc limit 1;
 if not found then raise exception 'FEE_NOT_CONFIGURED' using errcode='55000'; end if;
 select sum(rate) filter(where component_code='SERVICE' and calculation_type='FLAT'),
 jsonb_agg(jsonb_build_object('component',component_code,'calculation',calculation_type,'rate',rate::text) order by component_code)
 into base,components from owbd.fee_schedules where schedule_version=f.schedule_version and service_id='RS_EMPLOYMENT'
 and country_id='RS' and active and is_simulated and effective_from<=current_date and (effective_to is null or effective_to>=current_date);
 if base is null or jsonb_array_length(components)<>2 then raise exception 'INVALID_FEE_SCHEDULE' using errcode='55000'; end if;
 select case calculation_type when 'FLAT' then rate when 'PERCENT' then round(base*rate/100,2) end into tax
 from owbd.fee_schedules where schedule_version=f.schedule_version and service_id='RS_EMPLOYMENT' and country_id='RS'
 and component_code='SIMULATED_TAX' and active and is_simulated and effective_from<=current_date and (effective_to is null or effective_to>=current_date);
 if tax is null then raise exception 'INVALID_FEE_SCHEDULE' using errcode='55000'; end if;
 return jsonb_build_object('version',f.schedule_version,'components',components,'subtotal',base::text,'tax',tax::text,'total',(base+tax)::text);
end $$;

create function public.owbd_office_company_submission(p_actor uuid,p_session uuid,p_case uuid,p_operation text,p_args jsonb)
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
revoke all on function public.owbd_office_company_submission(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.owbd_office_company_submission(uuid,uuid,uuid,text,jsonb) to service_role;

-- A receipt covers exactly the frozen members of its order.
create function owbd.office_case_payment_order(p_case uuid,p_version uuid)
returns uuid language sql stable set search_path='' as $$
 select o.id from owbd.payment_orders o where o.status='PAID' and o.is_simulated and
 ((o.application_id=p_case and o.application_version_id=p_version) or exists(
 select from owbd.office_company_submission_members m join owbd.office_company_submissions s on s.id=m.submission_id
 where m.case_id=p_case and m.version_id=p_version and s.order_id=o.id and s.state='PAID'))
 limit 1
$$;
create or replace function owbd.paid_case_version(p_case uuid,p_version uuid)
returns boolean language sql stable set search_path='' as $$
 select exists(select from owbd.receipts r join owbd.payment_attempts a on a.id=r.attempt_id and a.order_id=r.order_id
 where r.order_id=owbd.office_case_payment_order(p_case,p_version) and r.is_simulated and a.status='SUCCEEDED' and a.is_simulated)
$$;
create function owbd.office_company_settle_members()
returns trigger language plpgsql security definer set search_path='' as $$
declare b uuid; m record; acct uuid; bd uuid; rs uuid;
begin
 select id into b from owbd.office_company_submissions where order_id=new.order_id and state='ORDERED' for update;
 if b is null then return new; end if;
 if not exists(select from owbd.payment_orders o join owbd.payment_attempts a on a.order_id=o.id
   where o.id=new.order_id and o.status='PAID' and o.is_simulated and a.id=new.attempt_id and a.status='SUCCEEDED' and a.is_simulated) then
  raise exception 'INVALID_STATE' using errcode='55000'; end if;
 update owbd.office_company_submissions set state='PAID' where id=b;
 select id into bd from owbd.offices where code='BD' and active;
 select id into rs from owbd.offices where code='RS' and active;
 if bd is null or rs is null then raise exception 'OFFICE_NOT_CONFIGURED' using errcode='55000'; end if;
 for m in select sm.*,c.owner_id from owbd.office_company_submission_members sm join owbd.cases c on c.id=sm.case_id
  where sm.submission_id=b and sm.case_id<>b order by sm.position
 loop
  perform 1 from owbd.cases where id=m.case_id and current_version_id=m.version_id for update;
  if not found then raise exception 'STALE_VERSION' using errcode='40001'; end if;
  update owbd.application_versions set status='PAID',revision=revision+1,updated_at=now() where id=m.version_id and status='AWAITING_PAYMENT';
  if not found then raise exception 'INVALID_STATE' using errcode='55000'; end if;
  if (select (routing_policy_snapshot->>'reviewEnabled')::boolean from owbd.payment_orders where id=new.order_id) then
   insert into owbd.office_reviews(application_id,office_id,status,payment_result,application_version_id,routing_policy_version,current)
   select m.case_id,bd,'PENDING','CONFIRMED',m.version_id,routing_policy_snapshot->>'version',true from owbd.payment_orders where id=new.order_id;
   update owbd.application_versions set status='BD_REVIEW',revision=revision+1,updated_at=now() where id=m.version_id;
  elsif not owbd.office_hold_active(m.case_id,m.version_id) then
   insert into owbd.transfers(transferred_at,application_id,from_office_id,to_office_id,reason,application_version_id)
   values(now(),m.case_id,bd,rs,'DEMO_DIRECT_PAID_TRANSFER',m.version_id);
   update owbd.application_versions set status='IN_TRANSFER',revision=revision+1,updated_at=now() where id=m.version_id;
  end if;
  insert into owbd.notifications(recipient_id,application_id,type,title,body,created_at,event_key,application_version_id)
  values(m.owner_id,m.case_id,'PAYMENT',jsonb_build_object('en','Simulated payment successful','bn','সিমুলেটেড পেমেন্ট সফল'),
   jsonb_build_object('en','Your company payment receipt is available.','bn','প্রতিষ্ঠানের পেমেন্ট রসিদ পাওয়া যাচ্ছে।'),
   now(),'company-paid:'||new.order_id::text||':'||m.case_id::text,m.version_id);
 end loop;
 return new;
end $$;
create trigger office_company_receipt_settle after insert on owbd.receipts for each row execute function owbd.office_company_settle_members();

create or replace function owbd.manual_handoff_paid(p_case uuid,p_version uuid,p_receipt uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from owbd.cases c join owbd.office_intakes i on i.case_id=c.id and i.version_id=c.current_version_id
 join owbd.receipts r on r.id=p_receipt and r.is_simulated and r.order_id=owbd.office_case_payment_order(c.id,c.current_version_id)
 join owbd.applicant_snapshots s on s.application_version_id=c.current_version_id
 where c.id=p_case and c.current_version_id=p_version and owbd.login_phone(s.phone) is not null
 and owbd.paid_case_version(c.id,p_version))
$$;

CREATE OR REPLACE FUNCTION public.owbd_service_manual_issue(p_actor uuid, p_session uuid, p_case uuid, p_key uuid, p_digest text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c owbd.cases; h owbd.office_manual_handoffs; rc uuid; ph text;
begin
 if p_key is null or p_digest is null or p_digest !~ '^[0-9a-f]{64}$'
  or not owbd.office_staff(p_actor,p_session,'BD','BD_INTAKE') then raise insufficient_privilege;end if;
 select * into c from owbd.cases where id=p_case for update;
 if not found then raise insufficient_privilege;end if;
 select r.id into rc from owbd.receipts r join owbd.payment_orders o on o.id=r.order_id
 where o.id=owbd.office_case_payment_order(c.id,c.current_version_id)
  and owbd.manual_handoff_paid(c.id,c.current_version_id,r.id)
 order by r.issued_at desc,r.id desc limit 1;
 if rc is null or exists(select from owbd.case_claim_events where case_id=c.id)
 then raise exception 'HANDOFF_UNAVAILABLE' using errcode='55000';end if;
 select * into h from owbd.office_manual_handoffs where case_id=c.id for update;
 if found and h.request_key=p_key then
  if h.code_digest<>p_digest or h.expires_at<=now() then raise exception 'HANDOFF_EXPIRED' using errcode='55000';end if;
 else
  select owbd.login_phone(phone) into ph from owbd.applicant_snapshots where application_version_id=c.current_version_id;
  if exists(select from owbd.office_manual_handoffs m join owbd.cases other on other.id=m.case_id
    join owbd.applicant_snapshots s on s.application_version_id=other.current_version_id
    where m.case_id<>c.id and m.code_digest=p_digest and m.expires_at>now()
     and m.consumed_at is null and owbd.login_phone(s.phone)=ph)
  then raise exception 'CODE_COLLISION' using errcode='23505';end if;
  insert into owbd.office_manual_handoffs(case_id,version_id,receipt_id,issued_by,request_key,code_digest,expires_at)
  values(c.id,c.current_version_id,rc,p_actor,p_key,p_digest,now()+interval '24 hours')
  on conflict(case_id) do update set version_id=excluded.version_id,receipt_id=excluded.receipt_id,
   issued_by=excluded.issued_by,request_key=excluded.request_key,code_digest=excluded.code_digest,
   issued_at=now(),expires_at=excluded.expires_at,setup_digest=null,setup_expires_at=null,
   subject_id=null,intent_id=null,consumed_at=null;
  insert into owbd.audit_events(actor_id,occurred_at,office_id,action,entity_type,entity_id,correlation_id,event_key,result_code,record_version_id)
   values(p_actor,now(),c.owning_office_id,'CREATE','MANUAL_ACCESS',c.id,p_key::text,'MANUAL_ACCESS:'||p_key,'SUCCESS',c.current_version_id);
 end if;
 select * into strict h from owbd.office_manual_handoffs where case_id=c.id;
 return jsonb_build_object('caseId',c.id,'receiptId',h.receipt_id,'expiresAt',h.expires_at);
end $function$
;

CREATE OR REPLACE FUNCTION owbd.claim_paid_activation(p_actor uuid, p_token text, p_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare it owbd.activation_intents%rowtype; c owbd.cases%rowtype; v owbd.application_versions%rowtype; old_account owbd.accounts%rowtype; target owbd.accounts%rowtype; u record; snap owbd.applicant_snapshots%rowtype; token_hash text; route text; expected_contact text; actual_contact text; pl jsonb; replay jsonb; x uuid;
begin
 if not owbd.intake_verified_subject(p_actor) or exists(select 1 from owbd.staff_profiles where user_id=p_actor) then raise exception 'UNAVAILABLE' using errcode='42501'; end if;
 if p_token is null or length(p_token) not between 32 and 4096 then raise exception 'UNAVAILABLE' using errcode='42501'; end if;
 token_hash:=encode(sha256(convert_to(p_token,'UTF8')),'hex');
 pl:=jsonb_build_object('tokenDigest',token_hash);
 replay:=owbd.request_replay(p_actor,'A19',p_key,pl);
 if replay is not null then
  if not exists(select 1 from owbd.case_claim_events e join owbd.cases cc on cc.id=e.case_id and cc.owner_id=e.claimed_account_id join owbd.accounts ac on ac.id=e.claimed_account_id where e.id=(replay->>'claimId')::uuid and e.auth_subject_id=p_actor and ac.auth_user_id=p_actor and ac.account_status='ACTIVE') then raise exception 'UNAVAILABLE' using errcode='42501'; end if;
  return owbd.citizen_account_view(p_actor);
 end if;
 select * into it from owbd.activation_intents where token_digest=token_hash;
 if not found then raise exception 'UNAVAILABLE' using errcode='42501'; end if;
 select * into c from owbd.cases where id=it.case_id for update;
 select * into it from owbd.activation_intents where id=it.id for update;
 if exists(select 1 from owbd.office_intakes where case_id=it.case_id)
  and not exists(select 1 from owbd.office_activation_deliveries d where d.intent_id=it.id and d.subject_id=p_actor and d.state='SENT')
  and not owbd.office_simulation_intent_allowed(it.id,p_actor)
  and not exists(select from owbd.office_manual_handoffs m where m.intent_id=it.id
   and m.case_id=it.case_id and m.subject_id=p_actor and m.consumed_at is null
   and m.setup_expires_at>now() and owbd.manual_handoff_paid(m.case_id,m.version_id,m.receipt_id))
 then raise exception 'UNAVAILABLE' using errcode='42501'; end if;
 if it.token_digest is distinct from token_hash or it.used_at is not null or it.revoked_at is not null or it.expires_at<=now() or c.owner_id is distinct from it.intended_account_id then raise exception 'UNAVAILABLE' using errcode='42501'; end if;
 select * into v from owbd.application_versions where id=c.current_version_id and case_id=c.id and current for update;
 if not found or not owbd.paid_case_version(c.id,v.id) or not exists(select 1 from owbd.receipts rc join owbd.payment_orders po on po.id=rc.order_id and po.id=owbd.office_case_payment_order(c.id,v.id) and po.status='PAID' and po.is_simulated join owbd.payment_attempts pa on pa.id=rc.attempt_id and pa.order_id=po.id and pa.status='SUCCEEDED' and pa.is_simulated where rc.id=it.receipt_id and rc.is_simulated) then raise exception 'UNAVAILABLE' using errcode='42501'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('account:'||p_actor::text,0));
 select * into old_account from owbd.accounts where id=it.intended_account_id for update;
 if not found or old_account.account_status not in ('PENDING_ACTIVATION','ACTIVE') or (old_account.auth_user_id is not null and old_account.auth_user_id<>p_actor) then raise exception 'UNAVAILABLE' using errcode='42501'; end if;
 select email,phone,email_confirmed_at,phone_confirmed_at into u from auth.users where id=p_actor;
 if old_account.auth_user_id is not null and not exists(select 1 from owbd.office_intakes where case_id=c.id) then
  route:=old_account.contact_route;
  expected_contact:=case when route='EMAIL' and old_account.verified_email_at is not null then old_account.email when route='PHONE' and old_account.verified_mobile_at is not null then old_account.mobile end;
 else
  select * into snap from owbd.applicant_snapshots where application_version_id=v.id;
  route:=snap.contact_route;
  expected_contact:=case when route='EMAIL' then snap.email when route='PHONE' then snap.phone end;
 end if;
 actual_contact:=case when route='EMAIL' and u.email_confirmed_at is not null then u.email when route='PHONE' and u.phone_confirmed_at is not null then u.phone end;
 if exists(select from owbd.office_manual_handoffs m where m.intent_id=it.id and m.subject_id=p_actor
  and m.consumed_at is null and m.setup_expires_at>now()) then
  -- The handoff has already bound the managed subject to the paid case.
  route:='EMAIL';expected_contact:=u.email;
  actual_contact:=case when u.email_confirmed_at is not null then u.email end;
 elsif owbd.office_simulation_intent_allowed(it.id,p_actor) then
  route:='EMAIL';expected_contact:=u.email;actual_contact:=u.email;
 end if;
 if expected_contact is null or actual_contact is null or (case when route='EMAIL' then lower(btrim(expected_contact)) is distinct from lower(btrim(actual_contact)) else btrim(expected_contact) is distinct from btrim(actual_contact) end) then raise exception 'UNAVAILABLE' using errcode='42501'; end if;
 select * into target from owbd.accounts where auth_user_id=p_actor for update;
 if found then
  if target.account_status not in ('ACTIVE','PENDING_ACTIVATION') then raise exception 'UNAVAILABLE' using errcode='42501'; end if;
 else target:=old_account; end if;
 if target.id<>old_account.id then
  update owbd.cases set owner_id=target.id,revision=revision+1,updated_at=now() where id=c.id and owner_id=old_account.id;
  update owbd.notifications set recipient_id=target.id where application_id=c.id and recipient_id=old_account.id;
 end if;
 update owbd.accounts set auth_user_id=p_actor,email=case when u.email_confirmed_at is not null then u.email else email end,mobile=case when u.phone_confirmed_at is not null then u.phone else mobile end,verified_email_at=case when u.email_confirmed_at is not null then u.email_confirmed_at else verified_email_at end,verified_mobile_at=case when u.phone_confirmed_at is not null then u.phone_confirmed_at else verified_mobile_at end,contact_route=route,enrollment_state='VERIFIED',account_status='ACTIVE',activated_at=coalesce(activated_at,now()),client_id=coalesce(client_id,'OW-'||upper(replace(gen_random_uuid()::text,'-',''))),revision=revision+1 where id=target.id;
 update owbd.activation_intents set used_at=now(),revision=revision+1 where id=it.id;
 update owbd.activation_intents set revoked_at=now(),revision=revision+1 where case_id=c.id and id<>it.id and used_at is null and revoked_at is null;
 insert into owbd.case_claim_events(case_id,activation_intent_id,prior_account_id,claimed_account_id,auth_subject_id,claimed_at,request_key) values(c.id,it.id,old_account.id,target.id,p_actor,now(),p_key) returning id into x;
 insert into owbd.audit_events(actor_id,occurred_at,office_id,action,entity_type,entity_id,correlation_id,event_key,result_code,record_version_id) values(p_actor,now(),c.owning_office_id,'REVISE','CASE_CLAIM',x,p_key::text,'A19:'||p_actor||':'||p_key,'SUCCESS',v.id);
 perform owbd.record_command(p_actor,'A19',p_key,pl,jsonb_build_object('claimId',x));
 return owbd.citizen_account_view(p_actor);
end $function$
;

CREATE OR REPLACE FUNCTION owbd.office_simulation_issue(p_case uuid, p_subject uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c owbd.cases; sc owbd.office_simulation_codes; person owbd.office_simulation_people;
 ident record; rc uuid; n bigint; code text; result_id uuid; staff uuid; claim owbd.case_claim_events;
begin
 select * into c from owbd.cases where id=p_case for update;
 if not found or not owbd.office_simulation_case_allowed(p_case) then raise insufficient_privilege;end if;
 select * into strict ident from owbd.office_simulation_identity(p_case);
 insert into owbd.office_simulation_people(passport_digest,birth_digest)
  values(ident.passport_digest,ident.birth_digest) on conflict(passport_digest) do nothing;
 select * into strict person from owbd.office_simulation_people
  where passport_digest=ident.passport_digest for update;
 if person.birth_digest<>ident.birth_digest or (p_subject is not null and person.auth_subject is distinct from p_subject)
  then raise insufficient_privilege;end if;
 select actor into strict staff from owbd.office_intakes where case_id=c.id;
 select r.id into strict rc from owbd.receipts r
 join owbd.payment_orders o on o.id=r.order_id and o.id=owbd.office_case_payment_order(c.id,c.current_version_id) and o.status='PAID' and o.is_simulated
 join owbd.payment_attempts a on a.id=r.attempt_id and a.order_id=o.id
  and a.status='SUCCEEDED' and a.is_simulated
 where r.is_simulated order by r.issued_at desc,r.id desc limit 1;
 if exists(select from owbd.office_activation_deliveries d where d.case_id=c.id and d.state in ('PREPARED','SENT'))
  then raise exception 'DELIVERY_ALREADY_STARTED' using errcode='55000';end if;
 select * into sc from owbd.office_simulation_codes where case_id=c.id and revoked_at is null for update;
 if found then
  if sc.person_id<>person.id then raise insufficient_privilege;end if;
  if sc.expires_at>now() then return sc.id;end if;
  update owbd.office_simulation_codes set revoked_at=now() where id=sc.id;
  update owbd.activation_intents set revoked_at=coalesce(revoked_at,now()),revision=revision+1
   where id=sc.intent_id and used_at is null;
 end if;
 select * into claim from owbd.case_claim_events where case_id=c.id order by claimed_at desc,id desc limit 1;
 if found and (person.auth_subject is null or claim.auth_subject_id<>person.auth_subject)
  then raise insufficient_privilege;end if;

 for attempt in 1..1000000 loop
  n:=nextval('owbd.office_simulation_code_seq'::regclass);
  code:=lpad(((n*111111)%1000000)::text,6,'0');
  declare violated text;
  begin
   insert into owbd.office_simulation_codes(case_id,version_id,receipt_id,person_id,subject_id,intent_id,
      code_value,expires_at,first_used_at)
   values(c.id,c.current_version_id,rc,person.id,claim.auth_subject_id,claim.activation_intent_id,
      code,now()+interval '24 hours',case when claim.id is not null then now() end)
   returning id into result_id;
   exit;
  exception when unique_violation then
   get stacked diagnostics violated=constraint_name;
   if violated<>'office_simulation_codes_code_value_key' then raise;end if;
  end;
 end loop;
 if result_id is null then raise exception 'SIMULATION_CODE_CAPACITY' using errcode='55000';end if;

 update owbd.outbox_events set state='COMPLETED' where event_type='ACTIVATION_REQUIRED'
  and payload->>'caseId'=c.id::text and state in ('PENDING','FAILED');
 insert into owbd.audit_events(actor_id,occurred_at,office_id,action,entity_type,entity_id,correlation_id,event_key,result_code,record_version_id)
 values(staff,now(),c.owning_office_id,'CREATE','SIMULATED_ACCESS',result_id,result_id::text,
        'SIMULATED_ACCESS:'||result_id::text,'SUCCESS',c.current_version_id);
 return result_id;
end $function$
;

CREATE OR REPLACE FUNCTION owbd.demo_receipt_projection(p_case uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare r jsonb;
begin

 select jsonb_strip_nulls(jsonb_build_object('receiptId',rc.id,'receiptRef',rc.receipt_number,'caseId',c.id,'caseRef',c.reference,'clientRef',acc.client_id,'issuedAt',rc.issued_at,'service',v.service_type,'destination',v.destination_country,'feeVersion',o.fee_version,'subtotal',o.subtotal::text,'tax',o.tax_total::text,'total',o.total::text,'channel',pa.channel_id,'method',pa.selected_method,'transactionRef',pa.transaction_reference,'currency',rc.currency,'isSimulated',true))
 into r from owbd.cases c join owbd.application_versions v on v.id=c.current_version_id and v.case_id=c.id join owbd.accounts acc on acc.id=c.owner_id join owbd.payment_orders o on o.id=owbd.office_case_payment_order(c.id,v.id) and o.status='PAID' and o.is_simulated join owbd.receipts rc on rc.order_id=o.id and rc.is_simulated join owbd.payment_attempts pa on pa.id=rc.attempt_id and pa.order_id=o.id and pa.status='SUCCEEDED' and pa.is_simulated
 where c.id=p_case;
 if r is null then raise exception 'UNAVAILABLE' using errcode='42501'; end if; return r;
end $function$
;

CREATE OR REPLACE FUNCTION owbd.intake_case_view(p_actor uuid, p_case uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare c owbd.cases%rowtype; v owbd.application_versions%rowtype; a owbd.applicant_snapshots%rowtype; ps owbd.passport_snapshots%rowtype; e owbd.employer_snapshots%rowtype; j owbd.employment_snapshots%rowtype; ad owbd.address_snapshots%rowtype; acct owbd.accounts%rowtype; ns jsonb; docs jsonb; f jsonb; rid uuid; acts jsonb; is_owner boolean; is_intake boolean; pub text; t owbd.transfers%rowtype; ass owbd.assignments%rowtype;
begin
 if exists(select from owbd.cases case_row join owbd.accounts owner_acct on owner_acct.id=case_row.owner_id
  join owbd.office_intakes intake_row on intake_row.case_id=case_row.id
  where case_row.id=p_case and owner_acct.auth_user_id=p_actor)
 then return owbd.office_client_tracking(p_actor,p_case);end if;
 if not owbd.case_read_allowed(p_actor,p_case) then raise exception 'UNAVAILABLE' using errcode='42501'; end if;
 select * into c from owbd.cases where id=p_case;
 select * into v from owbd.application_versions where id=c.current_version_id and case_id=c.id and current;
 if not found then raise exception 'UNAVAILABLE' using errcode='42501'; end if;
 select * into acct from owbd.accounts where id=c.owner_id;
 select * into a from owbd.applicant_snapshots where application_version_id=v.id;
 select * into ps from owbd.passport_snapshots where application_version_id=v.id;
 select * into e from owbd.employer_snapshots where application_version_id=v.id;
 select * into j from owbd.employment_snapshots where application_version_id=v.id;
 select * into ad from owbd.address_snapshots where application_version_id=v.id and address_type='CONTACT';
 select coalesce(jsonb_agg(country_code order by ordinal),'[]'::jsonb) into ns from owbd.applicant_nationality_items where application_version_id=v.id;
 select coalesce(jsonb_agg(jsonb_build_object('fileId',d.id,'linkId',x.id,'fieldId',case x.slot_code when 'OFFER_LETTER' then 'OW14-F01' when 'AGENCY_LICENSE' then 'OW14-F02' when 'DEMAND_LETTER' then 'OW14-F03' when 'PASSPORT_SCAN' then 'F-0260' when 'VISA_SCAN' then 'F-0261' when 'INVITATION_LETTER' then 'F-0262' when 'CONTRACT_LETTER' then 'F-0263' when 'POWER_OF_ATTORNEY' then 'F-0264' when 'SUPPORTING_1' then 'F-0265' when 'SUPPORTING_2' then 'F-0266' end,'filename',d.filename,'mimeType',d.mime_type,'sizeBytes',d.size_bytes,'sha256',d.sha256,'status',d.validation_state,'version',d.version_no,'allowedActions','[]'::jsonb) order by x.slot_code),'[]'::jsonb) into docs
 from owbd.application_document_versions x join owbd.documents d on d.id=x.document_id and d.application_version_id=v.id and d.application_id=c.id
 where x.application_version_id=v.id and
   ((not exists(select from owbd.office_intakes oi where oi.version_id=v.id)
     and x.slot_code in ('PASSPORT_SCAN','VISA_SCAN','INVITATION_LETTER','CONTRACT_LETTER','POWER_OF_ATTORNEY','SUPPORTING_1','SUPPORTING_2'))
    or (exists(select from owbd.office_intakes oi where oi.version_id=v.id)
     and x.slot_code in ('PASSPORT_SCAN','VISA_SCAN','INVITATION_LETTER','CONTRACT_LETTER','POWER_OF_ATTORNEY','AGENCY_LICENSE','OFFER_LETTER','DEMAND_LETTER')));
 f:=jsonb_build_object('F-0029',v.destination_country,'F-0320',v.service_type,'F-0321',v.employment_basis,'F-0001',a.photo_document_id,'F-0005',a.first_name,'F-0003',a.last_name,'F-0004',a.birth_surname,'F-0710',a.name_bn,'F-0006',a.birth_date,'F-0008',a.birth_place,'F-0009',a.birth_country_code,'F-0010',ns,'F-0011',a.birth_nationality_code,'F-0016',ps.passport_type_code,'F-0017',ps.other_passport_type,'F-0018',ps.number,'F-0217',ps.issue_country_code,'F-0019',ps.issuer_name,'F-0107',ps.issue_place,'F-0020',ps.issue_date,'F-0021',ps.expiry_date,'F-0068',a.phone,'F-0069',a.email,'F-0329',ad.address_type,'F-0336',ad.country_id,'F-0330',ad.division_id,'F-0331',ad.district_id,'F-0334',ad.postal_code,'F-0335',ad.address_line,'F-0091',e.name,'F-0122',e.registration_no,'F-0244',e.tax_id,'F-0123',e.address,'F-0137',e.contact_name,'F-0139',e.contact_phone,'F-0140',e.contact_email,'F-0110',j.job_title,'F-0111',j.monthly_salary::text,'F-0799',j.salary_currency,'R7X01',v.representation_required,'F-0267',v.comments);
 select r.id into rid from owbd.receipts r join owbd.payment_orders o on o.id=r.order_id where o.id=owbd.office_case_payment_order(c.id,v.id) and o.status='PAID';

 is_owner:=acct.auth_user_id is not distinct from p_actor;
 is_intake:=owbd.intake_actor_allowed(p_actor,p_case);
 pub:=owbd.citizen_public_status(c.id,v.id,v.status,not is_owner or acct.account_status='ACTIVE');
 f:=f||jsonb_build_object('F-0268',v.finalized_at,'F-0270',acct.client_id,'F-0271',rid,'F-0288',pub,'F-0315',v.id,'F-0316',c.reference,'F-0323',v.created_at,'F-0325',v.submitted_at,'F-0326',v.version_no);
 f:=f||coalesce((select jsonb_object_agg(slot_map.field_id,slot_link.document_id) from owbd.application_document_versions slot_link join (values ('F-0260','PASSPORT_SCAN'),('F-0261','VISA_SCAN'),('F-0262','INVITATION_LETTER'),('F-0263','CONTRACT_LETTER'),('F-0264','POWER_OF_ATTORNEY'),('F-0265','SUPPORTING_1'),('F-0266','SUPPORTING_2')) slot_map(field_id,slot_code) on slot_map.slot_code=slot_link.slot_code where slot_link.application_version_id=v.id),'{}'::jsonb);
 f:=jsonb_build_object('F-0260',null,'F-0261',null,'F-0262',null,'F-0263',null,'F-0264',null,'F-0265',null,'F-0266',null)||f;
 if a.photo_document_id is not null then
 docs:=docs||coalesce((select jsonb_build_array(jsonb_build_object('fileId',d.id,'linkId',d.id,'fieldId','F-0001','filename',d.filename,'mimeType',d.mime_type,'sizeBytes',d.size_bytes,'sha256',d.sha256,'status',d.validation_state,'version',d.version_no,'allowedActions','[]'::jsonb)) from owbd.documents d where d.id=a.photo_document_id and d.application_id=c.id and d.application_version_id=v.id),'[]'::jsonb);
 end if;
 if not is_owner then
 select * into t from owbd.transfers where application_version_id=v.id order by transferred_at desc limit 1;
 f:=f||jsonb_build_object('F-0273',t.transferred_at,'F-0296',t.received_at);
 if owbd.rs_case_allowed(p_actor,p_case,array['RS_LEAD','RS_INTAKE','RS_INSPECTOR','RS_DECIDER','RS_FINAL','RS_RELEASER']) then
 select * into ass from owbd.assignments where application_version_id=v.id and ended_at is null and (officer_id=p_actor or owbd.rs_case_allowed(p_actor,p_case,array['RS_LEAD'])) order by assigned_at desc,id limit 1;
 f:=f||jsonb_build_object('F-0437',ass.officer_id,'F-0438',ass.assigned_by,'F-0439',ass.assigned_at);
 end if;
 end if;
 if is_intake and v.status='DRAFT' then
 select coalesce(jsonb_agg(x||jsonb_build_object('allowedActions',jsonb_build_array('A06'))),'[]'::jsonb) into docs from jsonb_array_elements(docs) x;
 end if;
 acts:=case when is_intake and v.status='DRAFT' then '["A02","A03","A07"]'::jsonb when is_intake and v.status in ('SUBMITTED','AWAITING_PAYMENT') then '["A09"]'::jsonb else '[]'::jsonb end;

 if is_intake and exists(select from owbd.office_intakes where version_id=v.id) then
  f:=(f-'F-0265'-'F-0266')||(select jsonb_object_agg(k.code,l.document_id) from (values ('OW14-F01'),('OW14-F02'),('OW14-F03')) k(code) left join owbd.application_document_versions l on l.application_version_id=v.id and l.slot_code=owbd.intake_file_category(k.code));
 end if;
 return jsonb_build_object('officeAgencyLicense',case when is_intake and exists(select from owbd.office_intakes oi where oi.version_id=v.id)
    then owbd.office_case_license(c.id,v.id) end,'caseId',c.id,'applicationVersionId',v.id,'revision',v.revision,'reference',c.reference,'entryChannel',v.entry_channel,'status',case when is_owner then pub else v.status end,'fields',f,'documents',docs,'allowedActions',acts,'current',v.current,'contactRoute',a.contact_route,'clientRef',acct.client_id,'receiptId',rid)
  ||coalesce((select jsonb_build_object(
    'submissionId',(select sm.submission_id from owbd.office_company_submission_members sm where sm.case_id=x.case_id),
    'officeIntakeKind',case when x.company_id is null then 'INDIVIDUAL' else 'COMPANY' end,
    'submittingCompanyId',x.company_id,'submittingProfileId',x.profile_id)
    from owbd.office_intakes x where x.version_id=v.id and is_intake),'{}'::jsonb);
end $function$
;

CREATE OR REPLACE FUNCTION public.owbd_office_bd_intake_queue(p_actor uuid, p_session uuid, p_role text, p_after uuid DEFAULT NULL::uuid, p_search text DEFAULT ''::text, p_limit integer DEFAULT 50)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
 if p_role is null or p_role not in ('BD_INTAKE','BD_REVIEWER','BD_LEAD')
  or not owbd.office_staff(p_actor,p_session,'BD',p_role) then raise insufficient_privilege;end if;
 if p_limit is null or p_limit not between 1 and 50 or p_search is null or length(p_search)>128
 then raise invalid_parameter_value;end if;
 with eligible as materialized (
  select c.id as case_id,c.reference,x.company_id,cp.fields->>'OW13-F02' as company_name,
   coalesce(a.full_name,'') as applicant_name,v.status,v.revision,
   coalesce(x.recorded_at,v.created_at,c.created_at) as recorded_at,owbd.paid_case_version(c.id,v.id) as paid
  from owbd.cases c join owbd.application_versions v on v.id=c.current_version_id and v.current
  left join owbd.office_intakes x on x.case_id=c.id and x.version_id=v.id
  left join owbd.company_profile_versions cp on cp.id=x.profile_id and cp.company_id=x.company_id
  left join owbd.applicant_snapshots a on a.application_version_id=v.id
  where (p_after is null or c.id>p_after)
   and ((p_role='BD_INTAKE' and owbd.intake_actor_allowed(p_actor,c.id))
    or (p_role in ('BD_REVIEWER','BD_LEAD') and owbd.bd_case_allowed(p_actor,c.id)
     and owbd.paid_case_version(c.id,v.id)
     and (p_role='BD_LEAD' or exists(select from owbd.office_reviews r
      join owbd.offices o on o.id=r.office_id and o.code='BD' and o.active
      where r.application_version_id=v.id and r.officer_id=p_actor and r.current))))
   and strpos(lower(concat_ws(' ',c.reference,a.full_name,cp.fields->>'OW13-F02')),lower(btrim(p_search)))>0
 ), page as (select * from eligible order by case_id limit p_limit+1),
 numbered as (select p.*,row_number() over(order by case_id) as rn from page p)
 select jsonb_build_object('items',coalesce(jsonb_agg(jsonb_build_object(
  'caseId',case_id,'submissionId',(select sm.submission_id from owbd.office_company_submission_members sm where sm.case_id=numbered.case_id),'reference',reference,'companyId',company_id,'companyName',company_name,
  'applicantName',applicant_name,'status',status,'revision',revision,'recordedAt',recorded_at,'paid',paid
 ) order by case_id) filter(where rn<=p_limit),'[]'::jsonb),
 'nextCursor',case when count(*)>p_limit then (array_agg(case_id order by case_id) filter(where rn<=p_limit))[p_limit] else null end)
 into result from numbered;
 return result;
end $function$
;

revoke all on function owbd.office_submission_scope(uuid,uuid,uuid),owbd.office_submission_fee(),
 owbd.office_case_payment_order(uuid,uuid),owbd.office_company_settle_members() from public,anon,authenticated;

CREATE OR REPLACE FUNCTION public.owbd_office_intake_command(p_actor uuid, p_session uuid, p_case uuid, p_operation text, p_resource uuid, p_args jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare resource_id uuid;
begin
 if current_user<>'service_role' or not owbd.office_staff(p_actor,p_session,'BD','BD_INTAKE')
  or not exists(select from owbd.office_intakes i join owbd.cases c
   on c.id=i.case_id and c.current_version_id=i.version_id
   where i.case_id=p_case and i.actor=p_actor)
 then raise exception 'UNAVAILABLE' using errcode='42501';end if;
 if p_operation in ('A08','A09') and exists(select from owbd.office_company_submission_members where case_id=p_case) then
  raise exception 'COMPANY_SUBMISSION_REQUIRED' using errcode='55000'; end if;
 if p_operation is null or p_operation not in ('A02','A03','A07','A08','A09','A10','A11','A12','A14','A17')
  or p_args is null or jsonb_typeof(p_args)<>'object' then raise invalid_parameter_value;end if;
 if p_operation in ('A10','A12') then
  select id into resource_id from owbd.payment_orders
   where id=p_resource and application_id=p_case;
 elsif p_operation='A11' then
  select a.id into resource_id from owbd.payment_attempts a join owbd.payment_orders o on o.id=a.order_id
   where a.id=p_resource and o.application_id=p_case;
 else
  if p_resource is not null and p_resource<>p_case then raise insufficient_privilege;end if;
  resource_id:=p_case;
 end if;
 if resource_id is null then raise insufficient_privilege;end if;
 if p_operation='A14' then
  if p_args not in ('{"locale":"EN"}'::jsonb,'{"locale":"BN"}'::jsonb)
   then raise invalid_parameter_value;end if;
  return owbd.demo_receipt_projection(p_case);
 end if;
 return public.owbd_api_batch01(p_operation,p_actor,resource_id::text,p_args);
end $function$
;

grant execute on function owbd.office_submission_scope(uuid,uuid,uuid),owbd.office_submission_fee(),
 owbd.office_case_payment_order(uuid,uuid),owbd.office_company_settle_members() to service_role;
