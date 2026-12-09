# Changelog

All notable changes to `verified-planning` (`adversarial-planning-skill`) are documented in this file.

## [1.7.0] - 2026-12-09

Upgraded to `epistemic-contract.v2` **v2.1.0** conditional viability & bidirectional reopen (eliminating premature binary vetoes without fake `GO` sycophancy; zero SQLite, Node 20/22/24 safe).

### Added
- **4-Mode Handoff Compiler (`scripts/compile_handoff.mjs`, `references/bundle-compiler.md`)**: `viable_via_unlock` (and legacy `infeasible_with_mus`) now compiles a full **`Status: Conditional — Unlock Required`** blueprint (honest baseline deficit + target profit, 3 explicit condition checklists `Boundary / Precondition / Necessary`, AND-bundled `P1/P2/P3` Multi-Path Profit Table with `L1_tactical..L4_moonshot_math` badges + 1D MUS fallback, executable Phase 0 cheap unlock probes, **HARD-LOCKED Phase 1 Go-Live DAG**, and probe-ready `execution-kit.md`). Strictly reserves `Status: Terminated / Archived` for `hard_prohibited` (mandatory **Compliant / Jurisdictional Alternative Boundary**) and `retired_by_human` (legacy `killed_human_override`).
- **Conditional-Unlock & Anti-Sycophancy Validator (`scripts/validate_plan.mjs`)**: Added `conditional_unlock` mode enforcing 3 condition checklists, profit-unlock table, Phase-0 probe-before-spend lock (`ERR_UNMET_PRECONDITION_SPEND`), and contract-driven `ERR_NAKED_VETO`, `ERR_VAGUE_UNLOCK`, `ERR_TAUTOLOGICAL_UNLOCK`, `ERR_DIFFICULTY_UNDERSTATED`, `ERR_UNLOCK_MATH_SHORTFALL`, `ERR_FAKE_GREENLIGHT`, `ERR_SILENT_C_HARD_BYPASS`, `ERR_MISCLASSIFIED_HARD_PROHIBITED`, and `ERR_ILLEGAL_UNLOCK_ATTEMPT`.
- **Mode 2B Positive Precondition Unlock (`scripts/hook.mjs`, `references/conflict-reopen.md`)**: Auto-triggers `Mode 2B (Positive Precondition Unlock)` when verified preconditions flip `met` (zero false positives on negated/device prompts); adds `direction` (`conflict_breach | precondition_unlocked`) to `reopen_triggers.v1` and expands Gate L3-A to 3-way `Pivot | Hold as Conditional Unlock | Retire`.

### Fixed
- **Boundary-Scoped `L3` Sweep & Constructive Headers (`scripts/validate_plan.mjs`)**: Fixed `extractL3BannedTokens` token bleed inside `reopen_if` tails; excluded `status: "unlocked_by_evidence"` scoped tokens (requiring `unlock_evidence_id` or `unlocked_by_rev`); accepted `Pause / Pivot / Unlock` labels in Section E and `STOP_HDR`/`STOP_INLINE_MARKER`.
- **Critic Schema Sync (`references/adversarial-panel.md`, `SKILL.md`)**: Aligned all 3 critic briefs with canonical 5-value `resolution` enum + `block_for_human` + mandatory `breaks_when` & `what_would_make_it_work`; trimmed `SKILL.md` to `~10,000 B <= 10,500 B`.

## [1.6.0] - 2026-12-09

Hardened hook routing, Deep evidence/task/trace gates (`VP-1..VP-8`), and added the generic plain-text 3-file Strategy-to-Execution Bundle Compiler (`--from-bundle`, zero SQLite dependency, Node 20/22/24 compatible).

