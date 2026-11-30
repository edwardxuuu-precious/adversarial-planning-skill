# Multi-Tenant Billing & Webhook Migration Master Plan (2026)

> **Tier & Escalation**: Deep (production payment migration + webhook idempotency red line) | **Isolation**: subagent (3 roles, converged in Round 2)
> **Observation Date**: 2026-11-30 | **Canonical SSOT**: `examples/sample-deep-plan.md` (supersedes: none)
> **Resolved Gate 2 Decisions**: Keep legacy read-only invoice endpoints during 30-day dual-run; cut custom retry broker in favor of PostgreSQL transactional outbox.
> **Tracker Sync**: synced (2026-11-30, board: `billing-migration-2026`)

---

## Section A · Evidence Ledger (L1–L4)

| Level | Findings, Observation Date & Source / Scope Boundary |
| :--- | :--- |
| **L1** | 2026-11-28 production APM logs (`billing-api` p99) confirmed synchronous webhook processing stalls checkout at `1,480ms` during invoice bursts; official Stripe API v2026-09 docs (https://docs.stripe.com/webhooks) confirm 30-second webhook timeout and out-of-order retry delivery requiring idempotency keys; repo probe (`src/webhooks/handler.ts`) confirmed `event.id` deduplication is currently in-memory only and drops across restarts. |
| **L2** | External SaaS reliability benchmarks (2025 Stripe Engineering / Baymard checkout latency studies) show checkout p99 above 1s correlates with elevated payment abandonment; sample is B2C retail (correlation != causation — transfer risk to B2B invoice billing must be tested on our own telemetry). |
| **L3** | Falsified & cleared traps: (1) Originally considered `SyncWebhookV1` inline processing with 60s timeout -> officially rejected by 30s Stripe delivery ceiling and retry storms -> permanently skipped; (2) Originally planned `MemoryIdempotencyMap` across horizontal pods -> proven non-atomic across restarts in Round 1 critic probe -> permanently banned; (3) `LegacyTaxCache24h` violates multi-state nexus tax rules -> permanently skipped. |
| **L4** | Decoupling webhook ingestion via a durable PostgreSQL transactional outbox plus async worker pool is hypothesized to reduce checkout p99 below `350ms` and eliminate duplicate invoice writes (`0` duplicates over 14 days); unverified in production until Day-14 canary vs untouched control-group tenants. |

---

## Section B · Modular Architecture Framework

### Module 1 · Fast-Ack Durable Webhook Ingestion (`Outbox Pattern`)
- **Mechanism / Bottleneck Solved**: Separates HTTP signature verification + single-row PostgreSQL insert (`ON CONFLICT (provider_event_id) DO NOTHING`) from downstream invoice/tax side effects, bounding provider response latency under `80ms`.
- **Applicability & Hard Boundary**: Applies to all asynchronous billing provider webhooks (`invoice.*`, `payment_intent.*`); excludes real-time 3DS interactive checkout confirmation flows.
- **Cost of Omission**: Provider retries collide with slow synchronous handlers, causing timeout storms and duplicate ledger writes during traffic spikes.

### Module 2 · Deterministic Idempotency Ledger & Replay Worker
- **Mechanism / Bottleneck Solved**: Guarantees at-most-once state transitions per `(tenant_id, provider_event_id)` using row-level advisory locks and bounded exponential backoff with dead-letter visibility.
- **Applicability & Hard Boundary**: Covers all billing mutations; excludes non-idempotent third-party email notifications unless wrapped with delivery tokens.
- **Cost of Omission**: Pod restarts or concurrent webhook replays double-charge tenants or leave subscription states permanently out of sync.

### Module 3 · Dual-Run Shadow Verification & Tenant Canary Router
- **Mechanism / Bottleneck Solved**: Routes 10% opted-in canary tenants through the async worker while keeping 90% control-group tenants on the frozen baseline path to measure true causal latency and error delta without confounding seasonal traffic.
- **Applicability & Hard Boundary**: Used during Phase 1–2 rollout only; removed once Day-14 Adopt criteria pass and 100% cutover completes.
- **Cost of Omission**: Big-bang cutover mixes deployment bugs with end-of-month billing spikes and leaves no clean rollback boundary.

### Module 4 · Automated Compliance & Residual Guardrails
- **Mechanism / Bottleneck Solved**: Enforces zero PCI cardholder data logging, zero leftover `SyncWebhookV1` / `MemoryIdempotencyMap` references, and automated staging replay verification before any production flag change.
- **Applicability & Hard Boundary**: Mandatory on every migration PR and rollout stage.
- **Cost of Omission**: Silent regression re-introduces legacy inline handlers or leaks sensitive payload fields into structured logs.

---

## Section C · End-to-End SOP Pipeline

| Stage | Objective | Standard Inputs | Key Actions | Hard Quality Gate | Owner / Agent Split |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Stage 0** | Freeze baseline & schema contract | 14d APM exports, webhook payload samples, `.verified-planning.json` | Lock control-group tenant list; verify PostgreSQL unique constraint migration on staging clone | Baseline JSON committed with p50/p95/p99 and 0 schema drift errors | Agent scripts + Owner review |
| **Stage 1** | Build durable ingestion & replay worker | Frozen schema contract, provider test fixtures | Implement fast-ack receiver + outbox table + replay worker + unit/concurrency tests | `npm test` passes 100% including 50-way concurrent duplicate replay test | Agent implementation |
| **Stage 2** | Staging shadow replay & load test | 24h anonymized production webhook trace | Replay 10,000 events with injected pod kills and out-of-order timestamps | `0` duplicate ledger rows, p99 ack `< 80ms`, `0` PCI fields in logs | Agent + Owner sign-off |
| **Stage 3** | 10% canary rollout & Day-14 causal readout | Canary vs untouched control-group telemetry | Enable feature flag for 10% canary cohort; evaluate Day-14 Adopt/Iterate/Reject table | Error rate delta `<= 0.05%`, zero billing discrepancies; rollback `< 60s` | Owner flag flip + Agent telemetry |

---

## Section D · Rolling Phased Task List

### Phase 0 · Baseline Lock & Staging Prerequisites (Executable Now)

| ID | Action / Deliverable | Owner / Agent | Acceptance Criteria (DoD) | Stop / Rollback Rule |
| :--- | :--- | :--- | :--- | :--- |
| **P0-1** | Export 14-day billing p50/p95/p99 latency & duplicate-event baseline JSON and freeze 90% control-group tenant IDs | Agent | `node scripts/export_billing_baseline.mjs` exits `0` and writes `benchmarks/billing-baseline.json` with `>= 50,000` events and control-group SHA | Halt if telemetry covers `< 14` days or misses end-of-month burst window |
| **P0-2** | Author and dry-run PostgreSQL `webhook_outbox` migration with `UNIQUE (provider, provider_event_id)` on staging DB | Agent | `psql` migration exits `0` on staging clone; rollback script `down.sql` restores clean state with `0` locked tables | Abort migration if table lock duration exceeds `200ms` on staging clone |
| **P0-3** | Approve canary tenant cohort (10%) and confirm incident rollback owner on call | Owner | Written sign-off recorded in Governance Metadata + on-call rotation verified in paging tool | Freeze Phase 1 rollout until canary cohort and rollback owner are confirmed |

### Phase 1 · Durable Receiver, Replay Worker & Staging Load Proof (Executable After P0)

| ID | Action / Deliverable | Owner / Agent | Acceptance Criteria (DoD) | Stop / Rollback Rule |
| :--- | :--- | :--- | :--- | :--- |
| **P1-1** | Implement fast-ack webhook receiver writing to `webhook_outbox` and remove inline side effects | Agent | Integration suite passes `50/50` concurrent duplicate deliveries with `1` ledger row created and p99 HTTP ack `< 80ms` | Fallback to feature flag `USE_OUTBOX=false` immediately if signature validation errors `> 0` |
| **P1-2** | Run 10,000-event anonymized shadow replay on staging with forced worker restarts and PCI log linter | Agent | Replay report confirms `0` lost events, `0` duplicates, `0` dead-letter spikes, and `0` PII/PCI regex hits in logs | Halt promotion to canary if any duplicate charge or unmasked token appears |
| **P1-3** | Enable `USE_OUTBOX=true` for 10% canary tenants and start 14-day DiD observation window | Owner + Agent | Live telemetry dashboard streams canary vs control p99 and 5xx rates with automated alert threshold active | Immediate rollback (`USE_OUTBOX=false`, `< 60s`) if canary 5xx `> 0.2%` or any duplicate invoice fires |

*Phase 2–3 (Coarse Milestones — expand only after Day-14 readout):* 50% -> 100% tenant ramp after Adopt gate passes; retire legacy synchronous handler after 30 clean days.

---

## Section E · L4 Causal Verification & Decision Table

| Hypothesis | Observation Window | Primary Metric + Control Method | Adopt Threshold | Iterate Condition | Reject / Kill Signal |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **L4-1**: Async outbox cuts checkout p99 without billing regressions | 14 days (including 1 monthly billing cycle) | Canary (10%) vs untouched Control Group (90%) Difference-in-Differences (DiD) on checkout p99 and duplicate-invoice count | Canary p99 `< 350ms` (`>= 60%` reduction vs control baseline) AND `0` duplicate invoices AND 5xx delta `<= 0.05%` | Canary p99 between `350ms–600ms` or retry queue depth `> 500` -> tune worker concurrency and re-measure 7 days | Canary 5xx delta `> 0.2%`, ANY duplicate invoice, or `< 20%` p99 improvement after 14 days -> rollback and kill design |
