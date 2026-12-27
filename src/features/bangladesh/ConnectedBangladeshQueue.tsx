import { OfficePolicyQueue } from '../office/OfficePolicyQueue';
import { OfficeEscalationsPanel } from '../office/OfficeEscalationsPanel';
import { OfficeAssignmentPanel } from '../office/OfficeAssignmentPanel';
import React, { useMemo, useRef, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import BusinessRoundedIcon from '@mui/icons-material/BusinessRounded';
import DraftsRoundedIcon from '@mui/icons-material/DraftsRounded';
import InboxRoundedIcon from '@mui/icons-material/InboxRounded';
import VerifiedRoundedIcon from '@mui/icons-material/VerifiedRounded';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { readBangladeshIntakeQueue } from '../../api/office/bangladesh-intake-queue';
import { createScopedQueryKey } from '../../api/client/queryKeys';
import { createConnectedOfficeWorkflow, runOffice } from '../../api/office/officeWorkflow';
import type { BangladeshIntakeRole, BangladeshIntakeRow, OfficeCompany } from '../../api/office/office-client.mjs';
import { OwButton } from '../../design-system/components/OwButton';
import { OwMetricCard } from '../../design-system/components/OwMetricCard';
import { OwPageHeader } from '../../design-system/components/OwPageHeader';
import { OwStatusChip } from '../../design-system/components/OwStatusChip';
import { OwDataTable, type OwTableColumn } from '../../shared/tables/OwDataTable';
import { OwDialog } from '../../shared/overlays/OwDialog';
import { OwTextField } from '../../shared/forms/OwTextField';
import { OW09_SPACE } from '../../design-system/tokens/ow09Tokens';
import { useLocalization } from '../../localization/LocalizationContext';
import { intakeText } from '../../localization/connectedIntake';
import { formatStatusLabel } from '../../utilities/formatters';
import { useAuth } from '../authentication/AuthContext';
import { canUseConnectedIntake } from './connectedIntakeAccess';
import { connectedIntakeRows } from './ConnectedAssistedIntakePage';
import { CompanyRosterPanel } from './CompanyRosterPanel';
import { clampTablePage, mergeConnectedRosterItems } from './connectedQueueMappers';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function ConnectedBangladeshQueue({ role }: { role: BangladeshIntakeRole }) {
  const { session } = useAuth();
  const { t, locale, formatDate, formatNumber } = useLocalization();
  const tr = (en: string, bn: string) => intakeText(locale,en,bn);
  const navigate = useNavigate();
  const [search,setSearch] = useState('');
  const [statusTab,setStatusTab] = useState('ALL');
  const [page,setPage] = useState(0);
  const [size,setSize] = useState(20);
  const [selected,setSelected] = useState<{caseId:string;reference:string} | null>(null);
  const [registry,setRegistry] = useState(false);
  const [companySearch,setCompanySearch] = useState('');
  const [companyCursors,setCompanyCursors] = useState<string[]>([]);
  const [selectedCompany,setSelectedCompany] = useState<OfficeCompany | null>(null);
  const [downloadError,setDownloadError] = useState(false);
  const [holdReason,setHoldReason] = useState('');
  const holdRequest = useRef<{signature:string;key:string}|null>(null);
  const companyAfter = companyCursors.at(-1);
  const client = useMemo(() => createConnectedOfficeWorkflow().client, []);
  const lang = ({en:'EN','bn-BD':'BN','sr-Cyrl-RS':'EN'} as const)[locale];
  const canCreate = canUseConnectedIntake(session);
  const queue = useQuery({
    queryKey:createScopedQueryKey(session,'bangladesh','connected-intake-queue',role,search),
    enabled:!!session,
    refetchOnMount:'always',
    refetchOnWindowFocus:'always',
    refetchInterval:60_000,
    queryFn:({signal})=>runOffice('BD_INTAKE_QUEUE',()=>readBangladeshIntakeQueue(client,role,search,signal)),
  });
  const detail = useQuery({
    queryKey:createScopedQueryKey(session,'bangladesh','connected-intake-detail',selected?.caseId,lang),
    enabled:!!session && !!selected,
    queryFn:()=>runOffice('BD_INTAKE_READ',async()=>{
      const data=(await client.readIntake(selected!.caseId,lang)).data;
      if(data.caseId!==selected!.caseId||!data.fields||!Array.isArray(data.documents)) throw Error('INVALID_RESPONSE');
      return data;
    }),
  });
  const hold=useQuery({
    queryKey:createScopedQueryKey(session,'bangladesh','office-hold',selected?.caseId),
    enabled:!!session&&!!selected&&role==='BD_LEAD',
    queryFn:async()=> (await client.holdView(selected!.caseId)).data,
  });
  const holdCommand=useMutation({
    mutationFn:async()=>{
      if(!selected||!hold.data||!hold.data.canHold||holdReason.trim().length<10)throw Error('VALIDATION_FAILED');
      const release=hold.data.active, signature=JSON.stringify([selected.caseId,hold.data.caseRevision,release,holdReason.trim()]);
      if(holdRequest.current?.signature!==signature)holdRequest.current={signature,key:crypto.randomUUID()};
      return client.holdCommand(selected.caseId,release,{expectedRevision:hold.data.caseRevision,
        requestKey:holdRequest.current!.key,reason:holdReason.trim(),...(release?{holdId:hold.data.holdId}:{})});
    },
    onSuccess:()=>{setHoldReason('');holdRequest.current=null;void hold.refetch();void queue.refetch();},
    onError:()=>{void hold.refetch();},
  });
  const companies=useQuery({
    queryKey:createScopedQueryKey(session,'bangladesh','connected-company-directory',companySearch,companyAfter),
    enabled:!!session&&registry&&canCreate,
    queryFn:()=>runOffice('BD_COMPANIES',async()=>{
      const page=(await client.companies({search:companySearch.trim().slice(0,128),after:companyAfter})).data;
      if(!Array.isArray(page)||page.length>20)throw Error('INVALID_RESPONSE');
      const seenIds=new Set<string>();
      for(const row of page){
        if(!row||!uuid.test(row.id)||seenIds.has(row.id))throw Error('INVALID_RESPONSE');
        seenIds.add(row.id);
      }
      return page;
    }),
  });
  const roster=useQuery({
    queryKey:createScopedQueryKey(session,'bangladesh','connected-company-roster',selectedCompany?.id),
    enabled:!!session&&registry&&canCreate&&!!selectedCompany,
    queryFn:()=>runOffice('BD_COMPANY_ROSTER',async()=>{
      const rows:{caseId:string;status:string;revision:number}[]=[];const seen=new Set<string>();const seenCases=new Set<string>();let after:string|undefined;
      do {
        const page=(await client.roster(selectedCompany!.id,after)).data;
        if(!Array.isArray(page)||page.some(r=>!r||!uuid.test(r.caseId)||typeof r.status!=='string'||!Number.isSafeInteger(r.revision))) throw Error('INVALID_RESPONSE');
        for(const r of page){
          if(seenCases.has(r.caseId))throw Error('INVALID_RESPONSE');
          seenCases.add(r.caseId);
        }
        rows.push(...page);
        if(page.length<20)break;
        const next:string=page[page.length-1].caseId;
        if(seen.has(next))throw Error('INVALID_RESPONSE');seen.add(next);after=next;
      }while(after);
      return rows;
    }),
  });
  const rosterQueue=useQuery({
    queryKey:createScopedQueryKey(session,'bangladesh','connected-intake-queue',role,''),
    enabled:!!session&&registry&&canCreate&&!!selectedCompany,
    refetchOnMount:'always',
    queryFn:({signal})=>runOffice('BD_INTAKE_QUEUE',()=>readBangladeshIntakeQueue(client,role,'',signal)),
  });
  const startCompany=(company:OfficeCompany)=>{
    setRegistry(false);navigate('/bangladesh/assisted-intake/company',{state:{selectedCompany:company,selectedCompanyId:company.id}});
  };
  const columns:OwTableColumn<BangladeshIntakeRow>[]=[
    {id:'reference',label:t('bdColReference'),render:r=><Typography variant="subtitle2" className="tabular-nums">{r.reference}</Typography>},
    {id:'applicant',label:t('bdColApplicant'),render:r=><Box><Typography variant="body2" sx={{fontWeight:600}}>{r.applicantName||'—'}</Typography>{r.companyName&&<Typography variant="caption" color="text.secondary">{r.companyName}</Typography>}</Box>},
    {id:'date',label:t('bdColSubmitted'),hideOnMobile:true,render:r=><Typography variant="body2" className="tabular-nums">{formatDate(r.recordedAt,'Asia/Dhaka')}</Typography>},
    {id:'paid',label:t('bdColPaidStatus'),render:r=><OwStatusChip size="compact" tone={r.paid?'success':'warning'} label={formatStatusLabel(r.paid?'PAID':'UNPAID',locale)}/>},
    {id:'status',label:t('bdColReviewStatus'),render:r=><OwStatusChip size="compact" label={formatStatusLabel(r.status,locale)}/>},
    {id:'action',label:t('bdColAction'),align:'right',render:r=><OwButton size="small" intent={r.status==='DRAFT'&&canCreate?'primary':'secondary'}
      onClick={e=>{e.stopPropagation();if(r.status==='DRAFT'&&canCreate)navigate(`/bangladesh/assisted-intake/${r.companyId?'company':'individual'}/${r.caseId}`);
        else {open(r);}}}>{r.status==='DRAFT'&&canCreate?t('resumeDraft'):t('viewDetails')}</OwButton>},
  ];
  const rows=queue.data??[];
  const uniqueStatuses = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of rows) counts.set(r.status, (counts.get(r.status) ?? 0) + 1);
    return Array.from(counts.entries());
  }, [rows]);
  const visibleRows = useMemo(
    () => (statusTab === 'ALL' ? rows : rows.filter((r) => r.status === statusTab)),
    [rows, statusTab],
  );
  const safePage = clampTablePage(page, visibleRows.length, size);
  const mergedRosterItems = useMemo(
    () =>
      mergeConnectedRosterItems({
        rosterRows: roster.data ?? [],
        queueRows: rosterQueue.data ?? rows,
        fallbackApplicantLabel: tr('Company applicant', 'প্রতিষ্ঠানের আবেদনকারী'),
        draftActionLabel: t('resumeDraft'),
        viewActionLabel: t('viewDetails'),
        formatStatus: (status) => formatStatusLabel(status, locale),
      }),
    [roster.data, rosterQueue.data, rows, locale, t],
  );
  React.useEffect(() => {
    if (queue.data && statusTab !== 'ALL' && !rows.some((r) => r.status === statusTab)) {
      setStatusTab('ALL');
      setPage(0);
    }
  }, [queue.data, rows, statusTab]);
  const open=(r:BangladeshIntakeRow)=>{setDownloadError(false);setHoldReason('');holdRequest.current=null;holdCommand.reset();setSelected(r);};
  async function download(document:import('../../api/office/office-client.mjs').OfficeIntakeDocument) {
    setDownloadError(false);
    try {
      const blob=await client.downloadIntake(document,crypto.randomUUID());
      const url=URL.createObjectURL(blob);const a=window.document.createElement('a');
      a.href=url;a.download=document.filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    } catch {setDownloadError(true);}
  }
  return <Box>
    {role==='BD_LEAD'&&<><OfficeEscalationsPanel mode="LEAD"/><OfficePolicyQueue kind="government"/></>}
    <OwPageHeader title={t('bdPageTitle')} subtitle={t('bdPageSubtitle')}
      breadcrumbs={[{label:t('workspaceBangladesh')},{label:t('navBdDashboard')}]}
      actions={canCreate&&<Stack direction="row" spacing={1.5} useFlexGap sx={{flexWrap:'wrap'}}>
        <OwButton intent="secondary" startIcon={<BusinessRoundedIcon/>} onClick={()=>{setSelectedCompany(null);setCompanyCursors([]);setRegistry(true);}}>{t('ow14OpenCompanyRegistry')}</OwButton>
        <OwButton intent="primary" startIcon={<AddRoundedIcon/>} onClick={()=>navigate('/bangladesh/assisted-intake')}>{t('bdStartAssistedIntake')}</OwButton>
      </Stack>}/>
    <Box sx={{display:'grid',gridTemplateColumns:{xs:'1fr',sm:'repeat(3, minmax(0, 1fr))'},gap:OW09_SPACE.gridGap,mb:OW09_SPACE.sectionGap}}>
      <OwMetricCard label={tr('Applications','আবেদন')} value={queue.isLoading?'—':formatNumber(rows.length)} icon={<InboxRoundedIcon/>} tone="primary"/>
      <OwMetricCard label={tr('Draft / unpaid','খসড়া / অপরিশোধিত')} value={queue.isLoading?'—':formatNumber(rows.filter(r=>r.status==='DRAFT'||!r.paid).length)} icon={<DraftsRoundedIcon/>} tone="warning"/>
      <OwMetricCard label={tr('Paid applications','পরিশোধিত আবেদন')} value={queue.isLoading?'—':formatNumber(rows.filter(r=>r.paid).length)} icon={<VerifiedRoundedIcon/>} tone="success"/>
    </Box>
    <OwDataTable
      title={t('tableApplicationsTitle')}
      countLabel={`${formatNumber(visibleRows.length)} ${t('applicationsCountLabel')}`}
      tabs={[
        { value: 'ALL', label: t('tabAll'), count: rows.length },
        ...uniqueStatuses.map(([status, count]) => ({
          value: status,
          label: formatStatusLabel(status, locale),
          count,
        })),
      ]}
      activeTab={statusTab}
      onTabChange={(val) => { setStatusTab(val); setPage(0); }}
      rows={visibleRows.slice(safePage*size,(safePage+1)*size)} columns={columns} getRowId={r=>r.caseId}
      totalCount={visibleRows.length} page={safePage} rowsPerPage={size} onPageChange={setPage}
      onRowsPerPageChange={n=>{setSize(n);setPage(0);}} searchValue={search}
      onSearchChange={q=>{setSearch(q);setPage(0);}} searchLabel={t('searchLabel')}
      searchPlaceholder={t('searchPlaceholder')} onRowClick={open} loading={queue.isLoading}
      error={queue.isError?tr('Request could not be completed. Check the saved version and retry.','অনুরোধ সম্পন্ন হয়নি। আবার চেষ্টা করুন।'):null}
      onRetry={()=>void queue.refetch()} emptyTitle={t('noRecords')} noResultsTitle={t('noMatchingRecords')}/>
    <OwDialog open={!!selected} onClose={()=>setSelected(null)} title={selected?.reference??t('viewDetails')} size="review" closeLabel={tr('Close','বন্ধ করুন')}>
      {detail.isLoading&&<Typography>{tr('Loading','লোড হচ্ছে')}</Typography>}
      {(detail.isError||downloadError)&&<Alert severity="error" action={detail.isError?<OwButton intent="text" onClick={()=>void detail.refetch()}>{t('retry')}</OwButton>:undefined}>{tr('Request could not be completed. Check the saved version and retry.','অনুরোধ সম্পন্ন হয়নি। আবার চেষ্টা করুন।')}</Alert>}
      {role==='BD_LEAD'&&selected&&<OfficeAssignmentPanel key={selected.caseId} caseId={selected.caseId} country="BD"/>}
      {role==='BD_LEAD'&&hold.data?.canHold&&<Stack spacing={2} sx={{mb:2}}>
        <Typography variant="h6">{hold.data.active?t('officeReleaseExceptionalHold'):t('officeExceptionalHold')}</Typography>
        {hold.data.active&&<Typography>{hold.data.reason}</Typography>}
        <OwTextField id="office-hold-reason" label={t('officeHoldReason')} required multiline minRows={2}
          value={holdReason} onChange={e=>setHoldReason(e.target.value)} />
        {holdCommand.isError&&<Alert severity="error">{t('officeHoldError')}</Alert>}
        <OwButton intent="secondary" disabled={holdReason.trim().length<10||holdReason.length>1000||holdCommand.isPending}
          onClick={()=>holdCommand.mutate()}>{hold.data.active?t('officeReleaseHold'):t('officePlaceHold')}</OwButton>
      </Stack>}
      {detail.data&&<Stack spacing={2}>
        <Typography variant="h6">{tr('Applicant details','আবেদনকারীর তথ্য')}</Typography>
        <Box sx={{display:'grid',gridTemplateColumns:{xs:'1fr',sm:'repeat(2,1fr)'},gap:2}}>
          {connectedIntakeRows.map(([,id,en,bn])=>{
            const value=detail.data.fields[id];if(value===null||value===undefined||value==='')return null;
            return <Box key={id}><Typography variant="caption">{tr(en,bn)}</Typography>
              <Typography sx={{overflowWrap:'anywhere'}}>{Array.isArray(value)?value.join(', '):String(value)}</Typography></Box>;
          })}
        </Box>
        {detail.data.contactRoute&&<Typography>{tr('Contact route','যোগাযোগের মাধ্যম')} · {detail.data.contactRoute}</Typography>}
        {detail.data.fields.R7X01===true&&<Typography>{tr('Representation is authorized for this individual application','এই আবেদনের জন্য প্রতিনিধিত্ব অনুমোদিত')}</Typography>}
        <Typography variant="h6">{tr('Documents','নথি')}</Typography>
        {detail.data.documents.map(doc=><OwButton key={doc.linkId} intent="secondary" onClick={()=>void download(doc)}>{doc.filename}</OwButton>)}
      </Stack>}
    </OwDialog>
    <OwDialog open={registry} onClose={()=>setRegistry(false)} title={t('ow14OpenCompanyRegistry')} size="review" closeLabel={tr('Close','বন্ধ করুন')}>
      <Stack spacing={2}>
        <OwTextField
          id="connected-company-search"
          label={t('searchLabel')}
          value={companySearch}
          slotProps={{ htmlInput: { maxLength: 128 } }}
          onChange={e=>{
            setCompanySearch(e.target.value.slice(0,128));
            setCompanyCursors([]);
            setSelectedCompany(null);
          }}
        />
        <Typography variant="caption" color="text.secondary">
          {tr(
            'Submitting company directory (separate from recruiting agencies and Serbian employers).',
            'জমাদানকারী কোম্পানির তালিকা (রিক্রুটিং এজেন্সি ও সার্বিয়ান নিয়োগকর্তা থেকে পৃথক)।',
          )}
        </Typography>
        {companies.isError&&<Alert severity="error" action={<OwButton intent="text" onClick={()=>void companies.refetch()}>{t('retry')}</OwButton>}>{tr('Request could not be completed. Check the saved version and retry.','অনুরোধ সম্পন্ন হয়নি। আবার চেষ্টা করুন।')}</Alert>}
        {!selectedCompany&&(companies.data??[]).map(c=><Box key={c.id} sx={{display:'flex',flexDirection:'column',gap:0.5}}>
          <OwButton intent="secondary" onClick={()=>setSelectedCompany(c)}>
            {c.legalName} · {c.registrationNumber}
          </OwButton>
          <Typography variant="caption" color="text.secondary" sx={{fontFamily:'monospace',overflowWrap:'anywhere'}}>
            {t('labelSubmittingCompany')} · ID: {c.id} · {formatNumber(c.caseCount)} {t('applicationsCountLabel')}
          </Typography>
        </Box>)}
        {!selectedCompany&&!companies.isLoading&&!companies.isError&&(companies.data??[]).length===0&&(
          <Typography variant="body2" color="text.secondary">{t('noMatchingRecords')}</Typography>
        )}
        {!selectedCompany&&(companyCursors.length>0||(companies.data??[]).length===20)&&(
          <Stack direction="row" spacing={1}>
            <OwButton intent="secondary" disabled={!companyCursors.length} onClick={()=>{setCompanyCursors(x=>x.slice(0,-1));setSelectedCompany(null);}}>
              {tr('Previous','আগেরটি')}
            </OwButton>
            <OwButton intent="secondary" disabled={(companies.data??[]).length<20} onClick={()=>{
              const last=(companies.data??[]).at(-1)?.id;
              if(last&&uuid.test(last)){setCompanyCursors(x=>[...x,last]);setSelectedCompany(null);}
            }}>
              {tr('Next','পরবর্তী')}
            </OwButton>
          </Stack>
        )}
        {selectedCompany&&<>
          <CompanyRosterPanel
            companyName={selectedCompany.legalName}
            registrationCode={selectedCompany.registrationNumber}
            items={mergedRosterItems}
            loading={roster.isLoading || rosterQueue.isLoading}
            errorMessage={(roster.isError||rosterQueue.isError)?tr('Request could not be completed. Check the saved version and retry.','অনুরোধ সম্পন্ন হয়নি। আবার চেষ্টা করুন।'):null}
            onRetry={()=>{void roster.refetch();void rosterQueue.refetch();}}
            onSelectCase={item=>{
              setRegistry(false);
              if(item.reviewStatus==='DRAFT')navigate('/bangladesh/assisted-intake/company/'+item.caseId);
              else {setDownloadError(false);setHoldReason('');holdRequest.current=null;holdCommand.reset();setSelected({caseId:item.caseId,reference:item.reference});}
            }}
            onAddApplicant={()=>startCompany(selectedCompany)}
            addApplicantLabel={t('bdStartAssistedIntake')}
          />
          <OwButton intent="secondary" onClick={()=>setSelectedCompany(null)}>{tr('Back','ফিরুন')}</OwButton>
        </>}
        {!selectedCompany&&<OwButton intent="primary" onClick={()=>{setRegistry(false);navigate('/bangladesh/assisted-intake');}}>{t('bdStartAssistedIntake')}</OwButton>}
      </Stack>
    </OwDialog>
  </Box>;
}
