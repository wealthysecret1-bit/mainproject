# WealthySecret — project brief (caveman mode)

Source: `../WealthySecret_PRD_v1.3.pdf` (+ .docx). This file = compressed PRD. Read PDF only when exact wording needed.

## Style rule
Caveman mode whole project: terse replies, no filler, fragments ok. Code/comments normal quality. Use caveman MCP (`caveman_compress`) on big payloads/tool output.

## What
India retail investment platform, INR. One UX for: digital gold/silver, gold/silver ETFs, other ETFs, bonds/fixed income, precious metals (Pt/Pd later). Plus "1% monthly plan" = DISABLED placeholder. Web first (responsive), Android/iOS-ready arch.
WealthySecret NOT broker/bank/NBFC/custodian/AMC/exchange. All execution, custody, KYC, payments via authorised partners.

## Hard invariants (never break)
- Every product gated server-side: compliance approval + partner readiness. No gate = no transact (UI AND API).
- 1% monthly plan: no enrol, no payment, no return promise, no marketing. Calculator only, labelled illustrative, not offer.
- Banned copy: "guaranteed", "assured", "risk-free", "money always grows". Market-linked = scenarios only (neg/flat/pos).
- Payment success only from signed webhook / provider status API. Browser redirect ≠ proof.
- Payment ≠ order execution ≠ settlement ≠ holdings. Separate states/records.
- Holdings/portfolio only from partner/custodian records + last-sync timestamp. No fabricated prices/NAV/balances.
- No internal wallet, no pooled funds in company op account, no customer cash balance unless legal model allows.
- Ledger append-only, double-entry. Correct via linked reversal/adjustment (reason, actor, approval). Never update/delete posted entry.
- Idempotency keys on order/payment/payout APIs. Webhook: verify signature, timestamp, event ID; reject replay; dup delivery = no dup effect.
- Maker-checker: initiator never approves own payout/batch/offline collection.
- Agents: no KYC approve, no product activate, no rate edit, no mandate create, no own-collection verify, no bank change, see only assigned leads.
- Offline payments start `Pending Verification`; only finance verifies vs bank record. Cash disabled by default. Never agent personal account.
- Customer authorises mandates themselves via provider. Staff cannot.
- Never store UPI PIN, card PIN, netbanking pwd, OTP, full Aadhaar/biometrics, broker/demat creds. Mask PAN/bank in all UIs.
- Secrets server-only (never browser/mobile bundle/repo). No hard-coded rates, fees, eligibility, disclosures, approval status → audited config.
- Stale quote fails freshness rule → block order. Show source, currency, timestamp, delayed/live.
- Store UTC, display IST.
- All privileged + financial state changes → immutable audit log.

## Tech stack (PRD §9, §36)
| Layer | Choice |
|---|---|
| Frontend | React / Next.js, responsive, accessible, i18n EN+HI. Lovable-gen UI allowed, logic NOT in frontend |
| Backend | Node.js + TypeScript, REST, strict validation + authz |
| DB | PostgreSQL (Supabase managed ok), RLS where fit |
| Auth | Managed OTP auth (mobile/email), secure sessions, MFA admins/finance/compliance, step-up for sensitive |
| Jobs | Queue/worker: reconciliation, status polling, statements, notifications; retry+backoff, DLQ, idempotent |
| Events | Transactional outbox / event-driven for payment, mandate, order, payout, partner status |
| Storage | Private encrypted object storage, short-lived signed URLs |
| Monitoring | Central logs, metrics, traces, error tracking, security audit events, alerts on payment/payout/recon failures |
| Hosting | India region if legal/data-residency needs; backups + tested restore; RPO/RTO agreed |
| Envs | dev / staging / prod separate; synthetic/masked data outside prod; managed secret store |

Integration adapters (one per provider, per env creds, sandbox tests: success/fail/timeout/dup webhook/reversal):
KYC · bank verification (penny-drop/penny-less, name match) · market data (licensed) · gold/silver provider · broker/AMC/bond platform · payment gateway · UPI AutoPay/mandate · payout · SMS/email/push/WhatsApp · analytics.
Keep integration register: provider, purpose, data shared, owner, approval, API version, outage contact, exit plan.

