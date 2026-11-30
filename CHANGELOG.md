# Changelog

All notable changes to `verified-planning` (`adversarial-planning-skill`) are documented in this file.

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
