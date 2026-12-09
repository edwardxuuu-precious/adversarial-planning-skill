# Deliverable Contract, Human Gates & SSOT Landing

Read this file during **Stage 4 and Stage 5** of `verified-planning`.

## 1. Forced-Lite (`DRAFT / UNVERIFIED`) Fast-Path Contract

When the user explicitly forces `Lite` on a `Deep`-risk topic for rapid brainstorming (SKILL.md Guardrail 4):
- **Placement**: start the response/file with the banner (within the first 6 lines, right after any YAML frontmatter, before any H2 heading or table):
  `> **DRAFT / UNVERIFIED**: skipped policy disconfirmation & adversarial red-team; brainstorming only, do not execute live.`
- **Compact Schema**: (1) Top Banner; (2) Unverified Assumptions & Known Risk Flags (replaces L1–L4 when Stage 1 search is skipped); (3) Rough Modules; (4) Brainstorming Actions; (5) Explicit warning: `"Upgrade to Deep verification before executing live."`
- **Persistence & Boundary Rule**: default to **chat-only**. **Strictly FORBIDDEN**: overwriting a canonical SSOT document, marking verified legacy plans `Superseded`, editing `GEMINI.md`/`AGENTS.md`/`CLAUDE.md`, or syncing any external tracker/board. If the user explicitly insists on saving a file, write an unindexed draft (e.g., `docs/draft-<slug>.md`) and run `node <skill>/scripts/validate_plan.mjs <draft.md> --tier lite`.

## 2. Human Gate 2: One-Page Skeleton Sign-Off

For `Standard` and `Deep` runs (and any normal `Lite` run where Stage 3 surfaced a `block_for_human` item or hidden irreversible risk), **do not** expand detailed task tables or overwrite project boards before confirming direction. Pause after Stage 3 with a **1-page skeleton brief** (~300–700 words) containing exactly 5 parts:

1. **Goal, Tier & Isolation Summary**: objective, tier executed (`Lite`/`Standard`/`Deep`, noting any mid-flight escalation), adversarial rounds completed, and `isolation_mode` (`subagent`, `partial_fallback (<role>)`, or `sequential_fallback`).
2. **Core Framework Modules**: 1-line summary per module (mechanism + bottleneck solved).
3. **Top Red-Team Catches (`L3` Cleared Traps & `contested` Source Conflicts)**: mistakes caught/removed (`L3`) and irreconcilable authoritative conflicts (`contested`) with safe operating guardrails.
4. **Explicit Non-Goals (What We Will NOT Do)**: items intentionally cut, deferred, or banned by red lines.
5. **Phase Cadence, SSOT Plan & Open Decisions**: high-level phase sequence, **exact Target SSOT Path & Legacy Files to Supersede**, and every `block_for_human` fork (each numbered with recommended choice + consequence vs viable alternative + consequence).

Collect sign-off via `ask_question` (Antigravity) or numbered choices + end-of-turn wait (Codex/Claude Code), prompting explicit fork selections whenever `block_for_human` items exist:
- `(a) Approve skeleton & chosen fork(s) -> expand full SOP, rolling task list, run post-expansion check & validator, land SSOT`
- `(a+) [Hybrid requests only] Same as (a), then execute low-risk internal/reversible Phase 0 Agent tasks (pause for 1-line Phase 0 table sign-off before any prod/live/irreversible write)`
- `(b) Adjust specific module / choose alternative fork`:
  - **Minor non-risk tweak fast-path (hard cap: 1 tweak per Gate 2)**: if the adjustment edits **at most 1 internal/reversible module or phase boundary** without adding a new external platform, compliance surface, or `block_for_human` fork, apply the delta inline and confirm in a **3-line delta check** (`1. Changed module/boundary`, `2. Confirmed zero new external/compliance risk`, `3. Proceed to Stage 4 expansion?`) rather than re-printing the entire 1-page Gate 2 brief. Any second revision or material scope change returns to full Gate 2 re-confirmation.
  - **Material / unverified / high-risk swap**: rerun targeted Stage 1 negative check + Stage 3 slice verification before locking direction.
- `(c) Hold as Conditional Unlock (record Boundary / Precondition / Necessary envelope + P1/P2/P3 unlock paths) / Narrow scope / Retire`

*(Skip Gate 2 on clean normal `Lite` runs with zero `block_for_human` items and zero hidden risks, and on Forced-Lite Fast-Path.)*

## 3. Canonical Master Document Schema

