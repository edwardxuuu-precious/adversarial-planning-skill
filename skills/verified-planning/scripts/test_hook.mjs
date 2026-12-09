#!/usr/bin/env node
/**
 * Comprehensive verification suite for verified-planning/scripts/hook.mjs
 * Includes regression tests for ALL prior A1-A6, A15 AND Round 1 R1-1 through R1-17 red-team findings.
 */

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { classifyPrompt, shouldSkipDuplicateAgy } from "./hook.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const HOOK_PATH = join(__dirname, "hook.mjs");
const SKILL_DIR = resolve(__dirname, "..");

const cases = [
  // --- Positive Mode 1 (CN/EN formal + colloquial R1-1, R1-2, R1-3, R1-6, R1-12, R1-13) ---
  ["帮我做一份 AcmeSupply Q1 SEO×GEO 专家级完整框架和任务清单", true, "Mode 1", "Deep"],
  ["帮我制定支付模块重构的分阶段执行方案与任务拆解", true, "Mode 1", "Deep"], // 支付 -> Deep!
  ["帮我制定文章索引模块重构的分阶段执行方案与任务拆解", true, "Mode 1", "Standard"],
  ["走 Lite 快速列个本周 5 篇旧博客 301 修补的任务清单", true, "Mode 1", "Lite"],
  ["请帮我梳理一套完整的短视频矩阵运营路线图和行动计划", true, "Mode 1", "Standard"],
  ["帮我规划一下接下来30天怎么做SEO", true, "Mode 1", "Standard"], // R1-1
  ["给我排个下季度的工作计划", true, "Mode 1", "Standard"], // R1-1
  ["帮我拆一下这个大需求成几个阶段", true, "Mode 1", "Standard"], // R1-1
  ["整理一份完整的上线前核查清单", true, "Mode 1", "Standard"], // R1-1
  ["帮我重做一下现在的运营方案", true, "Mode 1", "Standard"], // R1-1
  ["帮我做个下季度的发布计划和上线清单", true, "Mode 1", "Standard"], // R1-1
  ["帮我梳理一下接下来三个月的SEO规划和里程碑", true, "Mode 1", "Standard"], // R1-1
  ["走 Lite 帮我 5 分钟列个受限品投放合规清单", true, "Mode 1", "DRAFT / UNVERIFIED"], // R1-1 + R1-12
  ["Plan out our Q3 backend rewrite step by step", true, "Mode 1", "Standard"], // R1-2
  ["Help me design an SEO strategy and action checklist", true, "Mode 1", "Standard"], // R1-2
  ["Put together a 90-day growth plan for our B2B store", true, "Mode 1", "Standard"], // R1-2
  ["Help me structure our Q4 engineering roadmap", true, "Mode 1", "Standard"], // R1-2
  ["Can you outline a rollout plan for the v2 billing launch?", true, "Mode 1", "Standard"], // R1-2
  ["Need a migration plan for moving from MySQL to Postgres", true, "Mode 1", "Deep"], // R1-2
  ["Create a master framework for our Q3 SEO operations", true, "Mode 1", "Deep"],
  ["Write a migration plan for moving PostgreSQL to v17", true, "Mode 1", "Deep"],
  ["Draft an implementation plan for the new billing service", true, "Mode 1", "Standard"],
  ["Make a sprint plan for next week", true, "Mode 1", "Lite"],
  ["Revise our existing plan to drop TikTok", true, "Mode 1", "Standard"],
  ["帮我把仓库里这 4 份打架的计划文档重构成一份唯一真源总框架", true, "Mode 1", "Deep"],
  ["用 verified-planning 帮我改一下当前的SEO路线图", true, "Mode 1", "Standard"], // R1-3
  ["用 verified-planning 制定一份修复线上支付 bug 的应急整改方案", true, "Mode 1", "Deep"], // R1-3
  ["Write a migration plan to upgrade our React framework from v17 to v19", true, "Mode 1", "Deep"], // R1-3
  ["制定一份 Next.js 升级迁移总框架，并在 Phase 1 编写脚本校验路由", true, "Mode 1", "Deep"], // R1-3
  ["帮我查一下竞品然后整理一份完整的上线SOP", true, "Mode 1", "Standard"], // R1-3
  ["帮我制定客服SOP，规范如何整理客户投诉回复", true, "Mode 1", "Standard"], // R1-3
  ["帮我制定新产品上市验证和发布路线图", true, "Mode 1", "Standard"], // R1-3
  ["用 verified-planning 帮我做一份应对 2026 Google 算法变化的 SEO 完整框架", true, "Mode 1", "Deep"],
  ["Build a migration plan to invalidate stale Redis cache", true, "Mode 1", "Deep"],
  // R1-6: Contingency SOP authoring stays Mode 1
  ["制定一份如何处理任务与原计划冲突的异常应对SOP", true, "Mode 1", "Standard"],
  ["做一个应对政策变了时如何调整现有方案的应急SOP", true, "Mode 1", "Deep"],
  ["Create an SOP for handling when a vendor contradicts our current framework", true, "Mode 1", "Standard"],
  // R1-12: Tier hint precision
  ["按Lite先快速出个生产迁移任务清单", true, "Mode 1", "DRAFT / UNVERIFIED"],
  ["按Lite先快速出个生产迁移草稿", true, "Mode 1", "DRAFT / UNVERIFIED"],
  ["用 Lite 快速列个本周生产数据库迁移和隐私合规的任务清单", true, "Mode 1", "DRAFT / UNVERIFIED"],
  ["Run a Lite verified-planning pass on our compliance rollout plan", true, "Mode 1", "DRAFT / UNVERIFIED"],
  ["帮我快速列个本周用户隐私和支付资金对账任务清单", true, "Mode 1", "Deep"],
  ["帮我做一个 2026 Google 算法更新应对策略的轻量任务清单", true, "Mode 1", "Deep"],
  ["Run a Lite verified-planning pass to scope and check this week's refactor task list", true, "Mode 1", "Lite"], // plugin.json verbatim!
  ["Create a lightweight sprint task list for this week", true, "Mode 1", "Lite"],
  // R3-2 & R3-6: Health supplements, SSOT/Deep keywords, and Forced-Lite reminder branch
  ["帮我做一个跨境健康补剂（含小红书 + 独立站）Q2 增长规划和任务清单，但我今天只有 5 分钟，先走 Lite", true, "Mode 1", "DRAFT / UNVERIFIED"],
  ["仓库 docs/ 里有 3 份旧规划打架，帮我合并重构成一份 Standard/Deep 唯一真源框架和清单", true, "Mode 1", "Deep"],
  ["帮我制定保健品独立站 FDA 功效宣称与广告审核的增长规划", true, "Mode 1", "Deep"],
  // R5-9: Chained lookup-then-plan / lookup-then-verified-planning prompts MUST trigger
  ["Look up Google FAQPage status and then use verified-planning to build an updated SEO roadmap", true, "Mode 1", "Standard"],
  ["帮我查一下竞品政策，然后用 verified-planning 制定合规框架", true, "Mode 1", "Deep"],
  ["帮我查一下竞品政策，再制定上线规划", true, "Mode 1", "Deep"],
  // R6-3 & R6-6: Bare URL routes (/learn, /research, /plugin, /triage), openai.yaml default_prompt, and chained run/re-baseline MUST trigger!
  ["帮我制定一份包含 /learn 和 /research 板块改版的 SEO 总框架和任务清单", true, "Mode 1", "Deep"],
  ["Build a migration plan for our /learn and /research landing pages", true, "Mode 1", "Deep"],
  ["Write a migration plan for our /plugin architecture upgrade", true, "Mode 1", "Deep"],
  ["帮我制定一套客户工单 /triage 流程 SOP 和任务清单", true, "Mode 1", "Standard"],
  ["Use $verified-planning to ground current facts, run four-track search and context-isolated adversarial review, produce an evidence-tiered framework, SOP, and rolling task list, or surgically update an existing plan after a mid-flight fact conflict.", true, "Mode 1", "Standard"],
  ["Look up Google FAQPage status and then run verified-planning to build an updated SEO roadmap", true, "Mode 1", "Standard"],
  // R7-5: Leading subpath/hyphenated URL routes & "via /learn" MUST trigger Mode 1
  ["/learn/v2 板块改版，帮我制定一份 SEO 路线图和任务清单", true, "Mode 1", "Standard"],
  ["/learn-more 页面改版，帮我制定一份 SEO 路线图和任务清单", true, "Mode 1", "Standard"],
  ["Build a rollout plan for traffic routed via /learn and /research", true, "Mode 1", "Standard"],
  // R1-13: Neutral slash prefixes
  ["/goal 帮我规划一下接下来30天怎么做SEO", true, "Mode 1", "Standard"],
  ["/plan 制定下季度的后端重构路线图", true, "Mode 1", "Standard"],

  // --- Positive Mode 2 (Mid-Flight Conflict Reopen — R1-4, R1-5) ---
  ["执行到一半发现西海岸仓其实是 3PL 仓，和原框架里的 GBP 任务冲突了，怎么调整", true, "Mode 2", "Level"],
  ["刚才实测推翻了原计划里的 FAQPage 方案，需要局部重开更新任务清单", true, "Mode 2", "Level"],
  ["我们做到一半发现政策变了，原方案里的 YouTube 挂购买链接走不通了", true, "Mode 2", "Level"],
  ["A new policy fact contradicts our active roadmap's onboarding task, please re-baseline", true, "Mode 2", "Level"],
  ["$verified-planning 冲突了，原路线图的预算假设被砍半", true, "Mode 2", "Level"],
  ["刚才客户说预算只剩一半，之前的方案要改", true, "Mode 2", "Level"], // R1-4
  ["实测发现这条路线走不通，得调整规划", true, "Mode 2", "Level"], // R1-4
  ["刚查到新规把我们原计划的渠道禁了", true, "Mode 2", "Level"], // R1-4
  ["Wait, our warehouse is actually a 3PL — that breaks the local SEO part of the plan", true, "Mode 2", "Level"], // R1-4
  ["Our vendor just deprecated the v2 API, which invalidates Phase 2 of our migration plan", true, "Mode 2", "Level"], // R1-4
  ["执行到一半客户说预算砍了，计划得调整", true, "Mode 2", "Level"], // R1-4
  ["昨天测完发现原先定的电商集成方案行不通，得重新调整方案", true, "Mode 2", "Level"], // R1-4
  ["刚确认 Google 已经退役了 FAQPage 富摘要，现有 SEO 框架里这块得重做", true, "Mode 2", "Level"], // R1-5
  ["刚才发现之前的假设错了，我们需要调整目前的执行计划", true, "Mode 2", "Level"], // R1-5
  ["We just learned our merchant category is prohibited, so our rollout plan won't work — let's revise the rollout plan", true, "Mode 2", "Level"], // R1-5
  ["New evidence shows our current Q3 SEO plan is banned by Google policy — let's update our current plan", true, "Mode 2", "Level"], // R1-5
  ["老板刚否决了 YouTube 渠道，我们要更新当前的推广路线图", true, "Mode 2", "Level"], // R1-5
  ["$verified-planning 帮我重开冲突：刚才发现之前定的供应商停产了", true, "Mode 2", "Level"], // R1-5
  // R6-3 & R6-6: Mode 2 with bare URL routes & chained lookup-then-re-baseline
  ["执行到一半发现我们的 /learn 和 /research 页面被搜索引擎屏蔽了，和原 SEO 框架冲突，需要调整", true, "Mode 2", "Level"],
  ["Check if our West Coast warehouse is a 3PL, and if so re-baseline our current roadmap", true, "Mode 2", "Level"],
  ["帮我确认一下西海岸仓是不是 3PL，如果是的话就重开冲突调整原框架", true, "Mode 2", "Level"],
  // R7-4: Explicit $verified-planning re-baseline mentioning "framework, SOP, and rolling task list" & chained task list re-baseline MUST route to Mode 2
  ["Use $verified-planning to re-baseline our framework, SOP, and rolling task list after our warehouse turned out to be a 3PL", true, "Mode 2", "Level"],
  ["$verified-planning 冲突重开：原框架的前提推翻了，请重开并更新我们的 framework, SOP, and rolling task list", true, "Mode 2", "Level"],
  ["Check if our West Coast warehouse is a 3PL, and if so re-baseline our current task list", true, "Mode 2", "Level"],

  // --- Negative Non-Triggers (MUST NOT fire — R1-7 through R1-13) ---
  ["Google FAQPage 富摘要现在是不是已经退役了？帮我查一下", false, null, null],
  ["帮我解释一下这份 SOP", false, null, null],
  ["帮我翻译一下这份 project plan", false, null, null],
  ["帮我总结一下这个路线图", false, null, null],
  ["解释一下什么是 NavBoost 和 Q*", false, null, null],
  ["帮我把这段英文翻译成中文", false, null, null],
  ["Tell me how philosophy handles contradictory claims", false, null, null],
  ["Fix the merge conflict in our React framework", false, null, null],
  ["Reopen PR #42 for the web framework", false, null, null],
  ["写个脚本把任务清单导出为 CSV", false, null, null],
  ["Write a bash script to validate our SOP markdown", false, null, null], // R1-8
  ["写一个 Python 脚本把任务清单导出为 CSV", false, null, null], // R1-8
  ["写一个脚本校验我们的 SOP 文档", false, null, null], // R1-8
  ["Create a CLI tool to lint our task list", false, null, null], // R1-8
  ["帮我用 React 写一个任务清单页面", false, null, null], // R1-8
  ["帮我 git commit 刚才改好的任务清单", false, null, null],
  ["Write a unit test for the task list component", false, null, null],
  ["Create a React component to render a task list", false, null, null],
  ["帮我修一下 verified-planning 插件里的 hook.mjs bug", false, null, null],
  // R1-7: trivial ops, reads, execution, exports, software frameworks, interface sketches
  ["帮我把任务清单里的错别字改一下", false, null, null],
  ["读一下这份路线图然后告诉我第3点写了什么", false, null, null],
  ["帮我看一下任务清单里还有几项没做", false, null, null],
  ["这份执行计划什么时候出的？", false, null, null],
  ["任务清单里哪些没做？", false, null, null],
  ["技术方案第2列的数据对吗", false, null, null],
  ["Update the typo in our task list", false, null, null],
  ["帮我把这份 SOP 发到飞书群里", false, null, null],
  ["帮我删掉过期的任务清单文件", false, null, null],
  ["照着任务清单把第2项做了", false, null, null],
  ["按任务清单把 P0-1 做完", false, null, null],
  ["帮我按现有总框架推进 Phase 1 的下一个工作包", false, null, null],
  ["帮我按照这份 SOP 执行今天的发布", false, null, null],
  ["Follow the task list and make the homepage CSS changes", false, null, null],
  ["帮我把刚敲定的执行方案转成 Ticket", false, null, null],
  ["帮我对比一下这两个前端框架的性能", false, null, null],
  ["帮我选一个 Python 后端框架", false, null, null],
  ["帮我看看这个 Vue 框架报错怎么修", false, null, null],
  ["帮我给这个微服务设计一下技术方案和接口签名", false, null, null],
  // R1-9: Q&A about verified-planning / URLs / explain how to write
  ["What is verified-planning?", false, null, null],
  ["帮我解释一下 verified-planning 是干嘛的", false, null, null],
  ["把 verified-planning 的文档总结给我看看", false, null, null],
  ["请参考 https://example.com/verified-planning-guide 帮我查一下术语", false, null, null],
  ["Explain how to write a good SOP", false, null, null],
  ["Can you explain how to build a project plan?", false, null, null],
  ["Summarize our project plan and write a Slack message to the team", false, null, null],
  ["帮我把这份执行计划总结一下，顺便写封邮件发给老板", false, null, null],
  // R1-10: 0->1 product discovery
  ["我想做一个面向美国宝妈的 AI 玩具新产品，帮我做 0→1 需求验证和市场 CDD", false, null, null],
  ["我想验证一个新想法有没有人买单，帮我出个行动计划", false, null, null],
  ["I want to validate a new product idea from scratch — build a customer discovery action plan", false, null, null],
  // R1-11: natural opt-outs
  ["不要用 verified-planning，直接帮我改代码", false, null, null],
  ["不需要 verified-planning，帮我快速列个本周任务清单", false, null, null],
  ["不要走 verified-planning，直接给我列个行动计划", false, null, null],
  ["Skip verified-planning and draft a quick roadmap", false, null, null],
  ["Draft a sprint plan without verified-planning", false, null, null],
  ["Don't invoke verified-planning, just make a task list", false, null, null],
  ["verified-planning 不用触发，直接帮我列个任务清单", false, null, null],
  // R1-13: @[Quote], fenced code, @file, other slash commands
  ["@[Quote] 这是我们之前写的完整框架和任务清单，包含合规SOP\n\n帮我解释一下上面第 2 点是什么意思", false, null, null],
  ["@[Quote] verified-planning 支持三档模式\n\n把上面这段翻译成英文", false, null, null],
  ["```md\n# Master Framework & Task List\n```\n帮我把上面这段 markdown 里的拼写错误改一下", false, null, null],
  ["@docs/seo-geo-master-framework-2026.md 帮我总结一下这份总框架", false, null, null],
  ["/bro 帮我解释一下这份路线图", false, null, null],
  ["/ketchup 帮我总结一下我们总框架的进展", false, null, null],
  ["/unslop 帮我润色一下这份执行方案的措辞", false, null, null],
  // R4B-2 & R4B-3: Sibling Antigravity /skill, Codex $skill, and "figure it out" triggers MUST NOT be hijacked
  ["/orchestrate-projects 帮我规划并推进下季度多阶段执行计划", false, null, null],
  ["/poteto-mode 帮我制定一个多PR迁移计划", false, null, null],
  ["/research 帮我调研竞品并列一份行动清单", false, null, null],
  ["/to-spec draft an implementation plan for billing", false, null, null],
  ["$figure-it-out build a migration plan for moving from MySQL to Postgres", false, null, null],
  ["$architect design an operational framework for the billing rewrite", false, null, null],
  ["figure it out: build a migration plan for moving from MySQL to Postgres", false, null, null],
  // R5-5: Mid-prompt Codex "Use $<skill>" & Chinese "请用 /<skill>" sibling calls MUST NOT be hijacked
  ["Use $poteto-mode to build a migration plan for auth", false, null, null],
  ["Use $architect to design an operational framework for billing", false, null, null],
  ["Use $figure-it-out to create a rollout plan for migrating MySQL to Postgres", false, null, null],
  ["Use $orchestrate-projects to map out our Q3 multi-stage execution plan", false, null, null],
  ["请用 /poteto-mode 帮我制定多PR迁移计划", false, null, null],
  ["用 $orchestrate-projects 帮我制定下季度多阶段执行计划", false, null, null],
  ["请用 $research 帮我查一下竞品并列一份行动清单", false, null, null],
  ["$codebase-design design an architecture framework for our backend", false, null, null],
  ["/improve-codebase-architecture outline an architecture refactoring plan", false, null, null],
  // R6-3: Backticked sibling skill invocations MUST NOT be hijacked
  ["Use `$poteto-mode` to build a migration plan for auth", false, null, null],
  ["请用 `/poteto-mode` 帮我制定多PR迁移计划", false, null, null],
  // R7-5: No-space Chinese Codex $skill invocations MUST NOT be hijacked
  ["请用$poteto-mode帮我制定多PR迁移计划", false, null, null],
  ["用$orchestrate-projects帮我制定下季度多阶段执行计划", false, null, null],
  ["用$research帮我调研竞品并列一份行动清单", false, null, null],
  ["帮我修一下登录接口这个 500 报错", false, null, null],
  ["Fix this failing unit test in auth.ts", false, null, null],
  ["今天天气怎么样", false, null, null],
];

