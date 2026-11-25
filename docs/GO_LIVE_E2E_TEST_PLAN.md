# Go-Live End-to-End Testing Plan

**Product:** Efnan Business — AI-powered stock / coffee trading management  
**Systems:** `stock-api` (NestJS, `/api`) + `stock-frontend` (Next.js)  
**Environment:** Local — UI `http://localhost:3000`, API `http://localhost:3001/api`  
**Seeded testers:** see Phase 0 credentials  
**Start date:** 2026-03-25  
**Bug log / results:** [GO_LIVE_TEST_RESULTS.md](./GO_LIVE_TEST_RESULTS.md)

---

## 1. Objectives

1. Prove the system is **secure** (authn, authz, uploads, sessions, API hardening) before go-live.
2. Verify **every module**, form, workflow, calculation, report, and integration.
3. Confirm **data integrity**, cross-module consistency, and UI usability across devices.
4. Produce a documented **GO / GO WITH CONDITIONS / NO-GO** verdict.

---

## 2. Bug tracking

| Field | Values |
|-------|--------|
| ID | `BUG-XXX` sequential |
| Severity | S1 Blocker / S2 Major / S3 Minor / S4 Cosmetic |
| Priority | P1 before go-live / P2 ASAP post / P3 backlog |
| Status | Open / Fixed / Verified / Deferred |

**Record each bug with:** title, module, role used, steps, expected vs actual, evidence.

**Go-live rule:** Zero open S1; zero open S2 on security or data integrity; deferred S3/S4 listed with owners.

---

## 3. Test accounts (seed)

| Email | Role | Default password |
|-------|------|------------------|
| `admin@efnanbusinessplc.com` | Admin | `Admin@123` (or `SEED_ADMIN_PASSWORD`) |
| `ahmad.jemal@efnanbusinessplc.com` | Admin | `Demo@123` |
| `yadeta@efnanbusinessplc.com` | Operations Manager | `Demo@123` |
| `storekeeper@efnanbusinessplc.com` | Head Storekeeper | `Demo@123` |
| `cleaning@efnanbusinessplc.com` | Cleaning Team Head | `Demo@123` |
| `roasting@efnanbusinessplc.com` | Roasting and Grinding Team Head | `Demo@123` |
| `sales.head@efnanbusinessplc.com` | Sales Team Head | `Demo@123` |
| `sales@efnanbusinessplc.com` | Sales Representative | `Demo@123` |
| `purchase@efnanbusinessplc.com` | Purchaser | `Demo@123` |
| `stock@efnanbusinessplc.com` | Stock Keeper | `Demo@123` |

---

## 4. Phase overview

```
P0 Environment → P1 Security → P2 Auth/RBAC UI → P3 Modules → P4 Workflows
→ P5 Data validation → P6 UI/UX → P7 Performance → P8 Regression → P9 Go-live
```

---

## Phase 0 — Environment readiness

**Objective:** Confirm the stack is testable.

| # | Check | Expected |
|---|-------|----------|
| 0.1 | `GET /api/health` | 200 OK |
| 0.2 | UI `http://localhost:3000` loads | Login or redirect |
| 0.3 | DB reachable; migrations applied | No connection errors |
| 0.4 | `npm run seed:users` available | Users can authenticate |
| 0.5 | CORS allows `http://localhost:3000` | Login from UI works |
| 0.6 | JWT secrets set (not `change-me` for prod-like) | Document finding |
| 0.7 | `DB_SYNCHRONIZE=false` for prod-like | Document finding |
| 0.8 | Admin login succeeds | Tokens + `/auth/me` |

---

## Phase 1 — Security testing (highest priority)

**Objective:** Fail closed on unauthenticated / unauthorized access; harden sessions and uploads.

### 1.1 Authentication

| # | Scenario | Expected |
|---|----------|----------|
| 1.1.1 | Login valid Admin | 200 + access + refresh |
| 1.1.2 | Login wrong password | 401; no token |
| 1.1.3 | Login unknown email | 401; same shape as 1.1.2 |
| 1.1.4 | Forgot-password known email | Generic success message |
| 1.1.5 | Forgot-password unknown email | Same generic message (no enumeration) |
| 1.1.6 | Reset with missing token | 400/401 |
| 1.1.7 | Reset with invalid token | 400/401 |
| 1.1.8 | Reset success | Password works; old refresh revoked |
| 1.1.9 | Change password wrong current | 400/401 |
| 1.1.10 | Change password success | Refresh revoked; re-login required |
| 1.1.11 | Refresh with valid RT | New AT (+ rotated RT) |
| 1.1.12 | Logout | Subsequent refresh fails |
| 1.1.13 | Call protected route after logout | 401 |

