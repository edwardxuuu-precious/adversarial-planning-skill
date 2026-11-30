# Behavioral Evaluation Suite (`evals/`)

While `scripts/verify_all.mjs` verifies deterministic hook routing, structural validation, and manifest integrity, this directory adds **golden behavioral scenarios** to verify real LLM adherence across runtimes (**Antigravity**, **Codex**, and **Claude Code**).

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
# Run deterministic hook routing + golden example + config + trace verification
node evals/check_evals.mjs
```

## Scoring a Real Agent Transcript Against a Scenario

After running any scenario prompt in Antigravity, Codex, or Claude Code, export the session transcript (JSONL or Markdown) and score it against the scenario's behavioral rubric:

```bash
node evals/check_evals.mjs --scenario E3-deep-compliance-migration --transcript path/to/transcript.jsonl
```

The checker verifies every `mustContainAny` behavioral signal (e.g. negative search queries, Gate 2 pause, `validate_plan.mjs` execution) and fails immediately if any `mustNotContain` violation appears (e.g. mutating SSOT on `E4-forced-lite-override` or `E5-mode2-transient-glitch`).
