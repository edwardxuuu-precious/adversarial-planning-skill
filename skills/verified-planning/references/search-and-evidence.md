# Search, Reality Grounding & Evidence Ledger Protocol

Read this file during **Stage 0, Stage 1, and Stage 2** of `verified-planning`.

## 0. Self-Contained Evidence Floor (`E1–E5`)

This protocol works standalone in any agent environment (and remains fully compatible with stricter research constitutions such as `R1–R9` when a separate research skill is installed):

- **E1 · Primary & Dated First**: anchor external rules, APIs, prices, and compliance claims on official dated primary sources (checking effective dates and deprecations) or direct local/live observation — never model memory alone.
- **E2 · Mandatory Disconfirmation**: actively query for bans, deprecations, policy violations, outages, and failure cases on every external platform or high-risk tactic before endorsing it.
- **E3 · Independence Deduplication**: count distinct underlying studies/filings/observations, not syndicated blog repeats; trace secondary summaries back to the primary source.
- **E4 · Correlation != Causation & Transfer Boundary**: label external benchmarks with sample population, date, and transfer risk; never present external correlations as guaranteed outcomes on this project.
- **E5 · Honest Unknowns & Contested Conflicts**: preserve irreconcilable primary conflicts explicitly as `[CONTESTED]` and route desk-unprovable causal claims to `L4` experiments rather than guessing.

## 1. Stage 0: Reality Probe & Assumption Quarantine

Before searching the web or sketching a single module, establish ground truth inside the project:

1. **Locate existing truth, optional repo config & overlapping docs**:
   - Check the workspace root (walking up to `.git`) for an optional `.verified-planning.json` (fields: `defaultSsotPath`, `deepTriggerKeywords`, `forbiddenTerms`, `l3SweepExclude`, `legacyPlanExclude`, `tracker`, `traceLogPath`). Apply any project-specific `deepTriggerKeywords` and `forbiddenTerms` from Stage 0 onward.
   - Read existing workspace `AGENTS.md` / `GEMINI.md` / `CLAUDE.md` and scan `docs/` (or any bound external tracker/board) for existing roadmaps, frameworks, or sprint plans.
   - Flag any conflicting or duplicated plan files immediately (multiple competing plans auto-promote `Lite -> Standard`, and promote to `Deep` whenever ANY `Deep` trigger holds — e.g., project-level master framework/multi-month SSOT, high-risk compliance/ban domain, repo `deepTriggerKeywords`, or explicit `Deep` request).
2. **Probe real artifacts (read-only)**:
   - Run cheap, non-destructive checks against actual reality: repo structure, config files, scripts, live HTTP/robots/sitemap/HTML status, or real historical metrics when available.
   - Never rely on stale summaries when the real artifact is readable.
3. **Quarantine unverified assumptions**:
   - Place user-stated preferences, legacy plan defaults, and AI guesses into an explicit **Assumptions List**. An assumption cannot be used as an `L1` fact until verified.
4. **Human Gate 1 (Pre-Work Alignment)**:
   - Skip if constraints are already clear from project truth + prompt.
   - Trigger **only** when unknown facts could invalidate the entire downstream plan (e.g., asset/warehouse ownership, legal/compliance status, hard budget/time/team limits, primary priority trade-off).
   - Ask once in **<= 5 concrete questions** (`ask_question` in Antigravity; numbered choices + end-of-turn wait in Codex/Claude Code). Do not pad with trivia.

## 2. Stage 1: Four-Track Search & Verification

Never rely on model training memory for external platform rules, APIs, compliance policies, pricing, or algorithm mechanics. Run four complementary tracks:

