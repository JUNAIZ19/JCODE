# Security Specification & Invariants

## 1. Data Invariants
- **PII Isolation**: Email addresses, phone numbers, 2FA PIN hashes, blocked user lists, and app settings live strictly inside `/users/{userId}/private/{docId}` and are readable/writable only by `userId`.
- **Chat Membership Gate**: Conversations (`/chats/{chatId}`) and their `/messages/{messageId}` subcollection are readable and writable only by users listed in `participantIds` (bounded `<= 50`).
- **Sender Integrity**: A message's `senderId` must equal `request.auth.uid`. Only the sender can edit or delete their own message; other participants can only update `readBy`, `deliveredTo`, `starredBy`, or `reactions`.
- **Group Admin Governance**: Adding/removing members or updating group metadata requires the actor to be in `adminIds` (or `createdBy`), or joining via an explicit invite action.
- **Temporal & Size Bounds**: Every string field has strict `.size()` bounds; `createdAt`/`updatedAt` are validated against `request.time`; IDs match `^[a-zA-Z0-9_\-]+$`.
- **Terminal Call Locking**: Once a call record reaches `ended`, `missed`, or `declined`, its status cannot be reopened.

- **Invite-Only Registration Gate**: Only the verified admin (`junaism19@gmail.com`) or a user holding a pending `/invites/{inviteId}` document matching their verified Gmail (`request.auth.token.email.lower()`) can create `/users/{userId}`—and the invite must be atomically transitioned to `accepted` in the same batch.
- **Directory & Content Confidentiality**: Uninvited signed-in accounts cannot list `/users`, `/statuses`, `/communities`, `/channels`, `/chats`, or `/calls`.
- **Single-Use & Revocable Invites**: Once an invite reaches `accepted` or `revoked`, its terminal state cannot be reverted.

## 2. Dirty Dozen Adversarial Payloads (Expected: PERMISSION_DENIED)
1. **Shadow Field Injection on User Profile**: `{ uid, displayName, username, isAdmin: true, createdAt, updatedAt }` -> Rejected by `hasOnly(...)`.
2. **PII Cross-Read**: User B attempts `get(/users/userA/private/account)` -> Rejected by `isOwner(userId)`.
3. **Message Sender Spoofing**: User A creates message with `senderId: "userB"` -> Rejected by `incoming().senderId == request.auth.uid`.
4. **Non-Participant Chat Read**: User C queries or reads `/chats/chatAB/messages` -> Rejected by parent chat `participantIds` check.
5. **1MB ID Poisoning**: Document ID > 128 chars or containing `/` or spaces -> Rejected by `isValidId()`.
6. **Unauthorized Message Edit**: User B edits `text` on User A's message -> Rejected because edit branch checks `existing().senderId == request.auth.uid`.
7. **Channel Broadcast Hijack**: Follower posts to `/channels/{id}/updates` without being channel creator -> Rejected by parent channel `createdBy` check.
8. **Blanket User List Scraping**: Unauthenticated or uninvited user queries `/users` -> Rejected by `isApprovedUser()`.
9. **Terminal Call Reopen**: User modifies a call with `status == 'ended'` back to `'active'` -> Rejected by terminal state guard.
10. **Unbounded Array Bomb**: Chat created with `participantIds` > 50 elements -> Rejected by `participantIds.size() <= 50`.
11. **Uninvited Profile Creation**: Stranger signs in with Google and writes `/users/{uid}` without a matching pending `/invites/{inviteCode}` -> Rejected by `hasAcceptedInviteInBatch()`.
12. **Stolen / Wrong-Gmail Invite Replay**: User with `evil@gmail.com` attempts to accept or register with an invite issued to `friend@gmail.com` (or already `accepted`/`revoked`) -> Rejected by `invitedEmail == request.auth.token.email.lower()` and `status == 'pending'`.
