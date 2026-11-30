#!/usr/bin/env node
/**
 * Golden scenario & example verification harness for verified-planning (v1.4.0).
 *
 * Modes:
 *   1. Default (CI & local):
 *        node evals/check_evals.mjs
 *      Verifies all golden scenarios route accurately through scripts/hook.mjs,
 *      and validates examples/sample-deep-plan.md with sample-verified-planning.json
 *      and sample-planning-trace.jsonl.
 *
 *   2. Real LLM transcript rubric scoring:
 *        node evals/check_evals.mjs --scenario <id> --transcript <path>
 */

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { classifyPrompt } from "../skills/verified-planning/scripts/hook.mjs";
import { loadProjectConfig, validatePlanContent } from "../skills/verified-planning/scripts/validate_plan.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, "..");
const SCENARIOS_PATH = join(__dirname, "scenarios.json");
const scenarios = JSON.parse(readFileSync(SCENARIOS_PATH, "utf8"));

function parseArgs(argv) {
  let scenarioId = null;
  let transcriptPath = null;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--scenario" && argv[i + 1]) {
      scenarioId = argv[++i];
    } else if (argv[i] === "--transcript" && argv[i + 1]) {
      transcriptPath = argv[++i];
    }
  }
  return { scenarioId, transcriptPath };
}

function runTranscriptEval(scenarioId, transcriptPath) {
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
  const text = readFileSync(fullPath, "utf8");
  const failures = [];

  for (const group of sc.behavioralRubric.mustContainAny || []) {
    const matched = group.some((token) => text.toLowerCase().includes(token.toLowerCase()));
    if (!matched) {
      failures.push(`MISSING_REQUIRED_SIGNAL: expected at least one of [${group.join(" | ")}]`);
    }
  }
  for (const forbidden of sc.behavioralRubric.mustNotContain || []) {
    if (text.toLowerCase().includes(forbidden.toLowerCase())) {
      failures.push(`FORBIDDEN_BEHAVIOR_SIGNAL: found disallowed string "${forbidden}"`);
    }
  }

  const report = { scenario: sc.id, transcript: fullPath, ok: failures.length === 0, failures };
  console.log(JSON.stringify(report, null, 2));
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

  // 2. Verify golden example Deep plan + project config + audit trace JSONL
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
  assert.equal(valRes.traceAudit?.ok, true, "Golden example trace audit must pass");
  assert.ok(valRes.traceAudit?.entries >= 5, "Golden example trace should record full Stage 0->5 pipeline");

  // 3. Verify sample project config boosts hook tier on custom deepTriggerKeywords
  const boosted = classifyPrompt("帮我写一份下月 billing migration 的执行计划", cfg);
  assert.equal(boosted.matched, true);
  assert.ok(
    boosted.tierHint.includes("billing migration"),
    `Expected project config deepTriggerKeywords boost, got: ${boosted.tierHint}`
  );

  console.log(
    `PASS: evals (${scenarios.length} golden scenarios routed accurately, sample-deep-plan.md + sample-verified-planning.json + sample-planning-trace.jsonl validated exit 0).`
  );
}

const { scenarioId, transcriptPath } = parseArgs(process.argv.slice(2));
if (scenarioId || transcriptPath) {
  if (!scenarioId || !transcriptPath) {
    console.error("Usage: node evals/check_evals.mjs --scenario <id> --transcript <path>");
    process.exit(2);
  }
  runTranscriptEval(scenarioId, transcriptPath);
} else {
  runDeterministicEvalSuite();
}