The final SSOT Markdown document (`Standard` and `Deep`) must include the **Governance Metadata Header** followed by **Sections A through E** in order. For normal `Lite`, compact **Sections A, B, and D** (Section D may use a compact bullet list or minimal task table).

### Governance Metadata Header (`Standard` & `Deep`, 4 compact lines above Section A)
```markdown
> **Tier & Escalation**: Deep (escalated from Standard at Stage 3 Round 1 due to <reason>) | **Isolation**: subagent (or partial_fallback / sequential_fallback)
> **Observation Date**: YYYY-MM-DD | **valid_until**: YYYY-MM-DD *(default +30d for volatile external plans; +90d internal)* | **Canonical SSOT**: `<relative-path>` (supersedes: `<legacy-files-or-none>`)
> **Resolved Gate 2 Decisions**: <1-line summary of approved forks / non-goals>
> **Tracker Sync**: synced (YYYY-MM-DD, board: `<boardId>`) | not_bound | deferred (YYYY-MM-DD, board: `<boardId>` — pending: `<task IDs/keywords & ops>`)
```
*(Backward-compatible alias: `Canvas Sync` is accepted identically alongside `Tracker Sync`.)*

### Section A · Evidence Ledger (`L1`–`L4` + `[CONTESTED]`)
Structured table (Level/Tier column detected dynamically; fallback col 0), H3–H4 tier subheadings (`### L1 ...`), or distinct labeled bullets (`- **L1**（YYYY-MM-DD）：...`) with non-stub substantive content (`>= 6` chars):
- **`L1`** Verified official/code/live facts — on **`Deep`** tier, **MUST include a `YYYY-MM-DD` observation/effective date AND an explicit source or probe pointer** (URL, official doc/policy name, repo path, or live command/log probe; hard-checked by `validate_plan.mjs --tier deep`).
- **`L2`** External empirical evidence (sample population, date, and correlation != causation caveat). *Pure internal refactors with no external benchmarks*: write a grounded empty-tier note such as `L2: N/A — pure internal codebase refactor with no external benchmark dependency`.
- **`L3`** Regime-falsified myths, cleared traps, and **boundary-scoped** anti-regression rules (wrap active banned/overturned tokens in backticks like `` `DeprecatedAPI` `` and append `breaks_when` + `reopen_if` so `--sweep-l3` blocks blind repetition without permanently burying unlockable concepts; tokens inside `reopen_if` tails are excluded, and `unlocked_by_evidence` marks verified Mode 2B unlocks; if none surfaced, state `L3: Verified clean — no prior-plan assumptions overturned in Stage 1–3`).
- **`L4`** Unverified project causal hypotheses (pending real-world measurement).
- **`[CONTESTED]`** *(whenever irreconcilable authoritative conflicts exist)*: dedicated row/subsection citing both conflicting primary sources, dates, and the safe operating guardrail.

### Section B · Modular Framework
- Dedicated **H2–H4** Markdown heading (never H1 title alone) containing a design/framework keyword (`Framework / Architecture / Module / System Design / Operating Model / Blueprint / Pillar / 框架 / 模块 / 体系 / 支柱 / 架构 / 方案设计`).
- Each module states: mechanism/bottleneck solved, boundary/red lines, and cost of omission.

### Section C · End-to-End SOP Pipeline
One structured Markdown table with **distinct Stage/阶段 and Gate/门禁 columns** and `>= 2` non-empty, substantive Gate rows:
`| Stage | Objective | Standard Inputs | Key Actions | Hard Quality Gate | Owner / Agent Split & Cadence |`

