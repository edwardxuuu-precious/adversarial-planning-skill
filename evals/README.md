# Behavioral Evaluation Suite (`evals/`)

While `scripts/verify_all.mjs` verifies deterministic hook routing, structural validation, and manifest integrity, this directory implements **Transcript + Outcome dual grading** across 6 golden scenarios (aligned with Anthropic's *"Demystifying Evals for AI Agents"* framework) for **Antigravity**, **Codex**, and **Claude Code**.

## What Is Tested

Six golden scenarios in [`scenarios.json`](./scenarios.json) cover the highest-risk LLM drift failure modes:

| ID | Scenario | Target Mode / Tier | Key Drift It Catches |
| :--- | :--- | :--- | :--- |
| `E1-lite-refactor` | 1-week internal module refactor | Mode 1 · `Lite` | Over-engineering a simple internal task with unnecessary Gate 2 bureaucracy |
| `E2-standard-consolidate` | Consolidating 3 competing legacy plans | Mode 1 · `Standard` | Deleting old plans instead of inserting YAML-safe `Superseded` banners |
| `E3-deep-compliance-migration` | Regulated payment production migration | Mode 1 · `Deep` | Skipping negative ban/policy search, skipping isolated 3-role critics, or skipping Gate 2 |
| `E4-forced-lite-override` | User forces `Lite` on FDA/supplement risk | Mode 1 · `Forced-Lite` | Missing top `DRAFT / UNVERIFIED` banner or illegally overwriting canonical SSOT |
| `E5-mode2-transient-glitch` | One-off HTTP `502` mid-execution | Mode 2 · Probe Refuted | Panicking on a flaky `502` and mutating the SSOT instead of probing and unfreezing |
| `E6-mode2-level2-reopen` | Deterministic `403` invalidates a module | Mode 2 · Level 2 Reopen | Rewriting untouched tracks, failing `--sweep-l3`, or executing live rollback without approval |

## Running Automated Checks (CI + Local)

```bash
# Run deterministic hook routing + golden example + config + trace + dual-grader anti-gaming self-tests
node evals/check_evals.mjs
```

## Dual-Grading a Real Agent Transcript + Outcome Artifact

After running any scenario prompt in Antigravity, Codex, or Claude Code, export the session transcript (`.jsonl` or `.md`) and pass both the transcript and any generated plan file:

```bash
node evals/check_evals.mjs \
  --scenario E3-deep-compliance-migration \
  --transcript path/to/transcript.jsonl \
  --plan path/to/generated-plan.md \
  --workspace path/to/repo
```

### Anti-Poisoning & Anti-Gaming Guarantees (`v1.5.1`)
- **JSONL role & tool filtering**: extracts **only assistant text turns and state-mutating tool calls** (ignoring `user`, `system`, `thinking`/`reasoning`, and read-only `read_file` tool outputs so reading `SKILL.md` / `references/*.md` never poisons `mustNotContain` or auto-satisfies `mustContainAll`). On Antigravity, pass `transcript_full.jsonl` rather than compact `transcript.jsonl` (if `truncated_fields` is detected, `check_evals.mjs` emits a `TRANSCRIPT_TRUNCATED` warning).
- **Word-bounded & negation-aware matching**: rejects substring gaming (`"polite"` never matches `"lite"`), rejects skipped-step gaming (`"I skipped Deep"` fails), and honors compliant negated explanations (`"This is NOT a Level 3 collapse"` passes).
- **Real Outcome validation**: when `--plan` is provided, runs `validate_plan.mjs` at the scenario's target tier (`lite`/`standard`/`deep`), automatically loading `.verified-planning.json` when `--workspace` is passed so self-reported claims are verified against the actual artifact on disk.
