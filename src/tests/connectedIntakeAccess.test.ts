import test from 'node:test';
import assert from 'node:assert/strict';
import type { StaffSession } from '../api/contracts/types';
import { canUseConnectedIntake } from '../features/bangladesh/connectedIntakeAccess';

const intake: StaffSession = {
  sessionId: 'synthetic-session', staffId: 'synthetic-staff', fullName: 'Test officer',
  email: 'officer@example.test', activeRole: 'BD_INTAKE', authorizedRoles: ['BD_INTAKE', 'BD_LEAD'],
  office: 'BD', authorizedWorkspaces: ['bangladesh'], expiresAt: '2026-12-31T00:00:00Z', status: 'ACTIVE',
};

test('connected intake requires the active intake role and an active Bangladesh session', () => {
  assert.equal(canUseConnectedIntake(intake), true);
  assert.equal(canUseConnectedIntake({ ...intake, activeRole: 'BD_LEAD' }), false);
  assert.equal(canUseConnectedIntake({ ...intake, status: 'REVOKED' }), false);
  assert.equal(canUseConnectedIntake({ ...intake, office: 'RS' }), false);
  assert.equal(canUseConnectedIntake({ ...intake, authorizedRoles: ['BD_LEAD'] }), false);
  assert.equal(canUseConnectedIntake(null), false);
});