### Section D · Rolling Phased Task List
- **Rolling horizon rule**: detail **Phase 0 and Phase 1** to executable granularity; keep distant phases as coarse milestones tied to upstream evidence gates.
- **Lead-time predecessors & calendar blackouts**: every irreversible Phase 1 commitment must name its blocking long-lead predecessor(s) (e.g., legal/IP clearance, account warm-up, supplier qualification) and check next-90-day calendar blackouts (holiday shutdowns, release freezes, seasonal limits, statutory filing deadlines; note `N/A — internal` if none).
- **Generic External Go-Live Readiness Gate** *(conditional on `Deep` external/commercial/production launches — domain adapters populate concrete items via `kit_sections.ops_readiness`)*: confirm status before Phase 1 activation across 6 slots: **(1) Identity / Trust proof** (new-entity credibility), **(2) Billing / Payment underwriting & fallback**, **(3) Dispute / Refund / Incident recovery SOP**, **(4) Liability insurance & IP clearance**, **(5) Regulatory / Privacy / Tax / Standard IDs**, **(6) Supply / Fulfillment / Infra continuity**.
- **Gated Resource-Tranche Release Ladder (`T0→T3`) & Sunk-Cost Exit Switch**: stage capital/effort across `T0 Probe` (cheap reversible) → `T1 Bounded Pilot` (capped live cohort) → `T2 Expand / Replenish` (requires prior `validated_outcome` receipt) → `T3 Scale`, recording per-tranche max exposure and cumulative loss cap. Before advancing `T1→T2` or `T2→T3`, apply the **sunk-cost reset question**: *"Ignoring capital already spent, does marginal next-tranche EV clear target?"* — if no, hold/pivot rather than doubling down.
- **Task table structure (`Standard` & `Deep`)**: every task table is validated individually by `validate_plan.mjs` and requires `>= 4` distinct columns covering **ID** (`P0-1`, `#1`, `T1`, `A1`, `S1-1`, `1.1`), **Action/Deliverable**, **Ownership** (`Owner`/`Agent`/`分工`), and **Observable Acceptance Criteria (DoD)** (`验收/核验/DoD/Acceptance/Verification`), plus **Value/Risk & Dependencies** (as a 5th column or merged with Action) and **Stop / Pivot / Unlock / Rollback Rules** (either as a dedicated `Stop/Pivot/Unlock/止损/转向/回滚` column or explicit inline markers inside task rows — never hollow acceptance cells like `已完成`, `确保正常上线`, `done.`). When tracking execution or Mode 2 changes in-table, add a `Status` (or `Task Status` / `状态`) column and preserve original Owner & observable/closure DoD.

### Section E · L4 Causal Verification & Decision Table (`Standard` & `Deep`)
Dedicated table (`>= 1` non-stub data row) or H2–H4 verification section containing explicit **Adopt / Unlock** (`采纳/保留/放量/解锁`), **Iterate** (`迭代/调整/调优`), and **Pause / Pivot / Unlock Trigger (or Reject / Kill)** (`暂停/暂存/转向/条件解锁/淘汰/止损`) numeric thresholds. **Statistical-power floor**: treat `n < 20` or `< 3` positive events as `directional_smoke_only` (justifies a follow-up probe, **not** irreversible pilot/scale tranche release; `validate_plan.mjs --tier deep` emits `LOW_SAMPLE_SIZE_DIRECTIONAL` when `n < 20` unless tagged `qualitative_gate`, `signed_contract`, or `deterministic_check`).
`| Hypothesis / Unlock Gate | Observation Window | Primary Metric + Baseline/Control Method | Adopt / Unlock Threshold | Iterate Condition | Pause / Pivot / Unlock Trigger |`

## 4. Optional Process Audit Trail (`planning-trace.jsonl`)

Optional by default; enable when `traceLogPath` is configured in `.verified-planning.json` or explicitly requested on a `Deep` run. Record a compact append-only JSONL audit trail (1 JSON object per line) alongside the plan:
```json
{"ts":"2026-11-30T10:03:00Z","stage":"stage1","actor":"coordinator","action":"negative_disconfirmation_search","target":"payment_webhook","verdict":"confirmed_l1","evidence":"https://docs.example.com/webhooks#v2026"}
{"ts":"2026-11-30T10:06:00Z","stage":"stage3","actor":"fact_policy_hunter","action":"challenge_F1","target":"claim_2","verdict":"flagged_fatal","evidence":"https://docs.example.com/deprecations"}
{"ts":"2026-11-30T10:06:30Z","stage":"stage3","actor":"reality_feasibility_breaker","action":"challenge_R1","target":"module_2","verdict":"flagged_fatal","evidence":"src/handler.ts:42 in-memory state"}
{"ts":"2026-11-30T10:09:00Z","stage":"gate2","actor":"human","action":"approve_skeleton","target":"all_modules","verdict":"approved","evidence":"Gate 2 option (a)"}
```
Validate with `node <skill>/scripts/validate_plan.mjs <plan.md> --tier deep --check-trace <planning-trace.jsonl>`.

## 5. SSOT Governance, Validator & Execution Handoff (Stage 5)