### Added
- **3-File Strategy-to-Execution Compiler (`scripts/compile_handoff.mjs`, `references/bundle-compiler.md`, `scripts/test_compiler.mjs`)**: Compiles upstream `execution_handoff.v1.json` + plain-text JSONL snapshots into `master-plan.md`, `execution-kit.md`, and `unit-econ-receipt.json` (plus optional `reopen_triggers.json` & `seed-targets.csv`). Auto-compiles full kits with honest CSU + `banked_rounds_for_mode2` receipts on `epistemic_wall`/`paused_desk_ceiling`, emits `Status: Terminated / Archived` Infeasibility & Minimal-Relaxation Briefs on `infeasible_with_mus`/`killed_human_override`, and sweeps all active files with `--sweep-l3`.
- **Vendored Epistemic Contract (`assets/epistemic-contract.v2.json`)**: Canonical `snake_case` enums with SHA-256 parity test in `verify_all.mjs` (skips sibling `research-core` gracefully on standalone CI).
- **Anti-Drift Validator Flags (`validate_plan.mjs`)**: Added `--handoff` / `--from-bundle` (`ERR_PROSE_METRIC_DRIFT` detecting stale prose counters and handoff JSONL mismatches + `reopen_triggers.v1` schema checks), `--plan-sha256`, and `--min-rounds`.
- **Worker Sentinel & Config Extensibility (`hook.mjs`)**: Exact line-1 `[WORKFLOW-WORKER skill=... role=... round=N no-hooks]\n` `<1ms` fast-path bypass (never triggers on mid-prompt quotes) and `.verified-planning.json` `extraSiblingSkills[]`.

### Fixed
- **Hook Hijacking & Multi-Round Tiering (`VP-2`, `VP-3`, `VP-8`)**: Added missing sibling skills (`meta-dtc-selector`, `iterative-market-research`, `seo-*`, `ai-short-video-production`, `visual-benchmark-design`, `chan-daily-pens`, `daily-fibonacci-grid`, `xfit-training-coach`); suppressed bare `product-discovery-loop` calls; narrowed `POST_DISCOVERY_PLAN_OVERRIDE` so `0->1` discovery + plan prompts do not hijack into `Mode 1 (Standard)`; added `对抗N轮` / `100轮` / `N-round` to `DEEP_RISK_NON_KEYWORD`; scanned full `>16KB` text around `verified-planning` before slicing.
- **Deep Validator & Trace Gates (`VP-4`, `VP-5`, `VP-6`)**: Enforced per-row Deep `L1` calendar date + concrete provenance (removed bare CJK `文档|政策|条款|日志|源码`); enforced per-row Phase 0–1 `Stop` rules; added positive observability DoD checks; enforced numeric/verifiable Section E `Adopt`/`Reject` thresholds; promoted `MISSING_GOVERNANCE_METADATA` to error on `--tier deep`; tightened `--check-trace` to require all 3 canonical critic roles (rejecting generic `critic_1`/`critic_2`), `stage4` post-expansion task audit, and `>=12`-char pointer evidence.
- **Eval & Integrity Runner (`VP-1`, `VP-7`, `VP-8`)**: Caught shell-write commands (`>`, `tee`, `sed -i`, `mv`, `cp`) on `E5` in `evals/check_evals.mjs`; stripped UTF-8 BOM in `verify_all.mjs`; added `README.md` / `README.zh-CN.md` version badge parity checks.

### Verification
- **Full Suite (`verify_all.mjs`)**: **239 hook classification cases + 13 E2E suites + 44 validator regression suites + 10 compiler & contract parity suites + 6 golden dual-grader scenarios** passing with 0 errors and 0 warnings.

## [1.5.1] - 2026-11-30

Hardened through a 10-methodology verification gauntlet: mutation testing (25 mutants), property-based/ReDoS/Unicode fuzzing (1,000 iterations), security & symlink-loop pentesting, 4 live cold-start subagent E2E runs graded on real runtime JSONL transcripts (`E3` Mode 1 Deep with real Gate 2 pause, `E4` Forced-Lite, `E5` Transient 502, `E6` Mode 2 Level 2 Reopen), cross-runtime protocol tests, multi-format corpus dogfooding, and 50x concurrency / 2,000-file / 10 MB transcript stress tests.