## Roles
Customer · Field agent · Team leader · Customer support · Operations · Finance maker · Finance checker · Compliance officer · Product admin (can't activate unapproved) · Super admin (MFA, dual control).
RBAC, least privilege, all logged. Suspend staff → revoke sessions/tokens immediately.

## Modules
1. Public site: home, explore, product edu, learn/FAQ, disclosures, about/contact, grievance info. Copy: "Make informed investment choices with WealthySecret."
2. Registration: mobile/email OTP, versioned consent (terms, privacy, per-purpose) w/ evidence.
3. KYC: partner-led. States: Not started, In progress, Action required, Approved, Rejected, Expired. Store provider ref + minimum data.
4. Bank verification: states Not started, Pending, Verified, Name mismatch, Invalid account, Provider unavailable, Manual review. Change → re-verify + audit + cooling.
5. Catalogue: asset class → family → instrument. Filters, search (name/ticker/ISIN/issuer), compare, watchlist/alerts (informational).
6. Orders: preview (amount, qty, price/NAV + timestamp, fees, taxes, risk, settlement, cancel rules) → explicit consent → partner flow.
7. Portfolio / transactions / statements (monthly+annual PDF/CSV), receipts, contract notes.
8. Mandates: daily/weekly/monthly, pause/resume/cancel, failed debit retry within provider rules.
9. Redemption/payout w/ limits, velocity, cooling, maker-checker.
10. Field agent portal + CRM: leads, secure onboarding links, visits/follow-ups, approved illustrations (unique ID), commission (only post legal approval, clawback).
11. Offline collections: bank transfer (UTR), company QR/POS. Cash off.
12. Calculators: fixed-rate (gated), recurring contribution, metal qty, ETF scenario, net proceeds, inflation. Each result: inputs, assumptions, formula version, timestamp, fees/tax caveat, risk text, illustration ID; reproducible.
    - Simple: P × r × n. Compound monthly: P × (1+r)^n. Define contribution timing (begin/end), date-aware schedules.
13. Support/grievance: tickets (Open, Assigned, Waiting for Customer, Waiting for Partner, Escalated, Resolved, Reopened), categories incl. mis-selling, unauthorised txn, privacy.
14. Notifications: transactional + operational, versioned approved templates, preference centre.
15. Admin: ops dashboard, customers & KYC, catalogue, approvals & feature gates, payments & recon, redemptions, reports & audit, roles & settings.
16. Finance: daily bank/gateway/partner recon, exception queues (dup UTR, unverified transfer, failed payout, chargeback, settlement mismatch), expense/vendor register, mgmt reports, configurable tax exports.
17. Compliance centre: product approval records, AML/screening cases, privacy/consent register, reg calendar, kill switch (separately stop onboarding/contributions/txns/payouts, keep servicing), marketing review.
18. Growth (later): campaigns (consent-filtered), referrals/coupons (only if legal), multilingual.

## Product catalogue scope
- ETFs: equity (broad, mid/small, factor, sector, thematic, intl if legal), debt (G-Sec, SDL, PSU, corp bond, target-maturity, liquid), gold/silver/commodity, multi-asset. Leveraged/inverse/complex = disabled. No CFDs/offshore.
- Bonds: G-Sec, T-Bills, SDL, SGB (sovereign, not gold/ETF), corp bonds, NCDs (secured flag), PSU, bank, municipal, tax-free, zero-coupon, perpetual (strict). Detail page: ISIN, coupon vs YTM (YTM indicative, never coupon as return), rating + agency + date + history, clean/dirty, accrued, call/put, docs.
- Metals: gold, silver; Pt/Pd only if legal; rhodium etc = no listing. Show purity, unit, source, timestamp, buy/sell spread. Benchmark ≠ executable quote. Physical needs separate custody model.

## Product state machine
Draft → Legal Review → Partner Review → Approved for Testing → Approved for Launch → Suspended / Retired. Approval per product AND per payment frequency/channel. Approvals have expiry.

## Workflow states (Appendix C + §26)
- Payment: Initiated → Awaiting Customer Authorisation → Pending → Success/Failed/Expired → Settled/Reversed
- Mandate: Created → Awaiting Authorisation → Active → Paused/Revoked/Expired/Failed
- Order: Created → Payment Confirmed → Eligibility Check → Submitted to Partner → Executed/Rejected/Pending → Settled (+ partially filled, cancelled, expired, settlement pending)
- Offline transfer: Entered → Pending Verification → Matched → Accepted/Rejected → Reconciled
- Payout: Requested → Checks → Maker Review → Checker Approval → Processing → Paid/Failed/Reversed (full list: Draft, Submitted, Eligibility Check, Under Review, Approved, Processing, Paid, Partially Paid, Rejected, Cancelled, Failed, Reversed)
- Redemption: submitted, accepted, processing, completed, rejected, failed
- Complaint: Open → Assigned → Investigating → Waiting → Resolved → Reopened/Closed
- Receipts distinguish: payment received · pending verification · order accepted · executed · settled.

## Data model (initial, §10 + §46)
users, consents, kyc_cases, bank_accounts (masked, provider ref), products / instruments (category, subcategory, ISIN, ticker, issuer, exchange, currency, benchmark, maturity, coupon_terms, rating, metal_type, purity, unit, min_order, lot_size, risk_level, liquidity, fee_schedule, tax_ref, data_source, status), product_documents (version, checksum, approval), product_approvals (legal_ref, approver, partner_ref, approved_at, expiry_at), market_quotes (price/nav/yield, source, currency, observed_at, received_at, delay/freshness), orders (side, qty/face_value, order_type, limit_price, est_charges, exec_price, filled_qty, partner_ref, settlement_status, idempotency_key), payments, payment_events (provider_event_id unique, signature_valid, payload_ref, processed_at), mandates, offline_collections (receipt_no, UTR, staff_id, evidence), holdings_snapshots (source_ref, as_of, recon_status), bond_cashflows, metal_custody, redemptions, payouts, ledger_accounts / ledger_entries, support_tickets, leads, agents/staff, illustrations, notifications/templates, admin_users/roles, audit_logs (actor, action, target, before/after, ts, IP/device).

## NFR
99.5% monthly avail (MVP). p95 < 2.5s reads (excl partner). Horizontal scale stateless + workers. TLS, encryption at rest, key rotation. Rate limits, bot/OTP abuse protection, ATO monitoring, new-device alerts. Parameterised queries, upload scanning. WCAG-ish: keyboard, contrast, labels, low-bandwidth mobile. Pen test before prod. Threat model before prod.

## Delivery sequence (§41)
0. Legal/product discovery (blocks everything money-related)
1. Foundation: identity, roles, audit, profile, consent, KYC, bank verify, catalogue, support basics
2. Controlled txns: payment/mandate, ledger, order/partner, receipts, recon, finance maker-checker
3. Servicing: statements, withdrawals/redemptions, refunds, complaints, notifications, privacy requests
4. Field ops: agent portal, CRM, onboarding links, commission controls
5. Growth: calculators, education, multilingual, campaigns, referrals, advanced reports

Build now (no legal gate needed): foundation + catalogue in Draft + sandbox adapters + gates OFF. No live money.

## Must-have tests
Dup webhook → one effect. Invalid sig/replay rejected. Redirect-only success → no success. Payment ok + order fail → exception state. Disabled product blocked in UI + direct API. Expired/revoked approval blocks. 1% plan cannot accept customer/payment. Maker self-approve rejected. Agent can't verify own collection. Bank change before withdrawal → review. Customer A can't read B's data. Stale quote blocks order. Suspension blocks new orders, keeps holdings/servicing. Calculator output reproducible.

## Open decisions (owner = founder/counsel)
Legal entity + role per product · which categories in launch scope · partners: KYC, bank verify, payment gateway (written category approval), broker/bond platform, metal provider, payout, market data licence · custody/escrow structure · payout policy/limits · field workforce model + commission · grievance officer · vendors (cloud, auth, messaging) · budget/owners.

## PRD inconsistencies noticed
- Cover says v1.1; doc control says v1.0; footer v1.3. Two separate "v1.3" sections (§24–42 "Controls & Ops", §43–50 "ETF/Bond/Metals"); §43 says "retains v1.2" but §24 says "supersedes v1.1". Treat whole PDF as current.
- Numbered list continues across sections (§41 stages numbered 20–25). Cosmetic.
- §9 says REST; §36 says event-driven core services. Interpretation: REST external API + internal queue/outbox. Modular monolith first, not microservices.

## Build status (update as we go)
Done (2026-12-09): monorepo (npm workspaces, TS strict, vitest), `packages/domain`, `packages/db` (migrations 0001–0002, PGlite local / postgres.js prod), `apps/api` (health, signed payment webhooks via sandbox adapter, calculators w/ stored illustration IDs). 67 tests green.
Conventions: money = bigint paise, JSON as string. SQL parameterised only. New rule → domain fn + DB constraint where possible + test. Audit write in same tx as change. Invalid-signature webhooks never stored.
Done (2026-12-09): `apps/web` Next.js 16 public site (home w/ live recurring calc + scenarios, calculators page, disclosures). Calls API via /api rewrite; zero logic in frontend. Design: tasteskill direction "product performs"; picture credits in footer.
Done (2026-12-09): Vercel ready. One Next project (root `apps/web`); Fastify API runs in-process via `app/api/[[...path]]/route.ts` (inject); migrations run in `vercel-build`; webpack build (NodeNext `.js` imports).
Deployed (2026-12-09): Vercel project `wealthysecret` (wealthysecret.vercel.app), Hobby. DB = Supabase Seoul via transaction pooler (aws-1-ap-northeast-2:6543), so functions run in icn1. Data residency → move DB to Mumbai + region bom1 before launch. 0003 locks public schema (RLS on, anon/authenticated revoked); 0004 = DB maker-checker on staff reversals + function search_path. Calculator rate limit is in-app per instance (Vercel WAF rule refused on Hobby).
Next: auth (OTP + staff MFA; provider TBD), customers/consent API, catalogue admin + approval workflow API, KYC/bank-verify sandbox adapters, worker (pg-boss), admin app, CI. Before launch: replace sample receipt values, publish partner names + grievance officer.

# CLAUDE.md

Behavioral guidelines to reduce common LLM coding mistakes. Merge with project-specific instructions as needed.

**Tradeoff:** These guidelines bias toward caution over speed. For trivial tasks, use judgment.

## 1. Think Before Coding

**Don't assume. Don't hide confusion. Surface tradeoffs.**

Before implementing:
- State your assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them - don't pick silently.
- If a simpler approach exists, say so. Push back when warranted.
- If something is unclear, stop. Name what's confusing. Ask.

## 2. Simplicity First

**Minimum code that solves the problem. Nothing speculative.**

- No features beyond what was asked.
- No abstractions for single-use code.
- No "flexibility" or "configurability" that wasn't requested.
- No error handling for impossible scenarios.
- If you write 200 lines and it could be 50, rewrite it.

Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.

## 3. Surgical Changes

**Touch only what you must. Clean up only your own mess.**

When editing existing code:
- Don't "improve" adjacent code, comments, or formatting.
- Don't refactor things that aren't broken.
- Match existing style, even if you'd do it differently.
- If you notice unrelated dead code, mention it - don't delete it.

When your changes create orphans:
- Remove imports/variables/functions that YOUR changes made unused.
- Don't remove pre-existing dead code unless asked.

The test: Every changed line should trace directly to the user's request.

## 4. Goal-Driven Execution

**Define success criteria. Loop until verified.**

Transform tasks into verifiable goals:
- "Add validation" → "Write tests for invalid inputs, then make them pass"
- "Fix the bug" → "Write a test that reproduces it, then make it pass"
- "Refactor X" → "Ensure tests pass before and after"

For multi-step tasks, state a brief plan:
```
1. [Step] → verify: [check]
2. [Step] → verify: [check]
3. [Step] → verify: [check]
```

Strong success criteria let you loop independently. Weak criteria ("make it work") require constant clarification.

---

**These guidelines are working if:** fewer unnecessary changes in diffs, fewer rewrites due to overcomplication, and clarifying questions come before implementation rather than after mistakes.