1. **Canonical Path & Legacy Supersede Rules**:
   - If an existing file already owns the active index slot in `GEMINI.md`/`AGENTS.md`/`CLAUDE.md` (or `.verified-planning.json` `defaultSsotPath`), upgrade it in place *(exception: Level 3 Foundation Collapse in [conflict-reopen.md](conflict-reopen.md) publishes a new versioned SSOT and supersedes the collapsed doc)*; otherwise create `docs/<scope>-master-plan-YYYY.md` (or project-preferred path confirmed at Gate 2).
   - Never silently delete competing legacy plans, **never mutate files outside the active workspace**, and **never slap `Status: Superseded` onto orthogonal active companion docs** (e.g., an infra inventory or unrelated incident SOP — list non-competing companion docs under `legacyPlanExclude` in `.verified-planning.json` or link them from the SSOT).
   - On genuinely competing workspace plans, insert the `Superseded` notice **AFTER any closing YAML frontmatter `---`** (or on line 1 if no frontmatter exists):
     `> **Status: Superseded** by [<canonical-file>](<relative-path>) on YYYY-MM-DD. Kept for historical reference only.`
   - If moving legacy files into `docs/archive/`, grep and fix any broken relative Markdown links.
   - Update `GEMINI.md` / `AGENTS.md` / `CLAUDE.md` index pointers **only when those files already exist** in the repo (do not fabricate new instruction files unasked).
2. **Run Structural & Workspace Validator (Hard Gate)**:
   - Execute `node <skill>/scripts/validate_plan.mjs <plan.md> --tier <lite|standard|deep> [--workspace <repo>] [--strict-workspace] [--sweep-l3] [--sweep-ext .md,.txt,.json] [--config <path>] [--check-trace <jsonl>]` whenever saving a Markdown plan file. Fix every reported error until exit code is `0`.
   - `--workspace <repo>` verifies local relative links inside the plan (rejecting workspace-escaping traversals while ignoring site-root web routes `/...`), loads repo `.verified-planning.json` (if present), flags competing un-superseded plan files under `docs/` (warning by default; error with `--strict-workspace`), checks deferred/mismatched tracker syncs, and auto-validates `config.traceLogPath` if present.
   - `--sweep-l3` (with `--workspace`) scans BOTH the validated SSOT itself (outside `L3`/Non-Goals) AND active workspace files (`.md`/`.txt` by default; extendable via `--sweep-ext`) for leftover occurrences of backticked `L3` banned terms or `forbiddenTerms`. For code/template/config files outside `--sweep-ext`, also run `rg`/`grep`.
   - *Validator length floors (non-code chars)*: `220` (`lite`), `900` (`standard`), `2500` (`deep`).
3. **External Board / Tracker Sync (Graceful Degraded Mode)**:
   - Sync automatically if the project has a bound board/tracker (e.g., `idea-canvas`, GitHub Issues, Linear) AND its MCP/CLI tools are available in the active runtime, keeping card faces concise (2–4 lines), sources cited, and statuses accurate; update the `Tracker Sync` (or `Canvas Sync`) line in the Governance Metadata header.
   - **If the bound tracker tool/MCP is unavailable in the active runtime**: do **not** block Stage 5 closure and do **not** claim synced; persist `Tracker Sync: deferred (YYYY-MM-DD, board: <boardId> — pending: <task IDs/keywords & ops>)` in the **SSOT Governance Metadata header** AND report it in closeout so the next capable session picks it up.
4. **Hard Stop & Hybrid Execution Handoff Protocol**:
   - **Plan-only requests (Default Hard Stop)**: stop immediately after Stage 5 and report: (1) SSOT path + `validate_plan.mjs` exit `0`; (2) tier/escalation & `isolation_mode` + top red-team catches; (3) Phase 0 next actions; (4) open human/L4 items + tracker sync status (`synced | deferred | not_bound`).
   - **Hybrid requests ("Plan AND execute Phase 0 now")**:
     1. Complete **ALL Stage 5 steps first** (validator exit `0`, `Superseded` banners, existing `GEMINI.md`/`AGENTS.md`/`CLAUDE.md` index, tracker sync) BEFORE invoking any executor.
     2. Under Gate 2 option `(a+)`, proceed immediately ONLY on **low-risk, reversible, internal Phase 0 Agent tasks**; **ALWAYS pause with the expanded Phase 0 table for a 1-line go-ahead before any production, live API, external platform, or irreversible write**.
     3. Execute only unblocked Agent tasks via the user's chosen execution workflow (e.g., `poteto-mode`, `project-iteration-loop`, `orchestrate-projects`, or direct execution), pause cleanly at Owner dependencies, and sync completed Phase 0 task statuses back into the SSOT doc and bound tracker.
