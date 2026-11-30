# Example: Mode 2 Level 2 Surgical Reopen & 4-Line Delta Brief

> Demonstrates how `verified-planning` handles a mid-flight factual contradiction **without** throwing away untouched work or executing unapproved live rollbacks.

## Trigger Event (During Phase 1 Execution)
While running `P1-1`, the agent probed the legacy tax provider endpoint and received a deterministic `HTTP 403` (`endpoint_retired: v1_cached_quote`).

## Mode 2 Execution Summary
1. **Step 1 · Localize Stop & 3-Way Probe**:
   - Froze only the tax-caching branch (`P1-2`); kept unrelated webhook outbox & replay tracks (`P1-1`, `P1-3`) running.
   - Re-ran deterministic read-only probe against official provider changelog (`2026-11-30`) + staging curl (`HTTP 403` reproduced 3/3 times) -> **Confirmed `L1`** (not a transient `502`/`429`).
2. **Step 2 · Blast-Radius Classification**:
   - Classified as **Level 2 · Module / Branch Premise** (invalidates the tax-cache module, while core outbox migration goal & 3 other modules remain valid).
   - Ran targeted negative compliance check + isolated critic pass on the replacement slice only (real-time tax lookup with circuit breaker).
   - Issued Pre-Approval Decision Brief because dropping 24h caching changes API call cost (+$180/month) and requires reverting a staging cache config.
3. **Step 3 · Conditional 4-Place Sweep & Re-Validation**:
   - Logged overturned assumption in SSOT `L3`: `` Originally planned `LegacyTaxCache24h` -> Confirmed HTTP 403 retirement & nexus violation on 2026-11-30 -> Permanently skipped; replaced with live lookup + 5-minute circuit breaker. ``
   - Ran `node skills/verified-planning/scripts/validate_plan.mjs docs/billing-master-plan.md --tier deep --workspace . --sweep-l3` -> exit `0` (`0` residual hits across workspace docs).
   - Recorded prior completed staging cache script as `rollback pending approval (scheduled as P1-2R)` and **paused** before touching staging/prod.

---

## Final 4-Line Delta Brief Delivered to User

- **Conflicting fact & evidence (`L1`)**: Official provider changelog (2026-11-30) and 3/3 reproducible staging probes (`HTTP 403 endpoint_retired`) confirmed `LegacyTaxCache24h` is retired and non-compliant across multi-state nexus rules.
- **Blast-radius level**: **Level 2 (Module / Branch Premise)** — invalidates only the tax-caching branch; core webhook outbox architecture and 3 other modules remain unaffected.
- **Exact Delta**: **Dropped** `LegacyTaxCache24h` (logged to `L3`); **Modified** `P1-2` to live tax API with 5-minute failure circuit breaker; **Added** `P1-2R` (staging cache config removal, `rollback pending approval`); **Unaffected** `P0-1..P0-3`, `P1-1`, `P1-3` continue normally.
- **Synced surfaces & next gates**: Updated `docs/billing-master-plan.md` (`validate_plan.mjs --tier deep --workspace . --sweep-l3` exited `0`, 0 residuals), updated `docs/runbooks/tax-worker.md`, existing `AGENTS.md` updated, `tracker_sync: not_bound`. **Awaiting approval** to execute `P1-2R` live staging rollback.
