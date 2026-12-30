import React, {useEffect, useRef, useState} from 'react';
import './final-intake-preview.css';

export type PreviewGroup = {title:string; fields:{id:string;label:string;value:string}[]};
export type PreviewApplicant = {
  caseId:string; name:string; reference:string; amount:number;
  groups:PreviewGroup[];
  documents:{id:string;label:string;filename?:string;uploaded:boolean}[];
};
type Props = {
  applicants:PreviewApplicant[]; total:number|null; money:(n:number)=>string;
  tr:(en:string,bn:string)=>string; loading:boolean; error:boolean; onRetry:()=>void;
};

export function FinalIntakePreview({applicants,total,money,tr,loading,error,onRetry}:Props) {
  const [filter,setFilter]=useState('all');
  const [active,setActive]=useState('');
  const root=useRef<HTMLDivElement>(null);
  const multiple=applicants.length>1;
  const visible=multiple && filter!=='all' ? applicants.filter(a=>a.caseId===filter) : applicants;
  useEffect(()=>{if(filter!=='all'&&!applicants.some(a=>a.caseId===filter))setFilter('all')},[applicants,filter]);
  useEffect(()=>{
    const update=()=>{
      const sections=root.current?.querySelectorAll<HTMLElement>('[data-preview-applicant]');
      if(!sections?.length)return;
      let current=sections[0].dataset.previewApplicant ?? '';
      const top=window.innerHeight*0.22;
      for(const section of sections) if(section.getBoundingClientRect().top<=top)current=section.dataset.previewApplicant ?? current;
      setActive(current);
    };
    update();
    window.addEventListener('scroll',update,true);
    window.addEventListener('resize',update);
    return ()=>{window.removeEventListener('scroll',update,true);window.removeEventListener('resize',update)};
  },[filter,applicants]);
  const jump=(id:string)=>{
    const node=Array.from(root.current?.querySelectorAll<HTMLElement>('[data-preview-applicant]') ?? [])
      .find(n=>n.dataset.previewApplicant===id);
    node?.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  };
  return <div className="ow-final-preview" ref={root}>
    <div className="ow-preview-total">
      <div><div className="ow-preview-label">{tr('Total payable','মোট প্রদেয়')}</div><strong>{total===null?tr('Calculated at payment','পেমেন্টে হিসাব করা হবে'):money(total)}</strong></div>
      <span>{multiple ? tr(applicants.length+' applicants · One payment',applicants.length+' জন আবেদনকারী · একটি পেমেন্ট') : tr('One applicant','একজন আবেদনকারী')}</span>
    </div>
    {multiple && <div className="ow-preview-filter">
      <div><h3>{tr('Applicant review','আবেদনকারী পর্যালোচনা')}</h3><p>{tr('Choose a name or browse the full submission.','নাম নির্বাচন করুন অথবা সম্পূর্ণ আবেদন দেখুন।')}</p></div>
      <label>{tr('Filter application','আবেদন ফিল্টার করুন')}
        <select value={filter} onChange={e=>setFilter(e.target.value)}>
          <option value="all">{tr('All applicants','সব আবেদনকারী')}</option>
          {applicants.map(a=><option key={a.caseId} value={a.caseId}>{a.name}</option>)}
        </select>
      </label>
    </div>}
    {loading && <p role="status">{tr('Loading applicant details…','আবেদনকারীর তথ্য লোড হচ্ছে…')}</p>}
    {error && <div role="alert"><p>{tr('Applicant details could not be loaded. Retry before submitting.','আবেদনকারীর তথ্য লোড হয়নি। জমা দেওয়ার আগে আবার চেষ্টা করুন।')}</p><button type="button" onClick={onRetry}>{tr('Retry','আবার চেষ্টা করুন')}</button></div>}
    {!loading&&!error && <div className="ow-preview-list">
      {visible.map(a=><section className="ow-preview-applicant" key={a.caseId} data-preview-applicant={a.caseId}>
        {multiple && <div className="ow-preview-heading">
          <div><b>{applicants.findIndex(x=>x.caseId===a.caseId)+1}. {a.name}</b><small>{a.reference}</small></div>
          <strong>{money(a.amount)}</strong>
        </div>}
        {a.groups.map(g=><section className="ow-preview-group" key={g.title}>
          <h3>{g.title}</h3>
          <dl>{g.fields.map(f=><div key={f.id}><dt>{f.label}</dt><dd>{f.value||'—'}</dd></div>)}</dl>
        </section>)}
        <section className="ow-preview-group">
          <h3>{tr('Documents summary','নথির সারসংক্ষেপ')}</h3>
          <dl>{a.documents.map(d=><div key={d.id}><dt>{d.label}</dt><dd>{d.filename||'—'} {d.uploaded ? '✓' : ''}</dd></div>)}</dl>
        </section>
      </section>)}
    </div>}
    {multiple && filter==='all' && !loading&&!error && <nav className="ow-preview-rail" aria-label={tr('Jump to applicant','আবেদনকারীর কাছে যান')}>
      {applicants.map((a,i)=><button type="button" key={a.caseId} aria-label={tr('Go to applicant ','আবেদনকারীর কাছে যান ')+(i+1)+', '+a.name}
        aria-current={active===a.caseId?'location':undefined} onClick={()=>jump(a.caseId)}><span>{i+1}. {a.name}</span></button>)}
    </nav>}
  </div>;
}
