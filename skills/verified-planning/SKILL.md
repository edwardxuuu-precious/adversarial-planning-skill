---
name: verified-planning
description: Build or surgically re-baseline adversarially verified frameworks, roadmaps, SOPs, and rolling task lists via four-track search, isolated red-teaming, and code-enforced validation. Use when creating/consolidating plans or resolving mid-flight plan conflicts. Skip for 0->1 discovery, one-off lookups, coding/bugfixes, interface sketches, or ongoing execution.
license: MIT
compatibility: Requires Node.js >=18 (zero external dependencies). Works with Antigravity, OpenAI Codex, and Claude Code.
metadata:
  author: edwardxuuu-precious
  version: "1.6.0"
---

# Verified Planning

Turn a project goal into an adversarially verified single-source-of-truth (SSOT) framework, SOP, and rolling task list — or surgically re-baseline an active plan when execution hits conflicting facts.

**Runtime anchor:** `<skill>` = the folder containing this `SKILL.md` (`~/.gemini/config/plugins/verified-planning/skills/verified-planning` on Antigravity; `$CODEX_HOME/skills/verified-planning` on Codex; `~/.claude/skills/verified-planning` on Claude Code). Self-contained evidence floor (`E1–E5` in [references/search-and-evidence.md](references/search-and-evidence.md), compatible with any installed research skill). Optional repo-level rules live in `.verified-planning.json`; optional tracker sync supports any bound tracker (e.g., `idea-canvas`, GitHub Issues, Linear).

## 1. Activation & Boundaries

- **Channels**: (1) Automatic Hook (`hooks.json` `PreInvocation` on Antigravity; `$CODEX_HOME/hooks.json` `UserPromptSubmit` on Codex; `~/.claude/settings.json` `UserPromptSubmit` on Claude Code via `scripts/hook.mjs`; disable with `VERIFIED_PLANNING_HOOK=off`); (2) explicit `$verified-planning` / `/verified-planning`; (3) implicit discovery.
- **Route IN**: creating/overhauling a framework, roadmap, SOP, or phased task list (**Mode 1**); consolidating competing plans (**Mode 1**); resolving new facts/policy changes contradicting an active plan (**Mode 2**).
- **Route OUT (never hijack)**: 0→1 product/market validation (e.g., `product-discovery-loop`); one-off fact checks (e.g., `research`); direct code/bug fixes (e.g., `poteto-mode` or direct execution); code interface/type sketches (e.g., `architect`); autonomous multi-PR engineering loops (e.g., `figure-it-out`); ongoing execution of an existing plan (e.g., `project-iteration-loop` / `orchestrate-projects` / direct execution); mechanical ticket export (`to-tickets`); trivial Q&A, translation, or git ops.
- **Handoff Compiler (`--from-bundle`)**: when compiling an upstream plain-text `execution_handoff.v1.json` + JSONL snapshot into a 3-file kit (`master-plan.md`, `execution-kit.md`, `unit-econ-receipt.json`, zero SQLite) with `ERR_PROSE_METRIC_DRIFT` & `reopen_triggers.v1` checks, read [references/bundle-compiler.md](references/bundle-compiler.md) and run `scripts/compile_handoff.mjs`.
- **Calibration**: read [references/examples-and-antipatterns.md](references/examples-and-antipatterns.md) for concrete trigger examples and 9 Good (✅) vs Bad (❌) step pairs.

## 2. Deterministic Tier Selection (`Lite` | `Standard` | `Deep`)

Assign the **highest triggered tier** after Stage 0 probe (including any repo-level `deepTriggerKeywords` in `.verified-planning.json`):

| Tier | Trigger Rule | Minimum Pipeline |
| :--- | :--- | :--- |
| **`Lite`** | **ALL 4 hold**: (1) single module or <=1 week; (2) 100% internal & cheaply reversible; (3) no volatile external policy/compliance; (4) non-SSOT. | Stage 0 probe + targeted primary check + 1 lightweight critic -> compact Sections A/B/D + `validate_plan.mjs --tier lite` (if saved). Skip Gate 2 unless `block_for_human`/hidden risk surfaces. |
| **`Standard`** | **Default** (and floor for consolidating competing legacy plans): cross-module or 2-week to 1-quarter reusable plan without `Deep` triggers. | Stages 0–5 + four-track search + 1-round isolated red-team (1–2 roles) + Gate 1 (conditional) + **Gate 2 (mandatory)** + Sections A–E + `validate_plan.mjs --tier standard --workspace .` + optional tracker sync. |
| **`Deep`** | **ANY 1 triggers**: (1) project-level master framework / end-to-end SOP / multi-month SSOT; (2) restricted industry, platform ban, health/supplement claims, legal/patent/privacy/finance/prod migration, or `.verified-planning.json` `deepTriggerKeywords`; (3) fast-moving external algorithms/myths; (4) user asks for deep/expert/multi-round review. | Multi-wave four-track search + 2–3 rounds isolated 3-role red-team + Gate 1 (conditional) + **Gate 2 (mandatory)** + mandatory post-Gate-2 Phase 0–1 task check + Sections A–E + `validate_plan.mjs --tier deep --workspace .` (+ optional `--check-trace`) + optional tracker sync. |

