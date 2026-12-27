import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { IntakeAttachmentControl, isValidIntakeAttachment } from '../../src/features/bangladesh/IntakeAttachmentControl';
import type { OfficeIntakeDocument } from '../../src/api/office/office-client.mjs';

function AttachmentFixture() {
  const [document, setDocument] = useState<OfficeIntakeDocument>();
  const [error, setError] = useState('');
  const [download, setDownload] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <>
      <IntakeAttachmentControl
        fieldLabel="Passport scan" document={document} busy={busy} uploading={false}
        error={error} translate={en=>en}
        onAttach={file=>{
          if (!isValidIntakeAttachment(file)) { setError('Invalid file'); return; }
          setError('');
          setDocument({fileId:'file',linkId:'link',fieldId:'F-0260',filename:file.name,
            mimeType:file.type,sizeBytes:file.size,sha256:'a'.repeat(64),status:'VERIFIED',version:1});
        }}
        onDownload={doc=>setDownload(doc.filename)} onRemove={()=>setDocument(undefined)}
      />
      <button onClick={()=>setBusy(value=>!value)}>Toggle busy</button>
      <output id="download">{download}</output>
    </>
  );
}
const root = document.createElement('div');
root.id = 'intake-attachment-fixture';
document.body.replaceChildren(root);
createRoot(root).render(<AttachmentFixture/>);
