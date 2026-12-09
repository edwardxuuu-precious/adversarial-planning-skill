# Adversarial Planning Skill (`verified-planning`)

English | [简体中文](./README.zh-CN.md)

[![CI](https://github.com/edwardxuuu-precious/adversarial-planning-skill/actions/workflows/ci.yml/badge.svg)](https://github.com/edwardxuuu-precious/adversarial-planning-skill/actions/workflows/ci.yml)
![Version](https://img.shields.io/badge/version-1.7.0-blue)
![Node](https://img.shields.io/badge/node-%3E%3D18-brightgreen)
![Dependencies](https://img.shields.io/badge/dependencies-zero-success)
![License](https://img.shields.io/badge/license-MIT-lightgrey)

An independent, evidence-backed agent skill for turning project goals into **adversarially stress-tested master frameworks, SOPs, and rolling task lists** — and **surgically re-baselining** active plans when real-world facts contradict assumptions mid-execution.

Native support with automatic trigger hooks for **Google Antigravity**, **OpenAI Codex**, and **Claude Code**. Zero external dependencies.

---

## Why This Exists

Standard AI planning prompts fail in four predictable ways:

1. **Stale advice & missed red lines** — agents repeat outdated rules or platform myths without checking current primary docs or actively searching for ban/compliance pitfalls.
2. **Self-confirming plans** — the same context that wrote a draft rubber-stamps it, hiding blind spots until production breaks.
3. **Unverifiable task tables & zombie docs** — plans ship vague acceptance criteria (`Done`, `Completed`, `Optimize copy`), leave un-superseded competing plans behind, or retain banned terms in runbooks.
4. **Mid-flight chaos** — when execution hits a contradictory fact halfway through, agents either improvise silently (drifting from the plan) or rewrite the entire master doc from scratch.

`verified-planning` solves all four with **hard-gated SOPs**, **context-isolated multi-role red-teaming**, **deterministic code & workspace validation**, and **blast-radius conflict triage**.

---

## Two Operating Modes

### Mode 1 · Create or Overhaul a Plan (6-Stage Hard-Gate SOP)

```text
Stage 0: Grounding        -> Probe real repo/live state + optional .verified-planning.json, pick Tier, Gate 1 (<=5 blocking Qs)
Stage 1: Four-Track Search-> Primary dated sources + deprecation checks + mandatory negative ban/pitfall queries + real probes
Stage 2: Ledger & Draft   -> Grade claims L1–L4 (+ [CONTESTED]), draft mechanism-based modules (no granular tasks yet)
Stage 3: Isolated Red-Team-> Stripped-context 3-role critics (Fact/Policy, Reality/Feasibility, Strategy/ROI), <=3 rounds
Stage 4: Gate 2 & Expand  -> 1-page skeleton sign-off (with 1-tweak minor fast-path) -> Governance Metadata + Sections A–E
Stage 5: Land & Verify    -> Save SSOT, run validate_plan.mjs --tier <tier> --workspace . (exit 0), mark legacy plans Superseded
```

### Mode 2 · Mid-Flight Conflict Reopen (4-Step Surgical Recovery)

When execution discovers a fact, API limit (`403`/deprecation), or policy change that contradicts an active plan:

1. **Localize Stop & 3-Way Probe** — freeze *only* the affected branch (keep unrelated tracks running) and verify:
   - **Confirmed `L1`** → proceed to blast-radius triage
   - **Refuted / Transient Glitch** (`502`/`429`/timeout) → unfreeze immediately, zero plan mutation
   - **Inconclusive / Blocked** → mark `pending_verification`, keep unaffected tracks moving, issue a Waiting Brief
2. **Blast-Radius Classification (`Level 1 / 2 / 3`)**:
   - **Level 1 (Single Task)** → in-place patch, no reopen
   - **Level 2 (Module / Branch Premise)** → surgical reopen on the affected slice only (never waives negative compliance checks on risky replacements; pauses for approval before live rollbacks or material scope/cost changes)
   - **Level 3 (Core Premise Collapse)** → Two-Gate protocol (**Gate L3-A**: Pivot \| Hold as Conditional Unlock \| Retire → if Pivot, Mode 1 `Deep` preserving surviving tracks → **Gate 2**). Supports **Mode 2B** positive precondition unlocks (`direction: "precondition_unlocked"`).
3. **Conditional 4-Place Sweep & Machine-Checked Re-Validation** — log overturned tokens into `L3`, run `validate_plan.mjs <plan.md> --tier <ssot_doc_tier> --workspace . --sweep-l3` to confirm zero active residuals in the SSOT and workspace docs, update existing `GEMINI.md`/`AGENTS.md`/`CLAUDE.md`, and sync any bound tracker.
4. **4-Line Delta Brief** — report the verified fact, Level 1/2/3 rationale, exact modified/dropped/added/unaffected items, and validator/sweep/tracker status without forcing the user to re-read the whole doc. See [`examples/sample-mode2-delta.md`](./examples/sample-mode2-delta.md).

---

## Deterministic 3-Tier Matrix

| Tier | Trigger Rule | Minimum Pipeline |
| :--- | :--- | :--- |
| **`Lite`** | **ALL 4 hold**: single module or `<=1` week; 100% internal & cheaply reversible; no volatile external policy/compliance; non-SSOT. | Stage 0 probe + targeted check + 1 lightweight critic → compact Sections A/B/D + `validate_plan.mjs --tier lite`. |
| **`Standard`** | **Default** (and floor for consolidating competing legacy plans): cross-module or 2-week to 1-quarter reusable plan without `Deep` triggers. | Stages 0–5 + four-track search + 1-round isolated red-team (1–2 roles) + Gate 2 + Sections A–E + `--tier standard`. |
| **`Deep`** | **ANY 1 triggers**: project-level master framework / multi-month SSOT; restricted industry, platform ban, legal/patent/privacy/finance/prod migration, or `.verified-planning.json` `deepTriggerKeywords`; fast-moving external algorithms; user requests deep/expert review. | Multi-wave four-track search + 2–3 rounds isolated 3-role red-team + Gate 2 + post-expansion Phase 0–1 task check + `--tier deep --workspace .` (+ optional `--check-trace`). |

**Built-in Guardrails:**
- **Self-contained evidence floor (`E1–E5`)**: works standalone in any repo without requiring external skills.
- **One-way mid-flight escalation**: promotes `Lite -> Standard` on competing legacy plans, and promotes to `Deep` on deprecated core rules, ban red lines, or `fatal` Round-1 critic findings.
- **`Forced-Lite` (`DRAFT / UNVERIFIED`) Fast-Path**: if a user insists on a quick rough outline for a `Deep`-risk topic, the skill stamps a mandatory top `DRAFT / UNVERIFIED` banner, stays **chat-only**, and refuses to overwrite canonical SSOT docs or project instruction files.

---

## Code-Enforced Reliability (Not Just Prompt Text)

| Component | What It Enforces |
| :--- | :--- |
| **Three-Runtime Auto-Trigger Hook** ([`hook.mjs`](./skills/verified-planning/scripts/hook.mjs)) | Works across **Antigravity** (`PreInvocation`), **Codex** (`UserPromptSubmit`), and **Claude Code** (`UserPromptSubmit`). Reads optional repo-local `.verified-planning.json` for project-specific `deepTriggerKeywords` & SSOT path hints, ignores code fixes / one-off lookups / sibling skills, and supports `VERIFIED_PLANNING_HOOK=off`. |
| **Structural, Evidence, Workspace & Trace Validator** ([`validate_plan.mjs`](./skills/verified-planning/scripts/validate_plan.mjs)) | Enforces: (1) `L1–L4` ledger, `Deep` `L1` valid calendar `YYYY-MM-DD` date + concrete source/probe provenance, framework modules, SOP gates, numbered task tables with observable DoD & Stop rules, Section E Adopt/Iterate/Reject verdicts, `Forced-Lite` banners (and Governance Metadata warnings); (2) `--workspace <dir>` workspace-contained local link checks, un-superseded legacy plan detection (`--strict-workspace`), and deferred/mismatched tracker warnings; (3) `--sweep-l3` same-file + workspace residual scan (`--sweep-ext`) for banned `L3` tokens & `.verified-planning.json` `forbiddenTerms`; (4) `--check-trace <jsonl>` tamper-resistant Deep process audit trail verification. |
| **Unified Self-Test & Dual-Grader Eval Suites** ([`verify_all.mjs`](./skills/verified-planning/scripts/verify_all.mjs) & [`evals/`](./evals/README.md)) | **239 hook classification cases + 13 E2E concurrency/Claude/config hook suites + 44 validator regression suites + 10 bundle-compiler & contract-parity suites + 6 golden Transcript+Outcome dual-grader eval scenarios (Claude Code / Codex / Antigravity JSONL) + CI-validated sample Deep plan & trace JSONL** — all running in `<1s` with zero npm dependencies. |

---

## Quick Start

### 1. Clone & Install (Antigravity, Codex & Claude Code)

```bash
git clone https://github.com/edwardxuuu-precious/adversarial-planning-skill.git
cd adversarial-planning-skill

# Install for Antigravity (~/.gemini/config/plugins/verified-planning)
./install.sh --antigravity

# Install for OpenAI Codex (~/.codex/skills/verified-planning + ~/.codex/hooks.json)
./install.sh --codex

# Install for Claude Code (~/.claude/skills/verified-planning + ~/.claude/settings.json)
./install.sh --claude-code

# Install for all three runtimes at once (or --both for Antigravity + Codex)
./install.sh --all

# Preview changes without writing files
./install.sh --dry-run --all

# Cleanly uninstall skills & strip only verified-planning hook entries
./install.sh --uninstall --all
```

> **Tip:** Clone directly into `~/.gemini/config/plugins/verified-planning` so `git pull` updates Antigravity in place, then run `./install.sh --codex --claude-code` to symlink the other runtimes to the same single copy.

### 2. Verify Everything Locally

```bash
node skills/verified-planning/scripts/verify_all.mjs
```

### 3. Validate a Plan Document (with Workspace, L3 Sweep & Audit Trace)

```bash
# Basic structural + Deep L1 provenance check
node skills/verified-planning/scripts/validate_plan.mjs examples/sample-deep-plan.md --tier deep

# Full workspace audit + project config + L3 residual sweep + audit trace verification
node skills/verified-planning/scripts/validate_plan.mjs docs/master-plan.md \
  --tier deep \
  --workspace . \
  --strict-workspace \
  --sweep-l3 \
  --check-trace docs/planning-trace.jsonl
```

### 4. Optional Project-Level Config (`.verified-planning.json`)

Drop an optional `.verified-planning.json` in any repository root to enforce project-specific guardrails without modifying the global skill (see [`examples/sample-verified-planning.json`](./examples/sample-verified-planning.json)):

```json
{
  "defaultSsotPath": "docs/master-plan.md",
  "deepTriggerKeywords": ["billing migration", "webhook outbox", "pci cardholder"],
  "forbiddenTerms": ["SyncWebhookV1", "MemoryIdempotencyMap", "LegacyTaxCache24h"],
  "l3SweepExclude": ["docs/archive", "benchmarks"],
  "legacyPlanExclude": ["docs/infra-inventory.md"],
  "tracker": { "type": "github-issues", "boardId": "billing-migration-2026" },
  "traceLogPath": "docs/planning-trace.jsonl"
}
```

### 5. Opt-Out of Automatic Hook Triggering

```bash
export VERIFIED_PLANNING_HOOK=off
```

---

## Golden Examples & Behavioral Evals

- **Full CI-Validated `Deep` Master Plan**: [`examples/sample-deep-plan.md`](./examples/sample-deep-plan.md)
- **Mode 2 Level 2 Surgical Reopen & 4-Line Delta Brief**: [`examples/sample-mode2-delta.md`](./examples/sample-mode2-delta.md)
- **Sample Audit Trace (`JSONL`)**: [`examples/sample-planning-trace.jsonl`](./examples/sample-planning-trace.jsonl)
- **Sample Repo Config**: [`examples/sample-verified-planning.json`](./examples/sample-verified-planning.json)
- **Behavioral Evaluation Suite (6 Golden Scenarios + Transcript Scorer)**: [`evals/README.md`](./evals/README.md) · [`evals/scenarios.json`](./evals/scenarios.json)

---

## Repository Structure

```text
.
├── plugin.json                                        # Antigravity plugin manifest (v1.6.0)
├── hooks.json                                         # Antigravity PreInvocation hook registration
├── install.sh                                         # Cross-runtime installer & uninstaller (Antigravity/Codex/Claude Code)
├── LICENSE                                            # MIT License
├── README.md / README.zh-CN.md                        # Bilingual documentation
├── .github/workflows/ci.yml                           # GitHub Actions CI (Node 20 & 22: tests, examples, sandbox install/uninstall)
├── examples/
│   ├── sample-deep-plan.md                            # CI-validated complete Deep SSOT master plan
│   ├── sample-mode2-delta.md                          # Mode 2 Level 2 surgical reopen & 4-line Delta brief
│   ├── sample-planning-trace.jsonl                    # Valid Deep process audit trail JSONL
│   └── sample-verified-planning.json                  # Project-level config template
├── evals/
│   ├── README.md                                      # Behavioral evaluation guide
│   ├── scenarios.json                                 # 6 golden LLM drift scenarios
│   └── check_evals.mjs                                # Automated scenario routing + transcript rubric scorer
└── skills/verified-planning/
    ├── SKILL.md                                       # Lean core router & hard-gate SOP (<10 KB)
    ├── agents/openai.yaml                             # Codex skill metadata
    ├── references/
    │   ├── search-and-evidence.md                     # E1–E5 evidence floor, Stage 0–2, 4-track search & L1–L4 ledger
    │   ├── adversarial-panel.md                       # Stage 3: isolated 3-role red-team (Antigravity/Codex/Claude), escalation & trace
    │   ├── deliverable-contract.md                    # Stage 4–5: Forced-Lite, Gate 2 (+ minor-tweak fast-path), Sections A–E & SSOT rules
    │   ├── conflict-reopen.md                         # Mode 2: 3-way probe, Level 1/2/3 triage, --sweep-l3 & 4-line Delta brief
    │   └── examples-and-antipatterns.md               # Trigger calibration + 9 Good vs Bad step demonstrations
    └── scripts/
        ├── hook.mjs                                   # Three-runtime auto-trigger hook with .verified-planning.json support
        ├── validate_plan.mjs                          # Structural, Deep L1 provenance, --workspace, --sweep-l3 & --check-trace gate
        ├── compile_handoff.mjs                        # Plain-text 3-file handoff bundle compiler (zero SQLite)
        ├── test_hook.mjs                              # 239 classification + 13 E2E/concurrency/Claude/config suites
        ├── test_validator.mjs                         # 44 structural, workspace, L3 sweep, handoff & trace regression suites
        ├── test_compiler.mjs                          # 10 compiler, ERR_PROSE_METRIC_DRIFT & contract parity suites
        └── verify_all.mjs                             # Unified test, eval, manifest, link & portability runner
```

---

## License

[MIT](./LICENSE) © 2026 Edward (`edwardxuuu-precious`)
