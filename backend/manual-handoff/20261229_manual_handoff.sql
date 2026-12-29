-- Paid Bangladesh office cases. Separate from synthetic acceptance credentials.
create table owbd.office_manual_handoffs (
 case_id uuid primary key references owbd.cases(id),
 version_id uuid not null references owbd.application_versions(id),
 receipt_id uuid not null references owbd.receipts(id),
 issued_by uuid not null references auth.users(id),
 request_key uuid not null unique,
 code_digest text not null check(code_digest ~ '^[0-9a-f]{64}$'),
 issued_at timestamptz not null default now(),
 expires_at timestamptz not null,
 setup_digest text unique,
 setup_expires_at timestamptz,
 subject_id uuid references auth.users(id),
 intent_id uuid references owbd.activation_intents(id),
 consumed_at timestamptz
);
alter table owbd.office_manual_handoffs enable row level security;
revoke all on owbd.office_manual_handoffs from public,anon,authenticated;
create or replace function owbd.manual_handoff_paid(p_case uuid,p_version uuid,p_receipt uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from owbd.cases c join owbd.office_intakes i on i.case_id=c.id
  and i.version_id=c.current_version_id join owbd.receipts r on r.id=p_receipt and r.is_simulated
  join owbd.payment_orders o on o.id=r.order_id and o.application_id=c.id
   and o.application_version_id=c.current_version_id and o.status='PAID' and o.is_simulated
  join owbd.payment_attempts a on a.id=r.attempt_id and a.order_id=o.id and a.status='SUCCEEDED' and a.is_simulated
  join owbd.applicant_snapshots s on s.application_version_id=c.current_version_id
  where c.id=p_case and c.current_version_id=p_version and owbd.login_phone(s.phone) is not null
   and owbd.paid_case_version(c.id,p_version));
