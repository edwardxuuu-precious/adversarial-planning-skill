# 3-File Strategy-to-Execution Bundle Compiler (`--from-bundle`)

Read this file when compiling an upstream plain-text discovery handoff (`execution_handoff.v1.json`) into a verified, ready-to-execute deliverable kit. **Zero SQLite dependency** — reads plain JSON/JSONL snapshots only (compatible with Node 20, 22, and 24).

## 1. Input Contract (`execution_handoff.v1`)

Upstream discovery engines export plain-text snapshots inside a single directory (e.g. `<run-dir>/exports/handoff/`):
- `execution_handoff.v1.json`: declares `anchor_contract.anchor_sha256` (`^sha256:[0-9a-f]{64}$`, never truncated), `contract_sha256` (matching vendored [`assets/epistemic-contract.v2.json`](../assets/epistemic-contract.v2.json), `contract_version: "2.1.0"`), `stage_a_verdict` (`status`, `tier`, `target_csu`, `credited_csu`, `revoked_csu`, `raw_attempts`, `barriers_completed`, `banked_rounds_for_mode2`, `priors_snapshot_hash`, optional `mus_infeasibility_proof`, optional `hard_prohibited_spec`), optional `condition_envelope` (`conditional_viability_envelope.v1`), optional `sufficient_unlock_paths[]`, `selected_hypothesis`, `snapshot_refs`, `counters`, `l3_banned_tokens[]` / `scoped_l3_tokens[]` (supporting `status: "active_ban" | "unlocked_by_evidence"`), `open_l4_hypotheses[]`, optional `kit_sections` (domain-adapter-populated prose), optional `phase_tasks`, optional `reopen_triggers_path`, optional `seed_targets_csv_path`.
- Snapshot JSONLs referenced by `snapshot_refs`: `claims.jsonl`, `evidence-ledger.jsonl`, `adversarial-log.jsonl`, optional `qa-adjustments.json`.

## 2. Lean 3-File Deliverable Kit

Run:
```bash
node <skill>/scripts/compile_handoff.mjs --from-bundle <dir>/execution_handoff.v1.json --out <out-dir>
```

Outputs:
1. **`master-plan.md`** — Compact SSOT hub (`6–15 KB`): Governance Metadata header (including exact `anchor_sha256`, `priors_snapshot_hash`, ledger-derived counters, and honest CSU receipt), deterministically projected **Section A (`L1–L4` + `[CONTESTED]`)**, **Section B** mechanism modules, **Section C** SOP table, **Section D** Phase 0–1 granular tasks (per-row observable DoD & Stop rules), and **Section E** numeric `Adopt / Iterate / Reject` table.
2. **`execution-kit.md`** — Copy-pasteable action bundle (ICP/messaging + `L3` exclusions, vendor/build spec + 4-slot compliance checklist, channel GTM/creative drafts supplied by domain adapter, cheapest-first 3-rung POC ladder, carried-forward owner Q&A execution adjustments, Mode-2 reopen trigger summary).
3. **`unit-econ-receipt.json`** — Executed math-script receipt verified against `unit_econ_receipt_sha256` (if provided) or synthesized deterministically from pinned handoff metrics.
- *Optional pass-throughs*: `reopen_triggers.json` (`reopen_triggers.v1`) and `seed-targets.csv` (named buyer/supplier list).

## 3. Verdict-Aware Compilation Rules (4 Modes · Legacy v2.0 Aliases Auto-Normalized)

