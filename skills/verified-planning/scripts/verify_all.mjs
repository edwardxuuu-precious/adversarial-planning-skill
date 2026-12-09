#!/usr/bin/env node
/**
 * Unified self-verification runner for the verified-planning plugin & standalone skill installs (v1.7.0).
 */

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const SKILL_DIR = resolve(__dirname, "..");
const PLUGIN_DIR = resolve(SKILL_DIR, "..", "..");
const HAS_PLUGIN_MANIFEST = existsSync(join(PLUGIN_DIR, "plugin.json"));
const HOME = process.env.HOME || "";
const CODEX_HOME = process.env.CODEX_HOME || join(HOME, ".codex");

function runNodeScript(scriptPath) {
  const res = spawnSync(process.execPath, [scriptPath], { encoding: "utf8" });
  if (res.status !== 0) {
    console.error(`FAILED: ${scriptPath}\nSTDOUT:\n${res.stdout}\nSTDERR:\n${res.stderr}`);
    process.exit(1);
  }
  console.log(`PASS: ${basename(scriptPath)} -> ${res.stdout.trim()}`);
}

// 1, 2, 3 & 3b. Run functional test suites, compiler suite & behavioral eval checks
runNodeScript(join(__dirname, "test_hook.mjs"));
runNodeScript(join(__dirname, "test_validator.mjs"));
runNodeScript(join(__dirname, "test_compiler.mjs"));
const evalRunner = HAS_PLUGIN_MANIFEST ? join(PLUGIN_DIR, "evals", "check_evals.mjs") : null;
if (evalRunner && existsSync(evalRunner)) {
  runNodeScript(evalRunner);
}

// 4. Manifest & version sync checks (supports standalone --copy skill installs cleanly)
const skillMd = readFileSync(join(SKILL_DIR, "SKILL.md"), "utf8");
const openaiYaml = readFileSync(join(SKILL_DIR, "agents", "openai.yaml"), "utf8");

const skillVersionMatch = skillMd.match(/^\s*version:\s*"([^"]+)"/m);
assert.ok(skillVersionMatch, "SKILL.md must declare metadata.version");
const detectedVersion = skillVersionMatch[1];

