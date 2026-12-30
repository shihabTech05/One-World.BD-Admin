-- Extend the existing staff-scoped intake context with the authoritative fee.
CREATE OR REPLACE FUNCTION public.owbd_office_intake_context(p_actor uuid, p_session uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
declare country uuid; geo uuid; consent jsonb; refs jsonb;
begin
 if not owbd.office_staff(p_actor,p_session,'BD','BD_INTAKE') then raise insufficient_privilege;end if;
 country:=owbd.intake_reference_id('project_country');
 geo:=owbd.intake_reference_id('project_district');
 consent:=owbd.current_demo_consent();
 if consent is null then raise exception 'CONSENT_NOT_CONFIGURED' using errcode='55000';end if;
 select coalesce(jsonb_agg(jsonb_build_object('set',m.dataset_id,'code',m.official_code,
  'labelEn',m.label_en,'labelBn',m.label_bn,'parentCode',p.official_code)
  order by m.dataset_id,m.ordinal,m.official_code),'[]'::jsonb) into refs
 from owbd.master_data_values m left join owbd.master_data_values p on p.id=m.parent_id
 where m.active and ((m.dataset_id='project_country' and m.dataset_version_id=country)
  or (m.dataset_id='project_district' and m.dataset_version_id=geo)
  or (m.dataset_id='project_division' and exists(select 1 from owbd.master_data_values child
   where child.dataset_id='project_district' and child.dataset_version_id=geo and child.parent_id=m.id and child.active)));
 return jsonb_build_object('consent',consent,'countryVersion',country,'geoVersion',geo,
  'references',refs,'previewFee',owbd.office_submission_fee());
end $$;
