/**
 * Security test matrix for the Dirty Dozen payloads defined in security_spec.md.
 * Documents expected PERMISSION_DENIED outcomes for each rule gate.
 */
export interface DirtyDozenCase {
  id: number;
  name: string;
  targetPath: string;
  operation: 'create' | 'update' | 'delete' | 'list';
  actorRole: 'anonymous' | 'viewer' | 'staff' | 'unverified_admin';
  expectedResult: 'PERMISSION_DENIED';
  enforcedByGate: string;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Self-Privilege Escalation on Create',
    targetPath: 'users/attacker-uid',
    operation: 'create',
    actorRole: 'viewer',
    expectedResult: 'PERMISSION_DENIED',
    enforcedByGate: 'users.create role == viewer or verified invite match',
  },
  {
    id: 2,
    name: 'Self-Role Upgrade on Update',
    targetPath: 'users/attacker-uid',
    operation: 'update',
    actorRole: 'staff',
    expectedResult: 'PERMISSION_DENIED',
    enforcedByGate: 'users.update incoming().role == existing().role for non-admin',
  },
  {
    id: 3,
    name: 'Shadow Field Injection',
    targetPath: 'entities/ent-1',
    operation: 'create',
    actorRole: 'staff',
    expectedResult: 'PERMISSION_DENIED',
    enforcedByGate: 'isValidEntity hasOnly + isAdmin',
  },
  {
    id: 4,
    name: 'Unverified Email Admin Spoof',
    targetPath: 'entities/ent-1',
    operation: 'create',
    actorRole: 'unverified_admin',
    expectedResult: 'PERMISSION_DENIED',
    enforcedByGate: 'isVerifiedUser() requires email_verified == true',
  },
  {
    id: 5,
    name: 'PII Directory Scraping',
    targetPath: 'users',
    operation: 'list',
    actorRole: 'staff',
    expectedResult: 'PERMISSION_DENIED',
    enforcedByGate: 'users.list restricted to isAdmin()',
  },
  {
    id: 6,
    name: 'Viewer Write Attempt',
    targetPath: 'receipts/rec-1',
    operation: 'create',
    actorRole: 'viewer',
    expectedResult: 'PERMISSION_DENIED',
    enforcedByGate: 'receipts.create requires isStaffOrAdmin()',
  },
  {
    id: 7,
    name: 'Staff Master-Data Tampering',
    targetPath: 'appSettings/appearance',
    operation: 'update',
    actorRole: 'staff',
    expectedResult: 'PERMISSION_DENIED',
    enforcedByGate: 'appSettings.update requires isAdmin()',
  },
  {
    id: 8,
    name: 'Staff Voucher Deletion',
    targetPath: 'receipts/rec-1',
    operation: 'delete',
    actorRole: 'staff',
    expectedResult: 'PERMISSION_DENIED',
    enforcedByGate: 'receipts.delete requires isAdmin()',
  },
  {
    id: 9,
    name: 'Orphaned Movement Creation',
    targetPath: 'movements/mov-1',
    operation: 'create',
    actorRole: 'staff',
    expectedResult: 'PERMISSION_DENIED',
    enforcedByGate: 'movements.create requires existsAfter(receipt/delivery)',
  },
  {
    id: 10,
    name: 'Path Poisoning (Oversized ID)',
    targetPath: 'entities/' + 'a'.repeat(200),
    operation: 'create',
    actorRole: 'staff',
    expectedResult: 'PERMISSION_DENIED',
    enforcedByGate: 'isValidId enforces <= 128 chars and regex',
  },
  {
    id: 11,
    name: 'Timestamp Forgery',
    targetPath: 'receipts/rec-2',
    operation: 'create',
    actorRole: 'staff',
    expectedResult: 'PERMISSION_DENIED',
    enforcedByGate: 'incoming().createdAt == request.time',
  },
  {
    id: 12,
    name: 'Impersonated Author',
    targetPath: 'deliveries/del-1',
    operation: 'create',
    actorRole: 'staff',
    expectedResult: 'PERMISSION_DENIED',
    enforcedByGate: 'incoming().createdByUid == request.auth.uid',
  },
];
