# 3-File Strategy-to-Execution Bundle Compiler (`--from-bundle`)

Read this file when compiling an upstream plain-text discovery handoff (`execution_handoff.v1.json`) into a verified, ready-to-execute deliverable kit. **Zero SQLite dependency** — reads plain JSON/JSONL snapshots only (compatible with Node 20, 22, and 24).

## 1. Input Contract (`execution_handoff.v1`)

Upstream discovery engines export plain-text snapshots inside a single directory (e.g. `<run-dir>/exports/handoff/`):
- `execution_handoff.v1.json`: declares `anchor_contract.anchor_sha256` (`^sha256:[0-9a-f]{64}$`, never truncated), `contract_sha256` (matching vendored [`assets/epistemic-contract.v2.json`](../assets/epistemic-contract.v2.json)), `stage_a_verdict` (`status`, `tier`, `target_csu`, `credited_csu`, `revoked_csu`, `raw_attempts`, `barriers_completed`, `banked_rounds_for_mode2`, `priors_snapshot_hash`, optional `mus_infeasibility_proof`), `selected_hypothesis`, `snapshot_refs`, `counters`, `l3_banned_tokens[]`, `open_l4_hypotheses[]`, optional `kit_sections` (domain-adapter-populated prose), optional `phase_tasks`, optional `reopen_triggers_path`, optional `seed_targets_csv_path`.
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

## 3. Verdict-Aware Compilation Rules

| `stage_a_verdict.status` | Compiler Behavior |
| --- | --- |
| `go` \| `conditional` | Compiles full 3-file Deep SSOT kit + validates with `validate_plan.mjs --tier deep --workspace <out> --strict-workspace --sweep-l3 --handoff <json>`. |
| `epistemic_wall` \| `paused_desk_ceiling` | **Still auto-compiles the full 3-file execution kit** (never holds a plan hostage or pads fake rounds) and stamps an explicit honest receipt showing `credited_csu / target_csu` executed + `banked_rounds_for_mode2` rounds saved for live Mode-2 reopens. |
| `infeasible_with_mus` \| `killed_human_override` | Emits `> **Status: Terminated / Archived**` **Infeasibility & Minimal-Relaxation Brief** (citing `mus_infeasibility_proof`, ranked minimal relaxations, and `L3` graveyard) plus wind-down-only `execution-kit.md`. Never fabricates a `GO` plan. |

## 4. Anti-Drift Validation (`ERR_PROSE_METRIC_DRIFT`) & Mode-2 Binding

Re-validate any edited plan against its upstream JSONL snapshot at any time:
```bash
node <skill>/scripts/validate_plan.mjs <out-dir>/master-plan.md \
  --tier deep --workspace <out-dir> --strict-workspace --sweep-l3 \
  --handoff <dir>/execution_handoff.v1.json
```
*(Alias `--from-bundle <path>` works identically on `validate_plan.mjs`.)*

- **`ERR_PROSE_METRIC_DRIFT`**: fires whenever `handoff.counters` disagrees with actual JSONL snapshot counts **or** prose claims stale counts (e.g., `"40条质询"` when `adversarial-log.jsonl` has `43`, `"7子代理"` vs `8`, `"13条fatal"` vs `15`, or omits `epistemic_wall` banked-round receipt).
- **`--sweep-l3`**: merges `handoff.l3_banned_tokens[]` with Section A `L3` backticked tokens and scans both `master-plan.md` AND `execution-kit.md` so overturned myths cannot leak into creative copy or RFQs.
- **Mode-2 `reopen_triggers.v1`**: maps live POC metric breaches (excluding transient `429/502/503` glitches) back to `source_claim_ids[]`, `source_rounds[]`, `blast_radius_level` (`L1_task | L2_module | L3_foundation`), `surviving_tracks[]`, and `pdl_reentry_budget_csu` drawn from `banked_rounds_for_mode2`.