let hooksSmokeLabel = "standalone-skill";
if (HAS_PLUGIN_MANIFEST) {
  const pluginJson = JSON.parse(readFileSync(join(PLUGIN_DIR, "plugin.json"), "utf8"));
  const hooksJson = JSON.parse(readFileSync(join(PLUGIN_DIR, "hooks.json"), "utf8"));
  assert.equal(pluginJson.name, "verified-planning");
  assert.ok(hooksJson["verified-planning-router"]?.PreInvocation?.length === 1, "hooks.json must register PreInvocation handler");
  assert.equal(pluginJson.version, detectedVersion, `Version drift: plugin.json=${pluginJson.version} vs SKILL.md=${detectedVersion}`);

  // VP-1: Check README.md & README.zh-CN.md version badge parity
  for (const readmeName of ["README.md", "README.zh-CN.md"]) {
    const rp = join(PLUGIN_DIR, readmeName);
    if (existsSync(rp)) {
      const rm = readFileSync(rp, "utf8").match(/badge\/version-([0-9]+\.[0-9]+\.[0-9]+)-blue/);
      assert.ok(rm, `${readmeName} must declare a version badge`);
      assert.equal(rm[1], detectedVersion, `Version drift: ${readmeName} badge=${rm[1]} vs SKILL.md=${detectedVersion}`);
    }
  }

  // Vendored epistemic-contract.v2.json SHA-256 parity (skips sibling research-core gracefully on GitHub CI)
  const vendoredContract = join(SKILL_DIR, "assets", "epistemic-contract.v2.json");
  assert.ok(existsSync(vendoredContract), "Missing vendored assets/epistemic-contract.v2.json");
  const vendoredSha = createHash("sha256").update(readFileSync(vendoredContract)).digest("hex");
  const siblingContract = resolve(PLUGIN_DIR, "..", "research-core", "skills", "research", "assets", "epistemic-contract.v2.json");
  if (existsSync(siblingContract)) {
    const siblingSha = createHash("sha256").update(readFileSync(siblingContract)).digest("hex");
    assert.equal(vendoredSha, siblingSha, `Contract drift: vendored=${vendoredSha} vs research-core=${siblingSha}`);
  }

  const smokeCmd = hooksJson["verified-planning-router"].PreInvocation[0].command;
  const smokeOut = spawnSync("sh", ["-c", smokeCmd], {
    cwd: PLUGIN_DIR,
    env: { ...process.env, VERIFIED_PLANNING_HOOK_DEDUP: "off" },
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
  assert.ok(
    smokeParsed.injectSteps?.[0]?.systemMessage?.systemMessage?.includes("verified-planning Hook Triggered"),
    "hooks.json smoke run did not inject reminder"
  );
  hooksSmokeLabel = "hooks.json smoke OK";
}

// 5. Context-load & Codex metadata budget checks
const skillBytes = Buffer.byteLength(skillMd, "utf8");
assert.ok(skillBytes <= 10500, `SKILL.md exceeds lean context budget (${skillBytes} bytes > 10500)`);

const descMatch = skillMd.match(/^description:\s*(.+)$/m);
assert.ok(descMatch && descMatch[1].length <= 420, `SKILL.md description too long (${descMatch?.[1]?.length || 0} chars)`);

const shortDescMatch = openaiYaml.match(/^\s*short_description:\s*"([^"]+)"/m);
assert.ok(shortDescMatch, "openai.yaml must define short_description");
const sdLen = shortDescMatch[1].length;
assert.ok(sdLen >= 25 && sdLen <= 64, `openai.yaml short_description length ${sdLen} violates Codex 25-64 char spec`);

// 6. All relative Markdown links inside SKILL.md, references/*.md, READMEs, examples/*.md & evals/*.md must resolve
const mdFiles = [
  join(SKILL_DIR, "SKILL.md"),
  ...readdirSync(join(SKILL_DIR, "references"))
    .filter((f) => f.endsWith(".md"))
    .map((f) => join(SKILL_DIR, "references", f)),
];
if (HAS_PLUGIN_MANIFEST) {
  for (const optionalMd of ["README.md", "README.zh-CN.md", "CHANGELOG.md", "evals/README.md"]) {
    const full = join(PLUGIN_DIR, optionalMd);
    if (existsSync(full)) mdFiles.push(full);
  }
  const examplesDir = join(PLUGIN_DIR, "examples");
  if (existsSync(examplesDir)) {
    for (const f of readdirSync(examplesDir).filter((x) => x.endsWith(".md"))) {
      mdFiles.push(join(examplesDir, f));
    }
  }
}
for (const file of mdFiles) {
  const txt = readFileSync(file, "utf8")
    .replace(/```[\s\S]*?```/g, "")
    .replace(/`[^`]+`/g, "");
  const links = [...txt.matchAll(/\]\(((?!https?:|#|mailto:|customization:|<)[^)\s]+)(?:\s+"[^"]*")?\)/g)].map((m) => m[1]);
  for (const rel of links) {
    const cleanRel = rel.split("#")[0].split("?")[0];
    if (!cleanRel || cleanRel.startsWith("/")) continue;
    let decoded = cleanRel;
    try {
      decoded = decodeURIComponent(cleanRel);
    } catch {
      decoded = cleanRel;
    }
    const target = resolve(dirname(file), decoded);
    assert.ok(existsSync(target), `Broken relative link "${rel}" in ${file} -> ${target}`);
  }
}

// 7. Portability check: ALL runtime & test scripts must NOT hardcode /Users/<name>/ paths
for (const scriptFile of ["hook.mjs", "validate_plan.mjs", "compile_handoff.mjs", "test_hook.mjs", "test_validator.mjs", "test_compiler.mjs"]) {
  const body = readFileSync(join(__dirname, scriptFile), "utf8");
  assert.ok(!/\/Users\/[a-zA-Z0-9._-]+\//.test(body), `Hardcoded /Users/... path detected in ${scriptFile}`);
}
if (evalRunner && existsSync(evalRunner)) {
  assert.ok(!/\/Users\/[a-zA-Z0-9._-]+\//.test(readFileSync(evalRunner, "utf8")), "Hardcoded /Users/... path detected in evals/check_evals.mjs");
}

// 8. Scoped symlink hygiene for verified-planning installs only
const vpInstallPaths = [
  join(HOME, ".gemini", "config", "plugins", "verified-planning"),
  join(CODEX_HOME, "skills", "verified-planning"),
  join(HOME, ".claude", "skills", "verified-planning"),
];
const brokenLinks = [];
for (const p of vpInstallPaths) {
  try {
    const lst = lstatSync(p);
    if (lst.isSymbolicLink() && !existsSync(p)) {
      brokenLinks.push(p);
    }
  } catch {
    // Not installed at this path
  }
}
assert.deepEqual(brokenLinks, [], `Broken verified-planning symlinks found: ${JSON.stringify(brokenLinks)}`);

// 9. Symmetric Codex & Claude Code hook schema validation + live smoke execution when registered
function validateRuntimeHookConfig(runtimeLabel, skillDirPath, configPath) {
  if (!existsSync(skillDirPath) || !existsSync(configPath)) return;
  const raw = readFileSync(configPath, "utf8").replace(/^\uFEFF/, "").trim();
  if (!raw) return; // Empty config file is valid (e.g. fresh --no-hooks setup)
  const parsed = JSON.parse(raw);
  assert.ok(parsed && typeof parsed === "object" && !Array.isArray(parsed), `${configPath} must be a JSON object`);
  if (!parsed.hooks) return;
  assert.ok(typeof parsed.hooks === "object" && !Array.isArray(parsed.hooks), `${configPath} hooks must be a JSON object`);
  if (!parsed.hooks.UserPromptSubmit) return;
  assert.ok(Array.isArray(parsed.hooks.UserPromptSubmit), `${configPath} hooks.UserPromptSubmit must be an array`);

  let vpEntry = null;
  for (const g of parsed.hooks.UserPromptSubmit) {
    assert.ok(g && typeof g === "object" && !Array.isArray(g), `${configPath} UserPromptSubmit group must be an object`);
    assert.ok(Array.isArray(g.hooks), `${configPath} UserPromptSubmit group.hooks must be an array`);
    for (const h of g.hooks) {
      if (String(h?.command || "").includes("verified-planning/scripts/hook.mjs")) {
        assert.equal(h.type, "command", `${configPath} verified-planning hook must have type === "command"`);
        vpEntry = h;
      }
    }
  }

  if (vpEntry) {
    const run = spawnSync("sh", ["-c", vpEntry.command], {
      env: { ...process.env, VERIFIED_PLANNING_HOOK_DEDUP: "off" },
      input: JSON.stringify({
        hook_event_name: "UserPromptSubmit",
        prompt: "帮我制定下季度支付重构的执行方案和任务清单",
      }),
      encoding: "utf8",
    });
    assert.equal(run.status, 0, `${runtimeLabel} registered hook command failed: ${run.stderr}`);
    const out = JSON.parse(run.stdout.trim());
    assert.ok(
      out.hookSpecificOutput?.additionalContext?.includes("verified-planning Hook Triggered"),
      `${runtimeLabel} registered hook command did not inject expected reminder`
    );
  }
}

validateRuntimeHookConfig("Codex", join(CODEX_HOME, "skills", "verified-planning"), join(CODEX_HOME, "hooks.json"));
validateRuntimeHookConfig("Claude Code", join(HOME, ".claude", "skills", "verified-planning"), join(HOME, ".claude", "settings.json"));

console.log(
  `PASS: static integrity (v${detectedVersion}, SKILL.md=${skillBytes}B, short_description=${sdLen}c, ${mdFiles.length} md files, 0 broken links, 0 hardcoded /Users/ paths, ${hooksSmokeLabel}).`
);
