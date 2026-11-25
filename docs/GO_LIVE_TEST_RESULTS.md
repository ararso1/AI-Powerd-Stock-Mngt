# Go-Live Test Results

**Plan:** [GO_LIVE_E2E_TEST_PLAN.md](./GO_LIVE_E2E_TEST_PLAN.md)  
**Environment:** Local — UI `http://localhost:3000`, API `http://localhost:3001/api`  
**Executed:** 2026-11-25  
**Method:** Live HTTP against the running API, plus browser UI (Cleaning Team Head). No production exploit attempts.

## Verdict: GO WITH CONDITIONS

The three go-live blockers are fixed and rechecked. Go-live still depends on a working SMTP account (the API no longer hangs, and logs the reset link when send fails) and on confirming backups. Restart the API once so it loads the rotated JWT secrets if the process was started before that change.

| Blocker | Resolution |
|---------|------------|
| BUG-001 | `stock-api/.env` secrets replaced. Startup refuses `change-me` or secrets shorter than 32 characters. |
| BUG-002 | Forgot-password returns 201 in about 4s when SMTP does not answer, and logs the reset link. |
| BUG-003 | Cleaning users no longer see sales or credit figures. Admin Lifetime sales kg matches sold kg (831.500). |

---

## Summary scorecard

| Phase | Status | Result |
|-------|--------|--------|
| P0 Environment | Done | Pass, with JWT secret finding |
| P1 Security | Done | Authz fail-closed; reset path blocked by SMTP |
| P2 Auth/RBAC UI | Done | Cleaning nav and Export tab match permissions |
| P3 Modules | Done | All module list APIs 200 for Admin; 24/24 reports 200 |
| P4 Workflows | Done | Existing purchase, process, transfer, sale, export records consistent |
| P5 Data validation | Done | Empty body, duplicate email, negative qty, oversell rejected |
| P6 UI/UX | Done | Login, dashboard, mobile header; a11y nits |
| P7 Performance | Done | Dashboard 79ms, inventory 18ms, PDF 22ms; 5 parallel reads 200 |
| P8 Regression | Done | No code fixes in this pass; security negatives rechecked |
| P9 Go-live | Done | **NO-GO** |

---

## Bug log

| ID | Sev | Pri | Status | Module | Title |
|----|-----|-----|--------|--------|-------|
| BUG-001 | S2 | P1 | Fixed | Config | JWT secrets are default `change-me` values |
| BUG-002 | S2 | P1 | Fixed | Auth | Forgot-password for a known email times out |
| BUG-003 | S2 | P1 | Fixed | Dashboard | Period KPIs contradict each other on Lifetime |
| BUG-004 | S3 | P2 | Fixed | Users UI | Forbidden deep-link shows an empty page, no denial message |
| BUG-005 | S3 | P2 | Open | Auth | No Next.js middleware; protection is client-side only |
| BUG-006 | S3 | P3 | Open | Auth | Access and refresh tokens live in `localStorage` |
| BUG-007 | S4 | P3 | Open | Dashboard | Recharts logs width/height `-1` on first paint |
| BUG-008 | S4 | P3 | Open | Dialogs | Radix dialogs missing `Description` |
| BUG-009 | S3 | P2 | Open | QA | No real automated unit/e2e suite (stale Hello World e2e only) |

### BUG-001 — JWT secrets

- **Role:** config review of `stock-api/.env` (values not copied here)
- **Expected:** Production-grade secrets, not the `.env.example` placeholders
- **Actual:** `JWT_AT_SECRET` and `JWT_RT_SECRET` are `change-me-access-secret` and `change-me-refresh-secret`
- **Note:** `DB_SYNCHRONIZE=false` is correct. CORS includes `http://localhost:3000` and the production origin.

### BUG-002 — Forgot password timeout

