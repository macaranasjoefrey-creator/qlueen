# QLUEEN AI — Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **User Ownership & Role Integrity**: A user profile at `/users/{userId}` can only be created by the verified authenticated user (`request.auth.uid == userId && request.auth.token.email_verified == true`) with `role == 'user'`, `accountStatus == 'active'`, and `creditBalance == 500`. Non-admins can never modify `role`, `accountStatus`, or `uid`.
2. **Atomic Credit Accounting**: Non-admin changes to `creditBalance` must be paired atomically (`writeBatch`) with a `/creditTransactions/{txId}` record referenced by `lastTransactionId`. Refunds are permitted only when an eligible `failed` or `cancelled` generation transitions atomically from `refunded == false` to `refunded == true`.
3. **Master Gate Relational Integrity**: Storyboard clips under `/projects/{projectId}/clips/{clipId}` and character references under `/characters/{characterId}/references/{referenceId}` verify parent document existence and ownership via `get()`.
4. **Terminal State Protection**: Completed generations (`status == 'completed'`) cannot be reverted or modified by non-admins except for metadata title/project linking where status remains locked.
5. **Strict List & PII Isolation**: `users/{userId}` reads and queries are strictly confined to the document owner or verified admin (`isAdmin()`). Every `allow list` rule validates `resource.data.userId == request.auth.uid` (or `isAdmin()`).

## 2. Dirty Dozen Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Self-Role Escalation**: `POST /users/{uid}` with `{ role: 'admin', creditBalance: 999999 }`.
2. **Shadow Field Injection**: `POST /projects/{pid}` with extra unpermitted key `{ isFeatured: true }`.
3. **Unverified Email Spoof**: Request where `request.auth.token.email == 'macaranasjoefrey@gmail.com'` but `email_verified == false`.
4. **Cross-User Project Read**: User B attempting `get` or `list` on User A's `/projects/{pid}`.
5. **Orphaned Clip Creation**: Creating `/projects/{nonExistentOrOtherUid}/clips/{cid}` without owning the parent project.
6. **ID Poisoning**: Creating a document with an ID > 128 chars or containing `../` or `$` characters.
7. **Arbitrary Credit Minting**: Updating `users/{uid}.creditBalance` from `500` to `5000` without an atomic valid transaction.
8. **Double Refund Replay**: Creating a second refund transaction for a generation where `refunded` is already `true`.
9. **Immutable Timestamp Tampering**: Updating `createdAt` or `userId` on an existing `/generations/{gid}` document.
10. **Blanket List Scraping**: Running an unscoped collection query on `/generations` or `/creditTransactions` as User B.
11. **Oversized Prompt Payload**: Writing a `prompt` string > 3000 characters to `/generations/{gid}` to cause resource exhaustion.
12. **PII Leak via Users List**: Non-admin user querying `/users` to enumerate emails and balances of other users.
