import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  IntakeAttachmentControl, INTAKE_ATTACHMENT_MAX_BYTES, isIntakeAttachmentFile, isValidIntakeAttachment,
} from '../features/bangladesh/IntakeAttachmentControl';
import type { OfficeIntakeDocument } from '../api/office/office-client.mjs';

const document = {
  fileId:'file',linkId:'link',fieldId:'F-0260',filename:'passport.pdf',
  mimeType:'application/pdf',sizeBytes:12,sha256:'a'.repeat(64),status:'VERIFIED',version:1,
} as OfficeIntakeDocument;
const props = {
  fieldLabel:'Passport scan',busy:false,uploading:false,translate:(en:string)=>en,
  onAttach:()=>{},onDownload:()=>{},onRemove:()=>{},
};
test('assisted intake exposes a file picker and supported formats before attachment',()=>{
  const html=renderToStaticMarkup(createElement(IntakeAttachmentControl,props));
  assert.match(html,/type="file"/);
  assert.match(html,/accept="application\/pdf,image\/jpeg,image\/png"/);
  assert.match(html,/Attach file for Passport scan/);
  assert.match(html,/PDF, JPG or PNG, up to 10 MB/);
  assert.doesNotMatch(html,/>Download</);
});
test('a saved file can be replaced, downloaded and removed while references are never offered as files',()=>{
  const html=renderToStaticMarkup(createElement(IntakeAttachmentControl,{...props,document}));
  for(const text of ['passport.pdf','Replace file','Download','Remove'])assert.ok(html.includes(text),text);
  const reference={...document,mimeType:'application/x-owbd-staff-reference',filename:'Manual inspection reference'};
  assert.equal(isIntakeAttachmentFile(reference),false);
  const refHtml=renderToStaticMarkup(createElement(IntakeAttachmentControl,{...props,document:reference}));
  assert.match(refHtml,/Attach file for Passport scan/);
  assert.doesNotMatch(refHtml,/>Download</);
});
test('file validation accepts supported formats and enforces the existing size and filename limits',()=>{
  const file={name:'passport.pdf',type:'application/pdf',size:1};
  assert.equal(isValidIntakeAttachment(file),true);
  for(const type of ['image/jpeg','image/png'])assert.equal(isValidIntakeAttachment({...file,type}),true);
  for(const invalid of [{type:'text/plain'},{size:0},{size:INTAKE_ATTACHMENT_MAX_BYTES+1},{name:'bad/name.pdf'},{name:''}])
    assert.equal(isValidIntakeAttachment({...file,...invalid}),false);
  assert.equal(isValidIntakeAttachment({...file,size:INTAKE_ATTACHMENT_MAX_BYTES}),true);
});
