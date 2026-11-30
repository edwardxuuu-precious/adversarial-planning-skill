# Mid-Flight Execution Conflict & Surgical Reopen Protocol

Read this file in full whenever **Mode 2 (Update / Conflict Reopen)** is triggered — i.e., during execution, a newly observed fact, owner clarification, policy change, live probe, or milestone metric contradicts one or more items in the active plan.

Cross-references: [adversarial-panel.md](adversarial-panel.md) (isolated critic & `sequential_fallback` rules) · [deliverable-contract.md](deliverable-contract.md) (Governance Metadata, YAML-safe `Superseded` banners, Forced-Lite non-mutation boundaries, `Tracker Sync: deferred`).

**Twin failure modes prevented**: (a) silent local skipping that leaves stale SSOT/packs/tracker items behind; (b) panic full-rebuilds that throw away verified work.

---

## Step 1: Localize Stop, Verify New Fact & 3-Way Branch

1. **Freeze only the impacted branch**: immediately pause tasks directly dependent on the conflicting assumption; **keep unrelated parallel tracks unblocked** unless the conflict threatens the core project goal or a fatal compliance/financial red line.
2. **Distinguish deterministic facts from transient errors**:
   - **Confirmed Hard Fact (`L1`)**: owner-confirmed business/asset reality, current official policy clause, completed milestone measurement, or **deterministic** code/live failure (e.g., `403`/`404`/schema error/reproducible test failure — **explicitly excluding transient availability errors** such as `429`, `502`, `503`, or network timeouts).
   - **Unverified Signal / Transient Noise**: flaky `429`/`502`/`503`/timeout, secondhand claim, or unconfirmed guess -> run one minimal verification probe first. **Unverified signals can never mutate the SSOT.**
3. **Post-Probe 3-Way Branch (Exit Early Unless Confirmed)**:
   - **(a) Confirmed `L1`** -> proceed to **Step 2**.
   - **(b) Refuted / Transient Glitch** -> unfreeze the branch immediately, make **zero** SSOT edits, and exit Mode 2 with a 2-line probe-cleared note.
   - **(c) Inconclusive / Blocked** (rate-limited, unreachable, or awaiting Owner confirmation) -> keep **ONLY** the impacted branch frozen (`pending_verification`), keep unrelated tracks unblocked, make **zero** SSOT edits, and stop with a compact **Waiting Brief** (stating blocked branch, probe output, unaffected tracks, and exact resume condition; if Owner input is required, use `ask_question` in Antigravity or numbered choices + end-of-turn wait in Codex/Claude Code).

---

## Step 2: Classify Blast Radius (3 Levels)

