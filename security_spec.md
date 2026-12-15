# GOD PANEL Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **PII Isolation**: User documents at `/users/{userId}` contain `email` and financial totals. Read access (`get`) is restricted strictly to the document owner (`request.auth.uid == userId`) or the verified Founder Admin. Collection `list` on `/users` is restricted strictly to `isAdmin()`.
2. **Privilege & Balance Protection**: Regular users cannot self-assign `isAdmin: true`, inflate `walletBalancePaise`, alter `totalSpentPaise`, or jump `vipTier`. Initial profile creation enforces `walletBalancePaise == 0`, `totalSpentPaise == 0`, `vipTier == 'Starter'`, and `isAdmin == false` (except Founder verified email).
3. **Duplicate-UTR Lock**: `/upi_deposits/{utr}` requires `utr` to be a 12-digit numeric string (`^[0-9]{12}$`) matching `incoming().utr`, `amountPaise >= 2900`, and initial `status == 'pending'`. Regular users can never update or delete deposit records; terminal states (`approved`, `rejected`) are immutable for non-admins.
4. **Scoped Ownership & No Blanket Lists**: Every `allow list` on `/upi_deposits`, `/orders`, and `/wallet_ledger` explicitly requires `resource.data.userUid == request.auth.uid || isAdmin()`.
5. **Temporal Integrity**: `createdAt == request.time` on creation and `updatedAt == request.time` on updates.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. **Self-Admin Escalation**: Creating `/users/u1` with `isAdmin: true` as non-founder `u1`.
2. **Free Money Injection**: Creating `/users/u1` with `walletBalancePaise: 500000`.
3. **Balance Tampering on Update**: Updating `/users/u1` as `u1` with `{ walletBalancePaise: 999999 }`.
4. **Shadow Ghost Field**: Creating `/users/u1` with extra key `shadowVerified: true`.
5. **Cross-User PII Read**: Authenticated user `u2` calling `get` on `/users/u1`.
6. **Unverified Founder Email Spoof**: Caller with Founder email string but `email_verified: false`.
7. **Below-Minimum UPI Deposit**: Creating `/upi_deposits/434618290412` with `amountPaise: 2000` (₹20 < ₹29).
8. **Pre-Approved UPI Deposit**: Creating `/upi_deposits/434618290412` with `status: 'approved'`.
9. **Malformed / Poisoned UTR ID**: Creating `/upi_deposits/../../evil` or 1.5KB junk ID.
10. **Other User Deposit Spoof**: User `u2` creating `/upi_deposits/434618290413` with `userUid: 'u1'`.
11. **Backdated Timestamp**: Creating `/orders/GP-1001` with client-forged `createdAt` instead of `request.time`.
12. **Blanket List Scraping**: Non-admin user listing `/orders` without scoping to `userUid == request.auth.uid`.
