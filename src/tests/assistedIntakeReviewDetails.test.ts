import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AssistedIntakeReviewDetails } from '../features/bangladesh/AssistedIntakeReviewDetails';

test('review shows grouped details, document status and expandable version history', () => {
  const html = renderToStaticMarkup(React.createElement(AssistedIntakeReviewDetails, {
    identity: { title: 'Applicant identity', fields: [{ id: 'name', label: 'Name', value: '<Applicant>' }] },
    passport: { title: 'Passport details', fields: [{ id: 'passport', label: 'Passport number', value: 'A12345678' }] },
    contact: { title: 'Contact details', fields: [{ id: 'phone', label: 'Phone', value: '' }] },
    employer: { title: 'Employer & offer', fields: [] },
    documents: [
      { id: 'scan', label: 'Passport scan', filename: 'scan.png', uploaded: true },
      { id: 'visa', label: 'Visa scan', uploaded: false },
    ],
    documentsTitle: 'Documents summary', uploadedLabel: 'Uploaded', missingLabel: 'Missing',
    versionTitle: 'Version history', versionDetails: 'Rev 15',
  }));
  for (const value of ['Applicant identity', 'Passport details', 'Contact details', 'Employer &amp; offer',
    'Documents summary', 'scan.png', 'Uploaded', 'Missing', '&lt;Applicant&gt;', 'Rev 15', '<details', '<summary', '—']) {
    assert.ok(html.includes(value), `Missing ${value}`);
  }
});
