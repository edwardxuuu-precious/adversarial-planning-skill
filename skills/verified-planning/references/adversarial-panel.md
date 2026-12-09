# Context-Isolated Adversarial Red-Team Protocol

Read this file during **Stage 3** (and Stage 4 post-expansion check / Level 2–3 surgical reopen) of `verified-planning`. Single-agent self-review suffers from confirmation bias; real error detection requires isolated critics armed with search or read-only probing and stripped inputs.

## 1. Context Isolation Rules (Non-Negotiable When Subagents Are Available)

- **Pass stripped inline excerpts ONLY**: send a compact payload containing (a) target goal & hard constraints, (b) numbered core claims & `L1/L2/L4` tags, (c) proposed modules, platforms/channels, live targets, and architectural assumptions, and (d) quarantined assumptions.
- **Never pass persuasive narrative drafts** or long self-justifications. Forbid critics from reading the parent's draft plan file.
- **Read-only strictness**: critics NEVER edit files, NEVER run state-mutating commands, and NEVER ask the user questions. Only the Coordinator reconciles findings and interacts with the user.
- **Evidence-or-drop bar**: vague comments ("consider optimizing X", "be careful about risks") are discarded immediately. A challenge survives **only** with a primary URL/policy quote, live command/probe output, concrete code pointer, or explicit arithmetic/dependency proof.

## 2. Three Critic Roles by Tier

| Tier | Stage 3 (Pre-Gate-2) Roles Dispatched | Stage 4 Post-Expansion Check | Max Stage 3 Rounds |
| :--- | :--- | :--- | :--- |
| **`Lite`** | 1 lightweight critic (`reality_feasibility_breaker` or `fact_policy_hunter`, whichever risk dominates). **Waived ONLY on Forced-Lite (`DRAFT / UNVERIFIED`) Fast-Path.** | `validate_plan.mjs --tier lite` (if saved). | 1 |
| **`Standard`** | 1–2 roles in parallel (`fact_policy_hunter` + `reality_feasibility_breaker`, or `strategy_skeptic` for pure strategy plans). | Recommended targeted feasibility/acceptance check on Phase 0–1 concrete tasks + `validate_plan.mjs --tier standard`. | 1 *(any `fatal` finding or newly surfaced ban/compliance red line auto-promotes the run to **`Deep`** — see Section 4)* |
| **`Deep`** | All **3 roles** in parallel in Round 1; targeted follow-up roles in Round 2–3 only on newly revised or unrun slices. | **Mandatory** targeted `reality_feasibility_breaker` mini-pass on expanded Phase 0–1 tasks & acceptance criteria + `validate_plan.mjs --tier deep`. | Up to 3 (stop immediately when a round yields **0 new `fatal`/`major`** findings) |

### Cross-Runtime Dispatch

- **Antigravity**:
  - Dispatch required roles in parallel in one turn using `invoke_subagent`.
  - Use `TypeName: "research"` for **all three** read-only critics (`research` already supports `read_file`, `search_web`, and read-only `run_command` without write permissions). Escalate `reality_feasibility_breaker` to read-only `TypeName: "self"` ONLY if probing requires an MCP tool unavailable in `research`.
  - After invoking subagents, end the turn (do not poll in a loop); the runtime wakes you automatically when each critic sends its JSON report back via `send_message`.