### 1.2 Authorization / RBAC

| # | Scenario | Expected |
|---|----------|----------|
| 1.2.1 | No Bearer on `/users` | 401 |
| 1.2.2 | Sales Rep `GET /users` | 403 |
| 1.2.3 | Sales Rep `GET /expenses` | 403 |
| 1.2.4 | Sales Rep `POST` export write | 403 |
| 1.2.5 | Cleaning Head `GET /sales` write attempt | 403 on write |
| 1.2.6 | Purchaser `DELETE` inventory | 403 |
| 1.2.7 | Admin all sample admin routes | 200 |
| 1.2.8 | Role without `reports.read` → reports | 403 |
| 1.2.9 | Ops Manager location scope (if enforced) | Out-of-scope denied or filtered |
| 1.2.10 | Login all 9 roles | Each gets correct permissions in `/auth/me` |

### 1.3 API / session hardening

| # | Scenario | Expected |
|---|----------|----------|
| 1.3.1 | `/api/health` without auth | 200 |
| 1.3.2 | Business routes without auth | 401 |
| 1.3.3 | Body with unknown fields | 400 (forbidNonWhitelisted) |
| 1.3.4 | Invalid types (string as number) | 400 |
| 1.3.5 | CORS unexpected Origin | Rejected or no ACAO |
| 1.3.6 | Client bundle has no JWT secrets / DB passwords | Pass |
| 1.3.7 | Tokens stored in localStorage | Document XSS residual risk |

### 1.4 File uploads

For each: inventory import, lot ECTA, purchase quality, expense receipt, customer/supplier docs, export docs.

| # | Scenario | Expected |
|---|----------|----------|
| 1.4.1 | Missing file | 400 |
| 1.4.2 | Wrong MIME (e.g. `.exe` / `text/plain` where PDF/image required) | 400 |
| 1.4.3 | Oversize (> limit) | 400/413 |
| 1.4.4 | Valid file + permission | 201/200 |
| 1.4.5 | Download without auth | 401 |
| 1.4.6 | Download without permission | 403 |

### 1.5 Data privacy

| # | Scenario | Expected |
|---|----------|----------|
| 1.5.1 | Notifications scoped to current user | Only own rows |
| 1.5.2 | Document download requires auth + perm | 401/403 otherwise |
| 1.5.3 | Error bodies do not leak stack/secrets | Generic messages |

---

## Phase 2 — Auth UX and permission gates (UI)

| # | Scenario | Expected |
|---|----------|----------|
| 2.1 | Unauthenticated `/dashboard` | Redirect `/login?redirect=...` |
| 2.2 | Login with `?redirect=/lots` | Lands on `/lots` |
| 2.3 | Forgot + reset UI validation | ≥8 chars, match |
| 2.4 | Sidebar per role (sample 4 roles) | Items match `lib/navigation.ts` |
| 2.5 | Deep-link forbidden page | Permission gate, no data leak |
| 2.6 | Logout | Tokens cleared; login page |
| 2.7 | No Next middleware | Document brief flash risk |

---

## Phase 3 — Module-by-module functional testing

For each module: list, create, edit, view, delete/void, filters, empty/error, permission-gated actions.

### 3.1 Overview

| Module | Route | Must-pass |
|--------|-------|-----------|
| Dashboard | `/dashboard` | Local/Export/Others by perm; period filter; KPIs |
| AI Insights | `/insights` | Pack, ask, feedback; refresh if allowed |
| Market prices | `/market-prices` | Read; sync only with write |
| Reports hub | `/reports` | Catalog loads |
| Reports detail | `/reports/[id]` | JSON + CSV + PDF for each catalog ID |

**Report IDs:** `summary`, `profit-loss`, `cash-flow`, `expenses`, `sales`, `sales-by-item`, `commissions`, `purchases`, `purchases-by-item`, `inventory-aging`, `inventory-on-hand`, `inventory-adjustments`, `transfers`, `lots`, `collections`, `process-yield`, `exports-pipeline`, `customer-activity`, `supplier-activity`, `credits`, `banks`, `approvals`, `hr-headcount`, `market-snapshot`

### 3.2 Coffee & stock

| Module | Route | Must-pass |
|--------|-------|-----------|
| Approvals | `/approvals` | Pending/history; decide; entity link |
| Lots | `/lots`, `/lots/[id]` | Create, QC, ECTA, timeline, split |
| Process runs | `/process-runs` | Local + Export create; stages; QC; cancel; Doniya |
| Exports | `/exports` | Contract; allocate; docs; stage/ship/deliver |
| Inventory | `/inventory` | CRUD; adjust; movements; import; analysis |
| Transfers | `/stock-transfers` | Multi-line; detail |
| Purchases | `/purchases` | Create/edit/void; quality; approval |
| Sales | `/sales` | Create/edit/void; returns; commissions |

