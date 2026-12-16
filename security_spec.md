# Security Specification — Numbered Printed Forms Registry

## 1. Data Invariants
1. **Identity & Role Integrity**: Users cannot self-assign `admin` or `staff` roles unless they are the bootstrapped admin (`waw.sahran89@gmail.com` with verified email) or match an admin-issued `userInvites` record with matching verified email.
2. **PII Isolation**: User records in `/users/{userId}` contain email addresses and are readable only by the profile owner or an admin (`allow list` is restricted strictly to `admin`).
3. **Server-Enforced RBAC**:
   - `admin`: Full CRUD on master data (`entities`, `formTypes`, `userInvites`, `appSettings`) and ability to delete vouchers/movements.
   - `staff`: Can create receiving vouchers, delivery vouchers, and movements (`createdByUid == request.auth.uid`), and read operational records. Blocked from modifying master entities, user roles, or appearance settings, and blocked from deleting records.
   - `viewer`: Strictly read-only access to operational data (`receipts`, `deliveries`, `movements`, `entities`, `formTypes`). Blocked from all writes.
4. **Voucher-Movement Atomicity**: Every `/movements/{movementId}` creation verifies `existsAfter(...)` on its parent `/receipts/{voucherId}` or `/deliveries/{voucherId}`, plus `exists(...)` on referenced `formTypes` and `entities`.
5. **String Serials & Bounds**: All IDs match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), all strings enforce explicit `.size()` bounds, timestamps require `request.time`, and `affectedKeys().hasOnly(...)` guards all updates.

## 2. Dirty Dozen Attack Payloads
1. **Self-Privilege Escalation on Create**: `{ uid: attackerUid, email: "attacker@example.com", displayName: "X", role: "admin", active: true, createdAt: serverTimestamp, updatedAt: serverTimestamp }` -> `PERMISSION_DENIED`.
2. **Self-Role Upgrade on Update**: Updating `/users/{attackerUid}` with `{ role: "admin" }` -> `PERMISSION_DENIED`.
3. **Shadow Field Injection**: Creating an entity with an extra `{ isSystem: true }` key -> `PERMISSION_DENIED`.
4. **Unverified Email Admin Spoof**: Token with `email: "waw.sahran89@gmail.com"` and `email_verified: false` -> `PERMISSION_DENIED`.
5. **PII Directory Scraping**: `staff` or `viewer` running `list` on `/users` -> `PERMISSION_DENIED`.
6. **Viewer Write Attempt**: `viewer` attempting `create` on `/receipts/{id}` -> `PERMISSION_DENIED`.
7. **Staff Master-Data Tampering**: `staff` attempting `create` or `update` on `/entities/{id}` or `/appSettings/appearance` -> `PERMISSION_DENIED`.
8. **Staff Voucher Deletion**: `staff` attempting `delete` on `/receipts/{id}` -> `PERMISSION_DENIED`.
9. **Orphaned Movement Creation**: Creating `/movements/{id}` without a matching `/receipts/{voucherId}` or `/deliveries/{voucherId}` -> `PERMISSION_DENIED`.
10. **Path Poisoning (ID Overflow)**: Targeting `/entities/<1500-char-id>` or invalid characters `../` -> `PERMISSION_DENIED`.
11. **Timestamp Forgery**: Creating a receipt with a backdated `createdAt` instead of `request.time` -> `PERMISSION_DENIED`.
12. **Impersonated Author**: `staff` creating a receipt with `createdByUid` set to another user's UID -> `PERMISSION_DENIED`.