### Fixed
- **Crash & Hang Prevention (`validate_plan.mjs`, `hook.mjs`)**:
  - Wrapped `readFileSync` inside `scanDocsDir` (`validate_plan.mjs`) so unreadable (`chmod 000`) files in `docs/` fail gracefully instead of throwing uncaught `EACCES`.
  - Guarded `loadWorkspaceConfig()` (`hook.mjs`) with `statSync().isFile()` and a 256 KB size cap so non-regular `.verified-planning.json` paths (e.g., FIFOs/sockets) never hang the hook.
- **Anti-Spoofing, Bold-Colon & UTF-8 BOM Hardening (`validate_plan.mjs`, `hook.mjs`, `evals/check_evals.mjs`, `install.sh`)**:
  - Added `stripHtmlComments()` outside fenced code blocks so hidden `<!-- DRAFT / UNVERIFIED -->` or `<!-- Status: Superseded -->` comments can no longer spoof top banners or bypass bareback Lite / strict-workspace gates.
  - Fixed double-bold `> **Status:** **Superseded**` and bold-colon `- **Tracker Sync:** deferred` / `not_bound` detection.
  - Emitted `MISSING_CONFIGURED_TRACE` warning on Deep plans when `.verified-planning.json` specifies a `traceLogPath` that does not exist yet.
  - Stripped UTF-8 BOM (`\uFEFF`) across `.verified-planning.json`, `planning-trace.jsonl`, `scenarios.json`, transcripts, and `install.sh` hook configs for full Windows/CRLF+BOM compatibility.
  - Stripped invisible zero-width format characters (`\u200B–\u200D`, `\u2060`, `\uFEFF`) in `normalizePrompt()` so leading ZWSP cannot bypass sibling slash suppression.
- **Dual-Grader & Dotfiles Safety (`evals/check_evals.mjs`, `install.sh`)**:
  - Applied CommonMark backtick info-string guard in Markdown transcript fence scanning so inline triple-backtick spans (`` ```foo` ``) never toggle fence state permanently.
  - Detected `truncated_fields` on Antigravity compact `transcript.jsonl` files and emitted a `TRANSCRIPT_TRUNCATED` warning pointing to `transcript_full.jsonl`; auto-loaded `.verified-planning.json` during `--workspace` Outcome grading.
  - Preserved dangling dotfiles symlinks in `install.sh` (`merge_user_prompt_hook`) by resolving the symlink chain via `lstatSync`/`readlinkSync` instead of clobbering the symlink into a regular file.

### Verification
- **Mutation Testing**: **24/24 non-equivalent mutants killed (100.0% effective; 96.0% raw with 1 equivalent defensive guard)** after locking all previously surviving non-equivalent mutants (`M10`, `M16`, `M17`, `M21`).
- **Full Suite (`verify_all.mjs`)**: **216 hook classification cases + 12 E2E suites + 42 validator regression suites + 6 golden dual-grader scenarios** passing with 0 errors and 0 warnings.

## [1.5.0] - 2026-11-30

Hardened through 4 additional independent adversarial research & red-team rounds (`Round A`–`Round D`) aligned with 2025–2026 `agentskills.io`, Claude Code Hooks, OpenAI Codex CLI Hooks, and Anthropic Agent Eval standards.

