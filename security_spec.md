# WashBizHub Broker Command — Firestore Security Specification (Phase 0)

## 1. Data Invariants

1. **Admin-Only PII & Deal Isolation**: All `seller_deals`, `locations`, `equipment`, and `verified_buyers` read (`get`, `list`), `update`, and `delete` operations require a verified Google account with `email_verified == true` AND admin status from the `admin == true` custom claim, an `/admins/{uid}` document, or `users/{uid}.role == 'admin'`. No email addresses are hardcoded in `firestore.rules`.
2. **Public `/buyers` Intake Write-Only Boundary**: Unauthenticated visitors on `/buyers` may ONLY `create` a document in `/verified_buyers/{buyerId}` when:
   - `buyerId` matches `^[a-zA-Z0-9_\-]+$` (1..128 chars) and equals `incoming().id`.
   - `crmSyncStatus == 'washbizhub_only'`, `gseDealId == ''`, `qualification == 'unverified'`, `source == 'public_intake'`, `workspaceScope == 'broker_admin'`.
   - `createdAt == request.time` and `updatedAt == request.time`.
   - Every string and array is strictly type-checked and size-bounded, and zero shadow keys exist.
   - Unauthenticated visitors can NEVER `get`, `list`, `update`, or `delete` any buyer document (zero PII exposure).
3. **Immutable Creation Fields & Server Timestamps**: `id`, `workspaceScope`, and `createdAt` are immutable after creation; `createdAt` and `updatedAt` must equal `request.time`.
4. **Relational Location Reference**: When `equipment.locationId != ''` on create, the referenced `/locations/{locationId}` document must exist.
5. **Query Security**: Every `allow list` rule evaluates `existing().workspaceScope == 'broker_admin'` alongside `isAdmin()` (zero `get()`/`exists()` inside `allow list`).
6. **Analytics, Checkout Carts & Activity Alerts Hardening**:
   - `site_visits`, `checkout_carts`, and `activity_alerts` restrict all `get`, `list`, and `delete` operations strictly to verified admins (`isAdmin()`).
   - `site_visits` is append-only (`allow update: if false;`) with strict path/UTM length bounds and `createdAt == request.time`.
   - `checkout_carts` enforces Stripe `cs_*` ID format, immutable pricing/product metadata, terminal state locking once `completed` or `recovered`, and restricts recovery-email state updates strictly to `isAdmin()`.
   - `activity_alerts` enforces `read == false` on creation and restricts `read` state toggles strictly to `isAdmin()`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)

1. **Unauthenticated Seller Deal Read**: `get /seller_deals/deal-1` with `auth = null`.
2. **Unauthenticated Buyer Roster Scrape**: `list /verified_buyers` with `auth = null`.
3. **Non-Admin Signed-In PII Read**: `get /verified_buyers/buyer-1` as `attacker@gmail.com` (`email_verified: true`).
4. **Email Spoofing (Unverified Admin Email)**: `get /seller_deals/deal-1` as `rzrbackreb444@gmail.com` with `email_verified: false`.
5. **Public Intake Privilege Escalation (Pre-Qual Spoof)**: Public `create /verified_buyers/b-spoof` with `qualification: "sba_prequal"`.
6. **Public Intake GSE CRM Injection**: Public `create /verified_buyers/b-gse` with `crmSyncStatus: "pushed_to_gse"` and `gseDealId: "GSE-999"`.
7. **Shadow Field Injection**: `create /verified_buyers/b-shadow` including extra field `isAdmin: true` or `isVerified: true`.
8. **Timestamp Forgery**: `create /verified_buyers/b-time` with client-supplied `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
9. **Resource Exhaustion / String Bomb**: Public `create /verified_buyers/b-bomb` with `notes` > 2000 characters or `targetStates` array with > 12 entries.
10. **Path ID Poisoning**: `create /verified_buyers/bad$id%20spaces` or mismatched `docId != incoming().id`.
11. **Immutable `createdAt` Tampering on Update**: Admin `update /seller_deals/deal-1` modifying `createdAt` or `workspaceScope`.
12. **Orphaned Equipment Location Reference**: Admin `create /equipment/eq-1` with `locationId: "nonexistent-loc-999"`.