| Canonical `stage_a_verdict.status` *(Legacy Alias)* | Compiler Behavior |
| --- | --- |
| `viable_now` (`go`) \| `viable_conditional` (`conditional`) | Compiles full 3-file Deep SSOT kit + validates with `validate_plan.mjs --tier deep --workspace <out> --strict-workspace --sweep-l3 --handoff <json>`. Enforces `ERR_FAKE_GREENLIGHT` on `viable_now` (forbids negative baseline gap, unmet `must_hold_before_spend` preconditions, `red_lines_clear=false`, or unresolved fatals). |
| `epistemic_wall` \| `paused_desk_ceiling` | **Auto-compiles the full 3-file execution kit** (never holds a plan hostage or pads fake rounds) and stamps an explicit honest receipt showing `credited_csu / target_csu` executed + `banked_rounds_for_mode2` rounds saved for live Mode-2 reopens. |
| **`viable_via_unlock` (`infeasible_with_mus`)** | Emits **`> **Status: Conditional — Unlock Required**`** full blueprint (**never** a lazy `Terminated` tombstone!): honest `[BASELINE DEFICIT — DO NOT SCALE DIRECTLY]` header + target profit, 3 explicit condition checklists (**边界条件 / 前置条件 / 必要条件**), AND-bundled **`P1/P2/P3` Multi-Path Profit Table** with honest `L1_tactical..L4_moonshot_math` badges (+ 1D MUS fallback for v2.0 handoffs), executable **Phase 0 cheap unlock probes**, **HARD-LOCKED Phase 1 Go-Live DAG** (`ERR_UNMET_PRECONDITION_SPEND`), and probe-ready `execution-kit.md`. |
| `hard_prohibited` \| `retired_by_human` (`killed_human_override`) | Emits `> **Status: Terminated / Archived**` brief + wind-down-only `execution-kit.md`. Strictly reserved for the closed 5-category prohibition whitelist (`illegal \| severe_safety_harm \| fraud \| sanctions \| physical_conservation_law` + statute ref + mandatory **Compliant / Jurisdictional Alternative Boundary** section) or explicit human retirement. |

## 4. Anti-Drift Validation (`ERR_PROSE_METRIC_DRIFT`) & Mode-2 Binding

Re-validate any edited plan against its upstream JSONL snapshot at any time:
```bash
node <skill>/scripts/validate_plan.mjs <out-dir>/master-plan.md \
  --tier deep --workspace <out-dir> --strict-workspace --sweep-l3 \
  --handoff <dir>/execution_handoff.v1.json
```
*(Alias `--from-bundle <path>` works identically on `validate_plan.mjs`.)*

- **`ERR_PROSE_METRIC_DRIFT`**: fires whenever `handoff.counters` disagrees with actual JSONL snapshot counts **or** prose claims stale counts (e.g., `"40条质询"` when `adversarial-log.jsonl` has `43`, `"7子代理"` vs `8`, `"13条fatal"` vs `15`, or omits `epistemic_wall` banked-round receipt).
- **`--sweep-l3` (boundary-scoped)**: merges `handoff.l3_banned_tokens[]` + `scoped_l3_tokens[]` with Section A `L3` backticked tokens (stripping `reopen_if` tails to prevent false-positive token bleed, and automatically excluding `status: "unlocked_by_evidence"` entries backed by `unlock_evidence_id` or `unlocked_by_rev`) and scans both `master-plan.md` AND `execution-kit.md`.
- **Mode-2 Bidirectional `reopen_triggers.v1`**: supports `direction: "conflict_breach"` (default) AND `"precondition_unlocked"` (Mode 2B promotion), mapping live evidence (excluding transient `429/502/503` glitches) back to `source_claim_ids[]`, `source_rounds[]`, `blast_radius_level` (`L1_task | L2_module | L3_foundation`), `surviving_tracks[]`, and `pdl_reentry_budget_csu` drawn from `banked_rounds_for_mode2`.
- **Anti-Veto × Anti-Sycophancy Guards**: `validate_plan.mjs` enforces `ERR_NAKED_VETO`, `ERR_VAGUE_UNLOCK`, `ERR_TAUTOLOGICAL_UNLOCK`, `ERR_DIFFICULTY_UNDERSTATED`, `ERR_UNLOCK_MATH_SHORTFALL`, `ERR_FAKE_GREENLIGHT`, `ERR_SILENT_C_HARD_BYPASS`, `ERR_UNMET_PRECONDITION_SPEND`, `ERR_MISCLASSIFIED_HARD_PROHIBITED`, and `ERR_ILLEGAL_UNLOCK_ATTEMPT` directly from vendored `epistemic-contract.v2.json`.