$$;
create or replace function public.owbd_service_manual_issue(
 p_actor uuid,p_session uuid,p_case uuid,p_key uuid,p_digest text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c owbd.cases; h owbd.office_manual_handoffs; rc uuid; ph text;
begin
 if p_key is null or p_digest is null or p_digest !~ '^[0-9a-f]{64}$'
  or not owbd.office_staff(p_actor,p_session,'BD','BD_INTAKE') then raise insufficient_privilege;end if;
 select * into c from owbd.cases where id=p_case for update;
 if not found then raise insufficient_privilege;end if;
 select r.id into rc from owbd.receipts r join owbd.payment_orders o on o.id=r.order_id
 where o.application_id=c.id and o.application_version_id=c.current_version_id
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
end $$;
create or replace function public.owbd_service_manual_prepare(p_phone text,p_digest text,p_setup text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare h owbd.office_manual_handoffs; ids uuid[];
begin
 if owbd.login_phone(p_phone) is null or p_digest !~ '^[0-9a-f]{64}$'
  or p_setup !~ '^[0-9a-f]{64}$' or p_digest is null or p_setup is null then raise insufficient_privilege;end if;
 select array_agg(m.case_id) into ids from owbd.office_manual_handoffs m
 join owbd.cases c on c.id=m.case_id and c.current_version_id=m.version_id
 join owbd.applicant_snapshots s on s.application_version_id=m.version_id
 where m.code_digest=p_digest and m.expires_at>now() and m.consumed_at is null
  and owbd.login_phone(s.phone)=owbd.login_phone(p_phone);
 if coalesce(cardinality(ids),0)<>1 then raise insufficient_privilege;end if;
 perform 1 from owbd.cases where id=ids[1] for update;
 select * into strict h from owbd.office_manual_handoffs where case_id=ids[1] for update;
 if h.code_digest<>p_digest or h.expires_at<=now() or h.consumed_at is not null
  or not owbd.manual_handoff_paid(h.case_id,h.version_id,h.receipt_id) then raise insufficient_privilege;end if;
 update owbd.office_manual_handoffs set setup_digest=p_setup,
  setup_expires_at=least(expires_at,now()+interval '10 minutes') where case_id=h.case_id;
 return jsonb_build_object('caseId',h.case_id);
end $$;
-- A handoff may create a private managed-auth alias or link an existing
-- account whose verified mobile already matches. Never reset existing credentials.
create or replace function owbd.manual_identity(p_case uuid)
returns table(subject_id uuid,auth_email text) language sql stable security definer set search_path='' as $$
 select u.id,u.email from auth.users u join owbd.cases c on c.id=p_case
 join owbd.applicant_snapshots s on s.application_version_id=c.current_version_id
 where u.email is not null and u.email_confirmed_at is not null and u.deleted_at is null
  and (u.banned_until is null or u.banned_until<=now())
  and not (coalesce(u.raw_app_meta_data,'{}') ? 'owbd_simulation_person_id')
  and not exists(select from owbd.staff_profiles where user_id=u.id)
  and ((u.email='owbd-office-'||p_case::text||'@example.invalid'
   and u.raw_app_meta_data->>'owbd_manual_case_id'=p_case::text)
   or exists(select from owbd.accounts a where a.auth_user_id=u.id
     and a.verified_mobile_at is not null and owbd.login_phone(a.mobile)=owbd.login_phone(s.phone)));
$$;
create or replace function public.owbd_service_manual_context(p_setup text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare h owbd.office_manual_handoffs; ph text; email text; ids uuid[];
begin
 if p_setup is null or p_setup !~ '^[0-9a-f]{64}$' then raise insufficient_privilege;end if;
 select * into h from owbd.office_manual_handoffs where setup_digest=p_setup and setup_expires_at>now();
 if not found or not owbd.manual_handoff_paid(h.case_id,h.version_id,h.receipt_id) then raise insufficient_privilege;end if;
 select owbd.login_phone(phone) into ph from owbd.applicant_snapshots where application_version_id=h.version_id;
 select array_agg(subject_id),min(auth_email) into ids,email from owbd.manual_identity(h.case_id);
 if coalesce(cardinality(ids),0)>1 then raise insufficient_privilege;end if;
 return jsonb_build_object('caseId',h.case_id,'phone',ph,'authEmail',email,
  'alias','owbd-office-'||h.case_id::text||'@example.invalid','consumed',h.consumed_at is not null);
end $$;
create or replace function public.owbd_service_manual_complete(p_setup text,p_subject uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare h owbd.office_manual_handoffs; c owbd.cases; ph text; token text; it uuid;
begin
 select * into h from owbd.office_manual_handoffs where setup_digest=p_setup;
 if not found then raise insufficient_privilege;end if;
 select * into strict c from owbd.cases where id=h.case_id for update;
 select * into strict h from owbd.office_manual_handoffs where case_id=c.id for update;
 if h.setup_digest is distinct from p_setup or h.setup_expires_at<=now()
  or not owbd.manual_handoff_paid(h.case_id,h.version_id,h.receipt_id)
  or exists(select from owbd.staff_profiles where user_id=p_subject) then raise insufficient_privilege;end if;
 select owbd.login_phone(phone) into ph from owbd.applicant_snapshots where application_version_id=h.version_id;
 if not exists(select from owbd.manual_identity(c.id) x where x.subject_id=p_subject)
  or (select count(*) from owbd.manual_identity(c.id))<>1
 then raise insufficient_privilege;end if;
 if h.consumed_at is not null then
  if h.subject_id<>p_subject or not owbd.office_client_allowed(p_subject,c.id) then raise insufficient_privilege;end if;
  return jsonb_build_object('caseId',c.id);
 end if;
 if h.expires_at<=now() then raise insufficient_privilege;end if;
 token:=gen_random_uuid()::text||gen_random_uuid()::text;
 insert into owbd.activation_intents(receipt_id,case_id,intended_account_id,token_digest,expires_at)
 values(h.receipt_id,c.id,c.owner_id,encode(sha256(convert_to(token,'UTF8')),'hex'),h.expires_at) returning id into it;
 update owbd.office_manual_handoffs set subject_id=p_subject,intent_id=it where case_id=c.id;
 perform owbd.claim_paid_activation(p_subject,token,h.request_key);
 -- Keep the private provider alias out of the citizen profile.
 update owbd.accounts a set mobile=ph,verified_mobile_at=coalesce(a.verified_mobile_at,now()),
  contact_route='PHONE',
  email=case when u.raw_app_meta_data ? 'owbd_manual_case_id' then s.email else a.email end,
  verified_email_at=case when u.raw_app_meta_data ? 'owbd_manual_case_id' then null else a.verified_email_at end
 from auth.users u,owbd.applicant_snapshots s,owbd.cases k
 where k.id=c.id and a.id=k.owner_id and u.id=p_subject and s.application_version_id=h.version_id;
 update owbd.office_manual_handoffs set consumed_at=now() where case_id=c.id;
 return jsonb_build_object('caseId',c.id);
end $$;
revoke all on function public.owbd_service_manual_issue(uuid,uuid,uuid,uuid,text),
 public.owbd_service_manual_prepare(text,text,text),public.owbd_service_manual_context(text),
 public.owbd_service_manual_complete(text,uuid) from public,anon,authenticated;
grant execute on function public.owbd_service_manual_issue(uuid,uuid,uuid,uuid,text),
 public.owbd_service_manual_prepare(text,text,text),public.owbd_service_manual_context(text),
 public.owbd_service_manual_complete(text,uuid) to service_role;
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
 if not found or not owbd.paid_case_version(c.id,v.id) or not exists(select 1 from owbd.receipts rc join owbd.payment_orders po on po.id=rc.order_id and po.application_id=c.id and po.application_version_id=v.id and po.status='PAID' and po.is_simulated join owbd.payment_attempts pa on pa.id=rc.attempt_id and pa.order_id=po.id and pa.status='SUCCEEDED' and pa.is_simulated where rc.id=it.receipt_id and rc.is_simulated) then raise exception 'UNAVAILABLE' using errcode='42501'; end if;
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
create or replace function public.owbd_service_manual_subject_allowed(p_subject uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from owbd.office_manual_handoffs h
  join owbd.cases c on c.id=h.case_id join owbd.accounts a on a.id=c.owner_id
  where h.subject_id=p_subject and h.consumed_at is not null
   and owbd.office_client_allowed(p_subject,c.id)
   and not exists(select from owbd.staff_profiles where user_id=p_subject));
$$;
create or replace function public.owbd_service_manual_login_allowed(p_phone text)
returns jsonb language sql stable security definer set search_path='' as $$
 select case when count(distinct h.subject_id)=1 then
  jsonb_build_object('subjectId',min(h.subject_id::text),'email',min(u.email)) else null end
 from owbd.office_manual_handoffs h join owbd.applicant_snapshots s on s.application_version_id=h.version_id
 join auth.users u on u.id=h.subject_id
 where h.consumed_at is not null and owbd.login_phone(s.phone)=owbd.login_phone(p_phone)
  and public.owbd_service_manual_subject_allowed(h.subject_id);
$$;
revoke all on function public.owbd_service_manual_subject_allowed(uuid),
 public.owbd_service_manual_login_allowed(text) from public,anon,authenticated;
grant execute on function public.owbd_service_manual_subject_allowed(uuid),
 public.owbd_service_manual_login_allowed(text) to service_role;
CREATE OR REPLACE FUNCTION owbd.office_client_allowed(p_actor uuid, p_case uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select coalesce(owbd.intake_verified_subject(p_actor) and exists(
  select from owbd.cases c join owbd.office_intakes i on i.case_id=c.id
  join owbd.accounts a on a.id=c.owner_id join auth.users u on u.id=a.auth_user_id
  where c.id=p_case and u.id=p_actor and a.account_status='ACTIVE' and a.client_id is not null
  and ((a.contact_route='EMAIL' and a.verified_email_at is not null and u.email_confirmed_at is not null
    and lower(a.email)=lower(u.email)) or (a.contact_route='PHONE' and a.verified_mobile_at is not null
    and u.phone_confirmed_at is not null and a.mobile=u.phone))
 ) or exists(
  select from owbd.office_manual_handoffs h join owbd.cases c on c.id=h.case_id
  join owbd.accounts a on a.id=c.owner_id and a.auth_user_id=p_actor
  join owbd.applicant_snapshots s on s.application_version_id=h.version_id
  where h.case_id=p_case and h.subject_id=p_actor and h.consumed_at is not null
   and a.account_status='ACTIVE' and a.client_id is not null and a.verified_mobile_at is not null
   and owbd.login_phone(a.mobile)=owbd.login_phone(s.phone)
   and owbd.intake_verified_subject(p_actor)
 ),false)
$function$
;
