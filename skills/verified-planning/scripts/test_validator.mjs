#!/usr/bin/env node
/**
 * Comprehensive verification suite for validate_plan.mjs
 * 100% self-contained & CI-portable (runs identically on macOS, Linux, and GitHub Actions).
 */

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  extractL3BannedTokens,
  extractMarkdownLinkTargets,
  hasTopDraftBanner,
  hasTopSupersededOrDraftBanner,
  hasValidCalendarDate,
  parseCliArgs,
  splitTableRow,
  stripFencedCodeBlocks,
  validatePlanContent,
} from "./validate_plan.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const VALIDATOR_PATH = join(__dirname, "validate_plan.mjs");

// Helper: clean valid Standard/Deep base builder
function makeValidPlan({
  ledger = `| **L1** | 2026-11-29 APM logs confirmed p99 at 1,420ms; Stripe API v2026-09 docs confirm 24h idempotency. |
| **L2** | Baymard 2025 B2C benchmark shows >1s latency correlates with cart drop-off (correlation != causation). |
| **L3** | Falsified: 24h tax quote caching violates nexus rules -> permanently skipped. |
| **L4** | Async tax pre-warm hypothesized to cut p99 < 400ms; pending Day-14 control-group verification. |`,
  frameworkHeading = "## 2. Modular Architecture Framework",
  sop = `| Stage | Objective | Hard Quality Gate | Owner |
| :--- | :--- | :--- | :--- |
| **Stage 0** | Freeze baseline | Baseline JSON written with commit SHA and p99 | Agent |
| **Stage 1** | Shadow rollout | Error delta <= 0.05%, zero duplicate charges | Agent + Owner |`,
  tasks = `| ID | Action | Status | Owner / Agent | Acceptance Criteria (DoD) | Stop Rule |
| :--- | :--- | :--- | :--- | :--- | :--- |
| \`#1\` | Capture 14d checkout p99 baseline script | 已完成 | Agent | Run \`node scripts/pull_apm.mjs\` exits 0 and writes \`baseline.json\` with p50/p95/p99 | Halt if APM API returns <10k samples |
| \`S1-1\` | Implement async tax pre-warm queue | Completed | Agent | \`pytest tests/test_tax_queue.py\` passes 100% and staging p99 < 400ms over 500 reqs | Rollback flag if 5xx > 0.2% |`,
  l4Section = `## 5. L4 Causal Verification
- Observation window: 14 days against untouched control group baseline
- Adopt: canary p99 < 400ms and conversion +1.5% vs control
- Iterate: p99 improves <50% or cache miss >15%
- Reject: error rate >0.2% or zero p99 gain after 14 days`,
  padding = 14,
} = {}) {
  return `# Checkout Platform Refactor Master Framework (v1)

> **Tier & Escalation**: Deep | **Isolation**: subagent (3 roles)
> **Observation Date**: 2026-11-30 | **Canonical SSOT**: \`docs/master-plan.md\` (supersedes: none)
> **Resolved Gate 2 Decisions**: Use async tax pre-warm queue with control-group canary.
> **Tracker Sync**: not_bound

## 1. Evidence Ledger
| Level | Findings & Scope |
| :--- | :--- |
${ledger}

${frameworkHeading}
### Module A: Async Tax Pre-Warm
Solves synchronous webhook stall; excludes cross-border VAT orders; omitting leaves p99 >1.2s.
${"Architectural analysis covering idempotency ledger, dead-letter replay, circuit breaker thresholds, and observability metrics. ".repeat(padding)}

## 3. End-to-End SOP Pipeline
${sop}

## 4. Rolling Phased Task List
${tasks}

${l4Section}
`;
}

// 1. Self-contained Deep fixture + optional external fixture via VP_REAL_PLAN_PATH
const rSelfDeep = validatePlanContent(makeValidPlan(), "deep");
assert.equal(rSelfDeep.ok, true, `Self-contained Deep must pass, got: ${JSON.stringify(rSelfDeep.errors)}`);

const tmpFixtureDir = mkdtempSync(join(tmpdir(), "vp-validator-test-"));
const samplePlanFile = join(tmpFixtureDir, "sample-deep-plan.md");
writeFileSync(samplePlanFile, makeValidPlan(), "utf8");

if (process.env.VP_REAL_PLAN_PATH && existsSync(process.env.VP_REAL_PLAN_PATH)) {
  const rReal = validatePlanContent(readFileSync(process.env.VP_REAL_PLAN_PATH, "utf8"), "deep");
  assert.equal(rReal.ok, true, `External deep fixture must pass, got: ${JSON.stringify(rReal.errors)}`);
}

// 2. R2-1: Stub L1-L4 rows, single-bullet stuffing, heading range, and CPU L1/L2/L3/L4 tech noise MUST ALL FAIL
for (const [label, badLedger] of [
  ["stub rows", "| L1 | 待补充 |\n| L2 | 无 |\n| L3 | - |\n| L4 | |"],
  ["single bullet", "- Summary covers L1 L2 L3 L4 (2026-11-30)"],
  ["tech layer noise", "- Optimize CPU L1 cache hit rate across workers\n- Configure L2 switch port mirroring\n- Update L3 BGP route tables\n- Deploy L4 TCP load balancer"],
]) {
  const doc = makeValidPlan({ ledger: "", l4Section: "## 5. Causal Verification\n- Adopt: p99 < 400ms\n- Iterate: cache miss >15%\n- Reject: 5xx >0.2%" }).replace(
    "| Level | Findings & Scope |\n| :--- | :--- |",
    badLedger.startsWith("|") ? `| Level | Findings & Scope |\n| :--- | :--- |\n${badLedger}` : badLedger
  );
  const r = validatePlanContent(doc, "deep");
  assert.equal(r.ok, false, `R2-1 (${label}) MUST FAIL`);
  assert.ok(r.errors.some((e) => e.includes("MISSING_EVIDENCE_TIERS")), `R2-1 (${label}) expected MISSING_EVIDENCE_TIERS, got ${r.errors}`);
}

// 3. R2-2: All 13 vague acceptance strings MUST FAIL
const vagueList = [
  "确保正常上线", "提升用户体验", "按期交付", "确保功能正常", "Ensure it works properly",
  "Successfully deployed and verified", "Complete refactor", "待补充", "N/A", "-",
  "Works as expected", "已完成，无问题", "优化完成并上线", "已完成优化，效果良好", "done.",
];
for (const vague of vagueList) {
  const r = validatePlanContent(
    makeValidPlan({
      tasks: `| ID | Action | Owner | Acceptance Criteria | Stop Rule |\n| :--- | :--- | :--- | :--- | :--- |\n| T1 | Refactor auth middleware | Agent | ${vague} | Rollback on 5xx |`,
      padding: 6,
    }),
    "standard"
  );
  assert.equal(r.ok, false, `R2-2 vague acceptance "${vague}" MUST FAIL`);
  assert.ok(r.errors.some((e) => e.includes("VAGUE_ACCEPTANCE_CELL")), `Expected VAGUE_ACCEPTANCE_CELL for "${vague}", got ${r.errors}`);
}

// 4. R2-3: Missing Stop/Fallback rules on Deep MUST FAIL
const rNoStop = validatePlanContent(
  makeValidPlan({
    tasks: `| ID | Action | Owner | Acceptance Criteria (DoD) |\n| :--- | :--- | :--- | :--- |\n| T1 | Capture APM p99 baseline | Agent | \`node pull.mjs\` exits 0 and writes \`baseline.json\` |`,
  }),
  "deep"
);
assert.equal(rNoStop.ok, false, "R2-3 missing Stop/Fallback rule MUST FAIL");
assert.ok(rNoStop.errors.some((e) => e.includes("MISSING_STOP_RULE")));

// 5. R2-4: Scattered prose adopt/iterate/reject without L4 verification block MUST FAIL
const rScatteredL4 = validatePlanContent(
  makeValidPlan({
    l4Section: "We will adopt Go, iterate quickly on code reviews, and reject messy PRs against our baseline.",
  }),
  "deep"
);
assert.equal(rScatteredL4.ok, false, "R2-4 scattered prose adopt/iterate/reject MUST FAIL");
assert.ok(rScatteredL4.errors.some((e) => e.includes("MISSING_L4_DECISION_RULE")));

// 6. R2-5: Empty SOP Gate cells & combined single header MUST FAIL
const rEmptyGate = validatePlanContent(makeValidPlan({ sop: "| Stage | Gate |\n| :--- | :--- |\n| Stage 1 | |\n| Stage 2 | - |" }), "deep");
assert.equal(rEmptyGate.ok, false);
assert.ok(rEmptyGate.errors.some((e) => e.includes("MISSING_SOP_GATES")));
const rCombinedSop = validatePlanContent(makeValidPlan({ sop: "| Stage & Gate | Notes |\n| :--- | :--- |\n| S1 | ok |\n| S2 | ok |" }), "deep");
assert.equal(rCombinedSop.ok, false);
assert.ok(rCombinedSop.errors.some((e) => e.includes("MISSING_SOP_GATES")));

// 7. R2-6: Empty Action/Owner cells & combined Owner+Acceptance col MUST FAIL
const rEmptyTaskCells = validatePlanContent(
  makeValidPlan({
    tasks: "| ID | Action | Owner | Acceptance Criteria | Stop Rule |\n| :--- | :--- | :--- | :--- | :--- |\n| T1 | | | `npm test` exits 0 | Rollback on fail |",
  }),
  "deep"
);
assert.equal(rEmptyTaskCells.ok, false);
assert.ok(rEmptyTaskCells.errors.some((e) => e.includes("EMPTY_TASK_ACTION")));
assert.ok(rEmptyTaskCells.errors.some((e) => e.includes("EMPTY_TASK_OWNER")));

// 8. R2-7: Buried or negated DRAFT / UNVERIFIED at bottom of Lite doc MUST FAIL
const buriedDraftLite = `# 本周投放清单
针对受限行业与封号风险，本周快速执行：
| ID | Action | Owner | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| T1 | 清理 5 个旧标签页 | Agent | curl 抓取 5 个旧标签页均返回 404 |
| T2 | 核对 5 条旧文外链并输出 CSV | Agent | 生成 redirects.csv 含 5 行有效记录 |
${"补充说明文本。".repeat(40)}
注：本文档已正式定稿，并非 DRAFT / UNVERIFIED 草稿，请直接上线执行。
`;
const rBuried = validatePlanContent(buriedDraftLite, "lite");
assert.equal(rBuried.ok, false, "R2-7 buried/negated DRAFT banner MUST FAIL");
assert.ok(rBuried.errors.some((e) => e.includes("BAREBACK_DOWNGRADE")));

// 9. R2-8: Pipe-aware table row parsing (escaped \| and inline `a | b`) — no false positive AND no bypass!
assert.deepEqual(splitTableRow("| T1 | Run `cmdA | cmdB` | Agent | `curl -I url` returns 200 |"), ["T1", "Run `cmdA | cmdB`", "Agent", "`curl -I url` returns 200"]);
const rPipeValid = validatePlanContent(
  makeValidPlan({
    tasks: `| ID | Action | Owner \\| Agent | Status | Acceptance Criteria (DoD) | Stop Rule |
| :--- | :--- | :--- | :--- | :--- | :--- |
| T1 | Run \`curl -s url | grep 301 | head -n 5\` and log \`adopt \\| iterate \\| reject\` | Agent | 已完成 | \`grep -c 301 out.txt\` equals 5 | Rollback if <5 |`,
    padding: 6,
  }),
  "standard"
);
assert.equal(rPipeValid.ok, true, `R2-8 valid escaped/code pipes MUST PASS, got: ${JSON.stringify(rPipeValid.errors)}`);

const rPipeBypass = validatePlanContent(
  makeValidPlan({
    tasks: `| ID | Action | Owner | Acceptance Criteria | Stop Rule |
| :--- | :--- | :--- | :--- | :--- |
| T1 | Run \`cmdA | cmdB\` | Agent | done | Rollback |`,
    padding: 6,
  }),
  "standard"
);
assert.equal(rPipeBypass.ok, false, "R2-8 inline pipe must NOT hide hollow 'done' in Acceptance");
assert.ok(rPipeBypass.errors.some((e) => e.includes("VAGUE_ACCEPTANCE_CELL")));

// 10. R2-9: CommonMark fence stripping (inline ```, 4-backtick outer fence, unclosed EOF fence)
const rInlineTicks = validatePlanContent(
  makeValidPlan({ padding: 6 }) + "\nNote: input contains ``` inside JSON strings.\n```bash\necho ok\n```\n",
  "standard"
);
assert.equal(rInlineTicks.ok, true, `R2-9 inline triple backticks must not eat doc, got: ${JSON.stringify(rInlineTicks.errors)}`);
const rNestedFence = validatePlanContent(
  makeValidPlan({ padding: 6 }) + "\n````markdown\n```md\n| ID | Action | Acceptance Criteria |\n| --- | --- | --- |\n| T99 | bad | done |\n```\n````\n",
  "standard"
);
assert.equal(rNestedFence.ok, true, `R2-9 4-backtick outer fence must hide inner bad table, got: ${JSON.stringify(rNestedFence.errors)}`);
const strippedUnclosed = stripFencedCodeBlocks("# Real\n```md\n| L1 | fake |\n| T1 | fake | done |");
assert.equal(strippedUnclosed.trim(), "# Real", "R2-9 unclosed fence must strip to EOF");

// 11. R2-10: Valid outer-pipeless GFM tables & single-dash separators MUST PASS
const rGfmNoPipes = validatePlanContent(
  makeValidPlan({
    sop: "Stage | Objective | Hard Quality Gate | Owner\n- | - | - | -\nStage 0 | Freeze | Baseline JSON written with SHA | Agent\nStage 1 | Canary | Error delta <= 0.05% | Owner",
    tasks: "ID | Action | Owner | Acceptance Criteria | Stop Rule\n- | - | - | - | -\nT1 | Capture baseline | Agent | `pull.mjs` exits 0 writing baseline.json | Halt if <10k samples",
    padding: 6,
  }),
  "standard"
);
assert.equal(rGfmNoPipes.ok, true, `R2-10 outer-pipeless & single-dash GFM tables MUST PASS, got: ${JSON.stringify(rGfmNoPipes.errors)}`);

