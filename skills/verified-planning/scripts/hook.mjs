#!/usr/bin/env node
/**
 * Three-runtime auto-trigger hook for verified-planning (v1.7.0):
 *  - Google Antigravity (`PreInvocation`)
 *  - OpenAI Codex (`UserPromptSubmit`)
 *  - Claude Code (`UserPromptSubmit`)
 *
 * Design guarantees:
 * - Zero external dependencies, <30ms execution, fails open ({}).
 * - Supports large payloads (up to 4MB stdin) via O(N) byte accounting + bounded classification window.
 * - Optional repo-level `.verified-planning.json` walk-up discovery via realpathSync (up to `.git` boundary, max 12 levels),
 *   skipping non-regular files (FIFOs/sockets/dirs) and stripping UTF-8 BOM.
 * - Clause-level Lite/Deep polarity evaluation so negated Lite/Deep or SaaS "Lite tier" mentions never invert tiers.
 */

import { createHash } from "node:crypto";
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { mkdir, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DEDUP_TTL_MS = 12 * 60 * 60 * 1000;
const SHORT_DEDUP_TTL_MS = 20 * 1000;
const MAX_STDIN_BYTES = 4 * 1024 * 1024;
const MAX_CONFIG_WALK_DEPTH = 12;

function resolveSkillPath() {
  const invoked =
    process.argv[1] && (process.argv[1].endsWith("hook.mjs") || process.argv[1].endsWith("/hook.mjs"))
      ? process.argv[1]
      : fileURLToPath(import.meta.url);
  return resolve(dirname(invoked), "..", "SKILL.md");
}

function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Walk upward from realpathSync(dir) (up to `.git` boundary or MAX_CONFIG_WALK_DEPTH) to load optional `.verified-planning.json`.
 * Resolving symlinks first prevents missing real repo configs or escaping another repo's `.git` boundary!
 */
export function loadWorkspaceConfig(dir) {
  if (!dir || typeof dir !== "string") return null;
  try {
    let cur = resolve(dir);
    try {
      cur = realpathSync(cur);
    } catch {
      // Directory might not exist; fail open cleanly below
    }
    for (let depth = 0; depth < MAX_CONFIG_WALK_DEPTH; depth++) {
      const cfgPath = join(cur, ".verified-planning.json");
      if (existsSync(cfgPath)) {
        const st = statSync(cfgPath);
        if (!st.isFile() || st.size > 256 * 1024) {
          return null;
        }
        const raw = readFileSync(cfgPath, "utf8").replace(/^\uFEFF/, "");
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          return parsed;
        }
        return null;
      }
      if (existsSync(join(cur, ".git"))) {
        break;
      }
      const parent = dirname(cur);
      if (parent === cur) break;
      cur = parent;
    }
    return null;
  } catch {
    return null;
  }
}

// Exact line-1 isolated worker sentinel (matches epistemic-contract.v2.json worker_sentinel_regex)
export const WORKER_SENTINEL_RE = /^\[WORKFLOW-WORKER skill=[a-z0-9_-]+ role=[a-z0-9_-]+ round=\d+ no-hooks\]\r?\n/;

// Slash & Codex $skill command classification
const SIBLING_SKILLS = "bro|ketchup|ketchup-video|unslop|deslop|tdd|tdd-loop|how|why|teach|teach-course|reframe|ask-matt|code-review|correct|blast-radius|fix-ci|fix-merge-conflicts|make-pr-easy-to-review|show-me-your-work|babysit|compact|schedule|browser|learn|boost|recall|reflect|sharpen|no-comments|thermos|interrogate|architect|arena|swarm|statechart|figure-it-out|grill-me|grill-with-docs|grilling|wayfinder|triage|wizard|handoff|plugin|orchestrate-projects|project-iteration-loop|project-ops-lessons|poteto-mode|product-discovery-loop|research|idea-canvas|to-spec|to-tickets|implement|implement-spec|local-knowledge|visualize|codebase-design|improve-codebase-architecture|diagnosing-bugs|domain-modeling|loop-me|meta-dtc-selector|iterative-market-research|seo-technical-audit|seo-query-cluster-architect|seo-content-page-builder|seo-offsite-authority|seo-causal-measurement|ai-short-video-production|visual-benchmark-design|chan-daily-pens|daily-fibonacci-grid|xfit-training-coach";
const HYPHENATED_SIBLING_SKILLS = "ketchup-video|tdd-loop|teach-course|ask-matt|code-review|blast-radius|fix-ci|fix-merge-conflicts|make-pr-easy-to-review|show-me-your-work|no-comments|figure-it-out|grill-me|grill-with-docs|orchestrate-projects|project-iteration-loop|project-ops-lessons|poteto-mode|product-discovery-loop|idea-canvas|to-spec|to-tickets|implement-spec|local-knowledge|codebase-design|improve-codebase-architecture|diagnosing-bugs|domain-modeling|loop-me|meta-dtc-selector|iterative-market-research|seo-technical-audit|seo-query-cluster-architect|seo-content-page-builder|seo-offsite-authority|seo-causal-measurement|ai-short-video-production|visual-benchmark-design|chan-daily-pens|daily-fibonacci-grid|xfit-training-coach";
const NON_PLANNING_SLASH = new RegExp(`^` + "`?" + `[/$](?:${SIBLING_SKILLS})` + "`?" + `(?![a-zA-Z0-9_\\/-])`, "i");
const MID_PROMPT_SIBLING_DOLLAR = new RegExp(`(?<![a-zA-Z0-9_])\\$(?:${SIBLING_SKILLS})(?![a-zA-Z0-9_\\/-])`, "i");
const MID_PROMPT_SIBLING_SLASH_VERB = new RegExp(`(?:请?用|使用|调用|走|\\b(?:use|run|invoke|call)\\b)\\s*` + "`?" + `[/$](?:${SIBLING_SKILLS})` + "`?" + `(?![a-zA-Z0-9_\\/-])`, "i");
const MID_PROMPT_SIBLING_HYPHEN = new RegExp(`(?:^|[\\s，,。；;（(\`])\\/(?:${HYPHENATED_SIBLING_SKILLS})(?![a-zA-Z0-9_\\/-])`, "i");
const BARE_SIBLING_SKILL_CALL = new RegExp(`(?:^\`?(?:product-discovery-loop|meta-dtc-selector)\`?(?![a-zA-Z0-9_/-])|(?:请?用|使用|调用|走|跑|\\b(?:use|run|invoke|call)\\b)\\s*\`?(?:product-discovery-loop|meta-dtc-selector|${HYPHENATED_SIBLING_SKILLS})\`?(?![a-zA-Z0-9_/-]))`, "i");
const EXPLICIT_CHAIN_TO_EXEC_PLAN = /(?:(?:然后|再|并|之后|后).{0,10}(?:生成|写|制定|出|编译|编制)(?:一?[份套个])?.{0,10}(?:执行总?方案|落地总?计划|行动计划|执行路线图|任务清单|master-plan)|(?:\b(?:and\s+)?then\s+(?:compile|generate|build|write|create)\s+(?:an?\s+|the\s+)?(?:execution\s+plan|master[- ]plan|rollout\s+plan|roadmap|task\s+list)\b))/i;
const HANDOFF_COMPILE_TRIGGER = /(?:execution_handoff[._a-z0-9-]*\.json|\bcompile_handoff(?:\.mjs)?\b)/i;
const NEUTRAL_SLASH_PREFIX = /^\/(?:goal|plan|teamwork)\b\s*/i;
const FIGURE_IT_OUT_PHRASE = /^(?:please\s+)?figure\s+it\s+out\b/i;