- **Steps:** `POST /api/auth/forgot-password` with `admin@efnanbusinessplc.com`, 8s limit
- **Expected:** 201 and the same generic message as an unknown email, within a few seconds
- **Actual:** Request aborted (`AbortError`). Unknown email `nobody-qa@example.com` returns 201 immediately: “If an account exists for that email, a password reset link has been sent.”
- **Impact:** Enumeration is still avoided (unknown is fast and generic), but a real reset cannot be completed while SMTP hangs. Invalid and empty reset tokens correctly return 400.

### BUG-003 — Dashboard figures

- **Role:** Cleaning Team Head, dashboard, Lifetime selected (brown pill)
- **Expected:** “This period” sales, revenue, and sold amount describe the same window
- **Actual:** Cards show “Coffee bought this period Br 0.00”, “This period Br 0.00”, and “Revenue Br 0.00” while the same view shows “Sold amount Br 1,156,925.75”, “Sold this period 831.5 kg”, and an AI card “Revenue 1156925.75 · cost 831276.95”

### BUG-004 — Empty forbidden page

- **Steps:** Cleaning user opens `/users`
- **Expected:** Explicit permission message; no user rows
- **Actual:** Shell and “People & HR” heading render; table is absent (API `GET /users` is 403). No user records leaked.

---

## Phase 0 — Environment

| # | Result | Evidence |
|---|--------|----------|
| 0.1 Health | Pass | `GET /api/health` 200 `{"status":"ok","service":"inventory-api"}` |
| 0.2 UI | Pass | `GET /login` 200 |
| 0.3 DB | Pass | Seeded lists return (lots 20, purchases 20, sales 11) |
| 0.4 Seed users | Pass | All 9 roles login 201 |
| 0.5 CORS | Pass | UI origin works; `Origin: https://evil.example` gets no ACAO |
| 0.6 JWT | Fail | BUG-001 |
| 0.7 Sync | Pass | `DB_SYNCHRONIZE=false` |
| 0.8 Admin login | Pass | 201, access + refresh tokens, `/auth/me` 200 |

---

## Phase 1 — Security

| # | Result | Evidence |
|---|--------|----------|
| 1.1.1 Valid login | Pass | 201 + tokens (Nest POST success is 201, not 200) |
| 1.1.2 Wrong password | Pass | 401 |
| 1.1.3 Unknown email | Pass | 401 |
| 1.1.4 Forgot known | Fail | BUG-002 |
| 1.1.5 Forgot unknown | Pass | 201 generic body |
| 1.1.6 Reset empty token | Pass | 400 |
| 1.1.7 Reset bad token | Pass | 400 |
| 1.1.8 Reset success | Blocked | Cannot finish while SMTP hangs |
| 1.1.9 Wrong current password | Pass | 400 |
| 1.1.11 Refresh | Pass | 201, new tokens |
| 1.1.12 Logout | Pass | 201 |
| 1.1.13 Refresh after logout | Pass | 401 |
| 1.2.1 Users without token | Pass | 401 |
| 1.2.2 Sales `GET /users` | Pass | 403 |
| 1.2.3 Sales `GET /expenses` | Pass | 403 |
| 1.2.4 Sales `POST /exports` | Pass | 403 |
| 1.2.4b Sales market sync | Pass | 403 |
| 1.2.5 Cleaning `POST /sales` | Pass | 403 |
| 1.2.6 Purchaser inventory delete | Pass | 403 |
| 1.2.7 Admin `GET /users` | Pass | 200 |
| 1.2.8 Cleaning reports | Pass | `GET /reports/catalog` 403 |
| 1.2.10 Nine roles | Pass | Admin, Ops, Head Storekeeper, Cleaning, Roasting, Sales Head, Sales, Purchaser, Stock Keeper |
| 1.3.1 Health public | Pass | 200 |
| 1.3.2 Inventory no auth | Pass | 401 |
| 1.3.3 Unknown JSON field | Pass | 400 |
| 1.3.4 Invalid login types | Pass | 400 |
| 1.3.5 CORS | Pass | Evil origin not reflected |
| 1.3.6 Client secrets | Pass | Tokens only via `localStorage` keys in `lib/api.ts`; no DB password in client |
| 1.3.7 localStorage | Note | BUG-006 residual XSS risk |
| 1.4.1 ECTA without file | Pass (by design) | 201 metadata-only save; existing document key kept |
| 1.4.2 ECTA text/plain | Pass | 400 “must be a PDF or image” |
| 1.4.4 ECTA PNG | Pass | 201; authenticated download 200 `image/png` |
| 1.4.5 Download no auth | Pass | 401 |
| 1.4.6 Sales upload ECTA | Pass | 403 |
| Customer doc bad MIME | Pass | 400 |
| 1.5.1 Notifications | Pass | Admin 20 and Sales Head 20, **zero shared ids** |
| 1.5.3 Error shape | Pass | `{message,error,statusCode}` — no stack traces |