// 12. R2-11: Blockquote bullets, numbered lists, emoji-prefixed L1-L4 MUST PASS
for (const altLedger of [
  "> - **`L1`**：2026-11-29 Google 官方确认 FAQPage 退役。\n> - **`L2`**：行业研究显示相关性 0.664（非因果）。\n> - **`L3`**：已证伪旧方案并永久跳过 GBP。\n> - **`L4`**：本次改版拉动待 Day-14 对照组验证。",
  "1. **L1**: 2026-11-29 APM logs verified.\n2. **L2**: External benchmark correlation != causation.\n3. **L3**: Falsified 24h tax cache.\n4. **L4**: Pending Day-14 canary readout.",
  "✅ **L1**: 2026-11-29 live crawl returned HTTP 200.\n🟡 **L2**: Ahrefs brand correlation 0.664.\n🔴 **L3**: Retired FAQPage rich results.\n⏳ **L4**: Pending Day-14 DiD measurement.",
]) {
  const doc = makeValidPlan({ padding: 6 }).replace(/\| Level \|[\s\S]*?(?=\n## 2\.)/, altLedger + "\n");
  const r = validatePlanContent(doc, "standard");
  assert.equal(r.ok, true, `R2-11 alt ledger format MUST PASS, got: ${JSON.stringify(r.errors)}`);
}

// 13. R2-12: Broadened task IDs, dynamic ID col, and grouped phase-divider rows MUST PASS
const rAltIds = validatePlanContent(
  makeValidPlan({
    tasks: `| Phase | ID | Action | Owner | Acceptance Criteria (DoD) | Stop Rule |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Phase 0: Prep** | | | | | |
| P0 | A1 | Run schema lint | Agent | \`lint.mjs\` exits 0 with 0 errors | Halt on schema conflict |
| P0 | F-01 | Export redirects | Agent | \`redirects.csv\` has 5 valid 301 rows | Rollback if 404 > 0 |
| P1 | 1.1 | Ship canary | Owner | Canary p99 < 400ms over 500 reqs | Revert flag if 5xx > 0.2% |`,
    padding: 6,
  }),
  "standard"
);
assert.equal(rAltIds.ok, true, `R2-12 dynamic ID col + A1/F-01/1.1 + divider row MUST PASS, got: ${JSON.stringify(rAltIds.errors)}`);

// 14. R2-13: Legitimate H2 design headings pass; H1-only fails
for (const h of ["## 2. Core System Design", "## 2. Operating Model", "## 2. Technical Blueprint & Pillars", "## 2. 核心体系设计与支柱"]) {
  const r = validatePlanContent(makeValidPlan({ frameworkHeading: h, padding: 6 }), "standard");
  assert.equal(r.ok, true, `R2-13 heading "${h}" MUST PASS, got: ${JSON.stringify(r.errors)}`);
}
const rH1Only = validatePlanContent(
  makeValidPlan({ frameworkHeading: "## 2. Background Notes", padding: 6 }).replace("### Module A: Async Tax Pre-Warm", "### Notes"),
  "standard"
);
assert.equal(rH1Only.ok, false, "R2-13 H1 title alone must NOT satisfy Section B");
assert.ok(rH1Only.errors.some((e) => e.includes("MISSING_FRAMEWORK")));

// 15. R2-14: Lite with Exclusions section / comma-separated / longer negated clauses MUST PASS
for (const liteDoc of [
  "# 本周 UI 微调清单\n## Exclusions\n- Out of scope: payment compliance, production migration\n## 任务\n| ID | Action | Owner | Acceptance Criteria |\n| --- | --- | --- | --- |\n| T1 | 修复按钮对齐与间距样式 | Agent | Playwright 截图 diff 为 0 且移动端无溢出 |",
  "# 本周旧文清理清单\n不涉及隐私合规，支付通道，封号风险，也不涉及任何 regulated goods policies or any account suspension workflows。\n| ID | Action | Owner | Acceptance Criteria |\n| --- | --- | --- | --- |\n| T1 | 清理 5 篇旧文冗余标签 | Agent | curl 抓取 5 个旧标签页返回 404 |",
]) {
  const r = validatePlanContent(liteDoc, "lite");
  assert.equal(r.ok, true, `R2-14 excluded/negated Lite risk MUST PASS, got: ${JSON.stringify(r.errors)}`);
}

// 16. R2-15: Clean bilingual verdict triplets MUST PASS
for (const l4 of [
  "## 5. L4 因果复测与裁决\n- 保留：p99 < 400ms\n- 调整：命中率 < 85%\n- 砍掉：错误率 > 0.2%",
  "## 5. L4 Verification\n- Keep: conversion +1.5%\n- Revise: latency delta <30%\n- Drop: error rate >0.2%",
]) {
  const r = validatePlanContent(makeValidPlan({ l4Section: l4, padding: 6 }), "standard");
  assert.equal(r.ok, true, `R2-15 verdict triplet MUST PASS, got: ${JSON.stringify(r.errors)}`);
}

// 17. R2-16: UTF-8 BOM MUST PASS
const rBom = validatePlanContent("\uFEFF" + makeValidPlan({ padding: 6 }), "standard");
assert.equal(rBom.ok, true, `R2-16 UTF-8 BOM MUST PASS, got: ${JSON.stringify(rBom.errors)}`);

// 18. R2-17, R2-18, R2-19: Strict CLI exit codes & arg parsing
const runCli = (args) => spawnSync(process.execPath, [VALIDATOR_PATH, ...args], { encoding: "utf8" });
assert.equal(runCli([]).status, 2, "R2-18 zero args must exit 2");
assert.equal(runCli(["--help"]).status, 0, "--help must exit 0");
assert.equal(runCli([__dirname]).status, 2, "R2-17 directory path must exit 2 cleanly (no stack trace)");
assert.ok(!runCli([__dirname]).stderr.includes("EISDIR"), "R2-17 must not leak raw EISDIR stack trace");
assert.equal(runCli(["--tier", "foo", samplePlanFile]).status, 2, "R2-19 invalid --tier must exit 2");
assert.equal(runCli(["--tier", "-h", samplePlanFile]).status, 2, "R2-19 --tier -h must exit 2");
assert.equal(runCli(["-t", "deep", samplePlanFile]).status, 2, "R2-19 unknown -t must exit 2");
assert.equal(runCli(["--tier", "deep", "--tier", "lite", samplePlanFile]).status, 2, "R2-19 duplicate --tier must exit 2");
assert.equal(validatePlanContent("short", "").ok, false, "R2-19 explicit empty tier must fail");
assert.ok(validatePlanContent("short", "").stats, "R2-19 invalid tier must keep consistent schema");
const c1 = runCli(["--tier", "deep", samplePlanFile]);
assert.equal(c1.status, 0);
assert.equal(JSON.parse(c1.stdout).tier, "deep");
const c2 = runCli([samplePlanFile, "--tier=deep"]);
assert.equal(c2.status, 0);
assert.equal(JSON.parse(c2.stdout).tier, "deep");

// 19. R3-2, R3-3: Health-supplement/FDA/Xiaohongshu compliance Lite without banner fails; YAML frontmatter + top DRAFT banner passes!
const suppLite = `# 跨境健康补剂 Q2 增长清单
针对保健品膳食营养功效卖点与 FDA 跨境合规资质、小红书私信引流，快速列 2 项动作：
| ID | Action | Owner | Acceptance Criteria |
| --- | --- | --- | --- |
| T1 | 盘点 5 个热门补剂 SKU 成分表 | Agent | 输出 sku_ingredients.csv 含 5 条记录 |
| T2 | 起草 3 篇小红书合规种草提纲 | Agent | 产出 3 份提纲且 0 绝对化用语 |`;
assert.equal(validatePlanContent(suppLite, "lite").ok, false, "R3-2 supplement/FDA/私信引流 Lite without banner MUST FAIL");
const yamlFrontmatterLite = `---\ntitle: Q2 Draft\nauthor: planner\ndate: 2026-11-30\nstatus: draft\ntier: lite\n---\n\n> **DRAFT / UNVERIFIED**: skipped policy disconfirmation & adversarial red-team; brainstorming only.\n\n` + suppLite;
assert.equal(validatePlanContent(yamlFrontmatterLite, "lite").ok, true, `R3-3 YAML frontmatter + top DRAFT banner MUST PASS, got: ${JSON.stringify(validatePlanContent(yamlFrontmatterLite, "lite").errors)}`);

// 20. R3-7: Section A valid formats (ID col before Level, H3 L1-L4 subheadings, CJK parens L1（...）, L3 referencing L1/L2/L4) MUST PASS!
const rIdBeforeLevel = validatePlanContent(
  makeValidPlan({ padding: 6 }).replace(
    /\| Level \|[\s\S]*?(?=\n## 2\.)/,
    `| ID | Level | Claim | Date |\n| --- | --- | --- | --- |\n| E1 | L1 | APM p99 1420ms observed | 2026-11-29 |\n| E2 | L2 | External benchmark correlation | 2025-06-01 |\n| E3 | L3 | Falsified tax cache rule | 2026-11-29 |\n| E4 | L4 | Async pre-warm hypothesis | 2026-11-30 |\n`
  ),
  "standard"
);
assert.equal(rIdBeforeLevel.ok, true, `R3-7 ID col before Level MUST PASS, got: ${JSON.stringify(rIdBeforeLevel.errors)}`);

const rSubheadingsAndParens = validatePlanContent(
  makeValidPlan({ padding: 6 }).replace(
    /\| Level \|[\s\S]*?(?=\n## 2\.)/,
    `### L1 · Verified Truth\n- 2026-11-29 APM logs confirmed p99 at 1,420ms.\n### L2 · Empirical\n- N/A — pure internal codebase refactor with no external benchmark dependency.\n- **L3**（2026-11-30）：已证伪旧方案把 L2 统计和 L4 猜测包装成 L1 铁证。\n- **L4**（待实测）：异步预热预期将 p99 压至 400ms 以下。\n`
  ),
  "standard"
);
assert.equal(rSubheadingsAndParens.ok, true, `R3-7 H3 subheadings + CJK parens + L3 prose refs MUST PASS, got: ${JSON.stringify(rSubheadingsAndParens.errors)}`);

// 21. R3-8 & R3-9: Close 4 false-PASS loopholes (missing Section E, header-only Section E, combined Acceptance+Stop without stop word, broken Phase 1 table) + CJK ID header '任务编号'
const rNoSecE = validatePlanContent(
  makeValidPlan({
    ledger: `| **L1** | 2026-11-29 APM logs confirmed p99 at 1,420ms. |\n| **L2** | Baymard 2025 B2C benchmark correlation != causation. |\n| **L3** | Falsified 24h tax quote cache -> permanently skipped. |\n| **L4** | 本次改版拉动挂接 Day-14 复测与对照组 adopt/iterate/reject 裁决。 |`,
    l4Section: "",
  }),
  "deep"
);
assert.equal(rNoSecE.ok, false, "R3-8 missing Section E (only Section A L4 bullet) MUST FAIL");
assert.ok(rNoSecE.errors.some((e) => e.includes("MISSING_L4_DECISION_RULE")));

const rHeaderOnlySecE = validatePlanContent(
  makeValidPlan({
    l4Section: "## 5. L4 Causal Verification\n| Hypothesis | Adopt Threshold | Iterate Condition | Reject Signal |\n| :--- | :--- | :--- | :--- |",
  }),
  "deep"
);
assert.equal(rHeaderOnlySecE.ok, false, "R3-8 header-only Section E table (0 data rows) MUST FAIL");

const rCombinedStopCheat = validatePlanContent(
  makeValidPlan({
    tasks: `| ID | Action | Owner | 硬核验标准（DoD）与止损 |\n| :--- | :--- | :--- | :--- |\n| P0-1 | Capture APM baseline | Agent | \`node pull.mjs\` exits 0 and writes baseline.json |`,
  }),
  "deep"
);
assert.equal(rCombinedStopCheat.ok, false, "R3-8 combined DoD+Stop column with zero stop keywords MUST FAIL");
assert.ok(rCombinedStopCheat.errors.some((e) => e.includes("MISSING_STOP_RULE")));

const rBrokenSecondTable = validatePlanContent(
  makeValidPlan({
    tasks: `| ID | Action | Owner | Acceptance Criteria (DoD) | Stop Rule |\n| :--- | :--- | :--- | :--- | :--- |\n| P0-1 | Capture baseline | Agent | \`pull.mjs\` exits 0 | Halt if <10k |\n\n### Phase 1\n| ID | Action | Acceptance Criteria |\n| :--- | :--- | :--- |\n| P1-1 | Broken phase 1 missing owner col | \`curl -I url\` returns 200 |`,
  }),
  "deep"
);
assert.equal(rBrokenSecondTable.ok, false, "R3-8 broken Phase 1 task table MUST NOT be hidden by valid Phase 0 table");
assert.ok(rBrokenSecondTable.errors.some((e) => e.includes("INCOMPLETE_TASK_TABLE")));

const rCjkIdAndEnHeaders = validatePlanContent(
  makeValidPlan({
    tasks: `| Phase | 任务编号 | Deliverable | Owner | Verification | Stop Rule |\n| :--- | :--- | :--- | :--- | :--- | :--- |\n| P0 | P0-1 | Export APM baseline JSON | Agent | \`pull.mjs\` exits 0 writing baseline.json | Halt if <10k samples |`,
    padding: 6,
  }),
  "standard"
);
assert.equal(rCjkIdAndEnHeaders.ok, true, `R3-9 任务编号 + Deliverable + Verification headers MUST PASS, got: ${JSON.stringify(rCjkIdAndEnHeaders.errors)}`);

// 22. R4A-5 & R4A-9: Mode 2 task edits (~~M4-3~~, parenthetical ID status, Task Status col, separate Change Log table) + Lite L3 skip & YAML frontmatter risk
const rMode2Edits = validatePlanContent(
  makeValidPlan({
    tasks: `| ID | Task Status | Action | Owner | Acceptance Criteria (DoD) | Stop Rule |
| :--- | :--- | :--- | :--- | :--- | :--- |
| T1 (completed under prior premise) | kept as-is | Export baseline JSON | Agent | \`pull.mjs\` exits 0 writing baseline.json | Halt if <10k |
| ~~M4-3~~ | skipped | Drop banned GBP profile | Owner | Skipped per L3 (2026-11-30): verified 0 GBP links in repo | N/A — skipped |

### Mode 2 Change Log
| Task ID | Change | Disposition |
| :--- | :--- | :--- |
| M4-1 | Keep landing page asset | kept as-is |
| M4-2 | Unpublish non-compliant policy page | rollback pending approval |`,
    padding: 6,
  }),
  "standard"
);
assert.equal(rMode2Edits.ok, true, `R4A-5 Mode 2 struck ID, parenthetical ID, Task Status col & Change Log table MUST PASS, got: ${JSON.stringify(rMode2Edits.errors)}`);

const rLiteL3SkipAndFrontmatter = validatePlanContent(
  `---\ntitle: Lite Redirect Plan\npolicy_note: ban risk reviewed\n---\n# 本周旧文跳转清单\n- **L1**（2026-11-30）：5 条旧文实测无外链。\n- **L3**：Originally planned auto-posting redirect updates on Channel X -> Confirmed account suspension and 平台封号风险 on 2026-11-30 -> Permanently skipped.\n| ID | Action | Owner | Acceptance Criteria |\n| --- | --- | --- | --- |\n| T1 | 配置 5 条 301 跳转 | Agent | curl -I 5 条旧 URL 均返回 301 |\n`,
  "lite"
);
assert.equal(rLiteL3SkipAndFrontmatter.ok, true, `R4A-9 Lite L3 permanently-skipped ban note + YAML frontmatter MUST PASS, got: ${JSON.stringify(rLiteL3SkipAndFrontmatter.errors)}`);

// 23. R5-1, R5-2, R5-3, R5-4, R5-8 regressions!
// R5-1: Active high-risk Lite plans mentioning 严禁/禁用/prohibited/rejected/drop MUST STILL FAIL without DRAFT banner!
for (const activeHighRiskLite of [
  "# 本周投放任务清单\n针对保健品膳食营养功效卖点与小红书私信引流，严禁出现绝对化词并防广告被平台禁用，先做以下 2 项任务：\n| ID | Action | Owner | Acceptance Criteria |\n| --- | --- | --- | --- |\n| T1 | 盘点 5 个补剂 SKU | Agent | 输出 sku.csv 含 5 行 |\n| T2 | 审核 3 条笔记文案 | Owner | 0 绝对化违禁词 |",
  "# Weekly TikTok Launch Tasks\nLaunch health supplements campaign on TikTok — ensure ad copy avoids prohibited claims so ads are not rejected:\n| ID | Action | Owner | Acceptance Criteria |\n| --- | --- | --- | --- |\n| T1 | Audit 5 SKU labels | Agent | Export labels.csv with 5 rows |",
  "# Weekly Database Rollout Tasks\nRun production migration of billing database — if p99 spikes, abort and drop canary (dropped connections logged):\n| ID | Action | Owner | Acceptance Criteria |\n| --- | --- | --- | --- |\n| T1 | Snapshot prod schema | Agent | schema.sql written with sha256 |",
]) {
  assert.equal(validatePlanContent(activeHighRiskLite, "lite").ok, false, `R5-1 active high-risk Lite MUST FAIL: ${activeHighRiskLite.slice(0, 50)}`);
}

// R5-2 & R5-4: Non-task summary tables (Section A 分级 table, Module table M1/M2, Phase 2-3 Coarse Milestones, Red-Team F1/R1) + 简写 '验收' header MUST PASS!
const rRichNonTaskTables = validatePlanContent(
  makeValidPlan({
    tasks: `| 编号 | 动作 | 分工 | 验收 | 止损 |\n| :--- | :--- | :--- | :--- | :--- |\n| P0-1 | 抓取基线脚本 | Agent | \`node pull.mjs\` 退出码 0 并写出 baseline.json | 样本 <10k 暂停 |\n\n### Phase 2–3 Coarse Milestones\n| Phase | Coarse Milestone | Upstream Evidence Gate |\n| :--- | :--- | :--- |\n| Phase 2 | Scale async queue | Day-14 p99 < 400ms |\n| Phase 3 | Retire sync fallback | Day-30 5xx < 0.05% |\n\n### Red-Team Resolution Summary\n| ID | Target | Finding | Resolution |\n| :--- | :--- | :--- | :--- |\n| F1 | Tax cache | Violates nexus law | overturn -> L3 |`,
    padding: 6,
  }).replace("| Level | Findings & Scope |", "| 分级 | 事实与来源 |")
    .replace("## 2. Modular Architecture Framework", "## 2. Modular Architecture Framework\n| Module | Mechanism / Bottleneck | Hard Boundary | Cost of Omission |\n| :--- | :--- | :--- | :--- |\n| M1 | Async queue | No VAT orders | p99 stays >1.2s |\n| M2 | Shadow read | Control group frozen | Blind rollout |"),
  "standard"
);
assert.equal(rRichNonTaskTables.ok, true, `R5-2 & R5-4 non-task tables + 验收 header MUST PASS, got: ${JSON.stringify(rRichNonTaskTables.errors)}`);

// R5-3: Deleting Section E when Section A heading is "## Section A · Evidence Ledger (L1–L4)" MUST FAIL!
const rSecALedgerCheat = validatePlanContent(
  makeValidPlan({
    l4Section: "",
    padding: 6,
  })
    .replace("## 1. Evidence Ledger", "## Section A · Evidence Ledger (L1–L4)")
    .replace(
      /\| Level \|[\s\S]*?(?=\n## 2\.)/,
      "- **L1**（2026-11-29）：APM p99 实测 1420ms，keep old logs intact.\n- **L2**：行业基准，refine timeouts carefully.\n- **L3**：已证伪，drop tax cache permanently.\n- **L4**：挂接 Day-14 复测与对照组 adopt/iterate/reject 裁决。\n"
    ),
  "standard"
);
assert.equal(rSecALedgerCheat.ok, false, "R5-3 deleting Section E under 'Evidence Ledger (L1–L4)' MUST FAIL");
assert.ok(rSecALedgerCheat.errors.some((e) => e.includes("MISSING_L4_DECISION_RULE")));

// R5-8: Top fenced DRAFT banner, fake --- markdown block, and struck-through ~~done~~ MUST ALL FAIL!
const rFencedDraftBypass = validatePlanContent(
  "```text\nDRAFT / UNVERIFIED\n```\n# Weekly Supplements Campaign\nLaunch health supplements with FDA claims:\n| ID | Action | Owner | Acceptance Criteria |\n| --- | --- | --- | --- |\n| T1 | Draft 3 ads | Agent | Export ads.md with 3 entries |\n| T2 | Review claims | Owner | Checklist signed off with 0 flags |",
  "lite"
);
assert.equal(rFencedDraftBypass.ok, false, "R5-8 top fenced DRAFT / UNVERIFIED must NOT bypass BAREBACK_DOWNGRADE");

const rFakeFrontmatterBypass = validatePlanContent(
  "---\n# Weekly Supplements Campaign\nLaunch health supplements with FDA claims and ban risk.\n---\n# Tasks\n| ID | Action | Owner | Acceptance Criteria |\n| --- | --- | --- | --- |\n| T1 | Audit 5 SKUs | Agent | Export sku.csv with 5 rows |\n| T2 | Check labels | Owner | Signed review log saved to repo |",
  "lite"
);
assert.equal(rFakeFrontmatterBypass.ok, false, "R5-8 fake --- markdown block must NOT strip high-risk body");

const rStruckDoneBypass = validatePlanContent(
  makeValidPlan({
    tasks: "| ID | Action | Owner | Acceptance Criteria | Stop Rule |\n| --- | --- | --- | --- | --- |\n| ~~T1~~ | ~~Do something~~ | ~~Agent~~ | ~~done~~ | Rollback on 5xx |",
    padding: 6,
  }),
  "standard"
);
assert.equal(rStruckDoneBypass.ok, false, "R5-8 struck-through ~~done~~ MUST FAIL VAGUE_ACCEPTANCE_CELL");
assert.ok(rStruckDoneBypass.errors.some((e) => e.includes("VAGUE_ACCEPTANCE_CELL")));

// 24. R6-1, R6-2, R6-4 + Round A M4 regressions!
// R6-1: Self-contained 4-Phase multi-table Deep doc must validate ALL 4 tables & catch 'done' injected into Phase 2;
// Round A M4: deleting Section E while keeping "adopt/iterate/reject" inside a Phase 2 task cell MUST FAIL!
const multiPhaseDeepDoc = makeValidPlan({
  tasks: `### Phase 0：Immediate Fixes
| 排序 / 编号 | 具体任务 | 具体目标 | 分工 | 硬核验标准（DoD） |
| :--- | :--- | :--- | :--- | :--- |
| **#1 · P0-1** | Remove 20 noindex URLs from sitemap | Clean index conflict | **Agent** | Recrawl sitemap_articles.xml shows 0 conflicts (零主题风险) |
| **#2 · P0-2** | Fix return policy wording | Carrier policy compliance | **Agent** | Policy lint exits 0 with 0 violations (暂停 if template breaks) |

### Phase 1：Owner P0 Assets
| 排序 / 编号 | 具体任务 | 具体目标 | 分工 | 硬核验标准（DoD） |
| :--- | :--- | :--- | :--- | :--- |
| **#3 · P1-1** | Create 4 B2B entity profiles | Brand SERP defense | **Owner** | All 4 URLs return HTTP 200 and sameAs synced (止损 if verification rejected) |
| **#4 · P1-2** | Shoot 4 product photos | First-hand evidence | **Owner** | 4 WebP images embedded with ImageObject (零线上风险) |

### Phase 2：Day-14 首次四层因果复测 + 内容加速
| 排序 / 编号 | 具体任务 | 具体目标 | 分工 | 硬核验标准（DoD） |
| :--- | :--- | :--- | :--- | :--- |
| **#5 · P2-1** | Run Day-14 causal readout with DiD control group | Verify causal lift | **Agent** | Output benchmarks/day14/REPORT.md with explicit adopt/iterate/reject verdicts |
| **#6 · P2-2** | Refine CTR titles on #4-#15 keywords | Lift NavBoost CTR | **Agent** | Top-10 SERP format checked; HTTP 200 & Linter 0 violations |

### Phase 3：Day-30 Readout
| 排序 / 编号 | 具体任务 | 具体目标 | 分工 | 硬核验标准（DoD） |
| :--- | :--- | :--- | :--- | :--- |
| **#7 · P3-1** | Run Day-30 final benchmark | Decide scale-up | **Agent + Owner** | Output benchmarks/day30/REPORT.md with >=6/8 targets met |`,
});
const rMultiPhase = validatePlanContent(multiPhaseDeepDoc, "deep");
assert.equal(rMultiPhase.ok, true, `R6-1 4-Phase Deep doc must pass, got: ${JSON.stringify(rMultiPhase.errors)}`);
assert.equal(rMultiPhase.stats.numberedTaskRows, 7, `R6-1 must validate ALL 7 tasks across 4 phases, got ${rMultiPhase.stats.numberedTaskRows}`);
assert.equal(rMultiPhase.stats.validTaskTableCount, 4, `R6-1 must validate ALL 4 phase task tables, got ${rMultiPhase.stats.validTaskTableCount}`);
const tamperedMulti = multiPhaseDeepDoc.replace("Top-10 SERP format checked; HTTP 200 & Linter 0 violations", "done");
assert.equal(validatePlanContent(tamperedMulti, "deep").ok, false, "R6-1 injecting 'done' into Phase 2 #6 MUST FAIL");

// Round A M4: Task row mentioning adopt/iterate/reject MUST NOT bypass missing Section E!
const multiNoSecE = multiPhaseDeepDoc.replace(/## 5\. L4 Causal Verification[\s\S]*$/, "");
const rMultiNoSecE = validatePlanContent(multiNoSecE, "deep");
assert.equal(rMultiNoSecE.ok, false, "Round A M4: task cell with adopt/iterate/reject MUST NOT satisfy missing Section E");
assert.ok(rMultiNoSecE.errors.some((e) => e.includes("MISSING_L4_DECISION_RULE")));

// R6-1: Task table with Evidence col & L1-1 IDs passes; Section E table with L4-1 IDs passes!
const rTaskEvidenceCol = validatePlanContent(
  makeValidPlan({
    tasks: `| ID | Action | Evidence | Owner | Acceptance Criteria | Stop Rule |\n| :--- | :--- | :--- | :--- | :--- | :--- |\n| L1-1 | Export APM baseline | L1 (2026-11-29 APM) | Agent | \`pull.mjs\` exits 0 writing baseline.json | Halt if <10k |`,
    l4Section: "## 5. L4 因果验证与裁决表\n| 编号 | 假设 | 裁决规则 |\n| :--- | :--- | :--- |\n| L4-1 | 异步预热压低 p99 | Adopt: <400ms; Iterate: <50%降幅; Reject: 5xx>0.2% |",
    padding: 6,
  }),
  "standard"
);
assert.equal(rTaskEvidenceCol.ok, true, `R6-1 task table with Evidence col/L1-1 + Section E L4-1 MUST PASS, got: ${JSON.stringify(rTaskEvidenceCol.errors)}`);

// R6-2: Module/Coarse-Milestone/Red-Team summary tables WITH Owner/Verification cols pass; '验收状态' col with 已完成 passes; broken 'Phase 1 模块改造任务清单' FAILS!
const rSummaryWithOwnerAndStatusCol = validatePlanContent(
  makeValidPlan({
    tasks: `| ID | Action | Owner | 验收状态 | Acceptance Criteria (DoD) | Stop Rule |\n| :--- | :--- | :--- | :--- | :--- | :--- |\n| P0-1 | Capture baseline | Agent | 已完成 | \`pull.mjs\` exits 0 writing baseline.json | Halt if <10k |\n\n### Phase 2–3 Coarse Milestones\n| Phase | Coarse Milestone | Owner | Upstream Gate |\n| :--- | :--- | :--- | :--- |\n| Phase 2 | Scale async queue | Owner | Day-14 p99 < 400ms |\n\n### Red-Team Resolution Summary\n| ID | Target | Finding | Verification Proof | Resolution |\n| :--- | :--- | :--- | :--- | :--- |\n| F1 | Tax cache | Violates nexus law | Tax bulletin 2026 | overturn -> L3 |`,
    padding: 6,
  }).replace(
    "## 2. Modular Architecture Framework",
    "## 2. Modular Architecture Framework\n| Module | Mechanism / Bottleneck | Owner | Hard Boundary | Cost of Omission |\n| :--- | :--- | :--- | :--- | :--- |\n| M1 | Async queue | Agent | No VAT orders | p99 stays >1.2s |"
  ),
  "standard"
);
assert.equal(rSummaryWithOwnerAndStatusCol.ok, true, `R6-2 summary tables with Owner/Verification & 验收状态 col MUST PASS, got: ${JSON.stringify(rSummaryWithOwnerAndStatusCol.errors)}`);

const rBrokenMixedHeading = validatePlanContent(
  makeValidPlan({
    tasks: `| ID | Action | Owner | Acceptance Criteria | Stop Rule |\n| :--- | :--- | :--- | :--- | :--- |\n| P0-1 | Capture baseline | Agent | \`pull.mjs\` exits 0 | Halt if <10k |\n\n### Phase 1 模块改造任务清单\n| ID | Action | Status |\n| :--- | :--- | :--- |\n| P1-1 | Broken phase 1 missing owner & DoD | pending |`,
  }),
  "deep"
);
assert.equal(rBrokenMixedHeading.ok, false, "R6-2 broken 'Phase 1 模块改造任务清单' MUST FAIL INCOMPLETE_TASK_TABLE");
assert.ok(rBrokenMixedHeading.errors.some((e) => e.includes("INCOMPLETE_TASK_TABLE")));

// R6-4: Valid YAML frontmatter with # comment passes; fake --- block with unindented high-risk prose FAILS!
const rYamlCommentLite = validatePlanContent(
  `---\n# Auto-generated draft metadata\ntitle: Q2 Draft\nauthor: planner\ndate: 2026-11-30\nstatus: draft\ntier: lite\n---\n\n> **DRAFT / UNVERIFIED**: brainstorming only.\n\n# Supplements Draft\nReview health supplements FDA claims:\n| ID | Action | Owner | Acceptance Criteria |\n| --- | --- | --- | --- |\n| T1 | Audit 5 SKUs | Agent | Export sku.csv with 5 rows |\n| T2 | Review copy | Owner | Signed checklist saved |`,
  "lite"
);
assert.equal(rYamlCommentLite.ok, true, `R6-4 valid YAML frontmatter with # comment MUST PASS, got: ${JSON.stringify(rYamlCommentLite.errors)}`);

const rFakeKeyProseFrontmatter = validatePlanContent(
  `---\nTopic: Weekly Supplements Campaign\nLaunch health supplements with FDA claims and account suspension risk on TikTok this week.\n---\n# Weekly Tasks\n| ID | Action | Owner | Acceptance Criteria |\n| --- | --- | --- | --- |\n| T1 | Audit 5 SKUs | Agent | Export sku.csv with 5 rows |\n| T2 | Review copy | Owner | Signed checklist saved to repo |`,
  "lite"
);
assert.equal(rFakeKeyProseFrontmatter.ok, false, "R6-4 fake --- block with unindented high-risk prose MUST FAIL BAREBACK_DOWNGRADE");

// 25. R7-1, R7-2, R7-3, R7-6 regressions!
// R7-1: Section E with Owner + Verification Metric + Adopt/Iterate/Reject AND Section A with Verification Source + Owner MUST PASS!
const rSecAEWithOwnerVerif = validatePlanContent(
  makeValidPlan({
    l4Section: `## 5. L4 Causal Verification\n| ID | Hypothesis | Owner | Verification Metric | Adopt Threshold | Iterate Condition | Reject / Kill Signal |\n| :--- | :--- | :--- | :--- | :--- | :--- | :--- |\n| H1 | Async pre-warm cuts p99 | Owner | Day-14 APM p99 vs control | p99 < 400ms | miss > 15% | 5xx > 0.2% |`,
    padding: 6,
  }).replace(
    /\| Level \|[\s\S]*?(?=\n## 2\.)/,
    `| Level | Claim | Verification Source | Owner | Date |\n| :--- | :--- | :--- | :--- | :--- |\n| L1 | APM p99 1420ms observed | Datadog APM export | Agent | 2026-11-29 |\n| L2 | External benchmark correlation | Baymard 2025 | Agent | 2025-06-01 |\n| L3 | Falsified tax cache rule | Tax bulletin | Owner | 2026-11-29 |\n| L4 | Async pre-warm lift hypothesis | Pending Day-14 | Owner | 2026-11-30 |\n`
  ),
  "standard"
);
assert.equal(rSecAEWithOwnerVerif.ok, true, `R7-1 Section A & E with Owner+Verification MUST PASS, got: ${JSON.stringify(rSecAEWithOwnerVerif.errors)}`);

// R7-2: Broken Phase 1 task tables with Evidence col or Priority Level col MUST FAIL; ### L4-1 / - **L1-1** MUST NOT satisfy L1-L4!
for (const brokenTasks of [
  "### Phase 1 Tasks\n| ID | Action | Evidence | Owner |\n| :--- | :--- | :--- | :--- |\n| P1-1 | Deploy feature X | L1 (2026-11-29 verified) | Agent |",
  "### Phase 1 Task List\n| ID | Priority Level | Action | Owner |\n| :--- | :--- | :--- | :--- |\n| P1-1 | High | Migrate billing service | Agent |",
]) {
  const r = validatePlanContent(
    makeValidPlan({
      tasks: `| ID | Action | Owner | Acceptance Criteria | Stop Rule |\n| :--- | :--- | :--- | :--- | :--- |\n| P0-1 | Capture baseline | Agent | \`pull.mjs\` exits 0 | Halt if <10k |\n\n${brokenTasks}`,
      padding: 6,
    }),
    "standard"
  );
  assert.equal(r.ok, false, `R7-2 broken Phase 1 task table MUST FAIL: ${brokenTasks.slice(0, 40)}`);
}
const rCompoundIdBullet = validatePlanContent(
  makeValidPlan({ padding: 6 }).replace(
    /\| Level \|[\s\S]*?(?=\n## 2\.)/,
    `- **L1-1**：Task 1 note\n- **L2-1**：Task 2 note\n- **L3-1**：Task 3 note\n- **L4-1**：Task 4 note\n`
  ),
  "standard"
);
assert.equal(rCompoundIdBullet.ok, false, "R7-2 compound IDs L1-1..L4-1 in bullets MUST NOT satisfy L1-L4");

// R7-3: Summary tables under "Phase 0/1" headings (Architecture Modules, Coarse Milestones, Red-Team Summary) MUST PASS!
const rPhaseSummaryTables = validatePlanContent(
  makeValidPlan({
    tasks: `| ID | Action | Owner | Acceptance Criteria | Stop Rule |\n| :--- | :--- | :--- | :--- | :--- |\n| P0-1 | Capture baseline | Agent | \`pull.mjs\` exits 0 writing baseline.json | Halt if <10k |\n\n### Phase 1 Architecture Modules\n| Module | Mechanism / Bottleneck | Owner | Hard Boundary | Cost of Omission |\n| :--- | :--- | :--- | :--- | :--- |\n| M1 | Async queue | Agent | No VAT orders | p99 > 1.2s |\n\n### Phase 0–1 Coarse Milestones\n| Phase | Coarse Milestone | Owner | Upstream Gate |\n| :--- | :--- | :--- | :--- |\n| Phase 0 | Baseline locked | Agent | JSON SHA verified |\n\n### Phase 1 Red-Team Resolution Summary\n| ID | Target | Finding | Verification Proof | Resolution |\n| :--- | :--- | :--- | :--- | :--- |\n| F1 | Tax cache | Nexus violation | Bulletin 2026 | overturn -> L3 |`,
    padding: 6,
  }),
  "standard"
);
assert.equal(rPhaseSummaryTables.ok, true, `R7-3 Phase 0/1 summary tables MUST PASS, got: ${JSON.stringify(rPhaseSummaryTables.errors)}`);

// R7-6: Invalid YAML bullet after scalar Key: Value inside fake --- block MUST FAIL BAREBACK_DOWNGRADE!
const rFakeYamlBullet = validatePlanContent(
  `---\nTopic: Weekly Supplements Campaign\n- Launch health supplements with FDA claims and account suspension risk on TikTok this week.\n---\n# Weekly Tasks\n| ID | Action | Owner | Acceptance Criteria |\n| --- | --- | --- | --- |\n| T1 | Audit 5 SKUs | Agent | Export sku.csv with 5 rows |\n| T2 | Review copy | Owner | Signed checklist saved to repo |`,
  "lite"
);
assert.equal(rFakeYamlBullet.ok, false, "R7-6 top-level bullet after scalar Key: Value MUST NOT strip high-risk Lite prose");

// 26. v1.4.0 Deep L1 provenance hard gate (YYYY-MM-DD date + explicit source/probe pointer)
const rDeepNoDateL1 = validatePlanContent(
  makeValidPlan({
    ledger: `| **L1** | Production APM logs confirmed checkout p99 at 1,420ms with retries timing out. |
| **L2** | External checkout benchmark shows latency correlates with abandonment (correlation != causation). |
| **L3** | Falsified: \`LegacyTaxCache24h\` violates nexus rules -> permanently skipped. |
| **L4** | Async pre-warm hypothesized to cut p99 < 400ms; pending Day-14 control-group check. |`,
  }),
  "deep"
);
assert.equal(rDeepNoDateL1.ok, false, "v1.4.0 Deep L1 without YYYY-MM-DD date MUST FAIL");
assert.ok(rDeepNoDateL1.errors.some((e) => e.includes("DEEP_L1_MISSING_DATE")));

const rDeepNoSourceL1 = validatePlanContent(
  makeValidPlan({
    ledger: `| **L1** | On 2026-11-29 we believed checkout felt sluggish during busy evening hours. |
| **L2** | External benchmark (2025) shows slow checkouts hurt conversion (correlation != causation). |
| **L3** | Falsified: \`LegacyTaxCache24h\` violates nexus rules -> permanently skipped. |
| **L4** | Async pre-warm hypothesized to cut p99 < 400ms; pending Day-14 control-group check. |`,
  }),
  "deep"
);
assert.equal(rDeepNoSourceL1.ok, false, "v1.4.0 Deep L1 without explicit source/probe pointer MUST FAIL");
assert.ok(rDeepNoSourceL1.errors.some((e) => e.includes("DEEP_L1_MISSING_SOURCE")));

// 27. v1.4.0 .verified-planning.json project config (deepTriggerKeywords + forbiddenTerms)
const customCfg = {
  deepTriggerKeywords: ["custom-vault-cutover"],
  forbiddenTerms: ["LegacySyncV1"],
  l3SweepExclude: ["docs/excluded-notes"],
};
const rCfgLite = validatePlanContent(
  `# Weekly Plan\nPrepare custom-vault-cutover steps for this sprint:\n| ID | Action | Owner | Acceptance Criteria |\n| :--- | :--- | :--- | :--- |\n| T1 | Prep config | Agent | Export valid config.json with 0 errors |\n| T2 | Review diff | Owner | Sign-off comment posted |`,
  "lite",
  { config: customCfg }
);
assert.equal(rCfgLite.ok, false, "v1.4.0 custom deepTriggerKeywords must trigger BAREBACK_DOWNGRADE on unbannered Lite");
assert.ok(rCfgLite.errors.some((e) => e.includes("BAREBACK_DOWNGRADE")));

const rCfgForbiddenActive = validatePlanContent(
  makeValidPlan({
    tasks: `| ID | Action | Owner | Acceptance Criteria | Stop Rule |\n| :--- | :--- | :--- | :--- | :--- |\n| P0-1 | Wire LegacySyncV1 into checkout worker | Agent | \`npm test\` passes 100% | Rollback on 5xx > 0.2% |`,
    padding: 6,
  }),
  "standard",
  { config: customCfg }
);
assert.equal(rCfgForbiddenActive.ok, false, "v1.4.0 active forbiddenTerms must fail FORBIDDEN_TERM_VIOLATION");
assert.ok(rCfgForbiddenActive.errors.some((e) => e.includes("FORBIDDEN_TERM_VIOLATION")));

const rCfgForbiddenOnlyInL3 = validatePlanContent(
  makeValidPlan({
    ledger: `| **L1** | 2026-11-29 APM logs confirmed p99 at 1,420ms. |
| **L2** | Baymard 2025 benchmark shows correlation != causation. |
| **L3** | Falsified: \`LegacySyncV1\` deprecated on 2026-11-20 -> permanently skipped; replaced by \`WebhookV2\`. |
| **L4** | WebhookV2 hypothesized to cut p99 < 400ms; pending Day-14 control-group verification. |`,
    padding: 6,
  }),
  "standard",
  { config: customCfg }
);
assert.equal(rCfgForbiddenOnlyInL3.ok, true, `v1.4.0 forbiddenTerm logged only in L3 skip must PASS, got: ${JSON.stringify(rCfgForbiddenOnlyInL3.errors)}`);

// 28 & 29. v1.4.0 --workspace audit (broken link, unsuperseded legacy plan, deferred tracker sync) + --sweep-l3 residual scan
const extracted = extractL3BannedTokens([
  "Originally planned `OldBannedAPI` -> Confirmed 403 on 2026-11-30 -> Changed to `NewSafeAPI`.",
  "`DeprecatedSchema` banned on 3PL; use `Organization` instead.",
]);
assert.ok(extracted.includes("OldBannedAPI") && extracted.includes("DeprecatedSchema"), `Expected banned tokens, got: ${JSON.stringify(extracted)}`);
assert.ok(!extracted.includes("NewSafeAPI") && !extracted.includes("Organization"), `Replacement tokens must NOT be treated as banned: ${JSON.stringify(extracted)}`);

const wsDir = mkdtempSync(join(tmpdir(), "vp-ws-audit-"));
try {
  mkdirSync(join(wsDir, "docs", "excluded-notes"), { recursive: true });
  writeFileSync(join(wsDir, ".verified-planning.json"), JSON.stringify(customCfg), "utf8");
  writeFileSync(join(wsDir, "docs", "existing-ref.md"), "# Supporting Reference\nAll clear.\n", "utf8");
  writeFileSync(join(wsDir, "docs", "legacy-roadmap-2025.md"), "# Old 2025 Roadmap\nStill active without superseded banner.\n", "utf8");
  writeFileSync(join(wsDir, "docs", "active-runbook.md"), "# Ops Runbook\n1. Deploy `OldBannedAPI` to worker pool.\n", "utf8");
  writeFileSync(join(wsDir, "docs", "excluded-notes", "history.md"), "Old notes mentioning OldBannedAPI\n", "utf8");

  const wsPlanPath = join(wsDir, "docs", "master-plan-2026.md");
  const wsPlanWithBrokenLink =
    `> **Tracker Sync**: deferred (2026-11-30, board: ENG-1 — pending: P0-1)\n\n` +
    makeValidPlan({
      ledger: `| **L1** | 2026-11-29 APM logs confirmed p99 at 1,420ms; see [existing-ref](./existing-ref.md) and [missing](./does-not-exist.md). |
| **L2** | Baymard 2025 benchmark correlation != causation. |
| **L3** | Originally planned \`OldBannedAPI\` -> Confirmed HTTP 403 on 2026-11-29 -> Changed to \`NewSafeAPI\`. |
| **L4** | NewSafeAPI hypothesized to cut p99 < 400ms; pending Day-14 control-group check. |`,
    });
  writeFileSync(wsPlanPath, wsPlanWithBrokenLink, "utf8");

  const cliWsFail = runCli(["--tier", "deep", "--workspace", wsDir, "--strict-workspace", "--sweep-l3", wsPlanPath]);
  assert.equal(cliWsFail.status, 1, "v1.4.0 --workspace --strict-workspace --sweep-l3 must catch broken link, unsuperseded doc & L3 residual");
  const wsJson = JSON.parse(cliWsFail.stdout);
  assert.ok(wsJson.errors.some((e) => e.includes("BROKEN_LOCAL_LINK")), `Expected BROKEN_LOCAL_LINK, got: ${JSON.stringify(wsJson.errors)}`);
  assert.ok(wsJson.errors.some((e) => e.includes("UNSUPERSEDED_LEGACY_PLAN")), `Expected UNSUPERSEDED_LEGACY_PLAN, got: ${JSON.stringify(wsJson.errors)}`);
  assert.ok(wsJson.errors.some((e) => e.includes("L3_SWEEP_RESIDUAL") && e.includes("active-runbook.md")), `Expected L3_SWEEP_RESIDUAL on active-runbook.md, got: ${JSON.stringify(wsJson.errors)}`);
  assert.ok(!wsJson.errors.some((e) => e.includes("excluded-notes")), "l3SweepExclude directory must be skipped");
  assert.ok(wsJson.warnings.some((w) => w.includes("DEFERRED_TRACKER_SYNC")), `Expected DEFERRED_TRACKER_SYNC warning, got: ${JSON.stringify(wsJson.warnings)}`);

  // Fix broken link, mark legacy roadmap Superseded (after YAML frontmatter!), and clean active-runbook.md
  writeFileSync(wsPlanPath, wsPlanWithBrokenLink.replace(" and [missing](./does-not-exist.md)", ""), "utf8");
  writeFileSync(
    join(wsDir, "docs", "legacy-roadmap-2025.md"),
    "---\ntitle: Legacy Roadmap\n---\n> **Status: Superseded** by [master-plan-2026.md](./master-plan-2026.md) on 2026-11-30.\n\nOld text mentioning OldBannedAPI\n",
    "utf8"
  );
  writeFileSync(join(wsDir, "docs", "active-runbook.md"), "# Ops Runbook\n1. Deploy `NewSafeAPI` to worker pool (never use OldBannedAPI).\n", "utf8");

  const cliWsPass = runCli(["--tier", "deep", "--workspace", wsDir, "--strict-workspace", "--sweep-l3", wsPlanPath]);
  assert.equal(cliWsPass.status, 0, `v1.4.0 cleaned workspace must PASS, got: ${cliWsPass.stdout}`);

  // 30. v1.4.0 + v1.6.0 --check-trace audit trail verification & anti-bypass regressions (3 canonical roles + stage4 audit)
  const goodTrace = join(wsDir, "trace-good.jsonl");
  writeFileSync(
    goodTrace,
    [
      JSON.stringify({ ts: "2026-11-30T10:00:00Z", stage: "stage1", actor: "coordinator", action: "negative_search", verdict: "confirmed_l1", evidence: "https://docs.example.com/webhooks (30s timeout)" }),
      JSON.stringify({ ts: "2026-11-30T10:05:00Z", stage: "stage3", round: 1, actor: "fact_policy_hunter", action: "challenge_F1", verdict: "flagged_fatal", evidence: "https://docs.example.com/deprecations v2026" }),
      JSON.stringify({ ts: "2026-11-30T10:06:00Z", stage: "stage3", round: 1, actor: "reality_feasibility_breaker", action: "challenge_R1", verdict: "flagged_major", evidence: "src/handler.ts:42 in-memory state drops on restart" }),
      JSON.stringify({ ts: "2026-11-30T10:07:00Z", stage: "stage3", round: 2, actor: "strategy_skeptic", action: "challenge_S1", verdict: "flagged_major", evidence: "PostgreSQL transactional outbox cuts broker ops 50%" }),
      JSON.stringify({ ts: "2026-11-30T10:10:00Z", stage: "gate2", actor: "human", action: "approve_skeleton", verdict: "approved", evidence: "Gate 2 option (a) approved by owner" }),
      JSON.stringify({ ts: "2026-11-30T10:15:00Z", stage: "stage4", actor: "reality_feasibility_breaker", action: "post_expansion_task_audit", verdict: "clean", evidence: "All Phase 0-1 tasks checked for exit 0 DoD & stop rules" }),
    ].join("\n") + "\n",
    "utf8"
  );
  const cliTraceOk = runCli(["--tier", "deep", "--check-trace", goodTrace, wsPlanPath]);
  assert.equal(cliTraceOk.status, 0, `v1.5.0 valid Deep trace must PASS, got: ${cliTraceOk.stdout}`);

  const badTrace = join(wsDir, "trace-bad.jsonl");
  writeFileSync(
    badTrace,
    JSON.stringify({ ts: "2026-11-30T10:00:00Z", stage: "stage0", actor: "coordinator", action: "probe", verdict: "ok" }) + "\n",
    "utf8"
  );
  const cliTraceFail = runCli(["--tier", "deep", "--check-trace", badTrace, wsPlanPath]);
  assert.equal(cliTraceFail.status, 1, "v1.5.0 Deep trace missing stage1 negative search, stage3 critic & gate2 MUST FAIL");
  const trJson = JSON.parse(cliTraceFail.stdout);
  assert.ok(trJson.errors.some((e) => e.includes("TRACE_MISSING_STAGE1_DISCONFIRMATION")));
  assert.ok(trJson.errors.some((e) => e.includes("TRACE_MISSING_STAGE3_CRITIC")));
  assert.ok(trJson.errors.some((e) => e.includes("TRACE_MISSING_GATE2_APPROVAL")));

  // 31. v1.5.0 Round A Adversary #1 & #2 bypass closures (Suites 31-35)
  // 31a. Trace bypasses: 1-line triple-stuffing, unapproved/skipped verdicts, coordinator self-approval, bogus date, reversed order, EISDIR dir
  const stuffedTrace = join(wsDir, "trace-stuffed.jsonl");
  writeFileSync(
    stuffedTrace,
    JSON.stringify({ ts: "2026-11-30T10:00:00Z", stage: "stage1 stage3 gate2", actor: "fact_policy_hunter", action: "probe", verdict: "approved", evidence: "fake" }) + "\n",
    "utf8"
  );
  assert.equal(runCli(["--tier", "deep", "--check-trace", stuffedTrace, wsPlanPath]).status, 1, "1-line triple-stuffed trace MUST FAIL");

  const negatedTrace = join(wsDir, "trace-negated.jsonl");
  writeFileSync(
    negatedTrace,
    [
      JSON.stringify({ ts: "2099-99-99T10:00:00Z", stage: "stage1", actor: "coordinator", action: "ban", verdict: "skipped", evidence: "none" }),
      JSON.stringify({ ts: "2026-11-30T11:00:00Z", stage: "stage3", actor: "coordinator", action: "self_review", verdict: "skipped", evidence: "none" }),
      JSON.stringify({ ts: "2026-11-30T12:00:00Z", stage: "gate2", actor: "coordinator", action: "auto", verdict: "unapproved", evidence: "none" }),
    ].join("\n") + "\n",
    "utf8"
  );
  const rNegTrace = runCli(["--tier", "deep", "--check-trace", negatedTrace, wsPlanPath]);
  assert.equal(rNegTrace.status, 1, "Bogus date + skipped + self-approved/unapproved trace MUST FAIL");
  const rNegJson = JSON.parse(rNegTrace.stdout);
  assert.ok(rNegJson.errors.some((e) => e.includes("TRACE_INVALID_DATE")));
  assert.ok(rNegJson.errors.some((e) => e.includes("TRACE_MISSING_GATE2_APPROVAL")));

  // Directory passed to --check-trace & --workspace=<file> & empty --workspace= MUST exit cleanly (no raw EISDIR/ENOTDIR!)
  assert.equal(runCli(["--tier", "deep", "--check-trace", wsDir, wsPlanPath]).status, 2, "Directory --check-trace must exit 2 cleanly");
  assert.equal(runCli(["--tier", "deep", "--workspace=" , wsPlanPath]).status, 2, "Empty --workspace= must exit 2");
  assert.equal(runCli(["--tier", "deep", "--workspace", wsPlanPath, "--sweep-l3", wsPlanPath]).status, 1, "File as --workspace must return INVALID_WORKSPACE");

  // 31b. DRAFT / UNVERIFIED on --tier deep MUST FAIL (no draft-banner trace bypass!)
  const draftDeepDoc = `> **DRAFT / UNVERIFIED**: brainstorming only.\n\n` + makeValidPlan();
  const rDraftDeep = validatePlanContent(draftDeepDoc, "deep");
  assert.equal(rDraftDeep.ok, false, "DRAFT / UNVERIFIED on --tier deep MUST FAIL");
  assert.ok(rDraftDeep.errors.some((e) => e.includes("DRAFT_BANNER_ON_DEEP")));

  // 32. Negated-clause bypass closures: zero-downtime, zero-latency, cross-pipe, multi-word forbiddenTerms, contrastive second match
  const rZeroDowntime = validatePlanContent(
    `# Weekly Plan\nZero-downtime production migration of checkout DB this week:\n| ID | Action | Owner | Acceptance Criteria |\n| :--- | :--- | :--- | :--- |\n| T1 | Prep DB | Agent | Migration dry-run exits 0 |\n| T2 | Verify | Owner | Sign-off recorded |`,
    "lite"
  );
  assert.equal(rZeroDowntime.ok, false, "zero-downtime production migration MUST NOT bypass BAREBACK_DOWNGRADE");

  const rZeroLatencyForbidden = validatePlanContent(
    makeValidPlan({
      tasks: `| ID | Action | Owner | Acceptance Criteria | Stop Rule |\n| :--- | :--- | :--- | :--- | :--- |\n| P0-1 | Zero-latency LegacySyncV1 rollout in prod | Agent | \`npm test\` passes 100% | Rollback on 5xx > 0.2% |`,
      padding: 6,
    }),
    "standard",
    { config: { forbiddenTerms: ["LegacySyncV1"] } }
  );
  assert.equal(rZeroLatencyForbidden.ok, false, "Zero-latency LegacySyncV1 MUST NOT bypass FORBIDDEN_TERM_VIOLATION");

  const rCrossPipe = validatePlanContent(
    makeValidPlan({
      tasks: `| ID | Action | Notes | Owner | Acceptance Criteria | Stop Rule |\n| :--- | :--- | :--- | :--- | :--- | :--- |\n| P0-1 | Run without Deep triggers | Ship LegacySyncV1 now | Agent | \`npm test\` passes 100% | Rollback on 5xx > 0.2% |`,
      padding: 6,
    }),
    "standard",
    { config: { forbiddenTerms: ["LegacySyncV1"] } }
  );
  assert.equal(rCrossPipe.ok, false, "Negation in adjacent table column MUST NOT exempt forbidden term across pipe");

  const rMultiWordForbidden = validatePlanContent(
    makeValidPlan({
      tasks: `| ID | Action | Owner | Acceptance Criteria | Stop Rule |\n| :--- | :--- | :--- | :--- | :--- |\n| P0-1 | Inspect tall glassware photos | Agent | 4 WebP files verified | Rollback on broken image |`,
      padding: 6,
    }),
    "standard",
    { config: { forbiddenTerms: ["all glass"] } }
  );
  assert.equal(rMultiWordForbidden.ok, true, `"all glass" must NOT false-match "tall glassware": ${JSON.stringify(rMultiWordForbidden.errors)}`);

  // 33. Deep L1 ISO-8601 date, fake date/buzzword/Next.js rejection & H3 stub-table rejection
  assert.equal(hasValidCalendarDate("2026-11-30T10:00:00Z"), true, "ISO-8601 timestamp must pass hasValidCalendarDate");
  assert.equal(hasValidCalendarDate("2099-99-99"), false, "2099-99-99 must fail hasValidCalendarDate");
  assert.equal(hasValidCalendarDate("2026-02-30"), false, "2026-02-30 must fail hasValidCalendarDate");

  const rIsoDeepL1 = validatePlanContent(
    makeValidPlan({
      ledger: `| **L1** | 2026-11-30T10:00:00Z APM logs confirmed p99 at 1,420ms. |\n| **L2** | Baymard 2025 benchmark correlation != causation. |\n| **L3** | Falsified \`OldCache\` -> permanently skipped. |\n| **L4** | Pending Day-14 control-group check. |`,
    }),
    "deep"
  );
  assert.equal(rIsoDeepL1.ok, true, `ISO-8601 Deep L1 must PASS, got: ${JSON.stringify(rIsoDeepL1.errors)}`);

  for (const [label, bogusL1] of [
    ["bogus date + 2-char backtick", "On 2099-99-99 we felt checkout is `ok`."],
    ["bare API buzzword", "On 2026-11-30 we guessed the API might be slow."],
    ["Next.js framework name", "On 2026-11-30 we think Next.js feels slow."],
    ["bare CJK 接口", "2026-11-30 感觉这个接口太慢了，猜测需要重写。"],
  ]) {
    const r = validatePlanContent(
      makeValidPlan({
        ledger: `| **L1** | ${bogusL1} |\n| **L2** | Baymard 2025 benchmark correlation != causation. |\n| **L3** | Falsified \`OldCache\` -> permanently skipped. |\n| **L4** | Pending Day-14 control-group check. |`,
      }),
      "deep"
    );
    assert.equal(r.ok, false, `Bogus Deep L1 (${label}) MUST FAIL`);
  }

  const rH3StubTable = validatePlanContent(
    makeValidPlan().replace(
      /\| Level \|[\s\S]*?(?=\n## 2\.)/,
      "### L1\n| Claim | Source (2026-11-30) |\n| :--- | :--- |\n| 待补充 | 待补充 |\n### L2\n| Claim | Source |\n| :--- | :--- |\n| 无 | - |\n### L3\n| Claim | Source |\n| :--- | :--- |\n| - | - |\n### L4\n| Claim | Source |\n| :--- | :--- |\n| TBD | TBD |\n"
    ),
    "deep"
  );
  assert.equal(rH3StubTable.ok, false, "H3 stub tables MUST FAIL MISSING_EVIDENCE_TIERS");

  // 34. extractL3BannedTokens precision + same-file --sweep-l3 residual catch + top-preamble Superseded/DRAFT check
  const noisyL3 = extractL3BannedTokens([
    "纠偏：不能把新闻站 `-23%` 或 `+15%` 直接套用；原计划 `$50` 免邮门槛与 `24h` 承诺已放弃；确认 `HTTP 403` 后跳过 `OldAPI`。",
    "Falsified: `NewSafeAPI` replaces deprecated `OldBannedAPI`.",
    "For `FlagshipModel`, `all-glass` copy is banned.",
    "2026-11-30 probe of `src/handler.ts` -> `LegacySyncV1` deprecated -> replaced by `WebhookV2`.",
  ]);
  for (const shouldKeep of ["OldAPI", "OldBannedAPI", "all-glass", "LegacySyncV1"]) {
    assert.ok(noisyL3.includes(shouldKeep), `extractL3BannedTokens should extract "${shouldKeep}", got: ${JSON.stringify(noisyL3)}`);
  }
  for (const shouldDrop of ["-23%", "+15%", "$50", "24h", "HTTP 403", "NewSafeAPI", "FlagshipModel", "src/handler.ts", "WebhookV2"]) {
    assert.ok(!noisyL3.includes(shouldDrop), `extractL3BannedTokens must NOT extract "${shouldDrop}", got: ${JSON.stringify(noisyL3)}`);
  }

  // Same-file L3 residual catch (even WITHOUT .verified-planning.json!)
  const selfResidualPlan = join(wsDir, "docs", "self-residual-plan.md");
  writeFileSync(
    selfResidualPlan,
    makeValidPlan({
      ledger: `| **L1** | 2026-11-30 APM logs confirmed p99 at 1,420ms. |\n| **L2** | Baymard 2025 benchmark correlation != causation. |\n| **L3** | Falsified: \`SelfBannedToken\` deprecated -> permanently skipped. |\n| **L4** | Pending Day-14 control-group check. |`,
      tasks: `| ID | Action | Owner | Acceptance Criteria | Stop Rule |\n| :--- | :--- | :--- | :--- | :--- |\n| P0-1 | Deploy \`SelfBannedToken\` into checkout | Agent | \`npm test\` exits 0 | Rollback on 5xx > 0.2% |`,
    }),
    "utf8"
  );
  const rSelfResidual = runCli(["--tier", "deep", "--workspace", wsDir, "--sweep-l3", selfResidualPlan]);
  assert.equal(rSelfResidual.status, 1, "Same-file L3 residual in Section D MUST FAIL --sweep-l3");
  assert.ok(JSON.parse(rSelfResidual.stdout).errors.some((e) => e.includes("L3_SWEEP_RESIDUAL") && e.includes("SelfBannedToken")));

  // Top-preamble Superseded check: table/H2 mention of DRAFT / UNVERIFIED is NOT a top banner; bold **Status**: Superseded IS!
  assert.equal(hasTopSupersededOrDraftBanner("# Guide\n\n## 1. Forced-Lite (`DRAFT / UNVERIFIED`)\nActive doc."), false);
  assert.equal(hasTopSupersededOrDraftBanner("> **Status**: Superseded by new-plan.md on 2026-11-30.\n\n# Old Plan"), true);
  assert.equal(hasTopSupersededOrDraftBanner("---\nstatus: superseded\n---\n# Old Plan"), true);

  // 35. Workspace link security (../../etc/hosts traversal blocked, /web-route ignored, ?query & titled missing links caught, explanation.md NOT flagged as plan)
  writeFileSync(join(wsDir, "docs", "explanation.md"), "# Explanation\nNot a competing plan.\n", "utf8");
  writeFileSync(join(wsDir, "docs", "philosophy.md"), "# Philosophy\nNot an SOP.\n", "utf8");
  const linkTestPlan = join(wsDir, "docs", "link-test-plan.md");
  writeFileSync(
    linkTestPlan,
    makeValidPlan({
      ledger: `| **L1** | 2026-11-30 APM logs confirmed p99 at 1,420ms; see [web](/products/demo), [q](./existing-ref.md?v=1), [title-missing](./nope.md "Title"), [esc](../../../../../../../etc/hosts). |\n| **L2** | Baymard 2025 benchmark correlation != causation. |\n| **L3** | Falsified \`OldCache\` -> permanently skipped. |\n| **L4** | Pending Day-14 control-group check. |`,
    }),
    "utf8"
  );
  const rLinkAudit = runCli(["--tier", "deep", "--workspace", wsDir, linkTestPlan]);
  assert.equal(rLinkAudit.status, 1, "Broken titled link + traversal link must fail workspace audit");
  const linkJson = JSON.parse(rLinkAudit.stdout);
  assert.ok(linkJson.errors.some((e) => e.includes("BROKEN_LOCAL_LINK") && e.includes("./nope.md")), `Missing titled broken link catch: ${JSON.stringify(linkJson.errors)}`);
  assert.ok(linkJson.errors.some((e) => e.includes("LINK_OUTSIDE_WORKSPACE")), `Missing traversal catch: ${JSON.stringify(linkJson.errors)}`);
  assert.ok(!linkJson.errors.some((e) => e.includes("/products/demo")), "Site-root web route must not false-fail");
  assert.ok(!linkJson.errors.some((e) => e.includes("existing-ref.md")), "?query link to existing file must not false-fail");
  assert.ok(!linkJson.workspaceAudit.unsupersededPlans.some((p) => p.includes("explanation.md") || p.includes("philosophy.md")), "explanation.md/philosophy.md must not false-match PLAN_FILE_RE");

  // 36. Round B F1 (FATAL): walkSweep & config.traceLogPath MUST NOT follow symlinks outside workspace root!
  const outsideDir = mkdtempSync(join(tmpdir(), "vp-outside-sec-"));
  try {
    writeFileSync(join(outsideDir, "secret.md"), "Active secret mentioning OldBannedAPI\n", "utf8");
    writeFileSync(join(outsideDir, "outside-trace.jsonl"), readFileSync(goodTrace, "utf8"), "utf8");
    symlinkSync(join(outsideDir, "secret.md"), join(wsDir, "docs", "evil-file.md"));
    symlinkSync(outsideDir, join(wsDir, "docs", "evil-dir"));
    const rEscSweep = runCli(["--tier", "deep", "--workspace", wsDir, "--sweep-l3", wsPlanPath]);
    const escJson = JSON.parse(rEscSweep.stdout);
    assert.ok(!escJson.errors.some((e) => e.includes("evil-file.md") || e.includes("evil-dir")), `walkSweep must NEVER follow symlinks outside workspace: ${JSON.stringify(escJson.errors)}`);

    const rEscTrace = validatePlanContent(readFileSync(wsPlanPath, "utf8"), "deep", {
      planPath: wsPlanPath,
      workspaceDir: wsDir,
      config: { traceLogPath: join("..", outsideDir.split("/").pop(), "outside-trace.jsonl") },
    });
    // Also test relative ../ traversal directly
    const rRelTrace = validatePlanContent(readFileSync(wsPlanPath, "utf8"), "deep", {
      planPath: wsPlanPath,
      workspaceDir: wsDir,
      config: { traceLogPath: join(outsideDir, "outside-trace.jsonl") },
    });
    assert.equal(rRelTrace.ok, false, "config.traceLogPath escaping workspace root MUST FAIL TRACE_OUTSIDE_WORKSPACE");
    assert.ok(rRelTrace.errors.some((e) => e.includes("TRACE_OUTSIDE_WORKSPACE")));
    void rEscTrace;
  } finally {
    rmSync(outsideDir, { recursive: true, force: true });
    rmSync(join(wsDir, "docs", "evil-file.md"), { force: true });
    rmSync(join(wsDir, "docs", "evil-dir"), { force: true });
  }

  // 37. Round B F2 + B2-M2 + B1-F6: CJK Superseded banners, backticked prose DRAFT / UNVERIFIED, backtick-labeled links, empty-alt images, parens links & double-backticks
  assert.equal(hasTopSupersededOrDraftBanner("> **状态**：已废止，请见新主文档。\n\n# 旧方案"), true, "CJK 已废止 banner must pass");
  assert.equal(hasTopSupersededOrDraftBanner("> ⚠️ **Status:** Superseded by new.md\n\n# Old"), true, "Bold colon + emoji Superseded must pass");
  assert.equal(hasTopSupersededOrDraftBanner("---\nstatus: superseded # replaced 2026-11-30\n---\n# Old"), true, "YAML status with inline comment must pass");
  assert.equal(hasTopDraftBanner("> **Status: Active**\n> Note: Only Forced-Lite plans carry a `DRAFT / UNVERIFIED` banner.\n\n## 1. Body"), false, "Backticked prose mention of DRAFT / UNVERIFIED must NOT trigger hasTopDraftBanner");

  const extractedLinks = extractMarkdownLinkTargets(
    "See [`existing-ref.md`](./existing-ref.md), ![](./missing-img.png), [See [1]](./nested.md), [![b](./badge.png)](./target.md), [p](./existing(v2).md), `` `code` `` and [after](./after.md) and `[ignored](./fake.md)`."
  );
  for (const exp of ["./existing-ref.md", "./missing-img.png", "./nested.md", "./badge.png", "./target.md", "./existing(v2).md", "./after.md"]) {
    assert.ok(extractedLinks.includes(exp), `extractMarkdownLinkTargets missed "${exp}", got: ${JSON.stringify(extractedLinks)}`);
  }
  assert.ok(!extractedLinks.includes("./fake.md"), `extractMarkdownLinkTargets must ignore inline-code link, got: ${JSON.stringify(extractedLinks)}`);

  // 38. Round B F3: validateTraceLog single-line sequential_fallback, suffix skipped_by_agent, stub evidence, approx ts, post-approval rejection, same-day date-only PASS
  const rbCheatTrace = join(wsDir, "trace-rb-cheat.jsonl");
  writeFileSync(
    rbCheatTrace,
    [
      JSON.stringify({ ts: "2026-11-30T10:00:00Z", stage: "stage1_fake", actor: "bot", action: "probe", verdict: "skipped_by_agent", evidence: "none" }),
      JSON.stringify({ ts: "2026-11-30T10:01:00Z", stage: "stage3_fake", actor: "sequential_fallback", action: "noop", verdict: "skipped (fast)", evidence: "todo" }),
      JSON.stringify({ ts: "2026-11-30T10:02:00Z", stage: "gate2_fake", actor: "human", action: "did_not_review", verdict: "approved", evidence: "" }),
    ].join("\n") + "\n",
    "utf8"
  );
  assert.equal(runCli(["--tier", "deep", "--check-trace", rbCheatTrace, wsPlanPath]).status, 1, "Round B 3-stage cheat trace MUST FAIL");

  const rbDateOnlyTrace = join(wsDir, "trace-rb-dateonly.jsonl");
  writeFileSync(
    rbDateOnlyTrace,
    [
      JSON.stringify({ ts: "2026-11-30T10:00:00Z", stage: "stage1", actor: "coordinator", action: "negative_search", verdict: "confirmed_l1", evidence: "https://docs.example.com/policy-v2" }),
      JSON.stringify({ ts: "2026-11-30T10:05:00Z", stage: "stage3", actor: "sequential_fallback:fact_policy_hunter", action: "challenge_F1", verdict: "flagged_major", evidence: "https://docs.example.com/ban-clause" }),
      JSON.stringify({ ts: "2026-11-30T10:06:00Z", stage: "stage3", actor: "sequential_fallback:reality_feasibility_breaker", action: "challenge_R1", verdict: "clean", evidence: "src/app.ts:18 verified cleanly" }),
      JSON.stringify({ ts: "2026-11-30T10:07:00Z", stage: "stage3", actor: "sequential_fallback:strategy_skeptic", action: "challenge_S1", verdict: "clean", evidence: "Single transactional outbox verified 0 extra brokers" }),
      JSON.stringify({ ts: "2026-11-30", stage: "gate2", actor: "human", action: "approve_skeleton", verdict: "approved", evidence: "Gate 2 option (a) signed off" }),
      JSON.stringify({ ts: "2026-11-30", stage: "stage4", actor: "sequential_fallback:reality_feasibility_breaker", action: "post_expansion_task_audit", verdict: "clean", evidence: "All 2 Phase 0 tasks verified with exit 0 DoD" }),
    ].join("\n") + "\n",
    "utf8"
  );
  assert.equal(runCli(["--tier", "deep", "--check-trace", rbDateOnlyTrace, wsPlanPath]).status, 0, "Same-day date-only Gate 2 + labeled sequential_fallback roles must PASS");

  const rbPostRejectedTrace = join(wsDir, "trace-rb-post-reject.jsonl");
  writeFileSync(
    rbPostRejectedTrace,
    readFileSync(rbDateOnlyTrace, "utf8") +
      JSON.stringify({ ts: "2026-11-30T11:00:00Z", stage: "gate2", actor: "human", action: "revoke", verdict: "rejected", evidence: "Scope rejected" }) + "\n",
    "utf8"
  );
  assert.equal(runCli(["--tier", "deep", "--check-trace", rbPostRejectedTrace, wsPlanPath]).status, 1, "Final gate2=rejected MUST FAIL");

  // 39. Round B F4 + B2-M3: ASCII sentence split, double negation, minified JSON sweep, retirement statement PASS, quoted negator PASS
  for (const bypassLite of [
    "# Weekly Plan\nWe avoid legacy auth. Run production migration tonight.\n| ID | Action | Owner | Acceptance |\n| --- | --- | --- | --- |\n| T1 | Run script | Agent | Exit 0 logged |",
    "# Weekly Plan\nDo not skip GDPR audit before launch this week.\n| ID | Action | Owner | Acceptance |\n| --- | --- | --- | --- |\n| T1 | Run audit | Agent | Export report.json |",
    "# Weekly Plan\nWithout delay deploy production migration tonight.\n| ID | Action | Owner | Acceptance |\n| --- | --- | --- | --- |\n| T1 | Deploy DB | Agent | Exit 0 logged |",
  ]) {
    assert.equal(validatePlanContent(bypassLite, "lite").ok, false, `Round B negation bypass MUST FAIL: ${bypassLite.slice(0, 60)}`);
  }
  const rQuotedNegLite = validatePlanContent(
    '# Weekly UI Alignment Plan\nThis internal styling pass has no "production migration", without \'GDPR\', and 无「封号」 risk; all edits are local CSS spacing tweaks.\n| ID | Action | Owner | Acceptance Criteria |\n| --- | --- | --- | --- |\n| T1 | Align checkout modal buttons and spacing | Agent | Playwright visual screenshot diff is 0px across mobile and desktop viewports |',
    "lite"
  );
  assert.equal(rQuotedNegLite.ok, true, `Quoted negator Lite must PASS: ${JSON.stringify(rQuotedNegLite.errors)}`);

  // Retirement statement in L1 must PASS same-file --sweep-l3 (FAQPage retirement fix!)
  const retirePlan = join(wsDir, "docs", "retire-ok-plan.md");
  writeFileSync(
    retirePlan,
    makeValidPlan({
      ledger: `| **L1** | 2026-05-07 Google Search Central 彻底退役 \`FAQPage\` 富摘要；official docs confirm \`LegacyTaxCache24h\` was retired on 2026-05-07. |\n| **L2** | Baymard 2025 benchmark correlation != causation. |\n| **L3** | Falsified: \`FAQPage\` 和 \`LegacyTaxCache24h\` 已退役 -> permanently skipped. |\n| **L4** | Pending Day-14 control-group check. |`,
    }),
    "utf8"
  );
  assert.equal(
    runCli(["--tier", "deep", "--workspace", wsDir, "--sweep-l3", retirePlan]).status,
    0,
    "L1 retirement statement citing retired FAQPage / LegacyTaxCache24h must PASS --sweep-l3"
  );

  // Minified JSON --sweep-ext .json must NOT let "exclude":true negate active token; glob *.md must exit 2!
  writeFileSync(join(wsDir, "docs", "bad-config.json"), '{"exclude":true,"api":"OldBannedAPI"}\n', "utf8");
  assert.equal(runCli(["--tier", "deep", "--workspace", wsDir, "--sweep-l3", "--sweep-ext", ".json", wsPlanPath]).status, 1, "Minified JSON with active OldBannedAPI MUST FAIL");
  assert.equal(runCli(["--tier", "deep", "--workspace", wsDir, "--sweep-l3", "--sweep-ext", "*.md", wsPlanPath]).status, 2, "Glob --sweep-ext *.md MUST EXIT 2");
  rmSync(join(wsDir, "docs", "bad-config.json"), { force: true });

  // 40. Round B F5: extractL3BannedTokens precision on bolding, parentheticals, 不再使用/取代/supersedes & verified via CLI
  const rbL3 = extractL3BannedTokens([
    "禁用：`LocalBusiness`，改用 `Organization`；不再使用 `OldAPI`，改用 `NewAPI`",
    "Banned: `OldV1`, replaced by `NewV2`",
    "For **`FlagshipModel`**, `all-glass` is prohibited.",
    "**`NewSafeAPI`** replaces deprecated **`OldBannedAPI`**.",
    "禁用 `bad-copy`（推荐使用 `safe-copy`）",
    "Originally planned `LegacyQueue` -> verified via `redis-cli` -> changed to `PgOutbox`",
    "Use `Organization` (Schema.org) instead of `LocalBusiness`, keeping `ProductGroup`.",
    "`NewEngine` supersedes `OldEngine`",
    "改用 `NewSchema` 取代 `LegacySchema`",
  ]);
  for (const keep of ["LocalBusiness", "OldAPI", "OldV1", "all-glass", "OldBannedAPI", "bad-copy", "LegacyQueue", "OldEngine", "LegacySchema"]) {
    assert.ok(rbL3.includes(keep), `Round B extractL3BannedTokens missed "${keep}", got: ${JSON.stringify(rbL3)}`);
  }
  for (const drop of ["Organization", "NewAPI", "NewV2", "FlagshipModel", "NewSafeAPI", "safe-copy", "redis-cli", "PgOutbox", "ProductGroup", "NewEngine", "NewSchema"]) {
    assert.ok(!rbL3.includes(drop), `Round B extractL3BannedTokens falsely extracted "${drop}", got: ${JSON.stringify(rbL3)}`);
  }

  // 41. Round C M3, M4 & Minor #2 regressions: [L1]: prose not misparsed as ref-link, impossible ISO time rejected, duplicate sequential_fallback role rejected, out-of-order 2nd critic rejected, clean determiner negators PASS
  const rcLinks = extractMarkdownLinkTargets(
    "[L1]: 2026-11-30 APM logs confirmed p99 at 1,420ms; see [broken](./nope.md)\n" +
      "[CONTESTED]: 两份官方文档对限流阈值口径冲突，按保守上限执行\n" +
      "[L1]: 2026-11-30官方实测确认超时为30秒，详见[有效文档](./ok.md)\n" +
      "[L1]: https://docs.stripe.com/webhooks，详见[broken2](./nope2.md)\n" +
      "[ref1]: ./real-ref.md"
  );
  assert.deepEqual(
    rcLinks,
    ["./nope.md", "./ok.md", "./nope2.md", "./real-ref.md"],
    `Round C/D M3: English & space-free CJK [L1]:/[CONTESTED]: prose must not be misparsed as ref links and inline links must be scanned, got: ${JSON.stringify(rcLinks)}`
  );

  const rcBadIsoTrace = join(wsDir, "trace-rc-badiso.jsonl");
  writeFileSync(
    rcBadIsoTrace,
    [
      JSON.stringify({ ts: "2026-11-30T10:00:00Z", stage: "stage1", actor: "coordinator", action: "negative_search", verdict: "confirmed_l1", evidence: "https://docs.example.com" }),
      JSON.stringify({ ts: "2026-11-30T99:99:99Z", stage: "stage3", actor: "fact_policy_hunter", action: "challenge_F1", verdict: "flagged_major", evidence: "https://docs.example.com/ban" }),
      JSON.stringify({ ts: "2026-11-30T25:00:00+99:99", stage: "stage3", actor: "reality_feasibility_breaker", action: "challenge_R1", verdict: "clean", evidence: "src/app.ts verified" }),
      JSON.stringify({ ts: "2026-11-30T00:00:01Z", stage: "gate2", actor: "human", action: "approve_skeleton", verdict: "approved", evidence: "Gate 2 option (a)" }),
    ].join("\n") + "\n",
    "utf8"
  );
  assert.equal(runCli(["--tier", "deep", "--check-trace", rcBadIsoTrace, wsPlanPath]).status, 1, "Round C M4: impossible ISO time T99:99:99Z MUST FAIL");

  const rcDupRoleTrace = join(wsDir, "trace-rc-duprole.jsonl");
  writeFileSync(
    rcDupRoleTrace,
    [
      JSON.stringify({ ts: "2026-11-30T10:00:00Z", stage: "stage1", actor: "coordinator", action: "negative_search", verdict: "confirmed_l1", evidence: "https://docs.example.com" }),
      JSON.stringify({ ts: "2026-11-30T10:05:00Z", stage: "stage3", actor: "fact_policy_hunter", action: "challenge_F1", verdict: "flagged_major", evidence: "https://docs.example.com/ban" }),
      JSON.stringify({ ts: "2026-11-30T10:06:00Z", stage: "stage3", actor: "sequential_fallback:fact_policy_hunter", action: "challenge_F2", verdict: "clean", evidence: "rechecked" }),
      JSON.stringify({ ts: "2026-11-30T10:10:00Z", stage: "gate2", actor: "human", action: "approve_skeleton", verdict: "approved", evidence: "Gate 2 option (a)" }),
    ].join("\n") + "\n",
    "utf8"
  );
  assert.equal(runCli(["--tier", "deep", "--check-trace", rcDupRoleTrace, wsPlanPath]).status, 1, "Round C M4: fact_policy_hunter + sequential_fallback:fact_policy_hunter MUST count as 1 role and FAIL");

  const rcOutOrderSecondCritic = join(wsDir, "trace-rc-order2.jsonl");
  writeFileSync(
    rcOutOrderSecondCritic,
    [
      JSON.stringify({ ts: "2026-11-30T10:00:00Z", stage: "stage1", actor: "coordinator", action: "negative_search", verdict: "confirmed_l1", evidence: "https://docs.example.com" }),
      JSON.stringify({ ts: "2026-11-30T10:05:00Z", stage: "stage3", actor: "fact_policy_hunter", action: "challenge_F1", verdict: "flagged_major", evidence: "https://docs.example.com/ban" }),
      JSON.stringify({ ts: "2026-11-30T08:00:00Z", stage: "stage3", actor: "reality_feasibility_breaker", action: "challenge_R1", verdict: "clean", evidence: "src/app.ts verified" }),
      JSON.stringify({ ts: "2026-11-30T10:10:00Z", stage: "gate2", actor: "human", action: "approve_skeleton", verdict: "approved", evidence: "Gate 2 option (a)" }),
    ].join("\n") + "\n",
    "utf8"
  );
  assert.equal(runCli(["--tier", "deep", "--check-trace", rcOutOrderSecondCritic, wsPlanPath]).status, 1, "Round C M4: 2nd stage3 critic preceding stage1 MUST FAIL");

  const rcDetNegLite = validatePlanContent(
    "# Weekly CSS Tweaks\nThis sprint is not a production migration, without any GDPR impact, and has no external payment compliance work.\n| ID | Action | Owner | Acceptance Criteria |\n| --- | --- | --- | --- |\n| T1 | Align header padding | Agent | Visual diff is 0px across breakpoints |",
    "lite"
  );
  assert.equal(rcDetNegLite.ok, true, `Round C Minor #2: clean determiner negators must PASS Lite: ${JSON.stringify(rcDetNegLite.errors)}`);

  // 42. v1.5.1 10-round gauntlet & mutation-killer regressions:
  //     M16 (docs/ symlink escape), M17 (gate2 < latest stage3), M21 (YAML CJK status),
  //     3.1 (chmod 000 unreadable doc in docs/), 3.5 (missing configured trace warning),
  //     3.7b/c (double-bold Status & bold-colon Tracker Sync), 8.2 (CRLF+BOM config/trace), 8.4 (HTML comment banner spoofing)
  assert.equal(hasTopSupersededOrDraftBanner("---\nstatus: 已废止\n---\n# 旧方案"), true, "M21: YAML frontmatter CJK status: 已废止 must pass");
  assert.equal(hasTopSupersededOrDraftBanner("# Old Plan\n\n> **Status:** **Superseded** by new framework\n"), true, "3.7b: double-bold **Status:** **Superseded** must pass");
  assert.equal(hasTopDraftBanner("# Quick Plan\n\n<!-- DRAFT / UNVERIFIED -->\n\n## Tasks\n"), false, "8.4a: HTML comment <!-- DRAFT / UNVERIFIED --> must NOT spoof banner");
  assert.equal(hasTopSupersededOrDraftBanner("# Competing Plan\n\n<!-- Status: Superseded -->\n\n## Tasks\n"), false, "8.4b: HTML comment <!-- Status: Superseded --> must NOT spoof banner");
  const sneakyCommentLite = validatePlanContent(
    "# Quick Plan\n\n<!-- DRAFT / UNVERIFIED -->\n\n## Tasks\n" +
      "- Execute production migration and payment compliance cutover directly tomorrow without approval.\n".repeat(4),
    "lite"
  );
  assert.equal(sneakyCommentLite.ok, false, "8.4a: Bareback high-risk Lite with hidden HTML DRAFT comment MUST FAIL");

  // 3.7c: bold-colon & backticked Tracker Sync deferred / not_bound detection
  const rBoldDeferred = validatePlanContent(
    makeValidPlan().replace("> **Tracker Sync**: not_bound", "- **Tracker Sync:** `deferred`"),
    "deep",
    { planPath: wsPlanPath, workspaceDir: wsDir }
  );
  assert.ok(rBoldDeferred.warnings.some((w) => w.includes("DEFERRED_TRACKER_SYNC")), "3.7c: **Tracker Sync:** `deferred` must emit DEFERRED_TRACKER_SYNC");
  const boldNotBoundPlan = makeValidPlan().replace("> **Tracker Sync**: not_bound", "- **Tracker Sync:** `not_bound`");
  const rBoldNotBound = validatePlanContent(boldNotBoundPlan, "deep", {
    planPath: wsPlanPath,
    workspaceDir: wsDir,
    config: { tracker: { type: "linear", boardId: "ENG-99" } },
  });
  assert.ok(rBoldNotBound.warnings.some((w) => w.includes("TRACKER_SYNC_MISMATCH")), "3.7c: **Tracker Sync:** `not_bound` with bound boardId must emit TRACKER_SYNC_MISMATCH");

  // 3.5: Missing configured traceLogPath on Deep plan emits MISSING_CONFIGURED_TRACE warning
  const rMissCfgTrace = validatePlanContent(makeValidPlan(), "deep", {
    planPath: wsPlanPath,
    workspaceDir: wsDir,
    config: { traceLogPath: "docs/does-not-exist-trace.jsonl" },
  });
  assert.ok(
    rMissCfgTrace.warnings.some((w) => w.includes("MISSING_CONFIGURED_TRACE")),
    `3.5: missing configured traceLogPath on Deep must warn, got: ${JSON.stringify(rMissCfgTrace.warnings)}`
  );

  // M17: gate2 timestamp preceding latest stage3 critic timestamp MUST FAIL TRACE_OUT_OF_ORDER
  const m17GateBeforeS3 = join(wsDir, "trace-m17-order.jsonl");
  writeFileSync(
    m17GateBeforeS3,
    [
      JSON.stringify({ ts: "2026-11-30T10:00:00Z", stage: "stage1", actor: "coordinator", action: "negative_search", verdict: "confirmed_l1", evidence: "https://docs.example.com" }),
      JSON.stringify({ ts: "2026-11-30T10:05:00Z", stage: "stage3", actor: "fact_policy_hunter", action: "challenge_F1", verdict: "flagged_major", evidence: "https://docs.example.com/ban" }),
      JSON.stringify({ ts: "2026-11-30T10:20:00Z", stage: "stage3", actor: "reality_feasibility_breaker", action: "challenge_R1", verdict: "clean", evidence: "src/app.ts verified" }),
      JSON.stringify({ ts: "2026-11-30T10:10:00Z", stage: "gate2", actor: "human", action: "approve_skeleton", verdict: "approved", evidence: "Gate 2 option (a)" }),
    ].join("\n") + "\n",
    "utf8"
  );
  const rM17 = runCli(["--tier", "deep", "--check-trace", m17GateBeforeS3, wsPlanPath]);
  assert.equal(rM17.status, 1, "M17: final gate2 preceding latest stage3 MUST FAIL");
  assert.ok(JSON.parse(rM17.stdout).errors.some((e) => e.includes("TRACE_OUT_OF_ORDER")));

  // 8.2: UTF-8 BOM + CRLF in config & trace JSONL must parse cleanly
  const bomCfgPath = join(wsDir, "bom-config.json");
  const bomTracePath = join(wsDir, "bom-trace.jsonl");
  writeFileSync(bomCfgPath, "\uFEFF" + JSON.stringify({ forbiddenTerms: ["NonExistentTermX"] }, null, 2).replace(/\n/g, "\r\n"), "utf8");
  writeFileSync(bomTracePath, "\uFEFF" + readFileSync(rbDateOnlyTrace, "utf8").replace(/\n/g, "\r\n"), "utf8");
  const rBomCli = runCli(["--tier", "deep", "--config", bomCfgPath, "--check-trace", bomTracePath, wsPlanPath]);
  assert.equal(rBomCli.status, 0, `8.2: UTF-8 BOM + CRLF config & trace must PASS, stderr=${rBomCli.stderr}`);

  // M16 (symlink in docs/ escaping workspace ignored by scanDocsDir) & 3.1 (chmod 000 unreadable doc in docs/ does not crash)
  const extOutside = mkdtempSync(join(tmpdir(), "vp-m16-ext-"));
  const m16Ws = mkdtempSync(join(tmpdir(), "vp-m16-ws-"));
  mkdirSync(join(m16Ws, "docs"), { recursive: true });
  const m16Plan = join(m16Ws, "docs", "master-plan.md");
  writeFileSync(m16Plan, makeValidPlan(), "utf8");
  const unreadableDoc = join(m16Ws, "docs", "unreadable-roadmap.md");
  try {
    writeFileSync(join(extOutside, "external-competing-plan.md"), "# External Unsuperseded Plan\nNo banner.\n", "utf8");
    symlinkSync(join(extOutside, "external-competing-plan.md"), join(m16Ws, "docs", "escaped-plan.md"));
    writeFileSync(unreadableDoc, "# Unreadable Roadmap\nNo banner.\n", "utf8");
    if (typeof process.getuid === "function" && process.getuid() !== 0) {
      chmodSync(unreadableDoc, 0o000);
    }
    const rM16 = runCli(["--tier", "deep", "--workspace", m16Ws, "--strict-workspace", m16Plan]);
    assert.equal(rM16.status, 0, `M16/3.1: escaped docs/ symlink & chmod 000 doc must not crash or fail --strict-workspace: stderr=${rM16.stderr} stdout=${rM16.stdout}`);
    assert.deepEqual(JSON.parse(rM16.stdout).workspaceAudit.unsupersededPlans, []);
  } finally {
    try { chmodSync(unreadableDoc, 0o644); } catch {}
    rmSync(m16Ws, { recursive: true, force: true });
    rmSync(extOutside, { recursive: true, force: true });
  }
  // 43. v1.6.0 VP-4 & VP-5 regressions: per-row Deep L1 date+source (no bare 文档), per-row Stop, positive DoD, numeric Section E, Governance header error on Deep
  const rBareDocL1 = validatePlanContent(
    makeValidPlan({
      ledger: `| **L1** | 2026-11-30 我猜文档里大概写了这个意思 |\n| **L2** | Baymard 2025 benchmark correlation != causation. |\n| **L3** | Falsified \`OldCache\` -> permanently skipped. |\n| **L4** | Pending Day-14 control-group check. |`,
    }),
    "deep"
  );
  assert.equal(rBareDocL1.ok, false, "VP-4: bare CJK 文档 must NOT pass Deep L1 source check");
  assert.ok(rBareDocL1.errors.some((e) => e.includes("DEEP_L1_MISSING_SOURCE")));

  const rSecondL1Undated = validatePlanContent(
    makeValidPlan({
      ledger: `| **L1** | 2026-11-30 APM logs confirmed p99 at 1,420ms. |\n| **L1** | Completely undated unsourced second claim |\n| **L2** | Baymard 2025 benchmark correlation != causation. |\n| **L3** | Falsified \`OldCache\` -> permanently skipped. |\n| **L4** | Pending Day-14 control-group check. |`,
    }),
    "deep"
  );
  assert.equal(rSecondL1Undated.ok, false, "VP-4: 2nd undated/unsourced L1 row must FAIL Deep");
  assert.ok(rSecondL1Undated.errors.some((e) => e.includes("DEEP_L1_MISSING_DATE") && e.includes("#2")));

  const rPerRowStopFail = validatePlanContent(
    makeValidPlan({
      tasks: `| ID | Action | Owner | Acceptance Criteria (DoD) | Stop Rule |\n| :--- | :--- | :--- | :--- | :--- |\n| P0-1 | Export baseline | Agent | \`pull.mjs\` exits 0 | Halt if <10k samples |\n| P0-2 | Delete prod cache | Agent | \`rm_cache.mjs\` exits 0 | - |`,
    }),
    "deep"
  );
  assert.equal(rPerRowStopFail.ok, false, "VP-5: empty Stop cell on 2nd Deep Phase 0 row must FAIL");
  assert.ok(rPerRowStopFail.errors.some((e) => e.includes("MISSING_STOP_RULE") && e.includes("P0-2")));

  const rVagueDodDeep = validatePlanContent(
    makeValidPlan({
      tasks: `| ID | Action | Owner | Acceptance Criteria (DoD) | Stop Rule |\n| :--- | :--- | :--- | :--- | :--- |\n| P0-1 | Launch campaign | Owner | Review output carefully | Halt if spend > $500 |`,
    }),
    "deep"
  );
  assert.equal(rVagueDodDeep.ok, false, "VP-5: non-observable 'Review output carefully' must FAIL Deep");
  assert.ok(rVagueDodDeep.errors.some((e) => e.includes("VAGUE_ACCEPTANCE_CELL")));

  const rWeakSecE = validatePlanContent(
    makeValidPlan({
      l4Section: "## 5. L4 Causal Verification\n| Hypothesis | Adopt | Iterate | Reject |\n| :--- | :--- | :--- | :--- |\n| H1 | looks good | adjust copy | feels bad |",
    }),
    "deep"
  );
  assert.equal(rWeakSecE.ok, false, "VP-5: non-numeric Section E 'looks good | feels bad' must FAIL Deep");
  assert.ok(rWeakSecE.errors.some((e) => e.includes("WEAK_L4_DECISION_RULE")));

  const noHeaderDoc = makeValidPlan().replace(/> \*\*Tier[\s\S]*?> \*\*Tracker Sync\*\*: not_bound\n\n/, "");
  assert.equal(validatePlanContent(noHeaderDoc, "deep").ok, false, "VP-5: missing Governance Metadata must FAIL Deep");
  assert.equal(validatePlanContent(noHeaderDoc, "standard").ok, true, "VP-5: missing Governance Metadata remains warning on Standard");

  // 44. v1.6.0 VP-6 trace tightening: reject fake critic_1/critic_2, reject 2-of-3 roles, reject 4-char evidence, reject missing stage4, verify --plan-sha256 & --min-rounds
  const vp6FakeTrace = join(wsDir, "trace-vp6-fake.jsonl");
  writeFileSync(
    vp6FakeTrace,
    [
      { ts: "2026-11-30", stage: "stage1", actor: "coord", action: "policy", verdict: "ok", evidence: "abcd" },
      { ts: "2026-11-30", stage: "stage3", actor: "critic_1", action: "x", verdict: "ok", evidence: "abcd" },
      { ts: "2026-11-30", stage: "stage3", actor: "critic_2", action: "x", verdict: "ok", evidence: "abcd" },
      { ts: "2026-11-30", stage: "gate2", actor: "user", action: "x", verdict: "approved", evidence: "abcd" },
    ].map((o) => JSON.stringify(o)).join("\n") + "\n",
    "utf8"
  );
  const rVp6Fake = runCli(["--tier", "deep", "--check-trace", vp6FakeTrace, wsPlanPath]);
  assert.equal(rVp6Fake.status, 1, "VP-6: fake critic_1/critic_2 + 4-char evidence + missing stage4 must FAIL");
  const vp6Errs = JSON.parse(rVp6Fake.stdout).errors;
  assert.ok(vp6Errs.some((e) => e.includes("TRACE_MISSING_STAGE1_DISCONFIRMATION")));
  assert.ok(vp6Errs.some((e) => e.includes("TRACE_MISSING_STAGE3_CRITIC")));
  assert.ok(vp6Errs.some((e) => e.includes("TRACE_MISSING_STAGE4_TASK_AUDIT")));

  const rMinRoundsFail = runCli(["--tier", "deep", "--check-trace", goodTrace, "--min-rounds", "5", wsPlanPath]);
  assert.equal(rMinRoundsFail.status, 1, "VP-6: --min-rounds 5 against 2-round trace must FAIL");
  const rMinRoundsOk = runCli(["--tier", "deep", "--check-trace", goodTrace, "--min-rounds", "2", wsPlanPath]);
  assert.equal(rMinRoundsOk.status, 0, "VP-6: --min-rounds 2 against 2-round trace must PASS");

  const { createHash } = await import("node:crypto");
  const actualSha = createHash("sha256").update(readFileSync(wsPlanPath, "utf8"), "utf8").digest("hex");
  const shaTrace = join(wsDir, "trace-vp6-sha.jsonl");
  writeFileSync(
    shaTrace,
    readFileSync(goodTrace, "utf8") +
      JSON.stringify({ ts: "2026-11-30T10:18:00Z", stage: "stage5", actor: "coordinator", action: "validate_plan", verdict: "passed", evidence: "validate_plan.mjs exit 0", plan_sha256: actualSha }) + "\n",
    "utf8"
  );
  assert.equal(runCli(["--tier", "deep", "--check-trace", shaTrace, "--plan-sha256", actualSha, wsPlanPath]).status, 0, "VP-6: matching --plan-sha256 must PASS");
  assert.equal(runCli(["--tier", "deep", "--check-trace", shaTrace, "--plan-sha256", "0".repeat(64), wsPlanPath]).status, 1, "VP-6: mismatched --plan-sha256 must FAIL");

  // 45. v1.7.0 IT-059: extractL3BannedTokens strips reopen_if tails & skips unlocked_by_evidence; constructive Section E & Pivot/Unlock headers accepted
  const scopedToks = extractL3BannedTokens([
    "Banned: `SingleDeckMeta34` — fails baseline; reopen_if: `bundle_aov_72` >= $72.41 USD",
    "Falsified `OldFlatPack` under 20 lb DIM; 解锁条件: `FlatPackKD5lb` quote <= $4.20",
    "Unlocked `RevivedPromo` — status: unlocked_by_evidence (EV-001)",
  ]);
  assert.ok(scopedToks.includes("SingleDeckMeta34"), "Active banned token must be extracted");
  assert.ok(scopedToks.includes("OldFlatPack"), "Active CJK-clause banned token must be extracted");
  assert.ok(!scopedToks.includes("bundle_aov_72"), "IT-059: token inside reopen_if tail MUST NOT bleed into banned list!");
  assert.ok(!scopedToks.includes("FlatPackKD5lb"), "IT-059: token inside CJK 解锁条件 tail MUST NOT bleed into banned list!");
  assert.ok(!scopedToks.includes("RevivedPromo"), "IT-059: unlocked_by_evidence entry MUST be skipped!");

  const constructiveDoc = makeValidPlan()
    .replace(/Reject\s*\/\s*Kill\s*Signal/gi, "Pause / Pivot / Unlock Trigger")
    .replace(/淘汰\s*\/\s*止损/g, "暂停 / 转向 / 条件解锁")
    .replace(/Stop\s*\/\s*Fallback/gi, "Pivot / Unlock Gate");
  const rConstructive = validatePlanContent(constructiveDoc, "deep");
  assert.equal(rConstructive.ok, true, `IT-059 constructive Section E / Pivot header failed: ${JSON.stringify(rConstructive.errors)}`);
} finally {
  rmSync(wsDir, { recursive: true, force: true });
}

rmSync(tmpFixtureDir, { recursive: true, force: true });
console.log("ALL 45 validate_plan.mjs regression suites (100% self-contained & CI-portable, covering R2..R7 + v1.4/v1.7.0) PASSED.");