### Added
- **`agentskills.io` Open Standard Metadata**: Added `license`, `compatibility`, `metadata.author`, and Two-Sentence Formula `description` to `SKILL.md` (`9,905B < 10,500B`).
- **Real 3-Runtime JSONL Dual-Grader (`evals/check_evals.mjs`)**: Native assistant-turn extraction for **Claude Code** (`rec.message.content`), **OpenAI Codex** (`response_item.payload`), and **Google Antigravity** (`PLANNER_RESPONSE` + `tc.args`) alongside **Outcome grading** (`--plan`, enforcing `DRAFT / UNVERIFIED` on `E4`, zero plan writes on `E5`, and `--sweep-l3` on `E6`).
- **Workspace & Symlink Security Guards (`validate_plan.mjs`)**: Enforced strict workspace containment on `--sweep-l3` (`walkSweep`), `scanDocsDir`, local relative links (`LINK_OUTSIDE_WORKSPACE`), and auto-discovered `config.traceLogPath` (`TRACE_OUTSIDE_WORKSPACE`), plus a 4 MB per-file sweep cap.
- **Additional CLI & Config Capabilities**: `--sweep-ext` extension validation, `legacyPlanExclude` in `.verified-planning.json`, `$CODEX_HOME` support in `install.sh` & `verify_all.mjs`, dotfiles-symlink preservation on `settings.json`/`hooks.json`, and standalone `--copy` skill verification in `verify_all.mjs`.
- **SOP Failure Recovery & Full Claude Code Parity**: Added `CLAUDE.md` parity across all SOP docs, air-gapped `search_mode: offline_degraded` rule, partial 1-of-3 critic failure recovery (`partial_fallback (<role>)`), and a 1-tweak cap on the Gate 2 minor-tweak fast-path.

### Fixed
- **Hook Routing & Polarity (`hook.mjs`)**: Clause-level Lite/Deep polarity evaluation so negated Lite (`不用 Lite`, `No lite mode`, `without lite mode`), negated Deep (`不用走 deep`), and SaaS/product Lite mentions (`LiteLLM`, `LiteFS`, `Lite tier billing`) never invert tiers; blocked 401/403/404 everyday bugfix false triggers on Mode 2; fixed `不要改` matching `要改`; added `realpathSync` parent-directory walk-up for `.verified-planning.json`; injected absolute `validate_plan.mjs` path + explicit `--tier`.
- **Structural, Evidence & Trace Validator (`validate_plan.mjs`)**: Closed 3 `--check-trace` bypasses (real calendar + ISO time/offset validation, strict single-stage matching, `sequential_fallback:<role>` deduplication, non-stub evidence, final human Gate 2 verdict, monotonic ordering, `DRAFT_BANNER_ON_DEEP`); hardened `isMatchNegatedInClause` (table pipes, ASCII periods, double negations, structured JSON); rebuilt `extractMarkdownLinkTargets` with a stateful line scanner supporting backtick-labeled links (``[`file.md`](./path.md)``), nested brackets, parentheses, and space-free CJK `[L1]:`/`[CONTESTED]:` prose; refined `extractL3BannedTokens` and top-preamble `Status: Superseded` / CJK `已废止` detection; closed Section E task/SOP table bypass; enabled same-file `--sweep-l3` scanning.
- **Installer & Verifier (`install.sh`, `verify_all.mjs`)**: Preserved restrictive `matcher` groups in Claude Code `settings.json` (using canonical `matcher: ""` for new groups); fixed `hooks: []` silent drop; made `--all --uninstall` resilient to malformed JSON in one runtime; cleaned empty `hooks: {}` objects; validated Codex & Claude hook schemas symmetrically with live smoke tests.

### Verification
- `verify_all.mjs`: **214 hook classification cases + 11 E2E suites + 41 validator regression suites + 6 golden dual-grader eval scenarios** (all passing in `<1s`, zero npm dependencies).

## [1.4.0] - 2026-11-30
- Decoupled docs with self-contained `E1–E5` evidence floor and generic tracker sync (`Tracker Sync` / `Canvas Sync`).
- Added Deep `L1` provenance gates (`YYYY-MM-DD` date + source pointer), `--workspace`, `--strict-workspace`, `--sweep-l3`, `--check-trace`, and `.verified-planning.json` project-level config support.
- Added Claude Code `UserPromptSubmit` hook support and `install.sh --all / --uninstall`.
- Added CI-validated golden examples (`examples/`) and 6-scenario behavioral evaluation suite (`evals/`).

## [1.3.0] - 2026-11-30
- Initial public release of `verified-planning` (`adversarial-planning-skill`) after 7 initial adversarial red-team rounds (`173` hook cases + `8` E2E suites + `25` validator suites), dual Antigravity/Codex hook routing, 3-tier deterministic planning matrix, context-isolated 3-role red-team protocol, and Mode 2 mid-flight conflict reopen.
