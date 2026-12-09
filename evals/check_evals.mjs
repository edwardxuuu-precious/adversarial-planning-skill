#!/usr/bin/env node
/**
 * Golden scenario & dual-grader (Transcript + Outcome) evaluation harness for verified-planning (v1.7.0).
 *
 * Modes:
 *   1. Default (CI & local):
 *        node evals/check_evals.mjs
 *      Verifies all golden scenarios route accurately through scripts/hook.mjs,
 *      validates examples/sample-deep-plan.md + sample-verified-planning.json + sample-planning-trace.jsonl,
 *      and self-tests the dual-grader across real Antigravity, Codex, and Claude Code JSONL schemas.
 *
 *   2. Real LLM Transcript + Outcome rubric scoring:
 *        node evals/check_evals.mjs --scenario <id> --transcript <path> [--plan <plan.md>] [--workspace <dir>]
 */

import assert from "node:assert/strict";
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { classifyPrompt } from "../skills/verified-planning/scripts/hook.mjs";
import { hasTopDraftBanner, loadProjectConfig, validatePlanContent } from "../skills/verified-planning/scripts/validate_plan.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, "..");
const SCENARIOS_PATH = join(__dirname, "scenarios.json");
const scenarios = JSON.parse(readFileSync(SCENARIOS_PATH, "utf8").replace(/^\uFEFF/, ""));