function matchesExtraSiblingSkill(prompt, config) {
  const list = Array.isArray(config?.extraSiblingSkills) ? config.extraSiblingSkills : [];
  const cleaned = list
    .filter((x) => typeof x === "string" && /^[a-zA-Z0-9][a-zA-Z0-9_-]{1,63}$/.test(x.trim()))
    .map((x) => escapeRegex(x.trim()));
  if (cleaned.length === 0) return false;
  const alt = cleaned.join("|");
  const lead = new RegExp(`^` + "`?" + `[/$](?:${alt})` + "`?" + `(?![a-zA-Z0-9_\\/-])`, "i");
  const midDollar = new RegExp(`(?<![a-zA-Z0-9_])\\$(?:${alt})(?![a-zA-Z0-9_\\/-])`, "i");
  const midVerb = new RegExp(`(?:请?用|使用|调用|走|\\b(?:use|run|invoke|call)\\b)\\s*` + "`?" + `(?:[/$])?(?:${alt})` + "`?" + `(?![a-zA-Z0-9_\\/-])`, "i");
  const midSlash = new RegExp(`(?:^|[\\s，,。；;（(\`])\\/(?:${alt})(?![a-zA-Z0-9_\\/-])`, "i");
  return lead.test(prompt) || midDollar.test(prompt) || midVerb.test(prompt) || midSlash.test(prompt);
}

function hasMidBodyExplicitNegation(fullText) {
  const lower = fullText.toLowerCase();
  for (const needle of ["verified-planning", "这个 skill", "这个skill"]) {
    let idx = lower.indexOf(needle);
    while (idx >= 0) {
      const win = fullText.slice(Math.max(0, idx - 64), Math.min(fullText.length, idx + needle.length + 48));
      if (EXPLICIT_NEGATION_PRE.test(win) || EXPLICIT_NEGATION_POST.test(win)) {
        return true;
      }
      idx = lower.indexOf(needle, idx + needle.length);
    }
  }
  return false;
}

export function normalizePrompt(rawPrompt) {
  const bomFree = String(rawPrompt || "").replace(/^\uFEFF/, "");
  if (WORKER_SENTINEL_RE.test(bomFree)) {
    return { text: "", suppressedSlash: false, workerSentinel: true, middleOptOut: false };
  }
  let s = bomFree
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, "")
    .trim();
  if (!s) return { text: "", suppressedSlash: false, workerSentinel: false, middleOptOut: false };

  let middleOptOut = false;
  if (s.length > 16000) {
    middleOptOut = hasMidBodyExplicitNegation(s);
    s = s.slice(0, 10000) + "\n\n" + s.slice(-4000);
  }

  s = s.replace(/```[\s\S]*?```/g, " ").replace(/~~~[\s\S]*?~~~/g, " ");

  if (/^@\[Quote\]/i.test(s) && /\n\s*\n/.test(s)) {
    const parts = s.split(/\n\s*\n/);
    if (parts.length > 1 && parts.slice(1).join("\n").trim().length >= 4) {
      s = parts.slice(1).join("\n\n").trim();
    }
  }

  const nonQuoteLines = s
    .split(/\r?\n/)
    .filter((l) => !/^\s*>/.test(l))
    .join("\n")
    .trim();
  if (nonQuoteLines.length >= 4) {
    s = nonQuoteLines;
  }

  s = s.replace(/https?:\/\/\S+/gi, " ");
  s = s.replace(/(?:^|\s)@[\w./-]+(?:\.[a-z0-9]+)\b/gi, " ").trim();

  if (NON_PLANNING_SLASH.test(s) || FIGURE_IT_OUT_PHRASE.test(s)) {
    return { text: s, suppressedSlash: true, workerSentinel: false, middleOptOut };
  }

  s = s.replace(NEUTRAL_SLASH_PREFIX, "").trim();

  return { text: s, suppressedSlash: false, workerSentinel: false, middleOptOut };
}