### 3.3 Finance & partners & admin

| Module | Route | Must-pass |
|--------|-------|-----------|
| Credits | `/credits` | AR/AP payment; aging |
| Expenses | `/expenses` | CRUD + receipt (Admin) |
| Banks | `/banks` | Accounts; transactions |
| Locations | `/locations` | CRUD |
| Suppliers | `/suppliers` | CRUD + docs |
| Customers | `/customers` | CRUD + docs |
| Users | `/users` | CRUD; roles; warehouses |
| Roles | `/roles` | Permission matrix |
| Account | `/account` | Profile; password |
| Notifications | `/notifications` | List; mark read |

### 3.4 Orphan deep-links

| Module | Route |
|--------|-------|
| BOMs | `/boms` |
| Collections | `/collections` |
| Production orders | `/production-orders` |
| Roast profiles | `/roast-profiles` |

---

## Phase 4 — Workflow and integration

| # | Workflow | Pass criteria |
|---|----------|---------------|
| 4.1 | Purchase → approval → lot → stock IN | Stock & lot timeline updated |
| 4.2 | Process cherry→green + QC/reject | Yield; REJECT inventory |
| 4.3 | Lot-linked transfer | Both locations consistent |
| 4.4 | Local sale → bank/credit → report | Balances & report move |
| 4.5 | Export allocate → reserve → ship | Available vs reserved; timeline |
| 4.6 | Adjustment → movements ledger | Ledger matches on-hand |
| 4.7 | Dashboard vs same-period report | Directional alignment |

---

## Phase 5 — Data validation

| # | Scenario | Expected |
|---|----------|----------|
| 5.1 | Required fields empty | Client + API 400 |
| 5.2 | Duplicate user email | Rejected |
| 5.3 | Negative qty/price where invalid | Rejected |
| 5.4 | Lot code uniqueness | Rejected duplicate |
| 5.5 | Split/merge qty conservation | Sum conserved |
| 5.6 | Oversell without `sales.negative_stock` | Rejected |
| 5.7 | Void/soft-delete preserves audit | No silent hard wipe |

---

## Phase 6 — UI/UX and responsive

| # | Check | Viewports |
|---|-------|-----------|
| 6.1 | Sidebar Sheet &lt;768 | Mobile |
| 6.2 | Tables horizontal scroll | Mobile/tablet |
| 6.3 | Dialogs usable | Mobile |
| 6.4 | Light/dark theme | All |
| 6.5 | Loading / empty / error states | Desktop |
| 6.6 | Brand tokens (brown/green) | Desktop |
| 6.7 | A11y: labels, focus | Spot-check forms |
| 6.8 | Doniya label print layout | Desktop |

---

## Phase 7 — Performance and reliability

| # | Check | Target |
|---|-------|--------|
| 7.1 | Dashboard load | &lt; 3s typical |
| 7.2 | Inventory list | &lt; 3s |
| 7.3 | Report JSON (small range) | &lt; 5s |
| 7.4 | CSV/PDF export | Completes; no crash |
| 7.5 | 3–5 parallel role reads | All succeed |
| 7.6 | Parallel 401 refresh | Single-flight; recover |
| 7.7 | Large date-range report | Completes or clear error |

---

## Phase 8 — Regression

- Re-test every Fixed bug.
- Smoke: login, purchase, process, sale, export ship, one report CSV/PDF, one upload.
- Re-run failed security cases.

---

## Phase 9 — Go-live assessment

**Must all be true for GO:**

- [ ] Phase 1: no open S1/S2 security
- [ ] All 9 roles login + RBAC sample pass
- [ ] Local + Export happy paths pass
- [ ] Reports catalog + ≥8 IDs incl. CSV/PDF
- [ ] Uploads accept valid / reject invalid
- [ ] Password reset works
- [ ] Zero data-integrity S2 open
- [ ] Env: strong JWT, sync off, CORS/`FRONTEND_URL` correct, backup plan known

**Verdict:** GO | GO WITH CONDITIONS | NO-GO — recorded in results doc.

---

## 5. Execution methods

| Layer | Method |
|-------|--------|
| API security / RBAC | HTTP scripts (PowerShell/`curl`) with Bearer tokens |
| UI / workflows | Browser against local UI |
| Config review | `.env` keys only (no secret values in results) |
| Performance | Wall-clock timings on key endpoints/pages |

Security testing is **defensive** (authz, validation, config) — no exploit development.