**Four Dynamic Guardrails:**
1. **Declare upfront in 1 line**: state tier + reason after Stage 0; explicit user tier overrides immediately (forcing `Lite` on a non-Deep `Standard` topic runs normal `Lite`; forcing `Lite` on a `Deep`-risk topic invokes Guardrail 4).
2. **One-way mid-flight escalation**: promote `Lite -> Standard` on competing legacy plans, and promote to **`Deep`** on deprecated core rules, authoritative conflicts, newly surfaced ban/compliance red lines, or a `fatal` Round-1 critic finding (follow [references/adversarial-panel.md](references/adversarial-panel.md)).
3. **Mode 2 scope-downgrade**: narrows *scope* to the affected slice only without waiving negative policy disconfirmation on high-risk replacement branches.
4. **Forced-Lite (`DRAFT / UNVERIFIED`) Fast-Path**: if user forces `Lite` on a `Deep`-risk topic, follow Section 1 of [references/deliverable-contract.md](references/deliverable-contract.md) — stamp the top `DRAFT / UNVERIFIED` banner, stay **chat-only**, skip Stage 1 search / Stage 3 critic / Gate 2, and **never** overwrite canonical SSOT, supersede legacy plans, edit `GEMINI.md`/`AGENTS.md`/`CLAUDE.md`, or sync any external tracker.

## 3. Hard-Gate SOP — Mode 1 (Create / Overhaul Plan)

Load the linked reference file before entering each stage. Advance monotonically (except authorized Stage 1 backfill on `Standard -> Deep` escalation or unverified Gate-2 fork re-checks).

| Stage | Mandatory Reference | Hard Exit Gate (Must Be True Before Next Stage) |
| :--- | :--- | :--- |
| **0 · Grounding** | [references/search-and-evidence.md](references/search-and-evidence.md) | Real repo/live state & optional `.verified-planning.json` probed; competing legacy plans listed; assumptions quarantined; tier declared in 1 line; route-blocking unknowns cleared via **Gate 1** (<=5 questions) or Forced-Lite invoked. |
| **1 · Four-Track Search** | [references/search-and-evidence.md](references/search-and-evidence.md) | Primary dated sources + deprecation checks + mandatory negative ban/pitfall queries + real-artifact probes + independence dedup complete (2-round zero-gain cap; log `search_mode: offline_degraded` if air-gapped). *(Lite: targeted check; Forced-Lite: exempt.)* |
| **2 · Ledger & Draft** | [references/search-and-evidence.md](references/search-and-evidence.md) | Claims graded **L1–L4** (+ `[CONTESTED]` if needed; `Deep` `L1` carries valid `YYYY-MM-DD` date + concrete source/probe pointer); mechanism-based modules state bottleneck, boundary, and cost of omission; **no granular task tables yet** on `Standard`/`Deep`. |
| **3 · Isolated Red-Team** | [references/adversarial-panel.md](references/adversarial-panel.md) | Stripped inline critic(s) ran (`subagent` or labeled `sequential_fallback`); vague remarks dropped; every valid challenge triaged (`retain/narrow/lower_confidence/contested/overturn->L3/unknown/block_for_human`); converged (<=3 rounds). *(Forced-Lite: exempt.)* |
| **4 · Gate 2 & Expand** | [references/deliverable-contract.md](references/deliverable-contract.md) | **Gate 2** 1-page skeleton & target SSOT/supersede list signed off (skip on clean `Lite`/Forced-Lite; max 1 inline 3-line tweak allowed for single non-risk edit); Governance Metadata + Sections A–E expanded with observable DoD & Stop rules; post-expansion Phase 0–1 task check clean (`Deep` mandatory). |
| **5 · Land & Verify** | [references/deliverable-contract.md](references/deliverable-contract.md) | SSOT landed (chat-only on Forced-Lite); `node <skill>/scripts/validate_plan.mjs <plan.md> --tier <tier> [--workspace .]` exits `0` (if saved; optionally `--strict-workspace`, `--sweep-l3`, `--check-trace`); competing workspace plans marked `Superseded` after YAML frontmatter; existing `GEMINI.md`/`AGENTS.md`/`CLAUDE.md` updated; bound tracker synced or logged `deferred`; **Hard Stop** on plan-only requests (or follow Hybrid Phase 0 Handoff). |

## 4. Hard-Gate SOP — Mode 2 (Mid-Flight Conflict Reopen)

Read [references/conflict-reopen.md](references/conflict-reopen.md) **in full** before acting, then execute strictly in order:
1. **Localize Stop, Probe & 3-Way Branch**: freeze only impacted tasks; run minimal probe -> **Confirmed `L1`** (proceed to Step 2) | **Refuted/Transient Glitch** (unfreeze, zero SSOT mutation, exit with 2-line note) | **Inconclusive/Blocked** (`pending_verification`, keep unrelated tracks running, stop with Waiting Brief).
2. **Classify Blast Radius**: **Level 1** (in-place task tweak) | **Level 2** (affected-slice surgical reopen + mandatory negative policy check if high-risk + Pre-Approval Decision Brief if material value/cost/channel shift or live rollback) | **Level 3** (Two-Gate collapse protocol: **Gate L3-A** Pivot vs Stop/Kill -> if Pivot, Mode 1 `Deep` preserving surviving tracks -> **Gate 2**).
3. **Conditional 4-Place Sweep & Validation**: log overturned rule in `L3` (Level 2/3); reconcile only surfaces that exist (saved SSOT + `validate_plan.mjs --tier <ssot_doc_tier> --workspace . --sweep-l3` vs chat-only; workspace grep/code hits; **existing** `GEMINI.md`/`AGENTS.md`/`CLAUDE.md` only; bound tracker `synced | deferred | not_bound`); separate plan updates from live/irreversible rollback execution (pause for approval before live rollbacks).
4. **Deliver 4-Line Delta Brief**: (1) verified new fact, (2) Level 1/2/3 rationale, (3) exact modified/dropped/added/unaffected items, (4) synced surfaces, validator/sweep status, tracker status (`synced | deferred | not_bound`), and any pending rollback/decision.
