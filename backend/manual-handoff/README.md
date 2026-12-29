# Paid applicant login handoff

Production release `owbd-api-manual-handoff-v1` uses the existing managed Auth
provider. Bangladesh intake staff issue a six-digit code for a settled,
current application. The applicant enters the registered phone and code, then
sets a password. Subsequent login uses phone and password. No SMS or email is sent.

The server derives codes using a keyed HMAC and stores only a keyed digest.
The setup token is random, short-lived and stored only as a digest. Existing
managed accounts must prove their password. The service does not reset their
passwords. Synthetic acceptance issuance remains a separate endpoint.

The SQL migration is `20261229_manual_handoff.sql`. The three JavaScript
modules and `index.ts` are the changed files for the existing `owbd-api`
Edge Function. Other Edge files remain at their previously deployed versions.
The deployed source baseline is backed up in Drive, with its SHA-256 recorded
in the release checkpoint. Deploy the full Edge source bundle, retaining the
unchanged modules and assets.

The applicant portal's existing production simulation login opt-in and
phone/code/password screens are used. The private managed-email alias is never
shown to the applicant. Hosted acceptance for this release exercises the manual
handoff with authorized synthetic intake data.