**Test residue:** A 1×1 PNG was stored as the ECTA file on lot `PR-2026-0017-ROAST-1KG` (`c1daddf4-9ba6-4fc1-85a5-497f857d5fc7`). Replace it with the real certificate before go-live.

---

## Phase 2 — Auth UX and RBAC UI

| # | Result | Evidence |
|---|--------|----------|
| 2.1 Guard | Pass | Unauthenticated app routes redirect to `/login?redirect=` (seen in the dev server log) |
| 2.2 Login | Pass | Cleaning user reached `/dashboard` |
| 2.4 Sidebar | Pass | Only Dashboard, Approvals, Coffee lots, Processing, Stock |
| 2.4b Export tab | Pass | Tabs are Local and Others only (no Export) |
| 2.5 Deep link | Partial | `/users` does not list people; no denial copy (BUG-004) |
| 2.7 Middleware | Note | `AuthGuard` is client-only (BUG-005). Page HTML is still 200 before hydration |

---

## Phase 3 — Modules (Admin API)

| Module | Result | Evidence |
|--------|--------|----------|
| Dashboard | Pass | `/dashboard`, `/dashboard/local`, `/dashboard/export` 200. UI period bug BUG-003 |
| AI | Pass | `/ai/insights`, `/ai/summary` 200 |
| Market | Pass | `/current`, `/grades`, `/dashboard`, `/valuation` 200; sync 403 for Sales |
| Reports | Pass | **24/24** catalog IDs 200; `summary` CSV 200; `sales` and `purchases` PDF 200 |
| Approvals | Pass | `/pending` 200 (0 rows), `/mine` 200 |
| Lots | Pass | 20 lots; timeline 200; ECTA upload/download |
| Process | Pass | 17 runs; `/process-runs/summary` 200 |
| Exports | Pass | 2 contracts (`EXP-EXEC-TOKYO-01` DRAFT) |
| Inventory | Pass | List, low-stock, movements (20 page / 126 total), adjustments (1) |
| Transfers | Pass | 1 completed transfer |
| Purchases | Pass | 20; sample ACTIVE total 5,100,000 |
| Sales | Pass | 11; commissions summary 200; sample ACTIVE PARTIAL 910,000 |
| Credits | Pass | `/credits/customers`, `/credits/suppliers` 200 |
| Expenses | Pass | 4 rows (Admin). Sales 403 |
| Banks | Pass | `/banks/accounts` (5), `/banks/liquidity` 200 |
| Locations | Pass | Create, patch, delete of `QA-GO-LIVE-TEMP`; Sales delete 403 |
| Suppliers / Customers | Pass | List 200; customer bad MIME 400 |
| Users / Roles | Pass | Admin 200; duplicate email 409 |
| Notifications | Pass | Scoped per user |
| Orphans | Pass | `/boms` 0, `/collections` 10, `/production-orders` 0, `/roast-profiles` 3 |

UI pages respond 200 (client-rendered): login, forgot, reset, dashboard, users, expenses, lots, reports, inventory, insights, exports, process-runs, boms, collections.

---

## Phase 4 — Workflows

Checked on existing seeded data (no new commercial documents created).