| Level | Scope of Impact | Required Adjustment Path | Human Approval Rule |
| :--- | :--- | :--- | :--- |
| **Level 1 · Task Detail** | Goal, modules, and red lines stay intact; only one task's tactic, tool, or order failed (e.g., an old URL turns out to have real backlinks). | **In-place task tweak**: update the affected task row (`Status` column or inline prefix `adjusted`/`skipped`, preserving original Owner and observable/closure DoD). If a saved SSOT file exists, run `validate_plan.mjs <plan.md> --tier <ssot_doc_tier> --workspace .`. Update bound tracker item if available. No red-team rerun. | **No blocking gate** unless the replacement requires a live/irreversible write or rollback; report in Step 4 Delta. |
| **Level 2 · Module / Branch Premise** | Overturns a module assumption or triggers a red line affecting multiple tasks/assets, while the project goal and other tracks remain valid (e.g., 3PL warehouse voids GBP). | **Surgical Reopen (narrowed scope — affected slice ONLY)**:<br>1. Identify impacted modules, tasks, action packs, and keywords.<br>2. Run targeted search + critic checks per [adversarial-panel.md](adversarial-panel.md) **only on the replacement slice** (never rewrite untouched sections). **Policy floor**: narrowing scope NEVER waives mandatory negative policy/ban disconfirmation if the replacement branch touches a `Deep` compliance/platform red line — dispatch `fact_policy_hunter` + `reality_feasibility_breaker` (up to 2 rounds until 0 fatal/major; follow Antigravity `invoke_subagent`, Codex `spawn_agent`/`close_agent`, Claude Code read-only `Agent`/`Task`, or `sequential_fallback`).<br>3. If a `Lite`/`Standard` SSOT **adopts** (rather than skips) a replacement introducing a `Deep` trigger, promote SSOT Governance Metadata to `Deep` and validate with `--tier deep` (if simply skipping the risky item and logging it in `L3`, the SSOT stays at its original doc tier).<br>4. Execute **Step 3**. | **Pre-Approval Decision Brief required BEFORE rewriting downstream assets or running live rollbacks** whenever: (a) replacement drops material value, adds cost, or switches a core channel; OR (b) any prior live/prod output requires rollback. Present conflict evidence, lost value/cost delta, affected live outputs + rollback blast radius, and recommended choice vs viable alternative (`ask_question` in Antigravity; numbered choices + end-of-turn wait in Codex/Claude Code). |
| **Level 3 · Foundation Collapse** | Invalidates core positioning, commercial viability, essential compliance eligibility, or primary technical base (>= ~30% broken, or milestone experiment disproves core thesis). | **Two-Gate Collapse Protocol**:<br>1. **Gate L3-A (Immediate Stop BEFORE Mode 1 Deep research)**: halt all unstarted tasks on the collapsed backbone; explicitly tag independent orthogonal tracks as `surviving_track` (kept unblocked if confirmed independent); preserve all collected `L1`/`L2`/`L3` evidence. Present disproving `L1` evidence, sunk-cost boundary, and surviving tracks; ask **Pivot vs Stop/Kill** (`ask_question` / Codex & Claude Code numbered choices + wait).<br>2. **If Pivot approved**: re-enter Mode 1 (`Deep`) on the replaced backbone, carrying forward `surviving_track` modules and verified `L1`/`L2`/`L3` intact -> hit **Human Gate 2** (old vs new skeleton comparison). **Explicit exception to in-place upgrade** ([deliverable-contract.md](deliverable-contract.md) §5): publish a **new versioned SSOT** (`<scope>-master-plan-v2-YYYY-MM.md`) and insert the `Superseded` banner **after any closing YAML frontmatter `---`** on the collapsed SSOT. Mode 1 Stage 5 validates the new SSOT (`--tier deep --workspace .`), updates existing `GEMINI.md`/`AGENTS.md`/`CLAUDE.md`, and syncs bound tracker; Mode 2 Step 3 adds the workspace keyword sweep on legacy packs/scripts/code and dual-doc prior-work accounting.<br>3. **If Stop/Kill chosen**: insert `> **Status: Terminated / Archived** on YYYY-MM-DD (reason: <L1 evidence>)` after any YAML frontmatter on the old SSOT, log the kill reason in its `L3`, skip new-SSOT `--tier deep` validation, sweep packs/existing `GEMINI.md`/`AGENTS.md`/`CLAUDE.md`/bound tracker items to archived/cancelled, and emit Step 4 Delta. | **Mandatory two-gate human control**: immediate stop at **Gate L3-A** (Pivot vs Stop/Kill) + **Human Gate 2** (if Pivot approved). |

---

## Step 3: Conditional Four-Place Sweep, Validation & Anti-Regression Closure (Level 2 & 3)

Reconcile **every applicable surface that exists** (never fabricate missing files, and **never break Forced-Lite Guardrail 4** — if the active plan is a chat-only `Forced-Lite DRAFT / UNVERIFIED` draft, keep all updates in chat and do NOT touch canonical SSOT, `GEMINI.md`/`AGENTS.md`/`CLAUDE.md`, or any external tracker):

