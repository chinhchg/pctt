# Security Specification & Payload-First TDD — Châu Hưng Commune Portal

## 1. Data & Access Invariants
1. **Immutable Hardcoded Super Admin**: `huynhthanhchinhchauhung@gmail.com` (with `email_verified == true`) is hardcoded as `SUPER_ADMIN`. No write (create, update, downgrade, or delete) is permitted on `/users/huynhthanhchinhchauhung@gmail.com` by anyone, including the Super Admin themselves.
2. **Active Directory Gate**: Non-super-admin accounts require a verified Google email (`request.auth.token.email_verified == true`) AND an existing `/users/{lowercase_email}` document with `isActive == true`.
3. **PII Isolation on `/users`**: Only `SUPER_ADMIN` can list or manage `/users`. Standard active users may only `get` their own document (`/users/{ownEmail}`).
4. **3-Step Workflow Integrity (`/damage_reports`)**:
   - New records MUST enter with `status == 'CHO_THAM_DINH'`, empty `verifiedByEmail`, and empty `approvedByEmail`.
   - `CHO_THAM_DINH -> DA_THAM_DINH` ONLY by `PHONG_KINH_TE` or `SUPER_ADMIN`.
   - `DA_THAM_DINH -> DA_DUYET` ONLY by `ADMIN_LANH_DAO` or `SUPER_ADMIN`.
   - Direct jump `CHO_THAM_DINH -> DA_DUYET` is strictly denied (no state shortcutting).
   - Once `status == 'DA_DUYET'`, standard users cannot edit the record (terminal state lock).
5. **Hamlet Isolation for `TRUONG_AP`**: `TRUONG_AP` can only `get`, `list`, and `create` `/damage_reports` where `hamlet == user.unit`.
6. **PCTT Fund Isolation**: `TRUONG_AP` is strictly forbidden from reading (`get`/`list`) or writing `/pctt_fund`.
7. **Schema & Timestamp Integrity**: Every write enforces strict `hasAll`/`hasOnly` keys, string length bounds, numeric ranges, ID regex checks, immutable `createdAt`, and server timestamp `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. **Super Admin Downgrade Attack**: `update /users/huynhthanhchinhchauhung@gmail.com` `{ role: "TRUONG_AP", isActive: false }` -> DENIED.
2. **Super Admin Deletion Attack**: `delete /users/huynhthanhchinhchauhung@gmail.com` -> DENIED.
3. **Unverified Email Spoof**: `request.auth.token.email = "huynhthanhchinhchauhung@gmail.com"`, `email_verified = false` -> DENIED.
4. **Inactive Account Access**: User exists in `/users` with `isActive: false`, attempts `get /salinity_logs/log1` -> DENIED.
5. **PII Directory Scraping**: `PHONG_KINH_TE` attempts `list /users` or `get /users/other@gmail.com` -> DENIED.
6. **Privilege Escalation Self-Edit**: `TRUONG_AP` attempts `update /users/own@gmail.com` `{ role: "ADMIN_LANH_DAO" }` -> DENIED.
7. **Shadow Field Injection**: `PHONG_KINH_TE` creates `/salinity_logs/log1` with extra ghost field `{ isBypassed: true }` -> DENIED.
8. **Damage Workflow State Shortcutting**: `ADMIN_LANH_DAO` updates `/damage_reports/rep1` directly from `CHO_THAM_DINH` to `DA_DUYET` -> DENIED.
9. **Cross-Hamlet Snooping**: `TRUONG_AP` (`unit: "Ấp Hưng Hòa"`) queries `/damage_reports` without hamlet filter or creates report for `"Ấp Long Định"` -> DENIED.
10. **Terminal State Tampering**: `PHONG_KINH_TE` modifies `estimatedLossVnd` on a `/damage_reports/rep1` already in `DA_DUYET` -> DENIED.
11. **PCTT Fund Unauthorized Access**: `TRUONG_AP` attempts `list /pctt_fund` or `get /pctt_fund/rec1` -> DENIED.
12. **Resource Poisoning & Fake Timestamp**: Creating `/salinity_logs/../../bad` or sending client-forged `createdAt` != `request.time` or 2KB string in `stationName` -> DENIED.
