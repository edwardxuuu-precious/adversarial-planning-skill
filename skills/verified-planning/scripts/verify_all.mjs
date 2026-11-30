#!/usr/bin/env node
/**
 * Unified self-verification runner for the verified-planning plugin & ecosystem hygiene.
 * Runs:
 *  1. Hook classification & E2E concurrency suite (test_hook.mjs)
 *  2. Deliverable validator regression suite (test_validator.mjs)
 *  3. Static integrity checks: JSON manifests, version sync, openai.yaml 25-64 char budget,
 *     SKILL.md size & description budgets, relative Markdown link resolution, portability check
 *     (zero hardcoded /Users/ paths in runtime scripts), and zero broken symlinks.
 */

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const SKILL_DIR = resolve(__dirname, "..");
const PLUGIN_DIR = resolve(SKILL_DIR, "..", "..");
const HOME = process.env.HOME || "";

function runNodeScript(scriptPath) {
  const res = spawnSync(process.execPath, [scriptPath], { encoding: "utf8" });
  if (res.status !== 0) {
    console.error(`FAILED: ${scriptPath}\nSTDOUT:\n${res.stdout}\nSTDERR:\n${res.stderr}`);
    process.exit(1);
  }
  console.log(`PASS: ${scriptPath.split("/").pop()} -> ${res.stdout.trim()}`);
}

// 1, 2 & 2b. Run functional test suites & behavioral eval checks
runNodeScript(join(__dirname, "test_hook.mjs"));
runNodeScript(join(__dirname, "test_validator.mjs"));
const evalRunner = join(PLUGIN_DIR, "evals", "check_evals.mjs");
if (existsSync(evalRunner)) {
  runNodeScript(evalRunner);
}

// 3. Manifest & version sync checks
const pluginJson = JSON.parse(readFileSync(join(PLUGIN_DIR, "plugin.json"), "utf8"));
const hooksJson = JSON.parse(readFileSync(join(PLUGIN_DIR, "hooks.json"), "utf8"));
const skillMd = readFileSync(join(SKILL_DIR, "SKILL.md"), "utf8");
const openaiYaml = readFileSync(join(SKILL_DIR, "agents", "openai.yaml"), "utf8");

assert.equal(pluginJson.name, "verified-planning");
assert.ok(hooksJson["verified-planning-router"]?.PreInvocation?.length === 1, "hooks.json must register PreInvocation handler");

const skillVersionMatch = skillMd.match(/^\s*version:\s*"([^"]+)"/m);
assert.ok(skillVersionMatch, "SKILL.md must declare metadata.version");
assert.equal(pluginJson.version, skillVersionMatch[1], `Version drift: plugin.json=${pluginJson.version} vs SKILL.md=${skillVersionMatch[1]}`);

// 4. Context-load & Codex metadata budget checks
const skillBytes = Buffer.byteLength(skillMd, "utf8");
assert.ok(skillBytes <= 10500, `SKILL.md exceeds lean context budget (${skillBytes} bytes > 10500)`);

const descMatch = skillMd.match(/^description:\s*(.+)$/m);
assert.ok(descMatch && descMatch[1].length <= 420, `SKILL.md description too long (${descMatch?.[1]?.length || 0} chars)`);

const shortDescMatch = openaiYaml.match(/^\s*short_description:\s*"([^"]+)"/m);
assert.ok(shortDescMatch, "openai.yaml must define short_description");
const sdLen = shortDescMatch[1].length;
assert.ok(sdLen >= 25 && sdLen <= 64, `openai.yaml short_description length ${sdLen} violates Codex 25-64 char spec`);

