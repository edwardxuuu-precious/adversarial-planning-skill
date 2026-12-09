#!/usr/bin/env node
/**
 * Deterministic tests for compile_handoff.mjs, --handoff / ERR_PROSE_METRIC_DRIFT,
 * epistemic-contract.v2.json SHA-256 parity, and Mode-2 reopen_triggers.v1.
 */

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { compileHandoffBundle } from "./compile_handoff.mjs";
import {
  EXPECTED_CONTRACT_SHA256,
  hasTopSupersededOrDraftBanner,
  loadVendoredContract,
  validateHandoffBundle,
  validatePlanContent,
} from "./validate_plan.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const COMPILER_PATH = join(__dirname, "compile_handoff.mjs");
const VALIDATOR_PATH = join(__dirname, "validate_plan.mjs");
const ANCHOR_SHA = "sha256:" + "1".repeat(64);
const PRIORS_SHA = "sha256:" + "2".repeat(64);

function writeJsonl(p, rows) {
  writeFileSync(p, rows.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");
}

function makeFixtureBundle(dir, overrides = {}) {
  mkdirSync(dir, { recursive: true });
  const claims = overrides.claims || [
    {
      id: "CLM-001",
      statement: "Official carrier tariff v2026-09 sets 2.0 lb tier boundary at $8.40.",
      epistemic_state: "observed_fact",
      evidence_ids: ["EV-001"],
    },
    {
      id: "CLM-002",
      statement: "External industry benchmark shows sample-kit follow-up correlates with higher close rate.",
      epistemic_state: "source_backed_claim",
      evidence_ids: ["EV-002"],
    },
    {
      id: "CLM-003",
      statement: "Cold static ad at $29 meets 30% MER cap.",
      epistemic_state: "overturned",
      evidence_ids: ["EV-001"],
      banned_tokens: ["ColdMetaStatic29"],
    },
    {
      id: "CLM-004",
      statement: "Sample kit converts to 500-unit order at >= 15%.",
      epistemic_state: "hypothesis",
      evidence_ids: [],
    },
    {
      id: "CLM-005",
      statement: "Competitor storefront blocked with HTTP 403.",
      epistemic_state: "unknown",
      evidence_ids: ["EV-003"],
    },
  ];
  const evidence = overrides.evidence || [
    {
      id: "EV-001",
      source_ref: "https://pe.usps.com/text/dmm300/notice123.htm",
      source_type: "primary_owner",
      access_status: "read",
      read_scope: "partial_section",
      observed_at: "2026-12-08",
      independence_key: "usps.com:notice123:2026-09",
      disposition: "included",
      relation: "supports",
      claim_ids: ["CLM-001", "CLM-003"],
    },
    {
      id: "EV-002",
      source_ref: "https://benchmark.example/b2b-2026",
      source_type: "independent_direct",
      access_status: "read",
      read_scope: "full",
      observed_at: "2026-12-08",
      independence_key: "benchmark.example:b2b:2026",
      disposition: "included",
      relation: "supports",
      claim_ids: ["CLM-002"],
    },
    {
      id: "EV-003",
      source_ref: "https://blocked.example/products.json",
      source_type: "independent_direct",
      access_status: "inaccessible",
      block_reason: "blocked_403",
      read_scope: "surface_only",
      observed_at: "2026-12-08",
      independence_key: "blocked.example:catalog:2026-12",
      disposition: "excluded",
      relation: "context",
      claim_ids: [],
    },
  ];
  const adversarial = overrides.adversarial || [
    { id: "ADV-01", severity: "fatal", resolution: "overturn_to_l3", worker_session_id: "w-01", target_claim_id: "CLM-003" },
    { id: "ADV-02", severity: "major", resolution: "narrow", worker_session_id: "w-02", target_claim_id: "CLM-002" },
    { id: "ADV-03", severity: "minor", resolution: "retain", worker_session_id: "w-03", target_claim_id: "CLM-001" },
  ];

  writeJsonl(join(dir, "claims.jsonl"), claims);
  writeJsonl(join(dir, "evidence-ledger.jsonl"), evidence);
  writeJsonl(join(dir, "adversarial-log.jsonl"), adversarial);
  writeFileSync(
    join(dir, "qa-adjustments.json"),
    JSON.stringify([{ qa_id: "QA-01", previous_plan: "MOQ 5000 units", adjusted_execution: "Pilot 500 units" }], null, 2),
    "utf8"
  );
  const receiptRaw = JSON.stringify(
    {
      schema_version: "unit-econ-receipt.v1",
      priors_snapshot_hash: PRIORS_SHA,
      unit_cm_pct: 46.2,
      min_cash_usd: 4200,
    },
    null,
    2
  ) + "\n";
  writeFileSync(join(dir, "unit-econ-src.json"), receiptRaw, "utf8");
  const receiptSha = "sha256:" + createHash("sha256").update(receiptRaw, "utf8").digest("hex");

  writeFileSync(
    join(dir, "reopen_triggers.json"),
    JSON.stringify(
      {
        schema_version: "reopen_triggers.v1",
        plan_path: "master-plan.md",
        anchor_sha256: ANCHOR_SHA,
        banked_rounds_remaining: 46,
        triggers: [
          {
            trigger_id: "RT-01",
            hypothesis_id: "H-004",
            source_claim_ids: ["CLM-004"],
            source_rounds: [18, 41],
            metric: "sample_to_po_pct",
            operator: "<",
            threshold: 8.0,
            window_days: 21,
            min_sample_size: 30,
            blast_radius_level: "L2_module",
            pdl_reentry_budget_csu: 5,
          },
        ],
      },
      null,
      2
    ),
    "utf8"
  );
  writeFileSync(join(dir, "seed-targets.csv"), "name,channel,status\nAcme Clinic,email,queued\n", "utf8");

  const handoff = {
    schema_version: "execution_handoff.v1",
    generated_at: "2026-12-09T00:00:00Z",
    project_id: "sample-oem-pilot",
    contract_sha256: EXPECTED_CONTRACT_SHA256,
    anchor_contract: {
      path: "anchor_contract.json",
      anchor_sha256: ANCHOR_SHA,
      root_intent: "Validate low-MOQ private label outbound channel under $15k budget",
      c_hard: ["Budget <= $15,000 USD", "US B2B compliance"],
    },
    stage_a_verdict: {
      status: "conditional",
      tier: "DEEP_100",
      target_csu: 100,
      credited_csu: 100,
      revoked_csu: 0,
      raw_attempts: 108,
      barriers_completed: 20,
      banked_rounds_for_mode2: 0,
      priors_snapshot_hash: PRIORS_SHA,
      mus_infeasibility_proof: null,
    },
    selected_hypothesis: {
      hypothesis_id: "H-004",
      title: "Low-MOQ Certified Private Label Pilot",
      channel_profile: "b2b_oem_outbound",
      matrix_status: "conditional",
      red_lines_clear: true,
      unit_cm_pct: 46.2,
      min_cash_usd: 4200,
      claim_ids: ["CLM-001", "CLM-004"],
      unit_econ_receipt_path: "unit-econ-src.json",
      unit_econ_receipt_sha256: receiptSha,
    },
    snapshot_refs: {
      claims_jsonl: "claims.jsonl",
      evidence_jsonl: "evidence-ledger.jsonl",
      adversarial_jsonl: "adversarial-log.jsonl",
      qa_adjustments_json: "qa-adjustments.json",
    },
    counters: {
      total_evidence_included: 2,
      total_adversarial_logged: 3,
      fatal_count: 1,
      major_count: 1,
      minor_count: 1,
      unresolved_fatal: 0,
      distinct_workers: 3,
    },
    l3_banned_tokens: [
      { token: "ColdMetaStatic29", claim_id: "CLM-003", causal_round: 12, reason: "MER 58.5% > 30% cap" },
      { token: "FDACureClaim", claim_id: "CLM-003", causal_round: 14, reason: "Drug claim violation" },
    ],
    open_l4_hypotheses: [
      {
        id: "L4-01",
        claim_id: "CLM-004",
        statement: "Sample kit converts to 500-unit PO at >= 15%",
        window_days: 21,
        min_sample_size: 30,
        baseline_or_control: "Untouched cold-email baseline (2.0% reply rate)",
        adopt_rule: "sample_to_po >= 15% AND unit_cm_pct >= 42% (n >= 30)",
        iterate_rule: "sample_to_po 8%..14.9% -> revise MOQ tier & retest 14d",
        reject_rule: "sample_to_po < 8% OR compliance_block > 0 -> freeze & Mode 2 L2",
      },
    ],
    reopen_triggers_path: "reopen_triggers.json",
    seed_targets_csv_path: "seed-targets.csv",
    stage_b_parking_lot_refs: ["H-009"],
    ...(overrides.handoff || {}),
  };
  if (overrides.verdictPatch) {
    handoff.stage_a_verdict = { ...handoff.stage_a_verdict, ...overrides.verdictPatch };
  }
  const hp = join(dir, "execution_handoff.v1.json");
  writeFileSync(hp, JSON.stringify(handoff, null, 2) + "\n", "utf8");
  return hp;
}

// 1. Vendored epistemic-contract.v2.json SHA-256 parity (+ sibling research-core if present!)
const { sha256: vendoredSha, data: contract } = loadVendoredContract();
assert.equal(vendoredSha, EXPECTED_CONTRACT_SHA256, `Vendored contract SHA mismatch: ${vendoredSha}`);
assert.equal(contract.schema_version, "epistemic-contract.v2");
const siblingResearchCore = resolve(__dirname, "..", "..", "..", "..", "research-core", "skills", "research", "assets", "epistemic-contract.v2.json");
if (existsSync(siblingResearchCore)) {
  const sibSha = "sha256:" + createHash("sha256").update(readFileSync(siblingResearchCore)).digest("hex");
  assert.equal(vendoredSha, sibSha, `Vendored contract drifted from sibling research-core: ${vendoredSha} vs ${sibSha}`);
}

const tmpRoot = mkdtempSync(join(tmpdir(), "vp-compiler-test-"));
try {
  // 2. Clean conditional 3-file compile + CLI round-trip
  const b1 = join(tmpRoot, "b1");
  const o1 = join(tmpRoot, "o1");
  const hp1 = makeFixtureBundle(b1);
  const r1 = compileHandoffBundle(hp1, o1);
  assert.equal(r1.ok, true, `Conditional compile failed: ${JSON.stringify(r1.errors)}`);
  for (const f of ["master-plan.md", "execution-kit.md", "unit-econ-receipt.json", "reopen_triggers.json", "seed-targets.csv"]) {
    assert.ok(existsSync(join(o1, f)), `Missing emitted file: ${f}`);
  }
  const cliVal = spawnSync(
    process.execPath,
    [VALIDATOR_PATH, join(o1, "master-plan.md"), "--tier", "deep", "--workspace", o1, "--strict-workspace", "--sweep-l3", "--from-bundle", hp1],
    { encoding: "utf8" }
  );
  assert.equal(cliVal.status, 0, `validate_plan --from-bundle failed: ${cliVal.stdout}\n${cliVal.stderr}`);

  // 3. epistemic_wall MUST still auto-compile full 3-file kit with honest receipt & banked rounds!
  const bWall = join(tmpRoot, "b-wall");
  const oWall = join(tmpRoot, "o-wall");
  const hpWall = makeFixtureBundle(bWall, {
    verdictPatch: { status: "epistemic_wall", credited_csu: 54, target_csu: 100, banked_rounds_for_mode2: 46 },
  });
  const rWall = compileHandoffBundle(hpWall, oWall);
  assert.equal(rWall.ok, true, `epistemic_wall compile failed: ${JSON.stringify(rWall.errors)}`);
  const wallMd = readFileSync(join(oWall, "master-plan.md"), "utf8");
  assert.ok(wallMd.includes("54 / 100") && wallMd.includes("46 rounds banked for Mode-2"), "epistemic_wall receipt missing");

  // 4. infeasible_with_mus MUST emit Status: Terminated / Archived brief (NEVER fake GO!)
  //    4a. Legacy shape: contradiction_formula + minimal_relaxations[{delta, new_value, note}]
  const bKill = join(tmpRoot, "b-kill");
  const oKill = join(tmpRoot, "o-kill");
  const hpKill = makeFixtureBundle(bKill, {
    verdictPatch: {
      status: "infeasible_with_mus",
      mus_infeasibility_proof: {
        summary: "Minimum compliant MOQ requires $28k cash > $15k hard cap.",
        binding_constraints: ["CH-01", "CH-02"],
        contradiction_formula: "5000 * $5.60 = $28,000 > $15,000",
        minimal_relaxations: [
          { constraint: "CH-01", delta: "+$13,000", note: "Unlocks pilot MOQ" },
          { constraint: "CH-02", new_value: "2,500 units", note: "Negotiate lower MOQ" },
        ],
      },
    },
  });
  const rKill = compileHandoffBundle(hpKill, oKill);
  assert.equal(rKill.ok, true, `infeasible_with_mus (legacy shape) compile failed: ${JSON.stringify(rKill.errors)}`);
  assert.equal(rKill.isKilled, true);
  const killMd = readFileSync(join(oKill, "master-plan.md"), "utf8");
  assert.equal(hasTopSupersededOrDraftBanner(killMd), true);
  assert.ok(killMd.includes("**Contradiction Proof**: `5000 * $5.60 = $28,000 > $15,000`"), "Missing Contradiction Proof (legacy)");
  assert.ok(killMd.includes("### Ranked Minimal Relaxations"), "Missing Ranked Minimal Relaxations heading (legacy)");
  assert.ok(killMd.includes("| #1 | CH-01 | +$13,000 | Unlocks pilot MOQ |"), "Missing delta relaxation row");
  assert.ok(killMd.includes("| #2 | CH-02 | 2,500 units | Negotiate lower MOQ |"), "Missing new_value relaxation row");

  //    4b. INT-03: Canonical PDL v3 / inverse_solver shape: contradiction + ranked_relaxations[{from, to, unit, delta_pct, note}]
  const bKillV3 = join(tmpRoot, "b-kill-v3");
  const oKillV3 = join(tmpRoot, "o-kill-v3");
  const hpKillV3 = makeFixtureBundle(bKillV3, {
    verdictPatch: {
      status: "infeasible_with_mus",
      mus_infeasibility_proof: {
        binding_constraints: ["price_max_usd<=55.0USD", "cpa_min_usd>=45.0USD", "max_free_rev_pct<=0.0%"],
        contradiction: "blended_be_cac=$28.50 < cpa_min=$45.00 at price<=55.0USD and free_rev=0%",
        evidence_ids: ["EV-001"],
        ranked_relaxations: [
          { constraint: "price_max_usd", from: 55, to: 72.41, unit: "USD", delta_pct: 31.7, note: "Raises AOV to clear cold CPA" },
          { constraint: "max_free_rev_pct", from: 0, to: 24.5, unit: "%", delta_pct: 24.5 },
          { constraint: "cpa_min_usd", current_bound: 45, relaxed_bound: 28.5, unit: "USD", delta_pct: -36.7, clears_full_box: false },
        ],
      },
    },
  });
  const rKillV3 = compileHandoffBundle(hpKillV3, oKillV3);
  assert.equal(rKillV3.ok, true, `infeasible_with_mus (PDL v3 shape) compile failed: ${JSON.stringify(rKillV3.errors)}`);
  const killV3Md = readFileSync(join(oKillV3, "master-plan.md"), "utf8");
  assert.ok(
    killV3Md.includes("**Contradiction Proof**: `blended_be_cac=$28.50 < cpa_min=$45.00 at price<=55.0USD and free_rev=0%`"),
    "INT-03 regression: contradiction silently dropped!"
  );
  assert.ok(killV3Md.includes("**Supporting Evidence**: `EV-001`"), "Missing Supporting Evidence line");
  assert.ok(
    killV3Md.includes("| #1 | price_max_usd | 55 -> 72.41 USD (+31.7%) | Raises AOV to clear cold CPA |"),
    `INT-03 regression: from/to/unit/delta_pct row missing:\n${killV3Md}`
  );
  assert.ok(
    killV3Md.includes("| #2 | max_free_rev_pct | 0 -> 24.5% (+24.5%) |"),
    "INT-03 regression: zero-bound % relaxation row missing"
  );
  assert.ok(
    killV3Md.includes("| #3 | cpa_min_usd | 45 -> 28.5 USD (-36.7%) | Clears MUS only;"),
    "INT-03 regression: current_bound/relaxed_bound relaxation row missing"
  );

  //    4c. INT-07b: Standalone validate_plan.mjs accepts compiled infeasible_with_mus & killed_human_override briefs
  const cliKillStd = spawnSync(
    process.execPath,
    [VALIDATOR_PATH, join(oKillV3, "master-plan.md"), "--handoff", hpKillV3, "--sweep-l3"],
    { encoding: "utf8" }
  );
  assert.equal(cliKillStd.status, 0, `INT-07b standalone standard validate failed: ${cliKillStd.stdout}\n${cliKillStd.stderr}`);
  assert.equal(JSON.parse(cliKillStd.stdout).mode, "terminated_brief");

  const cliKillDeep = spawnSync(
    process.execPath,
    [VALIDATOR_PATH, join(oKillV3, "master-plan.md"), "--tier", "deep", "--workspace", oKillV3, "--strict-workspace", "--sweep-l3", "--handoff", hpKillV3],
    { encoding: "utf8" }
  );
  assert.equal(cliKillDeep.status, 0, `INT-07b standalone deep validate failed: ${cliKillDeep.stdout}\n${cliKillDeep.stderr}`);

  const bHumanKill = join(tmpRoot, "b-human-kill");
  const oHumanKill = join(tmpRoot, "o-human-kill");
  const hpHumanKill = makeFixtureBundle(bHumanKill, {
    verdictPatch: { status: "killed_human_override", reason: "Owner exited niche due to supplier recall", mus_infeasibility_proof: null },
  });
  const rHumanKill = compileHandoffBundle(hpHumanKill, oHumanKill);
  assert.equal(rHumanKill.ok, true, `killed_human_override compile failed: ${JSON.stringify(rHumanKill.errors)}`);
  const cliHumanKill = spawnSync(
    process.execPath,
    [VALIDATOR_PATH, join(oHumanKill, "master-plan.md"), "--tier", "deep", "--workspace", oHumanKill, "--sweep-l3", "--handoff", hpHumanKill],
    { encoding: "utf8" }
  );
  assert.equal(cliHumanKill.status, 0, `killed_human_override standalone validate failed: ${cliHumanKill.stdout}`);

  //    4d. INT-07b negative guards:
  //        - Terminated brief MUST fail when validated against a LIVE conditional/epistemic_wall handoff!
  const rTermAsLive = validatePlanContent(killV3Md, "deep", { planPath: join(oKillV3, "master-plan.md"), handoffPath: hp1 });
  assert.equal(rTermAsLive.ok, false, "Terminated brief MUST NOT pass against live conditional handoff");
  assert.ok(rTermAsLive.errors.some((e) => e.includes("MISSING_EVIDENCE_TIERS")));
  assert.ok(rTermAsLive.errors.some((e) => e.includes("MISSING_TASK_TABLE")));

  const rTermAsWall = validatePlanContent(killV3Md, "deep", { planPath: join(oKillV3, "master-plan.md"), handoffPath: hpWall });
  assert.equal(rTermAsWall.ok, false, "Terminated brief MUST NOT pass against epistemic_wall handoff");

  //        - Live active plan (no Terminated banner) MUST fail against infeasible_with_mus handoff!
  const rLiveAsKill = validatePlanContent(readFileSync(join(o1, "master-plan.md"), "utf8"), "deep", {
    planPath: join(o1, "master-plan.md"),
    handoffPath: hpKillV3,
  });
  assert.equal(rLiveAsKill.ok, false, "Live GO/conditional plan MUST NOT pass against infeasible_with_mus handoff");
  assert.ok(rLiveAsKill.errors.some((e) => e.includes("KILLED_PLAN_MISSING_TERMINATED_BANNER")));

  //        - Silently dropped Contradiction Proof / Minimal Relaxations table MUST fail!
  const strippedMusMd = killV3Md
    .replace(/- \*\*Contradiction Proof\*\*:[^\n]*\n?/g, "")
    .replace(/### Ranked Minimal Relaxations[\s\S]*?(?=\n## 3\.)/g, "");
  const rDropMus = validatePlanContent(strippedMusMd, "deep", {
    planPath: join(oKillV3, "master-plan.md"),
    handoffPath: hpKillV3,
  });
  assert.equal(rDropMus.ok, false, "Terminated brief missing contradiction & relaxations MUST fail");
  assert.ok(rDropMus.errors.some((e) => e.includes("MISSING_MUS_CONTRADICTION")));
  assert.ok(rDropMus.errors.some((e) => e.includes("MISSING_MUS_RELAXATIONS")));

  //        - Stale prose counter in terminated brief MUST trigger ERR_PROSE_METRIC_DRIFT!
  const rKillDrift = validatePlanContent(killV3Md + "\n共完成 99条质询。\n", "deep", {
    planPath: join(oKillV3, "master-plan.md"),
    handoffPath: hpKillV3,
  });
  assert.equal(rKillDrift.ok, false, "Counter drift in terminated brief MUST fail");
  assert.ok(rKillDrift.errors.some((e) => e.includes("ERR_PROSE_METRIC_DRIFT")));

  //        - Leaked L3 banned token inside terminated execution-kit.md MUST trigger L3_SWEEP_RESIDUAL!
  const bKillLeak = join(tmpRoot, "b-kill-leak");
  const oKillLeak = join(tmpRoot, "o-kill-leak");
  const hpKillLeak = makeFixtureBundle(bKillLeak, {
    verdictPatch: {
      status: "infeasible_with_mus",
      mus_infeasibility_proof: {
        binding_constraints: ["CH-01"],
        contradiction: "unit_cm < 0",
        ranked_relaxations: [{ constraint: "CH-01", from: 10, to: 20, unit: "USD", delta_pct: 100 }],
      },
    },
    handoff: {
      kit_sections: {
        relaxation_probes: "- Probe angle using FDACureClaim headline after amending anchor.",
      },
    },
  });
  const rKillLeak = compileHandoffBundle(hpKillLeak, oKillLeak);
  assert.equal(rKillLeak.ok, false, "Leaked L3 token in terminated execution-kit.md MUST fail");
  assert.ok(rKillLeak.errors.some((e) => e.includes("L3_SWEEP_RESIDUAL") && e.includes("FDACureClaim")));
  const cliKillLeak = spawnSync(
    process.execPath,
    [VALIDATOR_PATH, join(oKillLeak, "master-plan.md"), "--tier", "deep", "--workspace", oKillLeak, "--sweep-l3", "--handoff", hpKillLeak],
    { encoding: "utf8" }
  );
  assert.equal(cliKillLeak.status, 1, "Standalone validate_plan --sweep-l3 MUST catch L3 leak in terminated execution-kit.md");
  assert.ok(cliKillLeak.stdout.includes("L3_SWEEP_RESIDUAL"));

  // 5. L3 banned token leaked inside execution-kit.md ad copy MUST FAIL L3_SWEEP_RESIDUAL!
  const bLeak = join(tmpRoot, "b-leak");
  const oLeak = join(tmpRoot, "o-leak");
  const hpLeak = makeFixtureBundle(bLeak, {
    handoff: {
      kit_sections: {
        gtm_creative: "Ad Hook #1: Try our miracle formula with FDACureClaim today!",
      },
    },
  });
  const rLeak = compileHandoffBundle(hpLeak, oLeak);
  assert.equal(rLeak.ok, false, "Leaked L3 token in execution-kit.md MUST FAIL");
  assert.ok(rLeak.errors.some((e) => e.includes("L3_SWEEP_RESIDUAL") && e.includes("FDACureClaim")));

  // 6. Stale prose counter drift (reproduces #10 gummy 40 vs 43 / 7 vs 8 / 13 vs 15!) -> ERR_PROSE_METRIC_DRIFT
  const driftedMd = readFileSync(join(o1, "master-plan.md"), "utf8") + "\n\nSummary note: 共完成 40条质询，7名独立子代理，13条fatal。\n";
  const rDrift = validatePlanContent(driftedMd, "deep", { planPath: join(o1, "master-plan.md"), workspaceDir: o1, handoffPath: hp1 });
  assert.equal(rDrift.ok, false, "Stale prose counters MUST FAIL ERR_PROSE_METRIC_DRIFT");
  assert.ok(rDrift.errors.filter((e) => e.includes("ERR_PROSE_METRIC_DRIFT")).length >= 3, `Expected >=3 drift errors, got: ${JSON.stringify(rDrift.errors)}`);

  // 7. Tampered handoff.counters vs JSONL snapshot -> ERR_PROSE_METRIC_DRIFT
  const bBadCnt = join(tmpRoot, "b-badcnt");
  const hpBadCnt = makeFixtureBundle(bBadCnt, {
    handoff: { counters: { total_evidence_included: 2, total_adversarial_logged: 99, fatal_count: 1, distinct_workers: 3 } },
  });
  const rBadCnt = validateHandoffBundle(hpBadCnt);
  assert.equal(rBadCnt.ok, false);
  assert.ok(rBadCnt.errors.some((e) => e.includes("ERR_PROSE_METRIC_DRIFT")));

  // 8. Truncated 16-char anchor_sha256 -> HANDOFF_INVALID_ANCHOR_SHA256
  const bTrunc = join(tmpRoot, "b-trunc");
  const hpTrunc = makeFixtureBundle(bTrunc, {
    handoff: { anchor_contract: { path: "a.json", anchor_sha256: "sha256:1234567890abcdef", root_intent: "x", c_hard: [] } },
  });
  const rTrunc = validateHandoffBundle(hpTrunc);
  assert.equal(rTrunc.ok, false);
  assert.ok(rTrunc.errors.some((e) => e.includes("HANDOFF_INVALID_ANCHOR_SHA256")));

  // 9. Invalid epistemic_state enum in snapshot JSONL -> HANDOFF_INVALID_ENUM
  const bEnum = join(tmpRoot, "b-enum");
  const hpEnum = makeFixtureBundle(bEnum, {
    claims: [{ id: "CLM-1", statement: "bad", epistemic_state: "magic_truth", evidence_ids: [] }],
  });
  const rEnum = validateHandoffBundle(hpEnum);
  assert.equal(rEnum.ok, false);
  assert.ok(rEnum.errors.some((e) => e.includes("HANDOFF_INVALID_ENUM")));

  // 10. CLI runner exit 0 & exit 2 on missing args
  const oCli = join(tmpRoot, "o-cli");
  assert.equal(spawnSync(process.execPath, [COMPILER_PATH, "--from-bundle", hp1, "--out", oCli], { encoding: "utf8" }).status, 0);
  assert.equal(spawnSync(process.execPath, [COMPILER_PATH], { encoding: "utf8" }).status, 2);
} finally {
  rmSync(tmpRoot, { recursive: true, force: true });
}

console.log("ALL 10 compile_handoff.mjs & epistemic-contract.v2 parity suites PASSED.");