| # | Result | Evidence |
|---|--------|----------|
| 4.1 Purchase | Pass | Active purchase with 1 line |
| 4.2 Process | Pass | Completed run; UI yield 83.63% (7,024 kg in → 5,874 kg out, 1,150 kg removed); reject held 1,645 kg |
| 4.3 Transfer | Pass | Transfer status COMPLETED |
| 4.4 Sale / credit | Pass | Active partial sale; customer credit outstanding shown (Br 235,797.82 on dashboard) |
| 4.5 Export | Pass | Draft contract present; stock message “excludes export-reserved” on oversell |
| 4.6 Ledger | Pass | Adjustments and movements endpoints return rows |
| 4.7 Dashboard vs reports | Partial | Report JSON loads; dashboard widgets disagree (BUG-003) |

---

## Phase 5 — Data validation

| # | Result | Evidence |
|---|--------|----------|
| 5.1 Required fields | Pass | `POST /locations` `{}` → 400 |
| 5.2 Duplicate email | Pass | 409 |
| 5.3 Negative quantity | Pass | Sale line `-5` → 400 `quantity must not be less than 0.001` |
| 5.4 Bad adjustment | Pass | Invalid ids → 400 |
| 5.6 Oversell | Pass | Sales rep CASH sale 5,400 vs available 400 → 400 “Stock unavailable… excludes export-reserved”. Credit sale of 999,999,999 also blocked by customer credit limit |
| 5.7 Location delete | Pass | QA location removed after RBAC check; not left in the list |

---

## Phase 6 — UI/UX

| # | Result | Evidence |
|---|--------|----------|
| 6.1 Mobile | Pass | 390×844: sidebar links hidden; header shows menu toggle, title, bell |
| 6.4 Brand | Pass | Login hero uses Efnan name; Lifetime pill uses logo brown |
| 6.5 Data display | Fail | BUG-003 |
| 6.7 A11y | Partial | Login fields have labels. Dialogs warn missing Description (BUG-008). Charts warn 0 size (BUG-007) |

---

## Phase 7 — Performance

| Check | Result |
|-------|--------|
| Dashboard API | 79ms |
| Inventory API | 18ms |
| Report JSON (8 sampled earlier, then all 24) | All 200, typically under 50ms |
| Purchases PDF | 200, ~2 KB, 22ms |
| 5 parallel dashboard reads | 200, 200, 200, 200, 200 |

Targets in the plan (< 3s / < 5s) are met on this dataset. This is not a multi-user load lab.

---

## Phase 8 — Regression

No product code was changed in this test run, so there were no fixes to re-verify. Security negatives (401, 403, validation 400, logout refresh 401, upload MIME) were executed in this same session and passed.

Smoke still true after the run: Admin login, module lists, one PDF, one CSV, one valid PNG upload, one rejected text upload.

---

## Phase 9 — Checklist

- [x] Phase 1: no open S2 security — BUG-001 and BUG-002 fixed
- [x] All 9 roles login and RBAC samples
- [x] Local and export data paths present
- [x] Reports catalog and CSV/PDF
- [x] Uploads accept PNG and reject text/plain
- [x] Password reset API returns — SMTP delivery still falls back to the API log when the mailbox does not accept the message
- [x] No data-integrity S2 — BUG-003 fixed
- [ ] Production env — JWT secrets rotated locally; backup process not verified here

**Final verdict: GO WITH CONDITIONS**

Fixes rechecked on 2026-11-25: forgot-password `201` in 4190ms; Cleaning dashboard sales kg `0.000`, sold kg `0.000`, insights Cleaning and Inventory only; Admin sales kg and sold kg both `831.500`. QA PNG removed from lot `PR-2026-0017-ROAST-1KG`.

**Before a GO WITH CONDITIONS review:**

1. Replace JWT secrets and redeploy so old tokens cannot be forged.
2. Make forgot-password return the generic 201 without waiting on a hung SMTP socket (or prove a real inbox receives the link in under a few seconds). Then complete one reset and confirm the old refresh token is revoked.
3. Fix Lifetime dashboard so period sales, revenue, and the AI “this period” line use one definition.
4. Remove the QA PNG from lot `PR-2026-0017-ROAST-1KG` or replace it with the real ECTA file.