1. **Log in `L3` (Anti-Regression Memory)**: record `Originally planned <old-backticked-term> -> Confirmed fact Y on YYYY-MM-DD -> Changed to <new-term> / Permanently skipped` (on Level 3 Pivot, migrate this into the **new** SSOT's `L3`).
2. **Global Keyword Blast-Radius Sweep across existing surfaces**:
   - **(a) Plan file + Validator + L3 Sweep**: if a saved plan file exists, update it and run `node <skill>/scripts/validate_plan.mjs <plan.md> --tier <ssot_doc_tier> --workspace . --sweep-l3` (always passing the SSOT's own document tier `lite|standard|deep`, never omitting `--tier`) and confirm exit `0`. Note that `--sweep-l3` audits the SSOT itself plus active `.md`/`.txt` workspace docs by default (pass `--sweep-ext .md,.txt,.json,.yml` for additional text extensions). If the plan is **chat-only**, deliver the revised delta + `L3` inline and report `validator: N/A (chat-only plan)`.
   - **(b) Supporting workspace artifacts**: run `rg`/`grep` across workspace scripts, templates, configs, and code references for overturned terms (e.g., `` `GBP` ``, `` `LocalBusiness` ``) and update matching hits (or report `0 hits`). Never touch files outside the active workspace.
   - **(c) Existing `GEMINI.md` / `AGENTS.md` / `CLAUDE.md`**: update durable business/compliance red lines **only if those instruction files already exist** in the repo (never fabricate one unasked).
   - **(d) Bound External Board / Tracker (e.g., `idea-canvas`, GitHub Issues, Linear)**: update/deprecate cards or issues in place (zero zombie items). If the bound tracker MCP/CLI is unavailable in the active runtime, do **not** block closure — persist `Tracker Sync: deferred (YYYY-MM-DD, board: <boardId> — pending: <affected task IDs/keywords & ops>)` (or `Canvas Sync: deferred (...)`) in the **SSOT Governance Metadata header** (per [deliverable-contract.md](deliverable-contract.md) §3). If no tracker is bound, report `not_bound (N/A)`.
3. **Honest Accounting of Prior-Completed Work & Live-Rollback Hard Stop**:
   - Never silently erase completed tasks. Record them in a `Status` (or `Task Status` / `状态`) column, an inline Action prefix, or a dedicated `Prior Completed Tasks` / `Change Log` table/bullet block (preserving original Owner & observable DoD, or using explicit closure DoD such as `Skipped per L3 (YYYY-MM-DD): verified removed from scope` so `validate_plan.mjs` stays green).
   - Assign one of four explicit dispositions to every completed item under the old premise: `kept as-is` | `adjusted` | `rollback pending approval (scheduled as <Task ID>)` | `rolled back` *(used ONLY after verified execution)*.
   - **Live-Rollback Approval Gate (Hard Stop)**: Mode 2 updates plan/SSOT/workspace docs and schedules rollback tasks in Section D, but **MUST pause for explicit human approval** (`ask_question` / Codex & Claude Code numbered choices + wait) before executing ANY live, production, external-platform, or irreversible rollback/write.

---

## Step 4: Deliver a 4-Line Delta Change Brief (All Levels 1–3)

Never force the user to re-read the full master document. Close every Level 1, 2, or 3 update with exactly 4 compact bullets:

1. **Conflicting fact & evidence**: what changed and how it was verified (`L1` source/observation).
2. **Blast-radius level**: Level 1 / Level 2 / Level 3 (or Stop/Kill) and why.
3. **Exact Delta**: modified / dropped / added items + unaffected (`surviving_track`) tracks continuing normally.
4. **Synced surfaces & next gates**: files updated, `validate_plan.mjs --tier <tier>` + `--sweep-l3` status (or `N/A (chat-only)`), `tracker_sync` status (`synced | deferred | not_bound`), and any `rollback pending approval` or open decision.
