---
name: verified-planning
description: Build/re-baseline verified frameworks, roadmaps, SOPs, rolling task lists (执行方案/行动计划/重开). Excludes: discovery, coding.
license: MIT
compatibility: Node.js >=18, zero deps.
metadata:
  author: edwardxuuu-precious
  version: "1.7.0"
---

# Verified Planning

Turn goals into verified SSOT frameworks, SOPs & rolling task lists, or surgically re-baseline on conflicts/unlocks. `<skill>` = this folder. Floor `E1–E5`: [search-and-evidence.md](references/search-and-evidence.md). Optional `.verified-planning.json` & tracker sync.

## 1. Boundaries

- **Trigger**: `scripts/hook.mjs` (`VERIFIED_PLANNING_HOOK=off`), `$verified-planning`, or implicit match.
- **IN**: frameworks, roadmaps, SOPs, task lists, merging plans (**Mode 1**); conflicts / stale plans (**Mode 2**); cleared preconditions (**Mode 2B**).
- **OUT**: discovery (`product-discovery-loop`), selection (`meta-dtc-selector`), 0→1 exec (`bootstrap-zero-to-one`), lookups (`research`), bugfixes, sketches, exec loops, SEO 301 maps, tickets, lifestyle plans, translation.
- **Compiler (`--from-bundle`)**: `execution_handoff.v1.json` (zero SQLite, v2.1) → `master-plan.md`, `execution-kit.md`, `unit-econ-receipt.json` (`viable_via_unlock` → `Conditional — Unlock Required`; `Terminated` only for `hard_prohibited`/`retired_by_human`). Ref: [bundle-compiler.md](references/bundle-compiler.md). Examples: [examples-and-antipatterns.md](references/examples-and-antipatterns.md).

## 2. Tiers

Pick **highest triggered tier** after Stage 0 (incl. `deepTriggerKeywords`):

| Tier | Trigger | Pipeline |
| :--- | :--- | :--- |
| `Lite` | <=1 module/wk, internal, reversible, no volatile policy, non-SSOT. | Stage 0, check, 1 critic → A/B/D, `--tier lite` if saved. |
| `Standard` | Default / plan merges: cross-module or 2wk–1Q, no `Deep` risk. | Stages 0–5, 4-track, 1r critic (1–2 roles), Gate 2, A–E. |
| `Deep` | Master/multi-month SSOT, ban/legal/health/privacy/finance/migration, volatile algorithms, or deep asked. | 4-track, 2–3r isolated 3-role critics, Gate 2, P0–1 audit, A–E. |

**Guardrails**: (1) Declare tier in 1 line. (2) Escalate one-way (`Lite→Standard` on merges; `→Deep` on deprecations, red lines, or `fatal` R1 critic). (3) Mode 2 narrows slice, never policy checks. (4) **Forced-Lite on `Deep` risk** ([deliverable-contract.md](references/deliverable-contract.md) §1): `DRAFT / UNVERIFIED` banner, **chat-only**, skip Stage 1/3/Gate 2, no SSOT/index/tracker/supersede edits.

## 3. Mode 1 SOP (Load Ref First)

| Stage | Ref | Exit Gate |
| :--- | :--- | :--- |
| 0 Ground | [search-and-evidence.md](references/search-and-evidence.md) | Probe repo/live/config; list legacy plans; quarantine assumptions; declare tier; Gate 1 (<=5 Qs). |
| 1 Search | [search-and-evidence.md](references/search-and-evidence.md) | Primary dated, deprecation, negative ban/pitfall, live probes, `independence_key` dedup (2r cap; `offline_degraded`). |
| 2 Ledger | [search-and-evidence.md](references/search-and-evidence.md) | `L1–L4` + `[CONTESTED]` (`Deep` `L1`: valid `YYYY-MM-DD` + pointer); mechanism modules; no tasks yet. |
| 3 Red-Team | [adversarial-panel.md](references/adversarial-panel.md) | Isolated stripped critics (`subagent`/`sequential_fallback`); drop vague/naked vetoes; `breaks_when` + `what_would_make_it_work`; <=3r. |
| 4 Expand | [deliverable-contract.md](references/deliverable-contract.md) | Gate 2 skeleton signed (max 1 tweak); `valid_until`, A–E, 6 ops gates, blackouts, `T0→T3`, DoD/Stop, `n>=20`, P0–1 audit. |
| 5 Verify | [deliverable-contract.md](references/deliverable-contract.md) | `node <skill>/scripts/validate_plan.mjs <plan> --tier <t> [--workspace . --sweep-l3 --handoff <json> --as-of YYYY-MM-DD]` rc 0; supersede old; sync/defer tracker; Hard Stop. |

## 4. Mode 2 & Mode 2B

Read [conflict-reopen.md](references/conflict-reopen.md): (1) Freeze impacted branch (or stale `valid_until`); probe → Confirmed `L1` (Step 2 / **Mode 2B**) | Transient (`429/502/503`, no edit) | Inconclusive (Waiting Brief). (2) **L1** task tweak; **L2** slice reopen; **L3** Gate L3-A (Pivot | Unlock | Retire); sunk-cost reset at L2/L3. (3) Scoped `L3` (`unlocked_by_evidence` on 2B) + 4-place `--sweep-l3`; pause before live rollbacks. (4) 4-line Delta brief.
