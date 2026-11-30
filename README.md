# Adversarial Planning Skill (`verified-planning`)

English | [简体中文](./README.zh-CN.md)

[![CI](https://github.com/edwardxuuu-precious/adversarial-planning-skill/actions/workflows/ci.yml/badge.svg)](https://github.com/edwardxuuu-precious/adversarial-planning-skill/actions/workflows/ci.yml)
![Version](https://img.shields.io/badge/version-1.3.0-blue)
![Node](https://img.shields.io/badge/node-%3E%3D18-brightgreen)
![Dependencies](https://img.shields.io/badge/dependencies-zero-success)
![License](https://img.shields.io/badge/license-MIT-lightgrey)

An independent, evidence-backed agent skill for turning project goals into **adversarially stress-tested master frameworks, SOPs, and rolling task lists** — and **surgically re-baselining** active plans when real-world facts contradict assumptions mid-execution.

Built for **Google Antigravity** and **OpenAI Codex** (also usable in **Claude Code** and any Agent Skills-compatible runtime). Zero external dependencies.

---

## Why This Exists

Standard AI planning prompts fail in four predictable ways:

1. **Stale advice & missed red lines** — agents repeat outdated rules or SEO/platform myths without checking current primary docs or actively searching for ban/compliance pitfalls.
2. **Self-confirming plans** — the same context that wrote a draft rubber-stamps it, hiding blind spots until production breaks.
3. **Unverifiable task tables** — plans ship vague acceptance criteria (`Done`, `Completed`, `Optimize copy`) and forget to mark competing legacy plans as `Superseded`.
4. **Mid-flight chaos** — when execution hits a contradictory fact halfway through, agents either improvise silently (drifting from the plan) or rewrite the entire master doc from scratch.

`verified-planning` solves all four with **hard-gated SOPs**, **context-isolated multi-role red-teaming**, **deterministic code validation**, and **blast-radius conflict triage**.

---

## Two Operating Modes

### Mode 1 · Create or Overhaul a Plan (6-Stage Hard-Gate SOP)

```text
Stage 0: Grounding        -> Probe real repo/live state, quarantine assumptions, pick Tier, Gate 1 (<=5 blocking Qs)
Stage 1: Four-Track Search-> Primary dated sources + deprecation checks + mandatory negative ban/pitfall queries + real probes
Stage 2: Ledger & Draft   -> Grade claims L1–L4 (+ [CONTESTED]), draft mechanism-based modules (no granular tasks yet)
Stage 3: Isolated Red-Team-> Stripped-context 3-role critics (Fact/Policy, Logic/Order, Reality/Feasibility), <=3 rounds
Stage 4: Gate 2 & Expand  -> 1-page skeleton sign-off -> Governance Metadata + Sections A–E + observable DoD & Stop rules
Stage 5: Land & Verify    -> Save SSOT, run validate_plan.mjs (must exit 0), mark legacy plans Superseded, sync docs/canvas
```

### Mode 2 · Mid-Flight Conflict Reopen (4-Step Surgical Recovery)

When execution discovers a fact, API limit, or policy change that contradicts an active plan:

1. **Localize Stop & 3-Way Probe** — freeze *only* the affected branch (keep unrelated tracks running) and verify the conflict:
   - **Confirmed `L1`** → proceed to blast-radius triage
   - **Refuted / Transient Glitch** → unfreeze immediately, zero plan mutation
   - **Inconclusive / Blocked** → mark `pending_verification`, keep unaffected tracks moving, issue a Waiting Brief
2. **Blast-Radius Classification (`Level 1 / 2 / 3`)**:
   - **Level 1 (Single Task)** → in-place patch, no reopen
   - **Level 2 (Module / Branch Premise)** → surgical reopen on the affected slice only (never waives negative compliance checks on risky replacements; pauses for approval before live rollbacks or material scope/cost changes)
   - **Level 3 (Core Premise Collapse)** → Two-Gate protocol (**Gate L3-A**: Pivot vs Stop/Kill → if Pivot, Mode 1 `Deep` preserving surviving tracks → **Gate 2**)
3. **Conditional 4-Place Sweep & Re-Validation** — log overturned rule into `L3`, reconcile only surfaces that exist (SSOT + `validate_plan.mjs`, workspace references, existing `GEMINI.md`/`AGENTS.md`, optional canvas sync).
4. **4-Line Delta Brief** — report the verified fact, Level 1/2/3 rationale, exact modified/dropped/added/unaffected items, and sync/validator status without forcing the user to re-read the whole doc.

---

## Deterministic 3-Tier Matrix

| Tier | Trigger Rule | Minimum Pipeline |
| :--- | :--- | :--- |
| **`Lite`** | **ALL 4 hold**: single module or `<=1` week; 100% internal & cheaply reversible; no volatile external policy/compliance; non-SSOT. | Stage 0 probe + targeted check + 1 lightweight critic → compact Sections A/B/D + `validate_plan.mjs --tier lite`. |
| **`Standard`** | **Default** (and floor for consolidating competing legacy plans): cross-module or 2-week to 1-quarter reusable plan without `Deep` triggers. | Stages 0–5 + four-track search + 1-round isolated red-team (1–2 roles) + Gate 2 + Sections A–E + `--tier standard`. |
| **`Deep`** | **ANY 1 triggers**: project-level master framework / multi-month SSOT; restricted industry, platform ban, legal/patent/privacy/finance/prod migration; fast-moving external algorithms; user requests deep/expert review. | Multi-wave four-track search + 2–3 rounds isolated 3-role red-team + Gate 2 + post-expansion Phase 0–1 task check + `--tier deep`. |

**Built-in Guardrails:**
- **One-way mid-flight escalation**: promotes `Lite -> Standard` on competing legacy plans, and promotes to `Deep` if a deprecated core rule, ban red line, or `fatal` Round-1 critic finding surfaces.
- **`Forced-Lite` (`DRAFT / UNVERIFIED`) Fast-Path**: if a user insists on a quick rough outline for a `Deep`-risk topic, the skill stamps a mandatory top `DRAFT / UNVERIFIED` banner, stays **chat-only**, and refuses to overwrite canonical SSOT docs or project instruction files.

---

## Code-Enforced Reliability (Not Just Prompt Text)

| Component | What It Enforces |
| :--- | :--- |
| **Auto-Trigger Hook** ([`hook.mjs`](./skills/verified-planning/scripts/hook.mjs)) | Dual-runtime (`PreInvocation` on Antigravity, `UserPromptSubmit` on Codex). Detects Mode 1 & Mode 2 prompts, ignores code fixes / one-off research / sibling skills / execution commands, debounces per conversation, and supports opt-out via `VERIFIED_PLANNING_HOOK=off`. |
| **Structural Plan Validator** ([`validate_plan.mjs`](./skills/verified-planning/scripts/validate_plan.mjs)) | CommonMark fence-aware, pipe-aware GFM Markdown parser enforcing Governance Metadata, `L1–L4` evidence tiers, framework modules, SOP Entry/Exit/Rollback gates, numbered task columns, observable DoD checks (rejects tautologies like `"Done"` / `"Completed"`), Stop/Kill criteria, L4 adopt/iterate/reject verdicts, and Forced-Lite top banners. |
| **Unified Self-Test Suite** ([`verify_all.mjs`](./skills/verified-planning/scripts/verify_all.mjs)) | Hardened across 7 independent adversarial red-team rounds: **173 hook classification cases + 8 E2E concurrency/large-payload hook suites + 25 validator regression suites + manifest/link/portability checks** running in `<1s` with zero npm dependencies. |

---

## Quick Start

### 1. Clone & Install

```bash
git clone https://github.com/edwardxuuu-precious/adversarial-planning-skill.git
cd adversarial-planning-skill

# Install for Antigravity (~/.gemini/config/plugins/verified-planning)
./install.sh --antigravity

# Install for OpenAI Codex (~/.codex/skills/verified-planning + ~/.codex/hooks.json)
./install.sh --codex

# Install for both Antigravity and Codex
./install.sh --both

# Or install the skill folder for Claude Code (~/.claude/skills/verified-planning)
./install.sh --claude-code

# Preview actions without touching any files
./install.sh --dry-run --both
```

> **Tip:** You can also clone directly into `~/.gemini/config/plugins/verified-planning` so `git pull` updates your Antigravity plugin in place, then run `./install.sh --codex` to link Codex to the same single copy.

### 2. Verify Installation Locally

```bash
node skills/verified-planning/scripts/verify_all.mjs
```

Expected output:

```text
PASS: test_hook.mjs -> ALL 173 classification cases + 8 E2E/concurrency/large-payload hook suites PASSED.
PASS: test_validator.mjs -> ALL 25 validate_plan.mjs regression suites (100% self-contained & CI-portable, covering R2..R7) PASSED.
PASS: static integrity (v1.3.0, SKILL.md=8877B, short_description=55c, 6 md files, 0 broken links, 0 hardcoded /Users/ paths, hooks.json smoke OK).
```

### 3. Validate Any Plan Document via CLI

```bash
node skills/verified-planning/scripts/validate_plan.mjs path/to/your-master-plan.md --tier deep
# Supported tiers: lite | standard | deep | forced-lite
```

### 4. Opt-Out of Automatic Hook Triggering

```bash
export VERIFIED_PLANNING_HOOK=off
```

When disabled, you can still invoke the skill explicitly at any time via `$verified-planning` or `/verified-planning`.

---

## When to Use vs. When NOT to Use

| Scenario | Use `verified-planning`? | What Handles It |
| :--- | :---: | :--- |
| Build a project master framework, phased roadmap, SOP, or rolling task list | **Yes (Mode 1)** | `verified-planning` |
| Consolidate multiple conflicting legacy plans into one SSOT | **Yes (Mode 1, >=Standard)** | `verified-planning` |
| Execution hits a new fact / API limit / policy shift contradicting the active plan | **Yes (Mode 2)** | `verified-planning` |
| 0→1 product / market / positioning discovery | No | Product discovery workflow |
| One-off fact lookup or documentation check | No | General research / search |
| Writing code, fixing bugs, architecture type sketches, running an approved plan | No | Direct coding / execution agents |

See [`references/examples-and-antipatterns.md`](./skills/verified-planning/references/examples-and-antipatterns.md) for full trigger examples and 9 concrete Good (✅) vs. Bad (❌) step pairs.

---

## Repository Structure

```text
.
├── plugin.json                                        # Antigravity plugin manifest (v1.3.0)
├── hooks.json                                         # Antigravity PreInvocation hook registration
├── install.sh                                         # Cross-runtime installer (--antigravity/--codex/--both/--claude-code/--dry-run)
├── LICENSE                                            # MIT License
├── README.md                                          # English documentation
├── README.zh-CN.md                                    # Chinese documentation
├── .github/workflows/ci.yml                           # GitHub Actions CI (Node 20 & 22)
└── skills/verified-planning/
    ├── SKILL.md                                       # Lean core router & hard-gate SOP (8.8 KB)
    ├── agents/openai.yaml                             # Codex skill metadata
    ├── references/
    │   ├── search-and-evidence.md                     # Stage 0–2: probe, quarantine, 4-track search, L1–L4 ledger
    │   ├── adversarial-panel.md                       # Stage 3: isolated 3-role red-team, escalation & R6 matrix
    │   ├── deliverable-contract.md                    # Stage 4–5: Forced-Lite, Gate 2, Sections A–E, SSOT & Superseded rules
    │   ├── conflict-reopen.md                         # Mode 2: 3-way probe, Level 1/2/3 triage, 4-place sweep & Delta brief
    │   └── examples-and-antipatterns.md               # Trigger calibration + 9 Good vs Bad step demonstrations
    └── scripts/
        ├── hook.mjs                                   # Dual-runtime auto-trigger hook (zero deps)
        ├── validate_plan.mjs                          # Deterministic plan structure & quality validator
        ├── test_hook.mjs                              # 173 classification + 8 E2E concurrency/payload suites
        ├── test_validator.mjs                         # 25 structural & anti-gaming validator regression suites
        └── verify_all.mjs                             # Unified test, manifest, link & portability runner
```

---

## License

[MIT](./LICENSE) © 2026 Edward (`edwardxuuu-precious`)
