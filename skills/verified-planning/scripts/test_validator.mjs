#!/usr/bin/env node
/**
 * Comprehensive verification suite for validate_plan.mjs
 * 100% self-contained & CI-portable (runs identically on macOS, Linux, and GitHub Actions).
 */

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  extractL3BannedTokens,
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

// 24. R6-1, R6-2, R6-4 regressions!
// R6-1: Self-contained 4-Phase multi-table Deep doc (including a Phase 2 heading with "复测" & adopt/iterate/reject row) must validate ALL 4 tables & catch 'done' injected into Phase 2!
const multiPhaseDeepDoc = makeValidPlan({
  tasks: `### Phase 0：Immediate Fixes
| 排序 / 编号 | 具体任务 | 具体目标 | 分工 | 硬核验标准（DoD） |
| :--- | :--- | :--- | :--- | :--- |
| **#1 · P0-1** | Remove 20 noindex URLs from sitemap | Clean index conflict | **Agent** | Recrawl sitemap_articles.xml shows 0 conflicts (零主题风险) |
| **#2 · P0-2** | Fix return policy wording | Carrier policy compliance | **Agent** | Policy lint exits 0 with 0 violations |

### Phase 1：Owner P0 Assets
| 排序 / 编号 | 具体任务 | 具体目标 | 分工 | 硬核验标准（DoD） |
| :--- | :--- | :--- | :--- | :--- |
| **#3 · P1-1** | Create 4 B2B entity profiles | Brand SERP defense | **Owner** | All 4 URLs return HTTP 200 and sameAs synced |
| **#4 · P1-2** | Shoot 4 product photos | First-hand evidence | **Owner** | 4 WebP images embedded with ImageObject |

### Phase 2：Day-14 首次四层因果复测 + 内容加速
| 排序 / 编号 | 具体任务 | 具体目标 | 分工 | 硬核验标准（DoD） |
| :--- | :--- | :--- | :--- | :--- |
| **#5 · P2-1** | Run Day-14 causal readout with DiD control group | Verify causal lift | **Agent** | Output benchmarks/day14/REPORT.md with explicit adopt/iterate/reject verdicts |
| **#6 · P2-2** | Refine CTR titles on #4-#15 keywords | Lift NavBoost CTR | **Agent** | Top-10 SERP format checked; HTTP 200 & Linter 0 violations |

### Phase 3：Day-30 Readout
| 排序 / 编号 | 具体任务 | 具体目标 | 分工 | 硬核验标准（DoD） |
| :--- | :--- | :--- | :--- | :--- |
| **#7 · P3-1** | Run Day-30 final benchmark | Decide scale-up | **Agent + Owner** | Output benchmarks/day30/REPORT.md with >=6/8 targets met |`,
  l4Section: "",
});
const rMultiPhase = validatePlanContent(multiPhaseDeepDoc, "deep");
assert.equal(rMultiPhase.ok, true, `R6-1 4-Phase Deep doc must pass, got: ${JSON.stringify(rMultiPhase.errors)}`);
assert.equal(rMultiPhase.stats.numberedTaskRows, 7, `R6-1 must validate ALL 7 tasks across 4 phases, got ${rMultiPhase.stats.numberedTaskRows}`);
assert.equal(rMultiPhase.stats.validTaskTableCount, 4, `R6-1 must validate ALL 4 phase task tables, got ${rMultiPhase.stats.validTaskTableCount}`);
const tamperedMulti = multiPhaseDeepDoc.replace("Top-10 SERP format checked; HTTP 200 & Linter 0 violations", "done");
assert.equal(validatePlanContent(tamperedMulti, "deep").ok, false, "R6-1 injecting 'done' into Phase 2 #6 MUST FAIL");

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

  // 30. v1.4.0 --check-trace audit trail verification
  const goodTrace = join(wsDir, "trace-good.jsonl");
  writeFileSync(
    goodTrace,
    [
      JSON.stringify({ ts: "2026-11-30T10:00:00Z", stage: "stage1", actor: "coordinator", action: "negative_search", verdict: "confirmed_l1" }),
      JSON.stringify({ ts: "2026-11-30T10:05:00Z", stage: "stage3", actor: "fact_policy_hunter", action: "challenge_F1", verdict: "overturn_to_l3" }),
      JSON.stringify({ ts: "2026-11-30T10:10:00Z", stage: "gate2", actor: "human", action: "approve_skeleton", verdict: "approved" }),
    ].join("\n") + "\n",
    "utf8"
  );
  const cliTraceOk = runCli(["--tier", "deep", "--check-trace", goodTrace, wsPlanPath]);
  assert.equal(cliTraceOk.status, 0, `v1.4.0 valid Deep trace must PASS, got: ${cliTraceOk.stdout}`);

  const badTrace = join(wsDir, "trace-bad.jsonl");
  writeFileSync(
    badTrace,
    JSON.stringify({ ts: "2026-11-30T10:00:00Z", stage: "stage0", actor: "coordinator", action: "probe", verdict: "ok" }) + "\n",
    "utf8"
  );
  const cliTraceFail = runCli(["--tier", "deep", "--check-trace", badTrace, wsPlanPath]);
  assert.equal(cliTraceFail.status, 1, "v1.4.0 Deep trace missing stage1 negative search, stage3 critic & gate2 MUST FAIL");
  const trJson = JSON.parse(cliTraceFail.stdout);
  assert.ok(trJson.errors.some((e) => e.includes("TRACE_MISSING_STAGE1_DISCONFIRMATION")));
  assert.ok(trJson.errors.some((e) => e.includes("TRACE_MISSING_STAGE3_CRITIC")));
  assert.ok(trJson.errors.some((e) => e.includes("TRACE_MISSING_GATE2_APPROVAL")));
} finally {
  rmSync(wsDir, { recursive: true, force: true });
}

rmSync(tmpFixtureDir, { recursive: true, force: true });
console.log("ALL 30 validate_plan.mjs regression suites (100% self-contained & CI-portable, covering R2..R7 + v1.4.0) PASSED.");