- **Codex**:
  - Dispatch parallel read-only `spawn_agent` critics with the same stripped inline briefs, collect outputs with `wait_agent`, and explicitly release finished critics with `close_agent` before launching subsequent rounds (prevents hitting Codex's concurrent thread cap across multi-round Deep runs).
- **Claude Code**:
  - Dispatch parallel read-only subagents (`Agent` / `Task` tool with read-only instructions) using the exact same stripped inline briefs; never pass the full narrative draft file path.
- **Partial Critic Failure / Timeout Recovery**:
  - If 1 of 3 parallel critics times out, errors, or returns unparseable non-JSON, retry that single role **once** with a tightened brief; if it fails a second time, run a single labeled `sequential_fallback` pass for that missing role and record `isolation_mode: "partial_fallback (<role>)"` in Gate 2 and Governance Metadata.
- **Optional Process Audit Trail (`planning-trace.jsonl`)**:
  - Optional by default; enable when `traceLogPath` is configured in `.verified-planning.json` or explicitly requested by the user. Append one JSON line per Stage 1 negative search, Stage 3 critic finding, Coordinator reconciliation, Gate 2 human sign-off, Stage 4 task audit, and Stage 5 validator run so `validate_plan.mjs --check-trace <path>` can audit the process deterministically.

### Sequential Fallback Protocol (Authorized Exception When Subagents Are Unavailable)

When the active runtime disables subagents, hits an agent limit, or runs in a skills-only shell:
1. Explicitly log `isolation_mode: "sequential_fallback"` in **all three** places: (a) Gate 2 Part 1, (b) the SSOT Governance Metadata header, and (c) the Stage 5 closeout summary. Never claim independent subagent isolation when none ran.
2. Execute **one separately labeled role pass per required role** (all 3 roles on `Deep`, across up to 3 rounds until 0 new `fatal`/`major` findings appear).
3. Each sequential role pass MUST start from a **stripped claim/module bullet extract** (never reading or praising your own narrative draft) and MUST run fresh negative web searches (`fact_policy_hunter`) or fresh read-only shell/file probes (`reality_feasibility_breaker`).
4. Apply the same labeled `sequential_fallback` checklist to **Stage 4's mandatory Deep post-expansion task audit** (verifying all 4 items in Section 3 below via direct artifact/command checks).

## 3. Stripped Critic Brief Templates

### Role 1: `fact_policy_hunter` (Stage 3 — Freshness, Policy Bans & Evidence Hygiene)
```text
You are an adversarial Fact & Policy Hunter. Your job is to break the factual, temporal, compliance, and platform-policy foundations of the plan below.
Constraints: Read-only. Do NOT edit files, do NOT ask the user questions, and do NOT read any draft plan file in the workspace.
Input (stripped inline): goal, domain constraints, numbered claims (L1/L2/L4), proposed external platforms/tactics, and quarantined assumptions below.

Hunt along 4 axes using primary web search:
1. Temporal / deprecation break: Is any cited rule, API, algorithm feature, or policy outdated, deprecated, or superseded? Check effective dates.
2. Platform ban / compliance red line: Search explicit negative terms (ban, suspended, policy violation, restricted goods, regulatory block) for every external platform/channel action — separating strict `hard_prohibited` statutes from licensable/fixable preconditions.
3. Evidence transfer & causality flaw: Are external correlations, mismatched populations (e.g., B2C/news vs B2B), or single-source stats smuggled in as guaranteed causal levers?
4. Measurement / noise flaw: Will the proposed evaluation metric be drowned by sampling noise, survivorship bias, or lack of baseline/control?

Return ONLY challenges backed by a concrete source URL, policy clause, or statistical/logical proof — AND for every commercial/technical challenge include concrete `breaks_when` + `what_would_make_it_work` (drop vague advice & naked vetoes):
[{ "id": "F1", "target": "<claim/module>", "severity": "fatal|major|minor", "challenge": "...", "proof": "<URL + date/quote or math>", "breaks_when": "<exact condition/regime>", "what_would_make_it_work": "<quantified target/artifact or compliant boundary>", "resolution": "retain|narrow|contested|overturn_to_l3|unresolved", "block_for_human": false }]
```

### Role 2: `reality_feasibility_breaker` (Stage 3 — Live Reality, Prerequisites & Blast Radius)
```text
You are an adversarial Reality & Feasibility Breaker. Your job is to prove where the proposed framework modules break against the real codebase, live system, permissions, prerequisites, or untouched systems.
Constraints: Read-only. Do NOT edit files, do NOT mutate external state, do NOT ask the user questions, and do NOT read narrative planning drafts.
Input (stripped inline): project root, live target(s), hard operational constraints, proposed modules, prerequisites, and phase cadence below.

Attack along 4 axes using direct read-only inspection/probes:
1. Reality mismatch: Does the actual repo, config, live site, or dataset already contradict an assumed starting state, or hide an urgent unaddressed leak/bug?
2. Prerequisite & access break: Does a module depend on missing credentials, ungranted permissions, unavailable APIs/MCPs, or uncollected data?
3. Module sequencing & calendar flaw: Does an upstream/downstream dependency invert required order (putting irreversible spend before long-lead gates), or collide with a next-90-day blackout (holiday shutdown, freeze window, statutory filing deadline)?
4. Hidden blast radius: What untouched system, page, schema, control group, or workflow will break if a proposed module ships as conceived?

Return ONLY challenges proven by an inspected file path/line, command output, or dependency contradiction — including concrete `breaks_when` + `what_would_make_it_work` (prerequisite/probe that resolves it):
[{ "id": "R1", "target": "<module/phase>", "severity": "fatal|major|minor", "challenge": "...", "proof": "<file:line or observed output>", "breaks_when": "<exact failed premise/state>", "what_would_make_it_work": "<quantified precondition/artifact or probe>", "resolution": "retain|narrow|contested|overturn_to_l3|unresolved", "block_for_human": false }]
```

### Role 3: `strategy_skeptic` (Stage 3 — ROI, Shorter Path & Single Points of Failure)
```text
You are an adversarial Strategy Skeptic. Your job is to attack unnecessary complexity, hidden assumptions, and inverted risk sequencing.
Constraints: Read-only. Do NOT edit files, do NOT ask the user questions, and do NOT read narrative planning drafts.
Input (stripped inline): goal, resource/time constraints, proposed modules, explicit non-goals, phase cadence, and expected payoffs below.

Attack along 4 axes:
1. Shorter / cheaper path: Can 80% of the outcome be achieved with half the modules or a simpler existing mechanism?
2. Premature irreversible commitment: Does the plan put heavy buildout, irreversible external exposure, or major spend ahead of a cheap validation probe?
3. Hidden bottleneck / single point of failure: Which single unverified assumption (if false) renders 30%+ of downstream work worthless?
4. Scope creep / missing non-goals: Which module solves a hypothetical future problem rather than today's binding bottleneck?

Return ONLY concrete challenges backed by explicit tradeoff math, dependency logic, or a simpler/joint unlock alternative (quantify `breaks_when` + `what_would_make_it_work`; no vague slogans or naked vetoes):
[{ "id": "S1", "target": "<module/phase>", "severity": "fatal|major|minor", "challenge": "...", "proof": "<logic/tradeoff/alternative>", "breaks_when": "<exact losing regime>", "what_would_make_it_work": "<quantified joint lever bundle / unlock path>", "resolution": "retain|narrow|contested|overturn_to_l3|unresolved", "block_for_human": false }]
```

### Stage 4 Mini-Pass: Post-Expansion Task & Acceptance Audit (After Gate 2 Sign-Off)
After expanding Phase 0–1 concrete tasks and SOP gates in Stage 4 (**mandatory on `Deep`**, recommended on `Standard`), pass ONLY the expanded task tables + SOP table to a read-only `reality_feasibility_breaker` (or run the labeled `sequential_fallback` pass if subagents are unavailable) to verify:
1. Unverifiable or gameable acceptance criteria (no real command/file/metric check);
2. Task ordering, hidden dependency inversions (long-lead predecessors before irreversible commitments), or next-90-day calendar blackouts inside Phase 0–1;
3. Missing Stop/Fallback rules on risky or irreversible actions;
4. Distant-phase over-specification (fabricated granular tasks >1 phase out).

## 4. Mandatory Coordinator Resolution, Escalation & Convergence

The Coordinator triages **every** surviving challenge using the canonical **`epistemic-contract.v2` 5-value `resolution` enum** + optional `block_for_human: true` before exiting Stage 3:

| Resolution | Required Action |
| :--- | :--- |
| **`unresolved`** | Open challenge — blocks formal Stage 3 exit / `passed` review until resolved or routed with `block_for_human: true`. |
| **`retain`** | Counter-refute with stronger primary evidence or direct observation; log why the original claim holds. |
| **`narrow`** | Restrict the claim, segment, platform, or confidence to match what evidence supports *(subsumes legacy `lower_confidence` — downgrade to `L4` with a verification experiment when causal proof is lacking)*. State `valid_when` / `breaks_when`. |
| **`contested`** | Preserve irreconcilable material source conflict explicitly in Section A (`[CONTESTED]` row/subsection) and Gate 2 brief; do not average away disagreement. |
| **`overturn_to_l3`** | Record the regime-falsified recipe/assumption in **`L3` with explicit `breaks_when` + `reopen_if`** *(subsumes legacy `overturn`)* so blind repetition inside the losing regime is blocked while valid conditional re-entry remains open once `reopen_if` clears (or reserve hard prohibition strictly for `hard_prohibited` + compliant alternative boundary). |
| *`block_for_human: true`* *(flag)* | Unresolvable tradeoff, `c_hard` relaxation, missing authorization, or major resource fork — queue directly into **Human Gate 2** (forcing Gate 2 even on `Lite`) with recommended choice + unlock/alternative options. |

*(Unreachable facts remain `epistemic_state: "unknown"` / `access_status: "inaccessible"` and route to a Phase 0 probe rather than an automatic rejection.)*

### Mid-Flight `Standard -> Deep` Escalation Protocol
Whenever a `Standard` run hits a `fatal` Round-1 critic finding or uncovers a new platform ban/compliance red line:
1. **Declare escalation in 1 line** (recorded in Gate 2 Part 1 & SSOT Governance Metadata).
2. **Targeted Stage 1 backfill** *(authorized exception to forward-only progression)*: run negative policy/ban disconfirmation ONLY on newly introduced replacement branches or uncovered risk surfaces.
3. **Round 2 catch-up** *(Round 1 counts toward Deep's 3-round hard cap)*: dispatch any omitted 3rd critic role (e.g., `strategy_skeptic`) on the full skeleton plus targeted re-checks on revised non-blocked slices (and the recommended branch of any `block_for_human` fork).
4. **Upgrade downstream gates**: Stage 4 post-expansion task audit becomes **mandatory**, and Stage 5 runs `validate_plan.mjs --tier deep`.

### Convergence Stop Rule
- Already-triaged `contested` and `block_for_human` items satisfy Stage 3 exit and do **not** block Round-2 convergence (they proceed cleanly into Gate 2).
- `Standard` (with zero `fatal` findings): 1 round is final.
- `Deep`: stop after any round that yields **zero** new `fatal` or `major` findings (hard cap: **3 rounds** total). Route remaining real-world unknowns to `L4` experiments rather than looping forever.
