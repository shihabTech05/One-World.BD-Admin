// Q16 creates the transfer on simulated settlement. The assigned Serbia intake
// officer acknowledges that exact transfer without a Bangladesh review stage.
import { randomUUID } from 'node:crypto';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const canonical = r => r?.status === 200 && r.json?.meta?.contractVersion === '1.1' &&
  typeof r.json.meta.requestId === 'string' && Number.isFinite(Date.parse(r.json.meta.serverTime)) &&
  r.json.data && !r.json.error;
const ensure = (condition, message) => { if (!condition) throw Error(message); };

export async function exerciseOfficeTransfer({call, token, state, marker, newId=randomUUID}) {
  if (!token || !UUID.test(state?.caseId ?? '') || !UUID.test(state?.versionId ?? '') ||
      !UUID.test(state?.receiptId ?? '') || !/^[A-F0-9]{12}$/.test(marker ?? '')) {
    return {status:'BLOCKED',detail:'A paid synthetic case and an authorized Serbia intake session are required.'};
  }
  // The queue searches case reference and applicant name. Only the exact case
  // created in this run may be acknowledged.
  const search = 'Synthetic '+marker.slice(0,10);
  const queue = () => call(token,'GET','/office/transfer-queue?'+new URLSearchParams({search}));
  try {
    const before = await queue();
    ensure(canonical(before) && Array.isArray(before.json.data.items), 'Transfer queue was unavailable.');
    const rows = before.json.data.items.filter(row => row.caseId === state.caseId);
    ensure(rows.length === 1 && UUID.test(rows[0].transferId ?? '') &&
      Number.isSafeInteger(rows[0].revision) && rows[0].revision > 0, 'The paid case had no unique pending transfer.');
    const transfer = rows[0];
    const body = {expectedVersion:transfer.revision,requestKey:newId()};
    const receive = () => call(token,'POST','/handoff/'+transfer.transferId+'/receive',body);
    const first = await receive();
    const matches = r => canonical(r) && r.json.data.transferId === transfer.transferId &&
      r.json.data.applicationVersionId === state.versionId && r.json.data.status === 'RECEIVED' &&
      Number.isFinite(Date.parse(r.json.data.receivedAt)) &&
      Number.isSafeInteger(r.json.data.revision) && r.json.data.revision > transfer.revision;
    ensure(matches(first), 'Serbia acknowledgement did not match the paid case version.');
    const replay = await receive();
    ensure(matches(replay) && replay.json.data.revision === first.json.data.revision,
      'Acknowledgement replay changed the transfer.');
    const after = await queue();
    ensure(canonical(after) && Array.isArray(after.json.data.items) &&
      !after.json.data.items.some(row => row.transferId === transfer.transferId),
      'The acknowledged transfer remained in the pending queue.');
    return {status:'PASS',detail:'The paid case transferred without Bangladesh review; Serbia acknowledged the same version, replay was stable, and the pending queue cleared.'};
  } catch (e) {
    return {status:'FAIL',detail:e instanceof Error ? e.message : 'Transfer verification failed.'};
  }
}
