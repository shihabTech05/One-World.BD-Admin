-- Route existing eligible paid office cases. Previously received or assigned cases are left unchanged.
do $$ declare x record; begin
 for x in select c.id from owbd.office_intakes i join owbd.cases c on c.id=i.case_id and c.current_version_id=i.version_id
 join owbd.application_versions v on v.id=i.version_id
 where v.status='IN_TRANSFER' and owbd.paid_case_version(c.id,v.id)
 order by c.id
 loop perform owbd.route_existing_serbia_staff(x.id); end loop;
end $$;