// 1. Explicit invocation, explicit opt-out, and plugin self-maintenance guards
const EXPLICIT_TRIGGER = /(?<![a-zA-Z0-9_-])(?:\$|\/)?verified-planning(?![a-zA-Z0-9_-])/i;
const EXPLICIT_NEGATION_PRE = /(?:不要用|别用|不用|不需要|无需|不必|不要走|别走|不走|跳过|别触发|不触发|忽略|绕过|关掉|禁用|\b(?:don'?t|do not|never|skip|without|no)\s+(?:(?:use|using|run|running|trigger|invoke|load|activate|apply|follow)\s+)?)(?:.{0,12})(?:verified-planning|这个\s*skill)/i;
const EXPLICIT_NEGATION_POST = /(?:verified-planning|这个\s*skill).{0,16}(?:不要用?|别用?|不用|不需要|无需|不必|跳过|别触发|不触发|关掉|禁用|\boff\b|\bskip\b)/i;
const SELF_MAINTENANCE_NEG = /(?:verified-planning.{0,30}(?:插件|hook\.mjs|validate_plan\.mjs|test_hook\.mjs|test_validator\.mjs|SKILL\.md|hooks\.json|plugin\.json|触发器)|(?:hook\.mjs|validate_plan\.mjs|test_hook\.mjs|test_validator\.mjs|SKILL\.md|hooks\.json).{0,24}(?:bug|报错|修|改|测试))/i;
const META_SKILL_DISCUSSION_NEG = /(?:这个\s*skill|把.*做成\s*skill|升级.*skill|合并.*skill|整理(?:一下)?(?:你的|刚才的|上面的)?回复|解释给我听)/i;

const NEGATED_PLAN_INTENT_NEG = /(?:(?:不要|别|先别|暂不|不用|无需|不必)(?:再)?(?:急着|着急|马上去?|立刻|直接)?(?:做|写|制定|生成|出|列|搞)?(?:一?[份套个]|任何|完整)?(?:执行|落地|行动)?(?:规划|计划|方案|框架|路线图)|\b(?:don'?t|do\s+not|no|never|without)\s+(?:(?:rush\s+to\s+)?(?:make|write|create|build|draft|do)\s+)?(?:any\s+)?(?:plan(?:ning)?|roadmap|framework)\b)/i;
const PERSONAL_LIFESTYLE_PLAN_NEG = /(?:(?:健身|训练|撸铁|增肌|减脂|减肥|饮食|食谱|旅游|旅行|行程|出游|自由行|自驾游|学习|备考|复习|考研|雅思|托福|读书|早睡|作息|婚礼|旅行).{0,6}(?:计划|规划|清单|攻略)|\b(?:meal|diet|workout|fitness|exercise|training|travel|trip|vacation|itinerary|study|exam|reading|wedding)\s+(?:plan|schedule|checklist)\b)/i;
const PURE_SEO_301_NEG = /(?:(?:规划|制定|设计|整理|输出)(?:一下|一份)?\s*301\b|\b301\s+redirect\s+(?:plan|map|mapping|strategy|rules?)\b)/i;
const PURE_COMPARE_PRICING_NEG = /(?:^(?:compare|contrast)\b.{0,48}\b(?:pricing|prices?|cost|costs|tiers?)\b|(?:对比|比较)(?:一下)?.{0,28}(?:价格|定价|费用|套餐|年费))/i;

// 2. Hard negative exclusions (non-planning tasks that must NOT be hijacked)
const PURE_DISCOVERY_NEG = /(?:0\s*(?:->|→|到)\s*1|\b(?:0\s+to\s+1|zero\s+to\s+one)\b|新产品.{0,12}(?:验证|发现|调研)|选品(?:计划|规划|方案)|验证.{0,10}新想法|有没有人买单|需求验证|市场\s*cdd|商业尽调|最小\s*poc|\bpmf\b|用户访谈|客户发现|\b(?:product\s+discovery|customer\s+discovery|validate\s+a\s+new\s+(?:product|idea)|market\s+cdd|minimal\s+poc|product-discovery-loop)\b)/i;
const POST_DISCOVERY_PLAN_OVERRIDE = /(?:(?:已完成|结束|做完).{0,6}(?:调研|验证|发现)|基于.{0,8}(?:调研|验证)(?:结论|结果)|(?:调研|验证)(?:完|通过)后|(?:\+|＋|并|然后|再).{0,8}(?:写|出|生成|制定|编译)(?:一?[份套个])?.{0,8}(?:执行总?方案|落地总?计划|行动计划)|上市(?:验证|发布|推广).{0,10}(?:发布路线图|上线计划|上线路线图)|\b(?:after|post)[- ]discovery\b)/i;

const TRIVIAL_PLAN_OP_NEG = /(?:错别字|拼写错误|润色.{0,10}措辞|\b(?:fix|update)\s+(?:the\s+)?(?:typo|typos|spelling|formatting)\b|读一下.{0,16}(?:路线图|清单|计划|方案|框架|sop)|看一下.{0,16}(?:清单|计划|路线图).{0,12}(?:几项|没做|还有|进度)|(?:还有几项|哪些)没做|什么时候出的|第\s*\d+\s*(?:点|条|列).{0,12}(?:写了什么|对吗|是什么)|\bhow\s+many\s+(?:tasks|items)\b|发到.{0,10}群|删掉过期的.{0,14}(?:清单|计划|文档)|转成\s*(?:jira|linear|github)?\s*ticket|\bconvert\s+.*\bto\s+tickets?\b)/i;
const ONGOING_EXEC_NEG = /(?:(?:照着|按照?|根据).{0,18}(?:任务清单|执行清单|总?框架|路线图|执行计划|(?<![a-zA-Z])sop(?![a-zA-Z])).{0,12}(?:把|做|执行|推进|完成)|\bfollow\s+(?:the\s+)?(?:task\s+list|plan|sop|roadmap)\b)/i;
const INTERFACE_SKETCH_NEG = /(?:接口签名|类型定义|函数签名|类图|\btype\s+signatures?\b)/i;
const SOFTWARE_FRAMEWORK_NEG = /(?:(?:前端|后端|测试|开源|UI|Web|JS|CSS|Python|Java|Go|Rust|Vue|React|Next\.?js|Angular|Svelte|Django|Flask|Rails)\s*框架|\b(?:react|vue|next\.?js|svelte|angular|django|flask|rails|web|js|css)\s+framework\b)/i;

const PURE_GIT_NEG = /(?:(?:^|\s)git\s+(?:commit|push|pull|rebase|merge|cherry-pick|status|diff|checkout|stash)\b|\bmerge\s+conflict\b|\breopen\s+(?:pr|pull\s+request|issue)\s*#?\d*|\bpr\s*#\d+|帮我\s*(?:commit|提\s*pr|合代码))/i;
const PURE_SCRIPT_OR_COMPONENT_NEG = /(?:(?:写(?:一?个)?|编写|实现).{0,18}(?:脚本|函数|单测|单元测试|组件|页面|工具|CLI|解析器|校验器)|\b(?:write|create|build|implement)\s+(?:an?\s+)?(?:\w+\s+){0,2}(?:unit\s+test|test\s+case|script|function|component|cli\s+tool|parser|linter|validator)\b)/i;
const PURE_BUGFIX_NEG = /(?:(?:修(?:一下|复)?|排查|定位|debug)\s*.{0,24}(?:bug|报错|错误|异常|401|403|404|500|测试|接口|代码|[\w./-]+\.(?:ts|tsx|js|jsx|mjs|cjs|py|go|rs|java|rb|sql|css|scss|liquid|sh)\b)|(?:代码|接口|页面|登录|定时任务|测试).{0,14}(?:报错|报\s*(?:401|403|404|500)|错了|异常).{0,14}(?:修(?:一下|复)?|排查|debug|改一下)|(?:\bfix\b|\bdebug\b).{0,32}\b(?:bug|error|401|403|404|500|test|crash|build|issue|ci|endpoint)\b|\b(?:test|endpoint|api|ci|build|code)\b.{0,30}\b(?:401|403|404|500|fails?|errors?|crashes?)\b.{0,30}\b(?:fix|debug|investigate|troubleshoot)\b|改一下这(?:一行|个文件|个函数))/i;
const EXPLICIT_PLAN_CONFLICT_OVERRIDE = /(?:冲突|推翻|重开|改前提|失效|走不通|行不通|框架|路线图|\b(?:re-?baseline|conflict|overturn|reopen\s+(?:the\s+)?plan|invalidates?)\b)/i;
const DOMAIN_PLAN_API_NOUN = /(?:(?:价格|套餐|订阅|计费)?方案\s*(?:接口|api)|\b(?:pricing|billing|subscription|existing)\s+plan\s+(?:api|endpoint|route)\b)/i;

const PURE_QA_CJK_NEG = /^(?:(?:请问|麻烦|请)?(?:帮我)?(?:查一下|查查|搜一下|确认一下|问一下|解释一下|解释下|翻译一下|翻译下|总结一下|总结下|概括一下|概述一下|什么是|什么意思|为什么会|怎么理解)|(?:请)?(?:帮我)?把.{0,36}(?:翻译成|翻译为|总结|概括|解释))/;
const PURE_QA_EN_NEG = /^(?:(?:please\s+|can\s+you\s+|could\s+you\s+)?(?:what\s+is|what\s+are|how\s+does|tell\s+me\s+how|explain(?:\s+how\s+to)?|translate|summarize|summarise|look\s+up|check\s+whether|check\s+if)\b)/i;
const QA_CHAINED_INTO_PLAN_CREATION = /(?:(?:然后|再|并|如果是的话就?|若是就?).{0,10}(?:(?:整理|制定|做|出|写|建|调整|重开)(?:一?[份套个])?.{0,20}(?:框架|规划|计划|方案|清单|路线图|冲突|(?<![a-zA-Z])sop(?![a-zA-Z]))|(?:用|走|跑)\s*`?(?:\$|\/)?verified-planning)|\b(?:and\s+(?:then\s+|if\s+so\s+)?|then\s+|if\s+so,?\s+)(?:(?:use|run|invoke|trigger)\s+`?(?:\$|\/)?verified-planning|(?:build|create|draft|outline|make|write|update|revise|re-?baseline)\s+(?:an?\s+|our\s+|the\s+)?(?:[\w-]+\s+){0,3}(?:plan|roadmap|framework|sop|checklist|task\s+list))\b)/i;

// 3. Contingency-SOP authoring guard (Mode 1, NOT Mode 2!)
const CONTINGENCY_SOP_AUTHORING = /(?:(?:制定|做|写|设计|建)一?[份套个].{0,24}(?:如何|怎么|应对|处理|当.{0,12}时).{0,24}(?:(?<![a-zA-Z])sop(?![a-zA-Z])|框架|流程|预案)|\b(?:create|write|draft|build|design)\s+(?:an?\s+)?(?:sop|playbook|framework|runbook)\s+(?:for|on|to)\s+(?:handling|managing|resolving|dealing)\b)/i;

// 4. Mode 2: Mid-flight conflict / re-baseline signals (negative lookbehind on 要改 prevents 不要改 from matching!)
const EXPLICIT_CONFLICT_REOPEN = /(?:重开冲突|冲突重开|局部重开|\bconflict\s+reopen\b|\bre-?baseline\b)/i;
const CONFLICT_ANCHOR_CN = /(?:原(?:来|先|有|本)?|之前|目前|当前|现有|正在执行|原先定|这条|锁定(?:中)?|暂存)的?.{0,14}(?:框架|规划|计划|方案|蓝图|清单|路线图?|任务|假设|前提|渠道|供应商|阶段\s*\d+|phase\s*\d+)/i;
const CONFLICT_ANCHOR_EN = /\b(?:existing|current|active|our|original|the|locked|parked|conditional)\s+(?:[\w-]+\s+){0,3}(?:plan|blueprint|roadmap|framework|sop|task\s+list|assumption|premise|phase\s*\d+|unlock\s+gate)\b/i;
const UNLOCK_VERB_CN = /(?:前置(?:条件)?(?:都|全部|均)?已(?:经)?(?:满足|达成|通过|解除|核验|确认)|解锁条件(?:都|全部)?已(?:经)?(?:满足|达成|通过|核验)|条件(?:已)?解锁|边界(?:条件)?(?:已)?满足|已拿到.{0,12}(?:书面报价|认证|资质|授权|许可|批文))/;
const UNLOCK_VERB_EN = /\b(?:preconditions?\s+(?:(?:[^.,;!\n]{0,30})\s+)?(?:met|satisfied|cleared|unlocked|verified)|condition(?:s)?\s+(?:is\s+|are\s+)?unlocked|unlock\s+(?:condition|gate|threshold|criteria)?\s*(?:is\s+|are\s+|has\s+been\s+|have\s+been\s+)?(?:verified|confirmed|cleared|met|reached))\b/i;
const UNLOCK_NEG_BEFORE = /(?:还没(?:有)?|尚未|还未|仍未|暂未|未|没有|没能|如果|若|假如|假设|一旦|当)\s*$|(?:\b(?:not\s+yet|unmet|haven'?t|hasn'?t|if|when|suppose|whether)\s+(?:the\s+)?)$/i;
const UNLOCK_PROMOTE_HINT = /(?:推进|解锁|升级|转入|重开|激活|放行|启动\s*phase|\b(?:promote|activate|reopen|proceed\s+to|unblock|release)\b)/i;
const UNLOCK_EXPLICIT_MODE2B = /(?:mode\s*2b|正向(?:条件)?解锁|前置条件解锁)/i;
const CONFLICT_VERB_CN = /(?:冲突|矛盾|推翻|翻车|失效|过时|过期|走不通|行不通|对不上|不成立|发现其实|实际是|重开|重验|重审|局部调整|纠偏|改前提|砍半|只剩一半|减半|砍了|缩水|禁了|封了|封禁|下架|退役|废弃|停产|否决|不批|错了|政策变了|前提变了|(?<!不|别|无需|无须|不必)要改|得重做|得调整|得重新调整|报\s*(?:401|403|404|410|451)|被拒|无权限)/;
const CONFLICT_VERB_EN = /\b(?:contradict(?:s|ed)?|conflicts?\s+with|overturn(?:s|ed)?|re-?baseline|re-?verify\s+before\s+launch|expired|stale|reopen\s+(?:the\s+)?(?:plan|framework|branch|module)|invalidates?\s+(?:phase|our|the|existing|active)|breaks?\s+(?:the|our)|blocks?\s+(?:the|our)|derails?|prohibited|banned|deprecated|won'?t\s+work|doesn'?t\s+work|no\s+longer\s+valid|returns?\s+(?:401|403|404|410|451)|permission\s+denied|access\s+denied)\b/i;
const STRONG_MIDFLIGHT_PHRASE = /(?:执行到一半|做到一半|中途发现|跑了一半|半路发现|实测推翻|复测发现|客户说.{0,16}(?:一半|砍|变|不)|老板刚否决|\bwe\s+just\s+learned\b|\bwait,\s+our\b|\bmid-?flight\b)/i;
const WEAK_DISCOVERY_PHRASE = /(?:实测发现|测完发现|刚查到|刚确认|刚才发现)/;

// 5. Mode 1: Framework / Plan / Roadmap / SOP / Task-list creation or overhaul
const PLAN_NOUN_CN = /(?:(?:总|完整|架构|项目|业务|增长|运营|执行|治理|重构|迁移|升级|内容|合规|seo|geo)框架|(?:执行|落地|实施|行动|项目|成长|增长|运营|季度|月度|年度|工作|上线|发布|推广|迁移|改造|合规|seo|geo|内容|产品|后端|前端)?总?(?:规划|计划)|(?:执行|落地|实施|行动|技术|重构|增长|运营|项目|应急|整改|迁移|合规|架构|改造|升级)总?方案|(?:滚动)?(?:任务|执行|待办|行动|排雷|检查|核查|验收|整改|合规|上线|落地|投放|草稿)清单|路线图|任务拆解|里程碑|标准作业流程|(?:操作|全流程|客服|应急|上线)?\s*(?<![a-zA-Z])sop(?![a-zA-Z]))/i;
const PLAN_NOUN_EN = /\b(?:(?:master|project|program|strategic|technical|seo|growth|architecture|operational|execution)\s+framework|roadmap|(?:master|action|project|program|execution|migration|implementation|rollout|sprint|refactor(?:ing)?|work|growth|launch|release|seo|content|cutover|remediation|upgrade|phased|quarterly|annual|\d+-day|q[1-4]|existing|current)\s+plan|(?:seo|growth|rollout|migration|go-to-market)\s+strategy|(?:action\s+|launch\s+|release\s+|qa\s+)?checklist|(?:rolling\s+|phased\s+)?task\s+list|blueprint|playbook|runbook|end-to-end\s+sop|\bsop\b)\b/i;
const PLAN_ACTION_CN = /(?:(?:做|建|写|出|列|整理|排|生成|编制|拟定)(?:一?[个份套张次]|出)|(?:写|出|生成|编制|拟定)(?=(?:执行|落地|实施|行动|迁移|重构|发布|上线|运营)总?(?:方案|计划)|路线图|总框架|(?:滚动)?(?:任务|执行|行动)清单)|(?:直接|帮我|给我|请|走\s*deep\s*)做|建立|设计|制定|规划|梳理|拆解|搭建|重构|重写|重做|更新|完善|盘一遍|调整|修改|来一份|给一份|要一份|compile)/i;
const PLAN_ACTION_EN = /\b(?:build|create|design|draft|write|make|outline|structure|map\s+out|put\s+together|lay\s+out|break\s+down|overhaul|revise|restructure|consolidate|update|plan\s+out|need\s+(?:a|an)|help\s+(?:me|us))\b/i;
const COLLOQUIAL_PLAN_CN = /(?:规划一下|排个|拆一下|分阶段).{0,24}(?:怎么做|几个阶段|30\s*天|60\s*天|90\s*天|下季度|排期|里程碑|步骤|工作)/;
const COLLOQUIAL_PLAN_EN = /\bplan\s+out\b.{0,40}\b(?:step\s+by\s+step|phased|roadmap|milestones?)\b/i;
const FORCED_LITE_DRAFT_CN = /(?<!(?:不|别|不要|不用|别用|无需|切勿|禁止|不能))(?:走|按|用)\s*lite(?![a-zA-Z0-9_-])(?!\s*(?:版|sdk|db)).{0,45}(?:草稿|清单|方案|计划|迁移)/i;
const FORCED_LITE_DRAFT_EN = /(?<!\b(?:don'?t|do\s+not|never|not|no|avoid|skip)\s+)(?:\b(?:quick|rough)\s+lite\s+(?:draft|outline|plan|checklist)\b|\bin\s+lite\s+mode\b.{0,45}\b(?:draft|outline|plan|checklist)\b)/i;

// 6. Clause-level Tier hints (strictly aligned with SKILL.md Section 2)
const DEEP_RISK_NON_KEYWORD = /(?:总框架|完整框架|专家级|深度核验|多轮对抗|对抗\s*\d+\s*轮|\d+\s*轮(?:深度|合理)?对抗|100\s*轮|百轮|唯一真源|\bssot\b|受限行业|受限品|合规|封号|违禁|限流|广告审核|私信引流|补剂|保健品|膳食营养|功效宣称|\bfda\b|专利|政策|大迁移|生产迁移|线上迁移|数据库迁移|生产环境|法律|隐私|金融|财务|支付|资金|算法|长期路线图|多月|\b\d+[- ]rounds?\b|\bmaster\s+framework\b|\bend-to-end\s+sop\b|\bmigration\s+plan\b|\bprod(?:uction)?\s+migration\b|\bcompliance\b|\bpolicy\b|\bban\b|\bregulated\b|\bsupplements?\b|\bhealth\s+claims?\b|\bmedical\s+claims?\b|\brestricted\s+category\b|\blegal\b|\bprivacy\b|\bgdpr\b|\bhipaa\b|\bpci\b|\bpatent\b|\bfinanc(?:e|ial)\b|\bpayment\b|\balgorithm\b)/i;
const EXPLICIT_DEEP_CLAUSE = /(?:(?:走|按|用|升至)\s*deep(?![a-zA-Z0-9_-])|\bdeep\s+(?:tier|mode|plan|framework|payment|compliance|migration)\b)/i;
const DEEP_NEGATED_CLAUSE = /(?:(?:不要|别|不用|别用|无需|不必|不|禁止|不能|切勿)\s*(?:给我\s*)?(?:走|按|用)?\s*deep(?![a-zA-Z0-9_-])|\b(?:don'?t|do\s+not|never|no|not|avoid|skip)\s+(?:(?:want|use|run|give\s+me|go\s+with)\s+)?(?:a\s+)?deep(?![a-zA-Z0-9_-]))/i;

// Exclude SaaS/product "Lite" collocations (e.g., "Lite 版数据库", "Lite plan billing", "Lite tier billing", "customers in Lite tier")
const PRODUCT_LITE_COLLOCATION = /(?:lite\s*(?:版|sdk|db|database|edition|plan\s+billing|tier\s+(?:billing|users?|customers?|accounts?|plans?))|\b(?:customers?|users?|accounts?|tenants?)\s+(?:on|in)\s+(?:the\s+)?lite\s+(?:tier|plan)\b|\bmove\s+.{0,36}\bwith\s+lite\s+plan\b)/i;
const LITE_NEGATED_CLAUSE = /(?:(?:不要|别|不用|别用|无需|不必|不|禁止|不能|严禁|切勿)\s*(?:给我\s*|想要\s*)?(?:走|按|用)?\s*lite(?![a-zA-Z0-9_-])|\b(?:don'?t|do\s+not|never|no|not|without|instead\s+of|avoid|skip)\s+(?:(?:want|give\s+me|use|run|do|make|need|produce|create|draft|go\s+with)\s+)?(?:(?:a|an|the)\s+)?lite(?![a-zA-Z0-9_-]))/i;
const EXPLICIT_LITE_FORCE_CLAUSE = /(?:(?:走|按|用)\s*lite(?![a-zA-Z0-9_-])|\blite\s+(?:plan|mode|tier|pass|draft|outline|verified-planning)\b|\b(?:use|run|in|with)\s+(?:a\s+)?lite(?![a-zA-Z0-9_-]))/i;
const LITE_HINT_CLAUSE = /(?:(?:走|按|用)\s*lite(?![a-zA-Z0-9_-])|轻量|简单列|快速列|本周|单模块|临时清单|\bquick\s+(?:list|lite)\b|\blite\s+(?:plan|pass|mode|draft|outline|sprint\s+plan|refactor\s+plan|verified-planning)\b|\blightweight\b|\bsprint\s+plan\b|\bthis\s+week\b|\bsingle[- ]module\b)/i;

function isPlanNoun(s) {
  return PLAN_NOUN_CN.test(s) || PLAN_NOUN_EN.test(s);
}

function isPlanAction(s) {
  return PLAN_ACTION_CN.test(s) || PLAN_ACTION_EN.test(s);
}

function isMasterMigrationOrFramework(s) {
  if (PURE_COMPARE_PRICING_NEG.test(s)) return false;
  return /(?:总框架|完整框架|执行总方案|路线图|迁移计划|升级迁移|\bmaster\s+framework\b|\bmigration\s+plan\b|\brollout\s+plan\b)/i.test(s);
}

function hasUnnegatedUnlockSignal(s) {
  for (const re of [new RegExp(UNLOCK_VERB_CN.source, "gi"), new RegExp(UNLOCK_VERB_EN.source, "gi")]) {
    let m;
    while ((m = re.exec(s)) !== null) {
      const pre = s.slice(Math.max(0, m.index - 18), m.index);
      const innerNeg = /\b(?:not\s+yet|not|never|unmet|haven'?t|hasn'?t|isn'?t|aren'?t|if|whether)\b/i.test(m[0]);
      if (!UNLOCK_NEG_BEFORE.test(pre) && !innerNeg) return true;
    }
  }
  return false;
}

function isPositiveUnlockReopen(s) {
  if (CONTINGENCY_SOP_AUTHORING.test(s)) return false;
  if (/(?:手机|屏幕|账号|密码|iphone|mac|lock\s*screen|face\s*id|bootloader)/i.test(s) && !isPlanNoun(s)) return false;
  const hasAnchor = CONFLICT_ANCHOR_CN.test(s) || CONFLICT_ANCHOR_EN.test(s);
  if (UNLOCK_EXPLICIT_MODE2B.test(s) && (hasAnchor || isPlanNoun(s) || UNLOCK_PROMOTE_HINT.test(s))) return true;
  if (!hasUnnegatedUnlockSignal(s)) return false;
  return hasAnchor || isPlanNoun(s) || (UNLOCK_PROMOTE_HINT.test(s) && /(?:phase\s*\d+|p[0-3]\b|阶段\s*\d+|ssot|l1|poc|r\d+|门禁|方案|计划|蓝图|框架|plan|blueprint|gate|roadmap)/i.test(s));
}

function isConflictReopen(s) {
  if (CONTINGENCY_SOP_AUTHORING.test(s)) return false;
  if (EXPLICIT_CONFLICT_REOPEN.test(s)) return true;
  if (DOMAIN_PLAN_API_NOUN.test(s) && PURE_BUGFIX_NEG.test(s) && !EXPLICIT_PLAN_CONFLICT_OVERRIDE.test(s)) return false;
  const hasAnchor = CONFLICT_ANCHOR_CN.test(s) || CONFLICT_ANCHOR_EN.test(s);
  const hasVerb = CONFLICT_VERB_CN.test(s) || CONFLICT_VERB_EN.test(s);
  if (hasAnchor && hasVerb) return true;
  if (/(?:方案|计划|蓝图)过期|plan\s+(?:is\s+)?expired/i.test(s)) return true;
  if (STRONG_MIDFLIGHT_PHRASE.test(s) && (hasVerb || isPlanNoun(s))) return true;
  if (WEAK_DISCOVERY_PHRASE.test(s) && hasVerb && (hasAnchor || isPlanNoun(s))) return true;
  return false;
}

function matchesProjectDeepKeyword(s, config) {
  const list = Array.isArray(config?.deepTriggerKeywords) ? config.deepTriggerKeywords : [];
  for (const kw of list) {
    if (typeof kw !== "string" || kw.trim().length < 2) continue;
    const trimmed = kw.trim();
    const esc = escapeRegex(trimmed);
    const startBound = /^[a-zA-Z0-9_]/.test(trimmed) ? "(?<![a-zA-Z0-9_])" : "";
    const endBound = /[a-zA-Z0-9_]$/.test(trimmed) ? "(?![a-zA-Z0-9_])" : "";
    const re = new RegExp(`${startBound}${esc}${endBound}`, "i");
    if (re.test(s)) return trimmed;
  }
  return null;
}

/**
 * Evaluate Lite/Deep cues clause-by-clause so:
 *  - "别用 Lite 版 SDK，帮我走 lite 出个本周单模块任务清单" -> Lite (product negation in clause 1 doesn't kill clause 2!)
 *  - "No lite mode — build a full payment compliance roadmap" -> Deep (negated Lite doesn't trigger Forced-Lite!)
 *  - "不用走 deep，就用 lite 帮我列个本周单模块重构清单" -> Lite (negated Deep doesn't force Deep!)
 *  - "Move checkout with Lite plan billing to Enterprise" -> Deep (domain SaaS Lite plan isn't Forced-Lite!)
 */
function analyzeTierClauses(s, config = null) {
  const clauses = s.split(/[,，。；;—\n]+/).map((c) => c.trim()).filter(Boolean);
  let explicitDeep = false;
  let explicitLiteForce = false;
  let anyLiteHint = false;

  for (const rawClause of clauses) {
    // Strip SaaS/product "Lite ..." collocations before inspecting tier directives
    const clause = rawClause.replace(new RegExp(PRODUCT_LITE_COLLOCATION.source, "gi"), " ");
    const deepNeg = DEEP_NEGATED_CLAUSE.test(clause);
    const liteNeg = LITE_NEGATED_CLAUSE.test(clause);

    if (!deepNeg && EXPLICIT_DEEP_CLAUSE.test(clause)) {
      explicitDeep = true;
    }
    if (!liteNeg && EXPLICIT_LITE_FORCE_CLAUSE.test(clause)) {
      explicitLiteForce = true;
    }
    if (!liteNeg && LITE_HINT_CLAUSE.test(clause)) {
      anyLiteHint = true;
    }
  }

  const projectDeepHit = matchesProjectDeepKeyword(s, config);
  const domainDeepRisk = DEEP_RISK_NON_KEYWORD.test(s);
  const hasDeep = explicitDeep || domainDeepRisk || Boolean(projectDeepHit);
  const forcedLite = explicitLiteForce && !explicitDeep;
  const hasLite = (anyLiteHint || forcedLite) && !explicitDeep;

  return { hasDeep, projectDeepHit, forcedLite, hasLite };
}

function pickMode1TierHint(s, config = null) {
  const { hasDeep, projectDeepHit, forcedLite, hasLite } = analyzeTierClauses(s, config);
  if (hasDeep && forcedLite) {
    return "Deep risk detected while Lite requested — escalate to Deep OR require DRAFT / UNVERIFIED banner";
  }
  if (projectDeepHit) {
    return `Deep (project .verified-planning.json keyword "${projectDeepHit}" triggered; verify in Stage 0)`;
  }
  if (hasDeep) return "Deep (any-1 Deep trigger likely met; verify in Stage 0)";
  if (hasLite) return "Lite (verify all 4 Lite criteria hold in Stage 0)";
  return "Standard (default; verify in Stage 0)";
}

export function classifyPrompt(rawPrompt, config = null) {
  const { text: prompt, suppressedSlash, workerSentinel, middleOptOut } = normalizePrompt(rawPrompt);
  if (workerSentinel) return { matched: false, reason: "worker_sentinel" };
  if (middleOptOut) return { matched: false, reason: "explicit_negation" };
  if (suppressedSlash) return { matched: false, reason: "other_slash_command" };
  if (!prompt || prompt.length < 4) return { matched: false, reason: "empty" };

  // 0. Always honor explicit opt-out, plugin self-maintenance, and mid-prompt sibling skill invocations first
  if (EXPLICIT_NEGATION_PRE.test(prompt) || EXPLICIT_NEGATION_POST.test(prompt)) {
    return { matched: false, reason: "explicit_negation" };
  }
  if (SELF_MAINTENANCE_NEG.test(prompt)) {
    return { matched: false, reason: "self_maintenance" };
  }
  if (META_SKILL_DISCUSSION_NEG.test(prompt)) {
    return { matched: false, reason: "meta_skill_chat" };
  }
  if (
    !EXPLICIT_TRIGGER.test(prompt) &&
    (MID_PROMPT_SIBLING_DOLLAR.test(prompt) ||
      MID_PROMPT_SIBLING_SLASH_VERB.test(prompt) ||
      MID_PROMPT_SIBLING_HYPHEN.test(prompt) ||
      (BARE_SIBLING_SKILL_CALL.test(prompt) && !EXPLICIT_CHAIN_TO_EXEC_PLAN.test(prompt)) ||
      matchesExtraSiblingSkill(prompt, config))
  ) {
    return { matched: false, reason: "other_slash_command" };
  }
  if (!EXPLICIT_TRIGGER.test(prompt) && NEGATED_PLAN_INTENT_NEG.test(prompt)) {
    return { matched: false, reason: "explicit_negation" };
  }

  // 1. Pure Q&A / explanation / translation / summarization
  if ((PURE_QA_CJK_NEG.test(prompt) || PURE_QA_EN_NEG.test(prompt)) && !QA_CHAINED_INTO_PLAN_CREATION.test(prompt)) {
    return { matched: false, reason: "pure_qa_lookup" };
  }

  // 2. Explicit invocation
  if (EXPLICIT_TRIGGER.test(prompt)) {
    const isUmbrellaDefaultPrompt = /(?:produce\s+an?\s+evidence-tiered\s+framework|\bor\s+surgically\s+update\b)/i.test(prompt);
    const isPureCreateWithoutReopen =
      !EXPLICIT_CONFLICT_REOPEN.test(prompt) &&
      /(?:帮我做一份|建一套|创建一份|\b(?:build|create)\s+a\s+new\b)/i.test(prompt);
    const mode2 = isConflictReopen(prompt) && !isUmbrellaDefaultPrompt && !isPureCreateWithoutReopen;
    const mode2b = !mode2 && isPositiveUnlockReopen(prompt) && !isUmbrellaDefaultPrompt && !isPureCreateWithoutReopen;
    return {
      matched: true,
      mode: mode2 ? "Mode 2" : mode2b ? "Mode 2B" : "Mode 1",
      tierHint: mode2 ? "Level 1 / 2 / 3" : mode2b ? "Unlock L1" : pickMode1TierHint(prompt, config),
      reason: "explicit",
    };
  }

  if (HANDOFF_COMPILE_TRIGGER.test(prompt) && !PURE_BUGFIX_NEG.test(prompt)) {
    return {
      matched: true,
      mode: "Mode 1",
      tierHint: "Deep",
      reason: "handoff_compile",
    };
  }

  // 3. Trivial plan ops, ongoing execution, personal lifestyle plans, SEO 301 maps, and pure interface sketches
  if (PERSONAL_LIFESTYLE_PLAN_NEG.test(prompt)) {
    return { matched: false, reason: "personal_lifestyle_plan" };
  }
  if (PURE_SEO_301_NEG.test(prompt)) {
    return { matched: false, reason: "seo_redirect_route" };
  }
  if (PURE_COMPARE_PRICING_NEG.test(prompt)) {
    return { matched: false, reason: "pure_qa_lookup" };
  }
  if (TRIVIAL_PLAN_OP_NEG.test(prompt)) {
    return { matched: false, reason: "trivial_plan_op" };
  }
  if (ONGOING_EXEC_NEG.test(prompt)) {
    return { matched: false, reason: "ongoing_execution" };
  }
  if (INTERFACE_SKETCH_NEG.test(prompt) && !isMasterMigrationOrFramework(prompt)) {
    return { matched: false, reason: "interface_sketch" };
  }

  // 4. Pure 0->1 product discovery
  if (PURE_DISCOVERY_NEG.test(prompt) && !POST_DISCOVERY_PLAN_OVERRIDE.test(prompt)) {
    return { matched: false, reason: "product_discovery_route" };
  }

  // 5. Pure git / merge conflict / standalone script / component / software framework / bugfix
  const hasExplicitPlanCreation =
    (isPlanNoun(prompt) && isPlanAction(prompt)) ||
    COLLOQUIAL_PLAN_CN.test(prompt) ||
    COLLOQUIAL_PLAN_EN.test(prompt) ||
    isMasterMigrationOrFramework(prompt);

  if (PURE_GIT_NEG.test(prompt) && !hasExplicitPlanCreation) {
    return { matched: false, reason: "pure_code_or_git" };
  }
  if (SOFTWARE_FRAMEWORK_NEG.test(prompt) && !isMasterMigrationOrFramework(prompt)) {
    return { matched: false, reason: "software_framework_chat" };
  }
  if (PURE_SCRIPT_OR_COMPONENT_NEG.test(prompt) && !isMasterMigrationOrFramework(prompt)) {
    return { matched: false, reason: "pure_code_or_git" };
  }
  const promptNoDomainApi = prompt.replace(new RegExp(DOMAIN_PLAN_API_NOUN.source, "gi"), " ");
  const hasRealPlanOutsideApi =
    (isPlanNoun(promptNoDomainApi) && isPlanAction(promptNoDomainApi)) ||
    COLLOQUIAL_PLAN_CN.test(promptNoDomainApi) ||
    COLLOQUIAL_PLAN_EN.test(promptNoDomainApi) ||
    isMasterMigrationOrFramework(promptNoDomainApi);
  if (
    PURE_BUGFIX_NEG.test(prompt) &&
    !EXPLICIT_PLAN_CONFLICT_OVERRIDE.test(prompt) &&
    !hasRealPlanOutsideApi &&
    !isPlanNoun(promptNoDomainApi)
  ) {
    return { matched: false, reason: "pure_bugfix" };
  }

  // 6. Mode 2B positive precondition unlock (takes precedence over generic reopen verb unless explicit conflict reopen) & Mode 2 conflict reopen
  if (isPositiveUnlockReopen(prompt) && !EXPLICIT_CONFLICT_REOPEN.test(prompt)) {
    return {
      matched: true,
      mode: "Mode 2B",
      tierHint: "Unlock L1",
      reason: "precondition_unlock",
    };
  }
  if (isConflictReopen(prompt)) {
    return {
      matched: true,
      mode: "Mode 2",
      tierHint: "Level 1 / 2 / 3",
      reason: "conflict_reopen",
    };
  }

  // 7. Mode 1: Framework / Plan / Roadmap / SOP / Task-list creation or overhaul
  const hasPositiveLiteDraft =
    FORCED_LITE_DRAFT_CN.test(prompt) || FORCED_LITE_DRAFT_EN.test(prompt);
  if (
    hasExplicitPlanCreation ||
    (hasPositiveLiteDraft && analyzeTierClauses(prompt, config).forcedLite)
  ) {
    return {
      matched: true,
      mode: "Mode 1",
      tierHint: pickMode1TierHint(prompt, config),
      reason: "plan_creation",
    };
  }

  return { matched: false, reason: "no_match" };
}

function parseStepNumber(v) {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && /^\d+$/.test(v.trim())) return Number(v.trim());
  return null;
}

export async function shouldSkipDuplicateAgy(conversationId, initialNumSteps, prompt, baseDir = join(tmpdir(), "verified-planning-hook-dedup")) {
  if (process.env.VERIFIED_PLANNING_HOOK_DEDUP === "off") return false;
  if (!conversationId) return false;
  try {
    await mkdir(baseDir, { recursive: true, mode: 0o700 });
    const convKey = createHash("sha256").update(String(conversationId)).digest("hex").slice(0, 24);
    const stepNum = parseStepNumber(initialNumSteps);
    const ttlMs = stepNum !== null ? DEDUP_TTL_MS : SHORT_DEDUP_TTL_MS;
    const turnKey = createHash("sha256")
      .update(`${stepNum !== null ? stepNum : "nostep"}::${prompt}`)
      .digest("hex")
      .slice(0, 24);
    const marker = join(baseDir, `vp-${convKey}-${turnKey}.lock`);
    const now = Date.now();

    const tryAcquire = async () => {
      await writeFile(marker, JSON.stringify({ ts: now }), { flag: "wx", mode: 0o600 });
    };

    try {
      await tryAcquire();
    } catch (err) {
      if (err?.code === "EEXIST") {
        const st = await stat(marker).catch(() => null);
        if (st && now - st.mtimeMs < ttlMs) {
          return true;
        }
        await rm(marker, { force: true }).catch(() => {});
        try {
          await tryAcquire();
        } catch (err2) {
          if (err2?.code === "EEXIST") return true;
        }
      }
    }

    const files = await readdir(baseDir).catch(() => []);
    if (files.length > 64) {
      await Promise.all(
        files.slice(0, 256).map(async (f) => {
          const p = join(baseDir, f);
          const st = await stat(p).catch(() => null);
          if (!st || now - st.mtimeMs > DEDUP_TTL_MS * 2) {
            await rm(p, { force: true }).catch(() => {});
          }
        })
      );
    }
  } catch {
    return false;
  }
  return false;
}

function buildReminder(result, skillPath, config = null) {
  const hintedTier = result.tierHint.startsWith("Deep") ? "deep" : result.tierHint.startsWith("Lite") ? "lite" : "standard";
  let body;
  if (result.mode.startsWith("Mode 2B")) {
    body = `Read ${skillPath} & references/conflict-reopen.md. Verify L1, re-check profit, unlock L3, \`scripts/validate_plan.mjs --sweep-l3\`, Delta.`;
  } else if (result.mode.startsWith("Mode 2")) {
    body = `Read ${skillPath} & references/conflict-reopen.md. Probe L1, log L3, \`scripts/validate_plan.mjs --sweep-l3\`, 4-line Delta.`;
  } else if (result.tierHint.includes("DRAFT / UNVERIFIED")) {
    body = `Read ${skillPath}. Guardrail 4 chat-only; no SSOT/tracker edits; \`scripts/validate_plan.mjs --tier lite\` if saved.`;
  } else if (result.tierHint.startsWith("Lite")) {
    body = `Read ${skillPath}. Verify 4 Lite gates; targeted critic; \`scripts/validate_plan.mjs --tier lite\` if saved.`;
  } else {
    body = `Read ${skillPath}. Stages 0-5, 4-track, red-team, Gate 2, \`scripts/validate_plan.mjs --tier ${hintedTier} --workspace .\``;
  }

  const kwMatch = result.tierHint.match(/keyword "([^"]+)"/);
  const shortHint = result.tierHint.includes("DRAFT / UNVERIFIED")
    ? "DRAFT / UNVERIFIED"
    : kwMatch
      ? `Deep (${kwMatch[1]})`
      : result.tierHint.startsWith("Deep")
        ? "Deep"
        : result.tierHint.startsWith("Lite")
          ? "Lite"
          : result.tierHint.startsWith("Standard")
            ? "Standard"
            : result.tierHint;
  const lines = [`[verified-planning Hook Triggered] ${result.mode}|${shortHint}`, body];

  if (config) {
    const hints = [];
    if (typeof config.defaultSsotPath === "string" && config.defaultSsotPath.trim()) {
      hints.push(`defaultSsotPath=${config.defaultSsotPath.trim()}`);
    }
    if (config.tracker && typeof config.tracker === "object" && typeof config.tracker.boardId === "string" && config.tracker.boardId.trim()) {
      const trackerType = typeof config.tracker.type === "string" && config.tracker.type.trim() ? config.tracker.type.trim() : "board";
      hints.push(`tracker=${trackerType}:${config.tracker.boardId.trim()}`);
    }
    if (typeof config.traceLogPath === "string" && config.traceLogPath.trim()) {
      hints.push(`traceLogPath=${config.traceLogPath.trim()}`);
    }
    if (hints.length > 0) {
      lines.push(`Cfg: ${hints.join(", ")}`);
    }
  }

  return lines.join("\n");
}

function emit(obj) {
  process.stdout.write(JSON.stringify(obj) + "\n");
  process.exit(0);
}

async function main() {
  if (process.env.VERIFIED_PLANNING_HOOK === "off") emit({});

  const chunks = [];
  let totalBytes = 0;
  for await (const chunk of process.stdin) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), "utf8");
    totalBytes += buf.length;
    if (totalBytes > MAX_STDIN_BYTES) emit({});
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw.trim()) emit({});

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    emit({});
  }

  const isAgy = typeof payload.hookEventName === "string";
  if (isAgy) {
    if (payload.hookEventName !== "PreInvocation") emit({});
    if (typeof payload.invocationNum === "number" && payload.invocationNum > 0) emit({});
  } else {
    if (payload.hook_event_name && payload.hook_event_name !== "UserPromptSubmit") emit({});
  }

  const prompt = isAgy ? payload.lastUserInput : payload.prompt;
  if (typeof prompt !== "string" || !prompt.trim()) emit({});
  // <1ms fast-path for isolated workflow/subagent worker spawns (skips config walk, regexes & dedup lock I/O)
  if (WORKER_SENTINEL_RE.test(prompt.replace(/^\uFEFF/, ""))) emit({});

  const workspaceDir =
    payload.cwd ||
    payload.workspacePath ||
    (Array.isArray(payload.workspacePaths) ? payload.workspacePaths[0] : null) ||
    process.cwd();
  const config = loadWorkspaceConfig(workspaceDir);

  const result = classifyPrompt(prompt, config);
  if (!result.matched) emit({});

  if (isAgy) {
    if (await shouldSkipDuplicateAgy(payload.conversationId, payload.initialNumSteps, prompt)) {
      emit({});
    }
  }

  const skillPath = resolveSkillPath();
  const text = buildReminder(result, skillPath, config);
  if (isAgy) {
    emit({ injectSteps: [{ systemMessage: { systemMessage: text } }] });
  } else {
    emit({
      hookSpecificOutput: {
        hookEventName: payload.hook_event_name || "UserPromptSubmit",
        additionalContext: text,
      },
    });
  }
}

function isDirectExecution() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isDirectExecution()) {
  main().catch(() => emit({}));
}