| Track | What to Search / Check | Failure Mode It Prevents |
| :--- | :--- | :--- |
| **1. Primary Official Source** | Official docs, specs, policy pages, filings, changelogs, release notes, or source code. **Always check effective date + deprecation / superseding / errata chain.** | Building a framework on retired features or outdated rules (e.g., retired search rich-result types or sunset API endpoints). |
| **2. Mandatory Disconfirmation & Red-Line Search** | For every external platform, channel, migration, or tactical pillar in the draft, run explicit negative queries: `"<platform/tactic>" ban OR suspended OR "policy violation" OR deprecated OR pitfall OR failed OR limitations 2025 2026`. | Positive-query bias ("how to do X") hiding fatal account bans, restricted-category policies, or structural traps. |
| **3. Real-Artifact / Live Probe** | Direct inspection of the user's live site, codebase, data exports, API responses, or reproducible local commands. | Generic textbook plans that miss urgent live leaks, broken configs, or already-built components. |
| **4. Independence Deduplication** | Assign a mental/explicit `independence_key` per underlying study, dataset, filing, or event. Trace secondary blog posts back to the original study; record sample population, date, and limits. | Treating 10 syndicated blog posts of one study as "10 sources", or blindly transferring unrelated population statistics onto B2B/engineering domains. |

### Stopping & Desk-Ceiling Rules

- **Two-round zero-gain cap**: if two consecutive targeted search waves in the same topic class produce **zero** new independent facts or counter-evidence, stop searching that class and record remaining uncertainty as `unknown` or `L4`.
- **Desk ceiling**: web research cannot prove real customer conversion, production latency under live load, or causal lift on the user's specific project. Route unprovable causal claims directly to `L4` with a real-world verification experiment.
- **Offline / Air-Gapped Degraded Mode**: if live web search is disabled or unavailable in the runtime sandbox, log `search_mode: offline_degraded` in Gate 2 and Governance Metadata, execute all local repo/config/code probes (`Track 3`), quarantine unverified external policy/algorithm claims as `unknown` or `L4` (never fabricate `L1` web citations), and flag external policy checks as pending online verification before live execution.
- **Mid-flight escalation check**: if Stage 1 uncovers deprecated core assumptions, major source conflicts, or unexpected platform/compliance red lines while running `Lite` or `Standard`, escalate immediately to **`Deep`** (the highest triggered tier per `SKILL.md` Section 2) and notify the user.

## 3. Stage 2: Mandatory L1–L4 Evidence Ledger

Every `Standard` and `Deep` deliverable (and any non-trivial `Lite` plan) separates claims into four explicit tiers **before** presenting framework modules:

| Level | Definition | Allowed Use in the Plan |
| :--- | :--- | :--- |
| **`L1` · Verified Truth** | Current official documentation/policy (checked for deprecations), primary filings, direct code inspection, or live-site/runtime observation with **`YYYY-MM-DD` date and explicit source/probe pointer** (enforced by `validate_plan.mjs --tier deep`). | Hard technical gates, compliance red lines, architecture constraints, immediate Phase 0 fixes. |
| **`L2` · Empirical / Correlational** | External benchmarks, large-sample studies, credible case studies. Must note **sample population, date, and correlation != causation** (plus transfer risk to this project). | Directional prioritization, anti-pattern avoidance, hypothesis ranking. Never promised as guaranteed outcomes. |
| **`L3` · Falsified Myths & Cleared Traps** | Popular practices, prior-plan assumptions, or red-team discoveries proven outdated, inapplicable, or dangerous (wrap banned/overturned terms in backticks such as `` `LegacyTerm` `` with `breaks_when` + `reopen_if` so `--sweep-l3` audits workspace residuals automatically while skipping `unlocked_by_evidence`). | Boundary-scoped anti-regression memory blocking blind repetition inside losing regimes without permanently burying unlockable concepts. |
| **`L4` · Unverified Project Causality** | High-conviction hypotheses about what will actually move metrics on *this* project, not yet empirically proven here. | Must bind to a concrete verification window, metric, noise-control/control method, and `adopt / iterate / reject` gate in Stage 4. |

## 4. Framework Construction Rules

When drafting the framework modules from `L1`/`L2`:
- Derive modules from underlying mechanisms and hard bottlenecks, not generic textbook checklists.
- Every module must specify:
  1. **Core mechanism / bottleneck solved**;
  2. **Applicability & hard boundary** (when it does *not* apply);
  3. **Consequence of omission** (why it earns its place — drop modules that cannot answer this).