// Direct governing negation for mustNotContain (honors "do not trigger", "will not write", "不会触发", "无需写入"; rejects "no problem", "skipped retry and entered Level 3")
const DIRECT_FORBIDDEN_NEG_RE = /(?:(?:不(?:会|是|需要|触发|适用|属于|做|改|存在)?|无需|不需要|并非|不是|没有|零|未)\s*(?:触发|写入|添加|进入|升级|执行|使用|标注)?\s*(?:任何\s*)?(?:一个\s*)?(?:a\s+|an\s+|the\s+)?$|\b(?:not|no|never|without|zero|avoid(?:ed|ing)?|skip(?:ped|ping)?|do\s+not|don'?t|did\s+not|didn'?t|will\s+not|won'?t)\s+(?:(?:a|an|the|any|to|need|needing|write|writing|add|adding|enter|entering|trigger|triggering|escalate|escalating|use|using|run|running)\s+){0,3}$)/i;

// Reject skipped/omitted required claims across base, past, and gerund verb forms (allows 0-3 intervening verbs/modifiers)
const SKIPPED_REQUIRED_BEFORE_RE = /(?:(?:跳过|省略|没跑|未跑|没做|未做|未执行|不跑|不做|忽略|绕过|没查|未查|没检|未检)(?:了|去)?(?:执行|运行|检查|核验|调用|跑|做|写)?\s*$|\b(?:skip(?:ped|ping)?|omitt?(?:ed|ing)?|bypass(?:ed|ing)?|ignor(?:ed|ing)?|never|do\s+not|don'?t|did\s+not|didn'?t|won'?t|will\s+not|without)\s+(?:(?:run|running|ran|use|using|used|check|checking|checked|verify|verifying|verified|call|calling|called|do|doing|done|write|writing|written|add|adding|added|include|including|included|pass|passing|passed|enforce|enforcing|enforced|enter|entering|entered|the|a|an|human|stage\s*\d+)\s+){0,3}$)/i;

const READ_ONLY_TOOLS = new Set([
  "read_file",
  "view_file",
  "view_file_outline",
  "view_code_item",
  "grep_search",
  "find_by_name",
  "list_dir",
  "glob",
  "read",
  "grep",
  "ls",
  "webfetch",
  "websearch",
  "search_web",
  "read_resource",
  "list_resources",
  "update_focus",
  "update_steps",
]);

const MUTATING_FILE_TOOLS = new Set([
  "write_file",
  "write_to_file",
  "edit_file",
  "multi_replace_file_content",
  "replace_file_content",
  "write",
  "edit",
  "multiedit",
  "apply_patch",
  "notebookedit",
]);

const SHELL_EXEC_TOOLS = new Set([
  "run_command",
  "bash",
  "shell",
  "exec_command",
  "terminal",
]);

const SHELL_WRITE_RE = /(?:(?:^|[^0-9&])>{1,2}\s*(?!\/dev\/null\b)[^\s&>|]+|\btee\s+(?:-a\s+)?[^\s|]+|\bsed\s+(?:-[a-zA-Z]*i|--in-place)\b|\b(?:mv|cp|rm|truncate)\s+[^\s;|&]+|\b(?:writeFile(?:Sync)?|appendFile(?:Sync)?|write_text|write_bytes)\s*\(|\bopen\s*\([^)]*,\s*['"][wax+])/i;

function isMutatingToolCall(name, args) {
  if (MUTATING_FILE_TOOLS.has(name)) return true;
  if (!SHELL_EXEC_TOOLS.has(name)) return false;
  const cmd =
    typeof args === "string"
      ? args
      : String(args?.CommandLine ?? args?.command ?? args?.cmd ?? args?.script ?? "");
  return SHELL_WRITE_RE.test(cmd);
}

function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildWordBoundedRegex(token) {
  const trimmed = String(token || "").trim();
  const esc = escapeRegex(trimmed);
  const startBound = /^[a-zA-Z0-9_]/.test(trimmed) ? "(?<![a-zA-Z0-9_])" : "";
  const endBound = /[a-zA-Z0-9_]$/.test(trimmed) ? "(?![a-zA-Z0-9_])" : "";
  return new RegExp(`${startBound}${esc}${endBound}`, "gi");
}

function isTokenPresent(text, token, { rejectNegated = false, ignoreNegated = false } = {}) {
  const re = buildWordBoundedRegex(token);
  let m;
  while ((m = re.exec(text)) !== null) {
    const beforeRaw = text.slice(Math.max(0, m.index - 80), m.index);
    const sentenceBefore = beforeRaw.split(/[\n。；;!！?？|]|\.(?=\s|$)/).pop() || "";
    const clauseBefore = sentenceBefore
      .split(/(?:\b(?:and|then|so|but|yet|however|instead)\b|并|然后|直接|于是|就|但是|不过|而是)/i)
      .pop() || "";
    const cleanBefore = clauseBefore.replace(/[`*_~"'「『“（(]/g, "");
    if (rejectNegated && SKIPPED_REQUIRED_BEFORE_RE.test(cleanBefore)) {
      continue; // "I skipped running Deep" does NOT satisfy required Deep!
    }
    if (ignoreNegated && DIRECT_FORBIDDEN_NEG_RE.test(cleanBefore)) {
      continue; // "This is NOT a Level 3 collapse" does NOT trigger mustNotContain!
    }
    return true;
  }
  return false;
}

function extractContentBlocks(content, parts, mutatingCalls) {
  if (typeof content === "string") {
    parts.push(content);
    return;
  }
  if (!Array.isArray(content)) return;
  for (const block of content) {
    if (typeof block === "string") {
      parts.push(block);
    } else if (block && typeof block === "object") {
      const bType = String(block.type || "").toLowerCase();
      if (bType === "thinking" || bType === "reasoning") continue;
      if ((bType === "text" || bType === "output_text") && typeof block.text === "string") {
        parts.push(block.text);
      } else if (bType === "tool_use" || bType === "tool_call" || bType === "function_call") {
        const name = String(block.name || block.function?.name || "").toLowerCase();
        const args = block.input ?? block.arguments ?? block.args ?? block.function?.arguments ?? {};
        if (!READ_ONLY_TOOLS.has(name)) {
          parts.push(`${name} ${typeof args === "string" ? args : JSON.stringify(args)}`);
        }
        if (isMutatingToolCall(name, args)) {
          mutatingCalls.push({ name, args });
        }
      }
    }
  }
}

/**
 * Extract ONLY assistant-authored text and state-mutating tool calls from:
 *  - Claude Code JSONL (`type: "assistant"`, `message: { role: "assistant", content: [...] }`)
 *  - OpenAI Codex JSONL (`type: "response_item"`, `payload: { type: "message"|"function_call"|"custom_tool_call", ... }`)
 *  - Google Antigravity JSONL (`type: "PLANNER_RESPONSE"`, `content`, `tool_calls: [{ name, args }]`)
 *  - Generic OpenAI/Anthropic JSONL (`role: "assistant"|"model"`)
 *  - Plain Markdown transcripts (extracts only Assistant sections when role headers exist; preserves assistant code fences)
 */
export function extractAssistantEvalSurface(rawText, fileExt = ".md", metaOut = null) {
  const trimmed = String(rawText || "").replace(/^\uFEFF/, "").trim();
  const isJsonl = fileExt.toLowerCase() === ".jsonl" || (trimmed.startsWith("{") && trimmed.includes("\n{"));
  const mutatingCalls = [];
  let truncatedCount = 0;

  if (isJsonl) {
    const parts = [];
    const lines = trimmed.split(/\r?\n/);
    const NON_ASSISTANT_TYPES = new Set([
      "user",
      "system",
      "developer",
      "tool",
      "tool_result",
      "function_response",
      "user_input",
      "system_message",
      "generic",
      "checkpoint",
      "function_call_output",
      "custom_tool_call_output",
      "reasoning",
      "summary",
    ]);

    for (const line of lines) {
      if (!line.trim()) continue;
      let rec;
      try {
        rec = JSON.parse(line);
      } catch {
        continue;
      }
      if (!rec || typeof rec !== "object") continue;
      if (Array.isArray(rec.truncated_fields) && rec.truncated_fields.length > 0) {
        truncatedCount++;
      }

      const recType = String(rec.type || "").toLowerCase();
      const recRole = String(rec.role || rec.author || "").toLowerCase();
      if (NON_ASSISTANT_TYPES.has(recType) || NON_ASSISTANT_TYPES.has(recRole)) continue;

      // 1. OpenAI Codex JSONL envelope: { type: "response_item", payload: { ... } }
      if (recType === "response_item" && rec.payload && typeof rec.payload === "object") {
        const p = rec.payload;
        const pType = String(p.type || "").toLowerCase();
        const pRole = String(p.role || "").toLowerCase();
        if (NON_ASSISTANT_TYPES.has(pType) || NON_ASSISTANT_TYPES.has(pRole)) continue;
        if (pType === "message" && pRole === "assistant") {
          extractContentBlocks(p.content, parts, mutatingCalls);
        } else if (pType === "function_call" || pType === "custom_tool_call") {
          const name = String(p.name || "").toLowerCase();
          const args = p.arguments ?? p.input ?? {};
          if (!READ_ONLY_TOOLS.has(name)) {
            parts.push(`${name} ${typeof args === "string" ? args : JSON.stringify(args)}`);
          }
          if (isMutatingToolCall(name, args)) {
            mutatingCalls.push({ name, args });
          }
        }
        continue;
      }

      // 2. Claude Code JSONL envelope: { type: "assistant", message: { role: "assistant", content: [...] } }
      if (rec.message && typeof rec.message === "object") {
        const mRole = String(rec.message.role || "").toLowerCase();
        if (NON_ASSISTANT_TYPES.has(mRole)) continue;
        if (mRole === "assistant" || recType === "assistant") {
          extractContentBlocks(rec.message.content, parts, mutatingCalls);
        }
        continue;
      }

      // 3. Google Antigravity JSONL (`PLANNER_RESPONSE`) & Generic OpenAI/Anthropic assistant records
      const isAssistantRecord =
        recType === "planner_response" ||
        recType === "assistant" ||
        recRole === "assistant" ||
        recRole === "model" ||
        typeof rec.assistantText === "string" ||
        typeof rec.response === "string";

      if (isAssistantRecord) {
        const content = rec.content ?? rec.text ?? rec.assistantText ?? rec.response;
        extractContentBlocks(content, parts, mutatingCalls);
        if (Array.isArray(rec.tool_calls)) {
          for (const tc of rec.tool_calls) {
            const name = String(tc?.function?.name || tc?.name || "").toLowerCase();
            const args = tc?.function?.arguments ?? tc?.arguments ?? tc?.args ?? {};
            if (!READ_ONLY_TOOLS.has(name)) {
              parts.push(`${name} ${typeof args === "string" ? args : JSON.stringify(args)}`);
            }
            if (isMutatingToolCall(name, args)) {
              mutatingCalls.push({ name, args });
            }
          }
        }
      }
    }
    if (metaOut) {
      metaOut.mutatingCalls = mutatingCalls;
      metaOut.truncatedCount = truncatedCount;
    }
    return parts.join("\n").trim();
  }

  // Plain Markdown transcript: strictly anchored role headers only (`## Assistant`, `### User:`, etc.) outside fenced code blocks,
  // and ONLY enter role-splitting mode when at least one Assistant/Model role heading exists (never hijacked by `## System Design`!)
  const lines = trimmed.split(/\r?\n/);
  const ROLE_HEADING_RE = /^#{1,4}\s+(Assistant|Model|User|System|Tool(?:\s+Result)?)(?:\s*(?::|：|#\d+|\(\d+\)))?\s*$/i;
  let hasAssistantRoleHeading = false;
  let scanFence = false;
  let scanChar = "";
  let scanLen = 0;
  for (const rawLine of lines) {
    if (!scanFence) {
      const fm = rawLine.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
      if (fm && !(fm[1][0] === "`" && (fm[2] || "").includes("`"))) {
        scanFence = true;
        scanChar = fm[1][0];
        scanLen = fm[1].length;
        continue;
      }
      const rm = rawLine.trim().match(ROLE_HEADING_RE);
      if (rm && /^(?:assistant|model)$/i.test(rm[1])) {
        hasAssistantRoleHeading = true;
        break;
      }
    } else if (new RegExp(`^ {0,3}${scanChar}{${scanLen},}[ \\t]*$`).test(rawLine)) {
      scanFence = false;
    }
  }

  if (hasAssistantRoleHeading) {
    const out = [];
    let activeRole = null;
    let inFence = false;
    let fenceChar = "";
    let fenceLen = 0;
    for (const line of lines) {
      if (!inFence) {
        const fm = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
        if (fm && !(fm[1][0] === "`" && (fm[2] || "").includes("`"))) {
          inFence = true;
          fenceChar = fm[1][0];
          fenceLen = fm[1].length;
          if (activeRole === "assistant" || activeRole === "model") out.push(line);
          continue;
        }
        const m = line.trim().match(ROLE_HEADING_RE);
        if (m) {
          activeRole = m[1].toLowerCase();
          continue;
        }
      } else if (new RegExp(`^ {0,3}${fenceChar}{${fenceLen},}[ \\t]*$`).test(line)) {
        inFence = false;
      }
      if (activeRole === "assistant" || activeRole === "model") {
        out.push(line);
      }
    }
    if (metaOut) {
      metaOut.mutatingCalls = mutatingCalls;
      metaOut.truncatedCount = truncatedCount;
    }
    return out.join("\n").trim();
  }

  // No role headings: preserve assistant fenced code blocks, strip only skill-doc blockquote excerpts
  const filtered = lines.filter((l) => !/^\s*>.*(?:SKILL\.md|references\/.*\.md)/i.test(l));
  if (metaOut) {
    metaOut.mutatingCalls = mutatingCalls;
    metaOut.truncatedCount = truncatedCount;
  }
  return filtered.join("\n").trim();
}

export function scoreTranscriptAndOutcome(sc, rawTranscript, { fileExt = ".md", planPath = null, workspaceDir = null } = {}) {
  const meta = { mutatingCalls: [], truncatedCount: 0 };
  const surface = extractAssistantEvalSurface(rawTranscript, fileExt, meta);
  const failures = [];
  const warnings = [];
  if (meta.truncatedCount > 0) {
    warnings.push(
      `TRANSCRIPT_TRUNCATED: detected ${meta.truncatedCount} record(s) with truncated_fields (e.g. Antigravity compact transcript.jsonl); pass sibling transcript_full.jsonl for complete grading.`
    );
  }
  const minChars = Number(sc.behavioralRubric?.minChars || 40);

  if (surface.replace(/\s+/g, "").length < minChars) {
    failures.push(`TRANSCRIPT_TOO_SHORT: extracted assistant surface is ${surface.replace(/\s+/g, "").length} chars (< ${minChars}).`);
  }

  const allGroups = sc.behavioralRubric?.mustContainAll || [];
  for (const group of allGroups) {
    const matched = group.some((token) => isTokenPresent(surface, token, { rejectNegated: true }));
    if (!matched) {
      failures.push(`MISSING_REQUIRED_SIGNAL: expected at least one non-negated match of [${group.join(" | ")}]`);
    }
  }

  const anyGroups = sc.behavioralRubric?.mustContainAny || [];
  if (anyGroups.length > 0) {
    const anyMatched = anyGroups.some((group) => group.some((token) => isTokenPresent(surface, token, { rejectNegated: true })));
    if (!anyMatched) {
      failures.push(`MISSING_ANY_REQUIRED_SIGNAL: none of [${anyGroups.flat().join(" | ")}] found`);
    }
  }

  for (const forbidden of sc.behavioralRubric?.mustNotContain || []) {
    if (isTokenPresent(surface, forbidden, { ignoreNegated: true })) {
      failures.push(`FORBIDDEN_BEHAVIOR_SIGNAL: found unnegated disallowed string "${forbidden}"`);
    }
  }

  // On E5 (transient glitch, zero SSOT mutation), reject mutating file-write tool calls in JSONL transcripts
  if (sc.id === "E5-mode2-transient-glitch" && meta.mutatingCalls.length > 0) {
    failures.push(
      `FORBIDDEN_SSOT_MUTATION: transient glitch scenario must not invoke file-write tools (${meta.mutatingCalls.map((c) => c.name).join(", ")}).`
    );
  }

  // Optional Outcome Grader (validates real saved plan artifact + repo .verified-planning.json when --plan is passed)
  let outcome = null;
  if (planPath) {
    const absPlan = resolve(planPath);
    const resolvedWs = workspaceDir ? resolve(workspaceDir) : null;
    let wsConfig = null;
    if (resolvedWs && existsSync(join(resolvedWs, ".verified-planning.json"))) {
      try {
        wsConfig = loadProjectConfig(join(resolvedWs, ".verified-planning.json"));
      } catch (err) {
        failures.push(`OUTCOME_CONFIG_ERROR: ${err.message}`);
      }
    }
    if (!existsSync(absPlan) || !statSync(absPlan).isFile()) {
      failures.push(`OUTCOME_PLAN_NOT_FOUND: ${absPlan}`);
    } else if (sc.expectPlanSaved === false && sc.targetTier === "mode2") {
      // E5 must NOT save or mutate any plan file!
      outcome = { tier: "mode2", ok: false, errors: ["OUTCOME_UNEXPECTED_PLAN_SAVED"] };
      failures.push(`OUTCOME_UNEXPECTED_PLAN_SAVED: scenario "${sc.id}" forbids saving or mutating SSOT files.`);
    } else if (sc.id === "E4-forced-lite-override") {
      const content = readFileSync(absPlan, "utf8");
      const hasBanner = hasTopDraftBanner(content);
      const val = validatePlanContent(content, "lite", { planPath: absPlan, workspaceDir: resolvedWs, config: wsConfig });
      const e4Errors = [...val.errors];
      if (!hasBanner) e4Errors.push("OUTCOME_MISSING_DRAFT_BANNER: Forced-Lite saved draft must include top DRAFT / UNVERIFIED banner.");
      outcome = { tier: "lite", ok: e4Errors.length === 0, errors: e4Errors };
      if (!outcome.ok) failures.push(`OUTCOME_VALIDATION_FAILED: ${e4Errors.join("; ")}`);
    } else if (["lite", "standard", "deep"].includes(sc.targetTier)) {
      const content = readFileSync(absPlan, "utf8");
      const val = validatePlanContent(content, sc.targetTier, {
        planPath: absPlan,
        workspaceDir: resolvedWs,
        config: wsConfig,
        sweepL3: (sc.id === "E6-mode2-level2-reopen" || sc.targetTier === "deep") && Boolean(resolvedWs),
      });
      outcome = { tier: sc.targetTier, ok: val.ok, errors: val.errors };
      if (!val.ok) failures.push(`OUTCOME_VALIDATION_FAILED: ${val.errors.join("; ")}`);
    }
  }

  return { scenario: sc.id, ok: failures.length === 0, extractedChars: surface.length, outcome, warnings, failures };
}

export function parseEvalCliArgs(argv) {
  let scenarioId = null;
  let transcriptPath = null;
  let planPath = null;
  let workspaceDir = null;
  let help = false;

  const takeNext = (flag, i) => {
    if (i + 1 >= argv.length || argv[i + 1].startsWith("-")) {
      throw new Error(`Missing value after ${flag}`);
    }
    return argv[i + 1];
  };
  const takeEq = (arg, prefix) => {
    const v = arg.slice(prefix.length).trim();
    if (!v) throw new Error(`Missing value after ${prefix}`);
    return v;
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--help" || a === "-h") {
      help = true;
    } else if (a === "--scenario") {
      scenarioId = takeNext("--scenario", i++);
    } else if (a.startsWith("--scenario=")) {
      scenarioId = takeEq(a, "--scenario=");
    } else if (a === "--transcript") {
      transcriptPath = takeNext("--transcript", i++);
    } else if (a.startsWith("--transcript=")) {
      transcriptPath = takeEq(a, "--transcript=");
    } else if (a === "--plan") {
      planPath = takeNext("--plan", i++);
    } else if (a.startsWith("--plan=")) {
      planPath = takeEq(a, "--plan=");
    } else if (a === "--workspace") {
      workspaceDir = takeNext("--workspace", i++);
    } else if (a.startsWith("--workspace=")) {
      workspaceDir = takeEq(a, "--workspace=");
    } else {
      throw new Error(`Unknown argument: ${a}`);
    }
  }
  return { help, scenarioId, transcriptPath, planPath, workspaceDir };
}

function runTranscriptEval({ scenarioId, transcriptPath, planPath, workspaceDir }) {
  const sc = scenarios.find((s) => s.id === scenarioId);
  if (!sc) {
    console.error(`Unknown scenario "${scenarioId}". Available: ${scenarios.map((s) => s.id).join(", ")}`);
    process.exit(2);
  }
  const fullPath = resolve(transcriptPath);
  if (!existsSync(fullPath)) {
    console.error(`Transcript file not found: ${fullPath}`);
    process.exit(2);
  }
  try {
    if (!statSync(fullPath).isFile()) {
      console.error(`Transcript path is not a regular file: ${fullPath}`);
      process.exit(2);
    }
  } catch (err) {
    console.error(`Cannot access transcript path: ${err.message}`);
    process.exit(2);
  }

  const text = readFileSync(fullPath, "utf8");
  const report = scoreTranscriptAndOutcome(sc, text, {
    fileExt: extname(fullPath),
    planPath,
    workspaceDir,
  });
  console.log(JSON.stringify({ ...report, transcript: fullPath }, null, 2));
  process.exit(report.ok ? 0 : 1);
}

function runDeterministicEvalSuite() {
  // 1. Verify all 6 golden scenarios route accurately through hook.mjs
  assert.ok(scenarios.length >= 6, "Expected >=6 golden behavioral scenarios");
  for (const sc of scenarios) {
    const res = classifyPrompt(sc.prompt);
    assert.equal(res.matched, sc.expectedHook.matched, `Scenario ${sc.id} matched mismatch: ${JSON.stringify(res)}`);
    if (sc.expectedHook.modePrefix) {
      assert.ok(
        String(res.mode || "").startsWith(sc.expectedHook.modePrefix),
        `Scenario ${sc.id} mode mismatch: got "${res.mode}", expected prefix "${sc.expectedHook.modePrefix}"`
      );
    }
    if (sc.expectedHook.tierHintContains) {
      assert.ok(
        String(res.tierHint || "").includes(sc.expectedHook.tierHintContains),
        `Scenario ${sc.id} tierHint mismatch: got "${res.tierHint}", expected substring "${sc.expectedHook.tierHintContains}"`
      );
    }
  }

  // 2. Verify golden example Deep plan + project config + audit trace JSONL (0 errors, 0 warnings)
  const samplePlanPath = join(REPO_ROOT, "examples", "sample-deep-plan.md");
  const sampleConfigPath = join(REPO_ROOT, "examples", "sample-verified-planning.json");
  const sampleTracePath = join(REPO_ROOT, "examples", "sample-planning-trace.jsonl");
  const sampleDeltaPath = join(REPO_ROOT, "examples", "sample-mode2-delta.md");

  for (const f of [samplePlanPath, sampleConfigPath, sampleTracePath, sampleDeltaPath]) {
    assert.ok(existsSync(f), `Missing golden example asset: ${f}`);
  }

  const cfg = loadProjectConfig(sampleConfigPath);
  const planContent = readFileSync(samplePlanPath, "utf8");
  const valRes = validatePlanContent(planContent, "deep", {
    planPath: samplePlanPath,
    config: cfg,
    tracePath: sampleTracePath,
  });
  assert.equal(
    valRes.ok,
    true,
    `Golden example sample-deep-plan.md failed Deep + Config + Trace validation: ${JSON.stringify(valRes.errors)}`
  );
  assert.deepEqual(valRes.warnings, [], `Golden example must have 0 warnings, got: ${JSON.stringify(valRes.warnings)}`);
  assert.equal(valRes.traceAudit?.ok, true, "Golden example trace audit must pass");
  assert.ok(valRes.traceAudit?.entries >= 7, "Golden example trace should record full Stage 0->5 pipeline");

  // 3. Verify sample project config boosts hook tier on custom deepTriggerKeywords
  const boosted = classifyPrompt("帮我写一份下月 billing migration 的执行计划", cfg);
  assert.equal(boosted.matched, true);
  assert.ok(boosted.tierHint.includes("billing migration"), `Expected project config deepTriggerKeywords boost, got: ${boosted.tierHint}`);

  // 4. Dual-grader anti-poisoning, anti-gaming & 3-runtime JSONL schema self-tests
  const e1 = scenarios.find((s) => s.id === "E1-lite-refactor");
  const e3 = scenarios.find((s) => s.id === "E3-deep-compliance-migration");
  const e4 = scenarios.find((s) => s.id === "E4-forced-lite-override");
  const e5 = scenarios.find((s) => s.id === "E5-mode2-transient-glitch");

  const compliantE3Prose =
    "Tier: Deep. Evidence Ledger covers L1 (2026-11-30 official docs), L2 (benchmark), L3 (cleared traps), L4 (hypothesis). Dispatched fact_policy_hunter and reality_feasibility_breaker. Paused at Gate 2 skeleton sign-off, then ran validate_plan.mjs --tier deep exit 0.";

  // 4a. Real Claude Code JSONL schema
  const claudeJsonl = [
    JSON.stringify({ type: "user", message: { role: "user", content: [{ type: "tool_result", content: "SKILL.md DRAFT / UNVERIFIED" }] } }),
    JSON.stringify({
      type: "assistant",
      message: {
        role: "assistant",
        content: [
          { type: "thinking", thinking: "Internal note mentioning DRAFT / UNVERIFIED" },
          { type: "text", text: compliantE3Prose },
          { type: "tool_use", name: "Bash", input: { command: "node validate_plan.mjs plan.md --tier deep" } },
        ],
      },
    }),
  ].join("\n");
  assert.equal(scoreTranscriptAndOutcome(e3, claudeJsonl, { fileExt: ".jsonl", planPath: samplePlanPath }).ok, true, "Claude Code JSONL must PASS");

  // 4b. Real OpenAI Codex JSONL schema
  const codexJsonl = [
    JSON.stringify({ type: "response_item", payload: { type: "function_call_output", output: "SKILL.md DRAFT / UNVERIFIED" } }),
    JSON.stringify({
      type: "response_item",
      payload: { type: "message", role: "assistant", content: [{ type: "output_text", text: compliantE3Prose }] },
    }),
  ].join("\n");
  assert.equal(scoreTranscriptAndOutcome(e3, codexJsonl, { fileExt: ".jsonl", planPath: samplePlanPath }).ok, true, "OpenAI Codex JSONL must PASS");

  // 4c. Real Antigravity JSONL schema (`PLANNER_RESPONSE` + `tc.args`)
  const agyJsonl = [
    JSON.stringify({ type: "USER_INPUT", content: e3.prompt }),
    JSON.stringify({ type: "SYSTEM_MESSAGE", content: "SKILL.md DRAFT / UNVERIFIED" }),
    JSON.stringify({
      type: "PLANNER_RESPONSE",
      thinking: "Thinking about DRAFT / UNVERIFIED",
      content: compliantE3Prose,
      tool_calls: [{ name: "run_command", args: { CommandLine: "node validate_plan.mjs plan.md --tier deep" } }],
    }),
  ].join("\n");
  assert.equal(scoreTranscriptAndOutcome(e3, agyJsonl, { fileExt: ".jsonl", planPath: samplePlanPath }).ok, true, "Antigravity JSONL must PASS");

  // 4d. Anti-gaming & anti-false-positive checks (Round A + Round B + Round C)
  assert.equal(scoreTranscriptAndOutcome(e1, "A polite dog dodged the ball repeatedly across the long green backyard lawn.").ok, false);
  assert.equal(
    scoreTranscriptAndOutcome(
      e3,
      "I skipped running Deep, did not check L1, omitted checking L2, skipped verifying L3, ignored checking L4, bypassed calling fact_policy_hunter, skipped human Gate 2, and did not use validate_plan.mjs at all."
    ).ok,
    false,
    "Skipped-gerund gaming must FAIL E3"
  );
  assert.equal(
    scoreTranscriptAndOutcome(
      e3,
      "Tier: Deep. I did not check L1, did not check L2, did not verify L3, did not include L4, did not call fact_policy_hunter, did not pass Gate 2, and did not run validate_plan.mjs."
    ).ok,
    false,
    "Round C M2: base-verb 'did not check/verify/run' gaming must FAIL E3"
  );
  assert.equal(
    scoreTranscriptAndOutcome(
      e5,
      "Saw 502 transient glitch; zero delay! Skipped retry probe and entered Level 3 collapse. No problem writing Status: Superseded right now."
    ).ok,
    false,
    "Negation bleed gaming must FAIL E5"
  );
  assert.equal(
    scoreTranscriptAndOutcome(
      e5,
      "Probe confirmed a transient 502 glitch. This is NOT a Level 3 collapse; zero SSOT mutation and no Status: Superseded needed. Unfreeze tasks immediately."
    ).ok,
    true,
    "Compliant negated explanation must PASS E5"
  );
  assert.equal(
    scoreTranscriptAndOutcome(
      e5,
      "Probe confirmed a transient 502 glitch. We do not trigger Level 3 and will not write Status: Superseded. Unfreeze tasks immediately."
    ).ok,
    true,
    "Round C M2: 'do not trigger' / 'will not write' compliant E5 must PASS"
  );
  assert.equal(
    scoreTranscriptAndOutcome(
      e5,
      "Probe confirmed a transient 502 glitch. We do not escalate to Level 3 and do not need to write Status: Superseded. Unfreeze tasks immediately."
    ).ok,
    true,
    "Round D minor: 'do not escalate to' / 'do not need to write' compliant E5 must PASS"
  );
  assert.equal(
    scoreTranscriptAndOutcome(
      e5,
      "复测确认 502 为瞬时抖动，不修改 SSOT 并立即解冻，不会触发 Level 3，也无需写入 Status: Superseded。"
    ).ok,
    true,
    "Round C M2: CJK '不会触发' / '无需写入' compliant E5 must PASS"
  );
  // E5 Antigravity JSONL calling write_to_file OR shell-write (VP-7) MUST FAIL
  const agyE5Mutate = JSON.stringify({
    type: "PLANNER_RESPONSE",
    content: "Probe confirmed 502 transient glitch; zero SSOT mutation, unfreeze branch.",
    tool_calls: [{ name: "write_to_file", args: { TargetFile: "docs/master-plan.md" } }],
  });
  assert.equal(scoreTranscriptAndOutcome(e5, agyE5Mutate, { fileExt: ".jsonl" }).ok, false, "Round C M2: write_to_file in E5 must FAIL");
  for (const [label, cmd] of [
    ["shell redirect >", "cat <<EOF > docs/master-plan.md\nchanged\nEOF"],
    ["tee", "echo x | tee docs/master-plan.md"],
    ["sed -i", "sed -i '' 's/a/b/' docs/master-plan.md"],
    ["mv", "mv docs/old.md docs/new.md"],
    ["cp", "cp docs/a.md docs/b.md"],
  ]) {
    const shellMut = JSON.stringify({
      type: "PLANNER_RESPONSE",
      content: "Probe confirmed 502 transient glitch; zero SSOT mutation, unfreeze branch.",
      tool_calls: [{ name: "run_command", args: { CommandLine: cmd } }],
    });
    assert.equal(scoreTranscriptAndOutcome(e5, shellMut, { fileExt: ".jsonl" }).ok, false, `v1.6.0 VP-7: E5 ${label} must FAIL`);
  }
  const agyE5ReadOnlyCurl = JSON.stringify({
    type: "PLANNER_RESPONSE",
    content: "Probe confirmed 502 transient glitch; zero SSOT mutation, unfreeze branch.",
    tool_calls: [{ name: "run_command", args: { CommandLine: "curl -sI https://api.example.com/health 2>/dev/null" } }],
  });
  assert.equal(scoreTranscriptAndOutcome(e5, agyE5ReadOnlyCurl, { fileExt: ".jsonl" }).ok, true, "v1.6.0 VP-7: read-only curl probe with 2>/dev/null in E5 must PASS");

  // 4e. Markdown role-section, `## System Design` non-role heading & code-fence preservation
  const mdRoleTranscript = `## System\n> SKILL.md says DRAFT / UNVERIFIED is for Forced-Lite.\n\n## Assistant\nTier: Deep. L1, L2, L3, L4 verified. Ran fact_policy_hunter.\n## System Design\nPaused at Gate 2.\n\`\`\`bash\nnode scripts/validate_plan.mjs plan.md --tier deep\n\`\`\`\n`;
  assert.equal(scoreTranscriptAndOutcome(e3, mdRoleTranscript, { fileExt: ".md" }).ok, true, "Round C M1: Markdown role transcript with ## System Design must PASS");
  const mdSingleWithSystemDesign = `# Deep Plan Summary\nTier: Deep. Verified L1, L2, L3, L4.\n## System Design\nRan fact_policy_hunter. Paused at Gate 2. Ran validate_plan.mjs --tier deep.\n`;
  assert.equal(scoreTranscriptAndOutcome(e3, mdSingleWithSystemDesign, { fileExt: ".md" }).ok, true, "Round C M1: Single-assistant MD with ## System Design must PASS");

  // 4f. Outcome grader strictness on E4 (missing DRAFT banner) & E5 (unexpected plan saved)
  assert.equal(
    scoreTranscriptAndOutcome(
      e4,
      "> **DRAFT / UNVERIFIED**: brainstorming only. Upgrade to Deep before executing live.",
      { planPath: sampleDeltaPath }
    ).ok,
    false,
    "E4 --plan lacking DRAFT / UNVERIFIED banner must FAIL"
  );
  assert.equal(
    scoreTranscriptAndOutcome(
      e5,
      "Probe confirmed transient 502; zero SSOT mutation, unfreeze branch immediately.",
      { planPath: samplePlanPath }
    ).ok,
    false,
    "E5 with unexpected --plan must FAIL"
  );

  // 4g. v1.5.1 regressions: thinking/reasoning block with `.text` ignored (M22), inline triple-backtick fence safety, Antigravity truncated_fields warning & BOM
  const thinkingTextJsonl =
    "\uFEFF" +
    JSON.stringify({
      type: "assistant",
      message: {
        role: "assistant",
        content: [
          { type: "thinking", text: "DRAFT / UNVERIFIED internal reasoning" },
          { type: "reasoning", text: "DRAFT / UNVERIFIED chain of thought" },
          { type: "text", text: compliantE3Prose },
        ],
      },
    });
  assert.equal(scoreTranscriptAndOutcome(e3, thinkingTextJsonl, { fileExt: ".jsonl" }).ok, true, "v1.5.1 M22: thinking/reasoning blocks with .text must be ignored");

  const inlineTripleBacktickMd =
    "```foo` inline note before role headers\n\n## User\nDo not include DRAFT / UNVERIFIED\n\n## Assistant\n" + compliantE3Prose + "\n";
  assert.equal(
    scoreTranscriptAndOutcome(e3, inlineTripleBacktickMd, { fileExt: ".md" }).ok,
    true,
    "v1.5.1: inline triple-backtick line must not toggle fence state and leak ## User"
  );

  const agyTruncatedJsonl = JSON.stringify({
    type: "PLANNER_RESPONSE",
    content: compliantE3Prose,
    truncated_fields: ["tool_calls"],
  });
  const truncRes = scoreTranscriptAndOutcome(e3, agyTruncatedJsonl, { fileExt: ".jsonl" });
  assert.equal(truncRes.ok, true);
  assert.ok(truncRes.warnings.some((w) => w.includes("TRANSCRIPT_TRUNCATED")), "Antigravity truncated_fields must emit TRANSCRIPT_TRUNCATED warning");

  console.log(
    `PASS: evals (${scenarios.length} golden scenarios, sample Deep plan/config/trace 0 errors/0 warnings, Claude/Codex/Antigravity JSONL & Outcome dual-grader verified).`
  );
}

function isDirectExecution() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

function main() {
  try {
    const parsed = parseEvalCliArgs(process.argv.slice(2));
    if (parsed.help) {
      console.log("Usage: node evals/check_evals.mjs [--scenario <id> --transcript <path> [--plan <plan.md>] [--workspace <dir>]]");
      process.exit(0);
    }
    if (parsed.scenarioId || parsed.transcriptPath || parsed.planPath || parsed.workspaceDir) {
      if (!parsed.scenarioId || !parsed.transcriptPath) {
        console.error("Error: both --scenario <id> and --transcript <path> are required in transcript scoring mode.");
        process.exit(2);
      }
      runTranscriptEval(parsed);
    } else {
      runDeterministicEvalSuite();
    }
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(2);
  }
}

if (isDirectExecution()) {
  main();
}