// 5. All relative Markdown links inside SKILL.md, references/*.md, READMEs, examples/*.md & evals/*.md must resolve
const mdFiles = [
  join(SKILL_DIR, "SKILL.md"),
  ...readdirSync(join(SKILL_DIR, "references"))
    .filter((f) => f.endsWith(".md"))
    .map((f) => join(SKILL_DIR, "references", f)),
];
for (const optionalMd of ["README.md", "README.zh-CN.md", "evals/README.md"]) {
  const full = join(PLUGIN_DIR, optionalMd);
  if (existsSync(full)) mdFiles.push(full);
}
const examplesDir = join(PLUGIN_DIR, "examples");
if (existsSync(examplesDir)) {
  for (const f of readdirSync(examplesDir).filter((x) => x.endsWith(".md"))) {
    mdFiles.push(join(examplesDir, f));
  }
}
for (const file of mdFiles) {
  const txt = readFileSync(file, "utf8")
    .replace(/```[\s\S]*?```/g, "")
    .replace(/`[^`]+`/g, "");
  const links = [...txt.matchAll(/\]\(((?!https?:|#|mailto:|customization:|<)[^)]+)\)/g)].map((m) => m[1]);
  for (const rel of links) {
    const cleanRel = rel.split("#")[0];
    if (!cleanRel) continue;
    const target = resolve(dirname(file), cleanRel);
    assert.ok(existsSync(target), `Broken relative link "${rel}" in ${file} -> ${target}`);
  }
}

// 6. Portability check: ALL scripts (and eval runner if present) must NOT hardcode /Users/<name>/ paths
for (const scriptFile of ["hook.mjs", "validate_plan.mjs", "test_hook.mjs", "test_validator.mjs"]) {
  const body = readFileSync(join(__dirname, scriptFile), "utf8");
  assert.ok(!/\/Users\/[a-zA-Z0-9._-]+\//.test(body), `Hardcoded /Users/... path detected in ${scriptFile}`);
}
if (existsSync(evalRunner)) {
  assert.ok(!/\/Users\/[a-zA-Z0-9._-]+\//.test(readFileSync(evalRunner, "utf8")), "Hardcoded /Users/... path detected in evals/check_evals.mjs");
}

// 7. Live hooks.json shell command smoke test from PLUGIN_DIR
const smokeCmd = hooksJson["verified-planning-router"].PreInvocation[0].command;
const smokeOut = spawnSync("sh", ["-c", smokeCmd], {
  cwd: PLUGIN_DIR,
  input: JSON.stringify({
    hookEventName: "PreInvocation",
    invocationNum: 0,
    initialNumSteps: 1,
    conversationId: `verify-all-${Date.now()}`,
    lastUserInput: "帮我制定下季度支付重构的执行方案和任务清单",
  }),
  encoding: "utf8",
});
assert.equal(smokeOut.status, 0, `hooks.json smoke run failed: ${smokeOut.stderr}`);
const smokeParsed = JSON.parse(smokeOut.stdout.trim());
assert.ok(smokeParsed.injectSteps?.[0]?.systemMessage?.systemMessage?.includes("verified-planning Hook Triggered"), "hooks.json smoke run did not inject reminder");

// 8. Check zero broken symlinks across plugins & Codex skills (when present)
function walkSymlinks(dir, broken = []) {
  if (!existsSync(dir)) return broken;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".git") continue;
    const full = join(dir, entry.name);
    const lst = lstatSync(full);
    if (lst.isSymbolicLink()) {
      if (!existsSync(full)) broken.push(full);
    } else if (lst.isDirectory()) {
      walkSymlinks(full, broken);
    }
  }
  return broken;
}
const brokenLinks = [
  ...walkSymlinks(join(HOME, ".gemini", "config", "plugins")),
  ...walkSymlinks(join(HOME, ".codex", "skills")),
];
assert.deepEqual(brokenLinks, [], `Broken symlinks found: ${JSON.stringify(brokenLinks)}`);

// 9. Verify ~/.codex/hooks.json JSON syntax (when present)
const codexHooksPath = join(HOME, ".codex", "hooks.json");
if (existsSync(codexHooksPath)) {
  const ch = JSON.parse(readFileSync(codexHooksPath, "utf8"));
  assert.ok(ch.hooks?.UserPromptSubmit?.[0]?.hooks?.some((h) => String(h.command).includes("verified-planning/scripts/hook.mjs")));
}

console.log(
  `PASS: static integrity (v${pluginJson.version}, SKILL.md=${skillBytes}B, short_description=${sdLen}c, ${mdFiles.length} md files, 0 broken links, 0 hardcoded /Users/ paths, hooks.json smoke OK).`
);