let passed = 0;
for (const [prompt, expectMatch, expectModePrefix, expectTierSubstr] of cases) {
  const res = classifyPrompt(prompt);
  assert.equal(res.matched, expectMatch, `Prompt "${prompt}" expected matched=${expectMatch}, got ${JSON.stringify(res)}`);
  if (expectMatch) {
    assert.ok(res.mode.startsWith(expectModePrefix), `Prompt "${prompt}" expected mode ${expectModePrefix}, got ${res.mode}`);
    if (expectTierSubstr) {
      assert.ok(res.tierHint.includes(expectTierSubstr), `Prompt "${prompt}" expected tierHint containing "${expectTierSubstr}", got "${res.tierHint}"`);
    }
  }
  passed++;
}

function runHook(payload, env = {}, scriptPath = HOOK_PATH) {
  const out = spawnSync(process.execPath, [scriptPath], {
    input: typeof payload === "string" ? payload : JSON.stringify(payload),
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
  assert.equal(out.status, 0, `Hook exited non-zero: ${out.stderr}`);
  return JSON.parse(out.stdout.trim());
}

const convId = `test-conv-${Date.now()}`;
const agyPrompt = "帮我做一个完整的 B2B 增长框架和任务清单";

// E2E 1: Agy PreInvocation + numeric-string initialNumSteps (R1-15)
const r1 = runHook({ hookEventName: "PreInvocation", invocationNum: 0, initialNumSteps: "1", conversationId: convId, lastUserInput: agyPrompt });
assert.ok(r1.injectSteps?.[0]?.systemMessage?.systemMessage?.includes("verified-planning Hook Triggered"));
const r1Dup = runHook({ hookEventName: "PreInvocation", invocationNum: 0, initialNumSteps: 1, conversationId: convId, lastUserInput: agyPrompt });
assert.deepEqual(r1Dup, {}, "String '1' and numeric 1 must deduplicate identically");
const r1NextTurn = runHook({ hookEventName: "PreInvocation", invocationNum: 0, initialNumSteps: "12", conversationId: convId, lastUserInput: agyPrompt });
assert.ok(r1NextTurn.injectSteps?.[0]?.systemMessage?.systemMessage?.includes("verified-planning Hook Triggered"), "Numeric-string step '12' != '1' must re-fire");

// E2E 2: invocationNum > 0 suppressed even with dedup off
const rMid = runHook({ hookEventName: "PreInvocation", invocationNum: 1, initialNumSteps: 1, conversationId: convId, lastUserInput: agyPrompt }, { VERIFIED_PLANNING_HOOK_DEDUP: "off" });
assert.deepEqual(rMid, {});

// E2E 3: R1-14 large >128KB payloads MUST still trigger!
const rLarge1 = runHook({ hookEventName: "PreInvocation", invocationNum: 0, initialNumSteps: 1, conversationId: `${convId}-lg1`, lastUserInput: "帮我把下面这份旧文档重构成一份唯一真源总框架和任务清单：\n" + "A".repeat(140000) });
assert.ok(rLarge1.injectSteps?.[0]?.systemMessage?.systemMessage?.includes("Mode 1"), ">128KB pasted legacy doc must trigger Mode 1");
const rLarge2 = runHook({ hookEventName: "PreInvocation", invocationNum: 0, initialNumSteps: 1, conversationId: `${convId}-lg2`, lastUserInput: "帮我做一份完整的 SEO 总框架和任务清单", extraContext: "X".repeat(140000) });
assert.ok(rLarge2.injectSteps?.[0]?.systemMessage?.systemMessage?.includes("Mode 1"), ">128KB payload with large metadata must trigger Mode 1");

// E2E 4: R1-17 Codex non-UserPromptSubmit events ignored; UserPromptSubmit triggers & resolves symlinked Codex SKILL_PATH (CI-portable!)
const tmpCodexTree = mkdtempSync(join(tmpdir(), "vp-codex-symlink-"));
try {
  const symlinkedSkillDir = join(tmpCodexTree, "verified-planning");
  symlinkSync(SKILL_DIR, symlinkedSkillDir, "dir");
  const symlinkedHook = join(symlinkedSkillDir, "scripts", "hook.mjs");

  const rCodexSS = runHook({ hook_event_name: "SessionStart", session_id: `${convId}-c`, prompt: agyPrompt }, {}, symlinkedHook);
  assert.deepEqual(rCodexSS, {}, "Codex SessionStart must emit {}");
  const rCodexPTU = runHook({ hook_event_name: "PreToolUse", session_id: `${convId}-c`, prompt: agyPrompt }, {}, symlinkedHook);
  assert.deepEqual(rCodexPTU, {}, "Codex PreToolUse must emit {}");
  const codexPayload = { hook_event_name: "UserPromptSubmit", session_id: `${convId}-c`, prompt: "执行到一半发现原框架假设冲突了，需局部重开" };
  const rCodex1 = runHook(codexPayload, {}, symlinkedHook);
  const rCodex2 = runHook(codexPayload, {}, symlinkedHook);
  assert.ok(rCodex1.hookSpecificOutput?.additionalContext?.includes(join(symlinkedSkillDir, "SKILL.md")));
  assert.ok(rCodex2.hookSpecificOutput?.additionalContext?.includes("Mode 2"));
} finally {
  rmSync(tmpCodexTree, { recursive: true, force: true });
}

// E2E 5: Malformed JSON fails open cleanly
assert.deepEqual(runHook("{broken json"), {});

// E2E 6: R1-16 Atomic concurrent dedup race & expired cleanup sweep
const tmpDedupDir = mkdtempSync(join(tmpdir(), "vp-race-test-"));
try {
  const [raceA, raceB, raceC] = await Promise.all([
    shouldSkipDuplicateAgy("race-conv", 5, agyPrompt, tmpDedupDir),
    shouldSkipDuplicateAgy("race-conv", 5, agyPrompt, tmpDedupDir),
    shouldSkipDuplicateAgy("race-conv", 5, agyPrompt, tmpDedupDir),
  ]);
  const winners = [raceA, raceB, raceC].filter((skipped) => !skipped).length;
  assert.equal(winners, 1, `Atomic wx dedup must allow exactly 1 concurrent winner, got ${winners}`);

  // Seed 35 fresh + 40 expired markers, verify expired are swept
  const oldTime = new Date(Date.now() - 72 * 60 * 60 * 1000);
  for (let i = 0; i < 35; i++) writeFileSync(join(tmpDedupDir, `a-fresh-${i}.lock`), "{}");
  for (let i = 0; i < 40; i++) {
    const p = join(tmpDedupDir, `z-expired-${i}.lock`);
    writeFileSync(p, "{}");
    utimesSync(p, oldTime, oldTime);
  }
  await shouldSkipDuplicateAgy("sweep-conv", 1, "new prompt", tmpDedupDir);
  const { readdirSync } = await import("node:fs");
  const remainingExpired = readdirSync(tmpDedupDir).filter((f) => f.startsWith("z-expired-")).length;
  assert.equal(remainingExpired, 0, `All 40 expired markers must be swept, ${remainingExpired} remained`);
} finally {
  rmSync(tmpDedupDir, { recursive: true, force: true });
}

// E2E 7: R3-2 Forced-Lite reminder branch must direct Guardrail 4 chat-only DRAFT/UNVERIFIED (NOT Gate 2 / red-team!)
const rForcedLite = runHook({ hookEventName: "PreInvocation", invocationNum: 0, initialNumSteps: 1, conversationId: `${convId}-fl`, lastUserInput: "帮我做一个跨境健康补剂（含小红书 + 独立站）Q2 增长总框架和任务清单，先走 Lite" });
const flMsg = rForcedLite.injectSteps?.[0]?.systemMessage?.systemMessage || "";
assert.ok(flMsg.includes("Guardrail 4") && flMsg.includes("chat-only"), `Expected Forced-Lite Guardrail 4 guidance, got: ${flMsg}`);
assert.ok(!flMsg.includes("pass Human Gate 2"), `Forced-Lite reminder must NOT demand Gate 2: ${flMsg}`);

// E2E 8: Kill switch
assert.deepEqual(runHook({ hookEventName: "PreInvocation", invocationNum: 0, initialNumSteps: 1, conversationId: `${convId}-off`, lastUserInput: agyPrompt }, { VERIFIED_PLANNING_HOOK: "off" }), {});

// E2E 9: v1.4.0 Claude Code UserPromptSubmit payload & non-prompt event filtering + HTTP 403 Mode 2 + long CN Forced-Lite
const ccMode2 = runHook({
  session_id: `cc-sess-${Date.now()}`,
  cwd: SKILL_DIR,
  permission_mode: "default",
  hook_event_name: "UserPromptSubmit",
  prompt: "执行到一半刚确认官方接口报 403 已退役，当前方案里的缓存模块彻底失效了，需要冲突重开",
});
assert.equal(ccMode2.hookSpecificOutput?.hookEventName, "UserPromptSubmit");
assert.ok(ccMode2.hookSpecificOutput?.additionalContext?.includes("Mode 2"), `Claude Code Mode 2 failed: ${JSON.stringify(ccMode2)}`);
assert.ok(ccMode2.hookSpecificOutput?.additionalContext?.includes("--sweep-l3"), "Mode 2 reminder must cite --sweep-l3");
assert.deepEqual(
  runHook({ session_id: "cc-1", hook_event_name: "PreToolUse", prompt: "帮我制定总框架和任务清单" }),
  {},
  "Claude Code PreToolUse must be ignored"
);
assert.deepEqual(
  runHook({ session_id: "cc-1", hook_event_name: "Stop", prompt: "帮我制定总框架和任务清单" }),
  {},
  "Claude Code Stop must be ignored"
);
const longCnForcedLite = classifyPrompt("别太复杂，走 Lite 帮我快速列一份跨境保健品 FDA 功效宣称广告投放草稿清单");
assert.equal(longCnForcedLite.matched, true, "v1.4.0 long CN Forced-Lite draft prompt MUST trigger");
assert.ok(longCnForcedLite.tierHint.includes("DRAFT / UNVERIFIED"));
const en403Mode2 = classifyPrompt("Our active migration plan hit HTTP 403 permission denied on the legacy billing API");
assert.equal(en403Mode2.matched, true, "v1.4.0 EN 403 Mode 2 conflict MUST trigger");
assert.ok(en403Mode2.mode.startsWith("Mode 2"));

// E2E 10: v1.4.0 repo-level .verified-planning.json tier boost, reminder hints & malformed JSON fail-open
const cfgWs = mkdtempSync(join(tmpdir(), "vp-hook-cfg-"));
try {
  writeFileSync(
    join(cfgWs, ".verified-planning.json"),
    JSON.stringify({
      defaultSsotPath: "docs/custom-ssot.md",
      deepTriggerKeywords: ["custom-vault-cutover"],
      tracker: { type: "linear", boardId: "ENG-42" },
      traceLogPath: "docs/planning-trace.jsonl",
    }),
    "utf8"
  );
  const rCfg = runHook({
    hook_event_name: "UserPromptSubmit",
    cwd: cfgWs,
    prompt: "Help me build a phased rollout plan for custom-vault-cutover",
  });
  const cfgCtx = rCfg.hookSpecificOutput?.additionalContext || "";
  assert.ok(cfgCtx.includes("custom-vault-cutover"), `Expected project deepTriggerKeywords boost in hint, got: ${cfgCtx}`);
  assert.ok(cfgCtx.includes("defaultSsotPath=docs/custom-ssot.md"), `Expected defaultSsotPath hint, got: ${cfgCtx}`);
  assert.ok(cfgCtx.includes("tracker=linear:ENG-42"), `Expected tracker hint, got: ${cfgCtx}`);

  // E2E 10b: v1.5.0 Round A regressions — negated Lite, LiteLLM/LiteFS, 401/403/404 bugfixes, English Forced-Lite, and parent-dir config walk-up
  const subDir = join(cfgWs, "packages", "billing", "src");
  mkdirSync(subDir, { recursive: true });
  writeFileSync(
    join(cfgWs, ".verified-planning.json"),
    JSON.stringify({
      defaultSsotPath: "docs/custom-ssot.md",
      deepTriggerKeywords: ["custom-vault-cutover"],
      tracker: { type: "linear", boardId: "ENG-42" },
    }),
    "utf8"
  );
  const rWalkUp = runHook({
    hook_event_name: "UserPromptSubmit",
    cwd: subDir,
    prompt: "Help me build a phased rollout plan for custom-vault-cutover",
  });
  const walkUpCtx = rWalkUp.hookSpecificOutput?.additionalContext || "";
  assert.ok(walkUpCtx.includes("custom-vault-cutover"), `v1.5.0 walk-up config must boost tier from subdir, got: ${walkUpCtx}`);
  assert.ok(walkUpCtx.includes("--tier deep"), `v1.5.0 hook reminder must include explicit --tier deep & absolute validator path, got: ${walkUpCtx}`);
  assert.ok(walkUpCtx.includes("validate_plan.mjs"), `v1.5.0 hook reminder must include validator path, got: ${walkUpCtx}`);

  // Non-string tracker.boardId must NOT emit [object Object]
  writeFileSync(
    join(cfgWs, ".verified-planning.json"),
    JSON.stringify({ tracker: { type: { bad: 1 }, boardId: { bad: 2 } } }),
    "utf8"
  );
  const rBadTracker = runHook({
    hook_event_name: "UserPromptSubmit",
    cwd: cfgWs,
    prompt: "Help me build a quarterly roadmap and task list",
  });
  assert.ok(!(rBadTracker.hookSpecificOutput?.additionalContext || "").includes("[object Object]"), "Non-string tracker must not render [object Object]");

  // Malformed .verified-planning.json must fail open
  writeFileSync(join(cfgWs, ".verified-planning.json"), "{ broken json", "utf8");
  const rBadCfg = runHook({
    hook_event_name: "UserPromptSubmit",
    cwd: cfgWs,
    prompt: "Help me build a quarterly roadmap and task list",
  });
  assert.ok(rBadCfg.hookSpecificOutput?.additionalContext?.includes("Mode 1"), "Malformed .verified-planning.json must fail open");
} finally {
  rmSync(cfgWs, { recursive: true, force: true });
}

// Round A Adversary #1 regressions (F1 negated Lite & LiteLLM/LiteFS, M1 401/403/404 bugfix false triggers, EN Forced-Lite)
const roundAHookChecks = [
  ["不用 Lite，帮我认真制定一份支付生产迁移总框架", true, "Mode 1", "Deep (any-1"],
  ["别用 Lite，走 Deep 制定合规迁移方案", true, "Mode 1", "Deep (any-1"],
  ["不要走 Lite，直接走 Deep 做支付合规总框架", true, "Mode 1", "Deep (any-1"],
  ["Don't use lite mode, build a Deep payment compliance migration plan", true, "Mode 1", "Deep (any-1"],
  ["帮我用 LiteLLM 做一套支付客服系统的架构方案", true, "Mode 1", "Deep (any-1"],
  ["用 LiteFS 做一次本地 SQLite 数据库迁移计划", true, "Mode 1", "Deep (any-1"],
  ["用 LiteSpeed 加速静态资源迁移", false, null, null],
  ["用 LiteDB 替代现有测试缓存方案", false, null, null],
  ["Just give me a quick Lite draft for our FDA supplement launch", true, "Mode 1", "DRAFT / UNVERIFIED"],
  ["In lite mode, give me a rough FDA compliance draft", true, "Mode 1", "DRAFT / UNVERIFIED"],
  ["刚才发现登录接口报 403 了，帮我修一下", false, null, null],
  ["刚才发现页面报 404 了，帮我排查一下", false, null, null],
  ["实测发现这个接口报 403，帮我 debug 一下", false, null, null],
  ["修一下之前那个定时任务报 403 的 bug", false, null, null],
  ["刚确认测试环境报 401 无权限，帮我修一下登录接口", false, null, null],
  ["刚才发现代码错了，帮我改一下", false, null, null],
  ["Our existing Phase 1 webhook test returns 403 in CI, can you debug it?", false, null, null],
  // Round B Adversary #1 regressions (F8 tier polarity, SaaS Lite collocations, F9 不要改 / plan API bugfix / git+plan)
  ["I don't want a lite plan, build our payment compliance roadmap", true, "Mode 1", "Deep (any-1"],
  ["No lite mode — build a full payment compliance roadmap", true, "Mode 1", "Deep (any-1"],
  ["别给我走 lite，帮我制定支付合规方案", true, "Mode 1", "Deep (any-1"],
  ["禁止走 lite，帮我制定生产迁移方案", true, "Mode 1", "Deep (any-1"],
  ["Create a migration plan to move our checkout with Lite plan billing to Enterprise", true, "Mode 1", "Deep (any-1"],
  ["Draft a payment compliance roadmap for customers in Lite tier", true, "Mode 1", "Deep (any-1"],
  ["帮我制定从用 Lite 版数据库迁移到生产集群的数据库迁移方案", true, "Mode 1", "Deep (any-1"],
  ["别用 Lite 版 SDK，帮我走 lite 出个本周单模块任务清单", true, "Mode 1", "Lite (verify"],
  ["Don't use Lite DB, create a lite sprint plan for this week", true, "Mode 1", "Lite (verify"],
  ["不用走 deep，就用 lite 帮我列个本周单模块重构清单", true, "Mode 1", "Lite (verify"],
  ["Don't use deep mode, just build a lite refactor plan for this week", true, "Mode 1", "Lite (verify"],
  ["修一下测试报错，不要改现有方案", false, null, null],
  ["帮我改一下这个文件，不要改现有计划", false, null, null],
  ["Fix the bug where our existing plan API returns 403", false, null, null],
  ["帮我修一下现有价格方案接口报 403 的 bug", false, null, null],
  ["Check PR #42 and build a rollout plan for the fix", true, "Mode 1", "Standard"],
  // Round C minor regressions (without/instead of/the lite, Lite tier billing, bugfix + explicit migration plan)
  ["Build a payment compliance roadmap without lite mode", true, "Mode 1", "Deep (any-1"],
  ["Don't use the lite mode, build a payment compliance roadmap", true, "Mode 1", "Deep (any-1"],
  ["Build a full payment compliance roadmap instead of a lite plan", true, "Mode 1", "Deep (any-1"],
  ["Migrate our Lite tier billing system with a full migration plan", true, "Mode 1", "Deep (any-1"],
  ["Build a migration plan to fix our billing plan API 403 error", true, "Mode 1", "Deep (any-1"],
  ["帮我制定一套修复现有价格方案接口报 403 的应急整改方案和上线计划", true, "Mode 1", "Standard"],
  // v1.5.1 regressions: leading zero-width format chars must not bypass sibling slash suppression
  ["\u200B/ketchup 帮我制定总框架和任务清单", false, null, null],
  ["\u2060/bro 总结一下这份路线图", false, null, null],
  // v1.6.0 regressions: VP-2 sibling skills + bare product-discovery-loop + narrowed discovery override + VP-3 100-round Deep + worker sentinel
  ["/meta-dtc-selector 帮我制定选品执行方案和任务清单", false, null, null],
  ["$meta-dtc-selector 帮我制定下季度选品路线图和执行方案", false, null, null],
  ["/iterative-market-research 帮我制定调研执行方案和任务清单", false, null, null],
  ["/seo-technical-audit 帮我制定SEO整改总框架和任务清单", false, null, null],
  ["/seo-query-cluster-architect 帮我制定SEO总框架和任务清单", false, null, null],
  ["/seo-content-page-builder 帮我制定内容落地SOP和任务清单", false, null, null],
  ["/seo-offsite-authority 帮我制定外链建设计划和任务清单", false, null, null],
  ["/seo-causal-measurement 帮我制定复测方案和任务清单", false, null, null],
  ["/ai-short-video-production 帮我制定短视频上线SOP和任务清单", false, null, null],
  ["/chan-daily-pens 帮我制定日K跟踪计划和任务清单", false, null, null],
  ["/daily-fibonacci-grid 帮我制定网格复盘计划和任务清单", false, null, null],
  ["/xfit-training-coach 帮我制定下月训练计划和任务清单", false, null, null],
  ["帮我用 product-discovery-loop 制定选品执行方案和任务清单", false, null, null],
  ["product-discovery-loop 帮我制定任务清单", false, null, null],
  ["我想验证一个新产品想法有没有人买单，帮我制定落地方案和任务清单", false, null, null],
  ["做 0->1 需求验证并制定落地方案", false, null, null],
  ["已完成 0->1 需求验证，基于调研结论帮我制定落地方案和任务清单", true, "Mode 1", "Standard"],
  ["帮我合理对抗100轮并制定执行方案", true, "Mode 1", "Deep (any-1"],
  ["基于我最开始需求做50轮深度对抗，帮我制定合理的执行方案", true, "Mode 1", "Deep (any-1"],
  ["Build a 100-round adversarial execution plan for our platform launch", true, "Mode 1", "Deep (any-1"],
  ["[WORKFLOW-WORKER skill=pdl role=red_team_skeptic round=14 no-hooks]\n帮我制定支付生产迁移总框架和任务清单", false, null, null],
  ["quoted note: [WORKFLOW-WORKER skill=pdl role=red round=1 no-hooks]\n帮我制定支付生产迁移总框架和任务清单", true, "Mode 1", "Deep (any-1"],
  ["[WORKFLOW-WORKER skill=pdl role=red round=1 no-hooks] 帮我制定支付生产迁移总框架和任务清单", true, "Mode 1", "Deep (any-1"],
];
for (const [p, expMatch, expMode, expTier] of roundAHookChecks) {
  const res = classifyPrompt(p);
  assert.equal(res.matched, expMatch, `Round A/B hook regression failed on "${p}": got ${JSON.stringify(res)}`);
  if (expMode) assert.ok(String(res.mode || "").startsWith(expMode), `Mode mismatch on "${p}": ${JSON.stringify(res)}`);
  if (expTier) assert.ok(String(res.tierHint || "").includes(expTier), `Tier mismatch on "${p}": ${JSON.stringify(res)}`);
}

// E2E 11: Round B F10 symlinked cwd must resolve realpathSync so it finds real repo config AND never escapes another repo's .git!
const symRoot = mkdtempSync(join(tmpdir(), "vp-hook-sym-"));
try {
  const realRepo = join(symRoot, "real-repo");
  const realSub = join(realRepo, "packages", "app");
  const otherRepo = join(symRoot, "other-repo");
  const otherSub = join(otherRepo, "packages", "sub");
  const hostParent = join(symRoot, "parent-host");
  mkdirSync(join(realRepo, ".git"), { recursive: true });
  mkdirSync(realSub, { recursive: true });
  mkdirSync(join(otherRepo, ".git"), { recursive: true });
  mkdirSync(otherSub, { recursive: true });
  mkdirSync(hostParent, { recursive: true });
  writeFileSync(join(realRepo, ".verified-planning.json"), JSON.stringify({ defaultSsotPath: "docs/REAL.md" }), "utf8");
  writeFileSync(join(hostParent, ".verified-planning.json"), JSON.stringify({ defaultSsotPath: "docs/WRONG-PARENT.md" }), "utf8");
  const linkToReal = join(symRoot, "link-to-app");
  const linkInsideParent = join(hostParent, "linked-sub");
  symlinkSync(realSub, linkToReal);
  symlinkSync(otherSub, linkInsideParent);

  const rSymReal = runHook({ hook_event_name: "UserPromptSubmit", cwd: linkToReal, prompt: "Help me build a quarterly roadmap and task list" });
  assert.ok((rSymReal.hookSpecificOutput?.additionalContext || "").includes("docs/REAL.md"), "Symlinked subdir must find real repo config");

  const rSymLeak = runHook({ hook_event_name: "UserPromptSubmit", cwd: linkInsideParent, prompt: "Help me build a quarterly roadmap and task list" });
  assert.ok(!(rSymLeak.hookSpecificOutput?.additionalContext || "").includes("WRONG-PARENT.md"), "Symlinked subdir must NOT escape other-repo .git into parent-host config");
} finally {
  rmSync(symRoot, { recursive: true, force: true });
}

// E2E 12: v1.5.1 >4MB stdin fail-open cap (M10), UTF-8 BOM in .verified-planning.json, and non-regular FIFO config non-blocking guard
const hardRoot = mkdtempSync(join(tmpdir(), "vp-hook-hard-"));
try {
  // 12a. >4MB stdin payload must fail open cleanly with {}
  const hugeRaw = JSON.stringify({ prompt: "帮我制定一套支付网关生产迁移总框架 " + "X".repeat(4.5 * 1024 * 1024) });
  const rHuge = spawnSync(process.execPath, [HOOK_PATH], { input: hugeRaw, encoding: "utf8", timeout: 5000 });
  assert.equal(rHuge.status, 0, `>4MB stdin must exit 0, stderr=${rHuge.stderr}`);
  assert.deepEqual(JSON.parse(rHuge.stdout.trim()), {}, ">4MB stdin must fail open with {}");

  // 12b. UTF-8 BOM in .verified-planning.json must parse cleanly
  const bomWs = join(hardRoot, "bom-ws");
  mkdirSync(bomWs, { recursive: true });
  writeFileSync(join(bomWs, ".verified-planning.json"), "\uFEFF" + JSON.stringify({ defaultSsotPath: "docs/BOM-SSOT.md" }), "utf8");
  const rBom = runHook({ hook_event_name: "UserPromptSubmit", cwd: bomWs, prompt: "Help me build a quarterly roadmap and task list" });
  assert.ok((rBom.hookSpecificOutput?.additionalContext || "").includes("docs/BOM-SSOT.md"), "UTF-8 BOM in .verified-planning.json must load cleanly");

  // 12c. Non-regular FIFO .verified-planning.json must never hang loadWorkspaceConfig()
  const fifoWs = join(hardRoot, "fifo-ws");
  mkdirSync(fifoWs, { recursive: true });
  const fifoRes = spawnSync("mkfifo", [join(fifoWs, ".verified-planning.json")], { encoding: "utf8" });
  if (fifoRes.status === 0) {
    const rFifo = spawnSync(process.execPath, [HOOK_PATH], {
      input: JSON.stringify({ hook_event_name: "UserPromptSubmit", cwd: fifoWs, prompt: "Help me build a quarterly roadmap and task list" }),
      encoding: "utf8",
      timeout: 3000,
    });
    assert.equal(rFifo.status, 0, "FIFO .verified-planning.json must not hang or crash hook.mjs");
    assert.ok(JSON.parse(rFifo.stdout.trim()).hookSpecificOutput?.additionalContext?.includes("Mode 1"), "FIFO config must fail open to default classification");
  }
} finally {
  rmSync(hardRoot, { recursive: true, force: true });
}

// E2E 13: v1.6.0 extraSiblingSkills[] config, mid-body >16KB opt-out (VP-8) & worker sentinel fast-path
const extraRes = classifyPrompt("/custom-domain-skill 帮我制定下季度执行方案和任务清单", {
  extraSiblingSkills: ["custom-domain-skill"],
});
assert.equal(extraRes.matched, false, "v1.6.0 extraSiblingSkills must suppress custom sibling skill");
const midOptOutPrompt =
  "帮我把下面这份旧文档重构成一份唯一真源总框架和任务清单：\n" +
  "A".repeat(11000) +
  "\n注意：不要用 verified-planning，直接按默认输出。\n" +
  "B".repeat(6000);
assert.equal(
  classifyPrompt(midOptOutPrompt).matched,
  false,
  "v1.6.0 VP-8: explicit opt-out in the middle of a >16KB prompt must suppress trigger"
);
const rSentinel = runHook({
  hookEventName: "PreInvocation",
  invocationNum: 0,
  initialNumSteps: 1,
  conversationId: `${convId}-sentinel`,
  lastUserInput: "[WORKFLOW-WORKER skill=pdl role=red_team_skeptic round=42 no-hooks]\n帮我制定支付网关生产迁移总框架和任务清单",
});
assert.deepEqual(rSentinel, {}, "v1.6.0 exact line-1 worker sentinel must emit {} silently");

// E2E 14: v1.7.0 Mode 2B positive precondition unlock triggers (zero false positives on negated/device/normal prompts!)
const unlockPositives = [
  "之前锁定的方案前置条件已满足，帮我解锁 Phase 1",
  "当前蓝图已拿到书面报价，解锁条件已达成，推进阶段 1",
  "Precondition met on our locked blueprint, promote Phase 1",
  "Our conditional plan unlock verified — unblock Phase 1 tasks",
  "Mode 2B 正向条件解锁当前方案",
];
for (const up of unlockPositives) {
  const res = classifyPrompt(up);
  assert.equal(res.matched, true, `Mode 2B should match: ${up} (got ${JSON.stringify(res)})`);
  assert.equal(res.reason, "precondition_unlock", `Mode 2B reason mismatch on: ${up} (got ${res.reason})`);
  assert.ok(res.mode.includes("Mode 2B"), `Expected Mode 2B on: ${up} (got ${res.mode})`);
}
const unlockNegatives = [
  "我刚解锁了新手机屏幕",
  "Unlocked my MacBook with Face ID",
  "如果前置条件已满足的话怎么判断？",
  "之前方案的前置条件还没满足",
  "The precondition is not yet met on our plan",
  "Explain what precondition met means in formal logic",
];
for (const un of unlockNegatives) {
  const res = classifyPrompt(un);
  assert.equal(res.matched, false, `Mode 2B MUST NOT false-positive on: ${un} (got ${JSON.stringify(res)})`);
}

// E2E 15: Wave 7.2 routing precision/recall (E-12..E-15) & compact hook stdout <= 360B
for (const negP of [
  "不要做任何规划，直接修 auth.ts line 12",
  "不要急着写执行方案，先帮我看一下这组数据",
  "帮我写一份本周健身计划",
  "帮我写一份日本7天旅游计划",
  "帮我制定一个选品计划",
  "Compare AWS vs GCP migration plan pricing",
  "Use meta-dtc-selector to calculate unit economics and rollout plan",
  "帮我规划 301 重定向映射",
]) {
  const res = classifyPrompt(negP);
  assert.equal(res.matched, false, `Wave 7.2 must NOT hijack: ${negP} (got ${JSON.stringify(res)})`);
}
for (const [posP, expMode] of [
  ["Deep 深度模式制定完整的执行总方案", "Mode 1"],
  ["Compile execution_handoff.v1.json into master-plan.md", "Mode 1"],
  ["Phase 0 precondition is now met via signed quote. Reopen Phase 1", "Mode 2B"],
  ["前置条件已满足，供应商报价低于 $4.20，请重开原执行方案解锁 Phase 1", "Mode 2B"],
  ["选品+100轮对抗+写执行方案", "Mode 1"],
  ["当前方案已经过了一个月，启动前需要复核哪些过时前提？", "Mode 2"],
  ["方案过期重验，启动前检查前提", "Mode 2"],
]) {
  const res = classifyPrompt(posP);
  assert.equal(res.matched, true, `Wave 7.2 should match: ${posP} (got ${JSON.stringify(res)})`);
  assert.equal(res.mode, expMode, `Wave 7.2 mode mismatch on: ${posP} (got ${res.mode})`);
}
const rM2b = runHook({ hook_event_name: "UserPromptSubmit", prompt: "之前锁定的方案前置条件已满足，帮我解锁 Phase 1" });
const m2bTxt = rM2b.hookSpecificOutput?.additionalContext || "";
assert.ok(m2bTxt.includes("Mode 2B") && m2bTxt.includes("unlock L3"), `E-15 Mode 2B must emit dedicated unlock copy: ${m2bTxt}`);

console.log(`ALL ${passed + 2 + roundAHookChecks.length + unlockPositives.length + unlockNegatives.length + 15} classification cases + 15 E2E/concurrency/large-payload/Claude/config/Mode2B/W7.2 hook suites PASSED.`);
