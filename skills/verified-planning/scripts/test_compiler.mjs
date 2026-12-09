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
  computeMinDifficultyTier,
  hasTopSupersededOrDraftBanner,
  hasTopUnlockRequiredBanner,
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

  // 4. v1.7.0 viable_via_unlock (and legacy alias infeasible_with_mus!) MUST emit
  //    "Status: Conditional — Unlock Required" FULL BLUEPRINT (NOT Terminated / Archived!).
  //    4a. Legacy MUS shape: contradiction_formula + minimal_relaxations[{delta, new_value, note}]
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
  assert.equal(rKill.isKilled, false, "infeasible_with_mus must NOT emit Terminated tombstone in v1.7.0");
  assert.equal(rKill.isUnlockRequired, true);
  assert.equal(rKill.verdictStatus, "viable_via_unlock");
  const killMd = readFileSync(join(oKill, "master-plan.md"), "utf8");
  assert.equal(hasTopUnlockRequiredBanner(killMd), true);
  assert.equal(hasTopSupersededOrDraftBanner(killMd), false);
  assert.ok(killMd.includes("[BASELINE DEFICIT — DO NOT SCALE DIRECTLY]"));
  assert.ok(killMd.includes("边界条件") && killMd.includes("前置条件") && killMd.includes("必要条件"));
  assert.ok(killMd.includes("**Contradiction Proof**: `5000 * $5.60 = $28,000 > $15,000`"), "Missing Contradiction Proof (legacy)");
  assert.ok(killMd.includes("### Ranked Minimal Relaxations"), "Missing Ranked Minimal Relaxations heading (legacy)");
  assert.ok(killMd.includes("| #1 | CH-01 | +$13,000 | Unlocks pilot MOQ |"), "Missing delta relaxation row");
  assert.ok(killMd.includes("| #2 | CH-02 | 2,500 units | Negotiate lower MOQ |"), "Missing new_value relaxation row");

  //    4b. INT-03: Canonical PDL v3 / inverse_solver MUS shape + full v2.1 condition_envelope w/ P1/P2 paths
  const bKillV3 = join(tmpRoot, "b-kill-v3");
  const oKillV3 = join(tmpRoot, "o-kill-v3");
  const hpKillV3 = makeFixtureBundle(bKillV3, {
    verdictPatch: {
      status: "viable_via_unlock",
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
    handoff: {
      condition_envelope: {
        envelope_scope: "commercial_viability",
        viability_state: "viable_via_unlock",
        profit_target: { metric: "net_margin_pct", op: ">=", target: 15.0, unit: "%" },
        baseline_gap: { metric_value: -28.5, unit: "%", gap_to_target: -43.5, unit_cm_usd: -12.43 },
        boundary_conditions: [
          { id: "BC-01", param: "boxed_weight_lb", valid_when: "<= 2.0", breaks_when: "> 2.0", unit: "lb", step_impact: "+$4.10/order" },
        ],
        preconditions: [
          { id: "PC-01", gate: "must_hold_before_spend", requirement: "Signed supplier FOB <= $4.20/unit quote", status: "unmet", verifiable_check: "Signed PDF quote + SHA-256" },
        ],
        necessary_conditions: [
          { id: "NC-01", scope: "dtc_cold_meta", metric: "ad_spend_pct", op: "<=", baseline: 58.5, target: 30.0, unit: "%" },
        ],
        sufficient_unlock_paths: [
          {
            path_id: "P1",
            title: "2-Pack Bundle + Weight Trim",
            bundle_type: "AND",
            clauses: [
              { kind: "quant", metric: "order_aov_usd", op: ">=", baseline: 45.0, target: 72.0, unit: "USD" },
              { kind: "event", artifact: "Bulk 2-pack spec sheet PDF", verifiable_check: ">=3 paid sample replies out of 30" },
            ],
            profit_equation: { net_margin_pct: 18.5, unit_profit_usd: 13.32 },
            difficulty_tier: "L2_structural",
            requires_c_hard_relaxation: false,
            violated_c_hard_ids: [],
            est_unlock_cost_usd: 200,
            est_unlock_days: 21,
            precedent_or_counterexample: "EV-001 comparable bundle",
            first_unlock_probe: { action: "Send 2-pack PDF to 30 prospects", cost_usd: 25, days: 10, pass_rule: ">=3 replies", stop_rule: "0 replies after 30 opens" },
          },
        ],
        reopen_if: ["order_aov_usd >= 72.0 USD in checkout probe n>=30"],
      },
      scoped_l3_tokens: [
        { token: "UnlockedPromoOld", status: "unlocked_by_evidence", unlock_evidence_id: "EV-001" },
      ],
    },
  });
  const rKillV3 = compileHandoffBundle(hpKillV3, oKillV3);
  assert.equal(rKillV3.ok, true, `viable_via_unlock compile failed: ${JSON.stringify(rKillV3.errors)}`);
  assert.equal(rKillV3.validation.mode, "conditional_unlock");
  assert.ok(!rKillV3.l3TokensSwept.includes("UnlockedPromoOld"), "unlocked_by_evidence token must be excluded from --sweep-l3!");
  const killV3Md = readFileSync(join(oKillV3, "master-plan.md"), "utf8");
  assert.ok(killV3Md.includes("**Contradiction Proof**: `blended_be_cac=$28.50 < cpa_min=$45.00 at price<=55.0USD and free_rev=0%`"));
  assert.ok(killV3Md.includes("**Supporting Evidence**: `EV-001`"));
  assert.ok(killV3Md.includes("| #1 | price_max_usd | 55 -> 72.41 USD (+31.7%) | Raises AOV to clear cold CPA |"));
  assert.ok(killV3Md.includes("| #2 | max_free_rev_pct | 0 -> 24.5% (+24.5%) |"));
  assert.ok(killV3Md.includes("| #3 | cpa_min_usd | 45 -> 28.5 USD (-36.7%) | Clears MUS only;"));
  assert.ok(killV3Md.includes("**P1** · 2-Pack Bundle + Weight Trim") && killV3Md.includes("`L2_structural`"));
  assert.ok(readFileSync(join(oKillV3, "execution-kit.md"), "utf8").includes("Condition-Unlock Probe & Action Kit"));

  //    4c. Standalone validate_plan.mjs returns mode="conditional_unlock" on viable_via_unlock
  const cliUnlockDeep = spawnSync(
    process.execPath,
    [VALIDATOR_PATH, join(oKillV3, "master-plan.md"), "--tier", "deep", "--workspace", oKillV3, "--strict-workspace", "--sweep-l3", "--handoff", hpKillV3],
    { encoding: "utf8" }
  );
  assert.equal(cliUnlockDeep.status, 0, `viable_via_unlock standalone validate failed: ${cliUnlockDeep.stdout}\n${cliUnlockDeep.stderr}`);
  assert.equal(JSON.parse(cliUnlockDeep.stdout).mode, "conditional_unlock");

  //    4d. hard_prohibited (with Compliant Alternative Boundary!) & retired_by_human / killed_human_override => terminated_brief
  const bProhib = join(tmpRoot, "b-prohib");
  const oProhib = join(tmpRoot, "o-prohib");
  const hpProhib = makeFixtureBundle(bProhib, {
    verdictPatch: {
      status: "hard_prohibited",
      hard_prohibited_spec: {
        category: "illegal",
        statute_or_law_ref: "21 U.S.C. § 331 / FDA IA 33-15",
        evidence_ids: ["EV-001"],
        compliant_alternative_boundary: {
          lawful_adjacent_scope: "Non-konjac pectin candy with zero drug/cure claims",
          required_license_or_redesign: "Reformulate gelling agent + FDA facility reg",
          jurisdictional_boundary: "US interstate food law (21 CFR Part 101)",
        },
      },
    },
  });
  const rProhib = compileHandoffBundle(hpProhib, oProhib);
  assert.equal(rProhib.ok, true, `hard_prohibited compile failed: ${JSON.stringify(rProhib.errors)}`);
  assert.equal(rProhib.isKilled, true);
  assert.equal(rProhib.validation.mode, "terminated_brief");
  const prohibMd = readFileSync(join(oProhib, "master-plan.md"), "utf8");
  assert.ok(prohibMd.includes("## 3. Compliant / Jurisdictional Alternative Boundary"));
  assert.ok(prohibMd.includes("21 U.S.C. § 331"));
  const cliProhib = spawnSync(
    process.execPath,
    [VALIDATOR_PATH, join(oProhib, "master-plan.md"), "--tier", "deep", "--workspace", oProhib, "--sweep-l3", "--handoff", hpProhib],
    { encoding: "utf8" }
  );
  assert.equal(cliProhib.status, 0, `hard_prohibited standalone validate failed: ${cliProhib.stdout}`);
  assert.equal(JSON.parse(cliProhib.stdout).mode, "terminated_brief");

  const bHumanKill = join(tmpRoot, "b-human-kill");
  const oHumanKill = join(tmpRoot, "o-human-kill");
  const hpHumanKill = makeFixtureBundle(bHumanKill, {
    verdictPatch: { status: "killed_human_override", reason: "Owner exited niche due to supplier recall", mus_infeasibility_proof: null },
  });
  const rHumanKill = compileHandoffBundle(hpHumanKill, oHumanKill);
  assert.equal(rHumanKill.ok, true, `killed_human_override compile failed: ${JSON.stringify(rHumanKill.errors)}`);
  assert.equal(rHumanKill.verdictStatus, "retired_by_human");
  const cliHumanKill = spawnSync(
    process.execPath,
    [VALIDATOR_PATH, join(oHumanKill, "master-plan.md"), "--tier", "deep", "--workspace", oHumanKill, "--sweep-l3", "--handoff", hpHumanKill],
    { encoding: "utf8" }
  );
  assert.equal(cliHumanKill.status, 0, `killed_human_override standalone validate failed: ${cliHumanKill.stdout}`);

  //    4e. Negative guards (anti-veto + anti-sycophancy + Phase-0 lock + L3 leak):
  //        - Terminated brief MUST fail against viable_via_unlock (ERR_NAKED_VETO) AND against live conditional!
  const rTombAsUnlock = validatePlanContent(prohibMd, "deep", { planPath: join(oProhib, "master-plan.md"), handoffPath: hpKillV3 });
  assert.equal(rTombAsUnlock.ok, false, "Terminated tombstone MUST FAIL against viable_via_unlock");
  assert.ok(rTombAsUnlock.errors.some((e) => e.includes("ERR_NAKED_VETO")));

  const rTermAsLive = validatePlanContent(prohibMd, "deep", { planPath: join(oProhib, "master-plan.md"), handoffPath: hp1 });
  assert.equal(rTermAsLive.ok, false, "Terminated brief MUST NOT pass against live conditional handoff");
  assert.ok(rTermAsLive.errors.some((e) => e.includes("MISSING_EVIDENCE_TIERS")));

  //        - Live active plan (no Unlock banner) MUST fail against viable_via_unlock AND retired_by_human!
  const rLiveAsUnlock = validatePlanContent(readFileSync(join(o1, "master-plan.md"), "utf8"), "deep", {
    planPath: join(o1, "master-plan.md"),
    handoffPath: hpKillV3,
  });
  assert.equal(rLiveAsUnlock.ok, false);
  assert.ok(rLiveAsUnlock.errors.some((e) => e.includes("UNLOCK_PLAN_MISSING_BANNER")));

  const rLiveAsKill = validatePlanContent(readFileSync(join(o1, "master-plan.md"), "utf8"), "deep", {
    planPath: join(o1, "master-plan.md"),
    handoffPath: hpHumanKill,
  });
  assert.equal(rLiveAsKill.ok, false);
  assert.ok(rLiveAsKill.errors.some((e) => e.includes("KILLED_PLAN_MISSING_TERMINATED_BANNER")));

  //        - Premature bulk spend / removing LOCKED marker => ERR_UNMET_PRECONDITION_SPEND
  const unlockedSpendMd = killV3Md.replace(/HARD-LOCKED|\[LOCKED/gi, "OPEN") + "\n- P0-9: place full production PO now!\n";
  const rSpend = validatePlanContent(unlockedSpendMd, "deep", { planPath: join(oKillV3, "master-plan.md"), handoffPath: hpKillV3 });
  assert.equal(rSpend.ok, false);
  assert.ok(rSpend.errors.some((e) => e.includes("ERR_UNMET_PRECONDITION_SPEND")));

  //        - Counter drift in viable_via_unlock blueprint => ERR_PROSE_METRIC_DRIFT
  const rKillDrift = validatePlanContent(killV3Md + "\n共完成 99条质询。\n", "deep", {
    planPath: join(oKillV3, "master-plan.md"),
    handoffPath: hpKillV3,
  });
  assert.equal(rKillDrift.ok, false);
  assert.ok(rKillDrift.errors.some((e) => e.includes("ERR_PROSE_METRIC_DRIFT")));

  //        - Leaked L3 banned token inside viable_via_unlock execution-kit.md => L3_SWEEP_RESIDUAL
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
        unlock_probes: "- Probe angle using FDACureClaim headline after amending anchor.",
      },
    },
  });
  const rKillLeak = compileHandoffBundle(hpKillLeak, oKillLeak);
  assert.equal(rKillLeak.ok, false, "Leaked L3 token in unlock execution-kit.md MUST fail");
  assert.ok(rKillLeak.errors.some((e) => e.includes("L3_SWEEP_RESIDUAL") && e.includes("FDACureClaim")));
  const cliKillLeak = spawnSync(
    process.execPath,
    [VALIDATOR_PATH, join(oKillLeak, "master-plan.md"), "--tier", "deep", "--workspace", oKillLeak, "--sweep-l3", "--handoff", hpKillLeak],
    { encoding: "utf8" }
  );
  assert.equal(cliKillLeak.status, 1, "Standalone validate_plan --sweep-l3 MUST catch L3 leak in unlock execution-kit.md");

  //    4f. Envelope anti-sycophancy & hard_prohibited guards + bidirectional reopen_triggers.v1
  const bBadGo = join(tmpRoot, "b-bad-go");
  const hpBadGo = makeFixtureBundle(bBadGo, {
    verdictPatch: { status: "viable_now" },
    handoff: {
      condition_envelope: {
        envelope_scope: "commercial_viability",
        viability_state: "viable_now",
        baseline_gap: { gap_to_target: -12.4, unit_cm_usd: -5.0 },
        preconditions: [{ id: "PC-1", gate: "must_hold_before_spend", requirement: "FDA reg", status: "unmet" }],
      },
    },
  });
  assert.ok(validateHandoffBundle(hpBadGo).errors.some((e) => e.includes("ERR_FAKE_GREENLIGHT")));

  const bFakeHp = join(tmpRoot, "b-fake-hp");
  const hpFakeHp = makeFixtureBundle(bFakeHp, {
    verdictPatch: {
      status: "hard_prohibited",
      hard_prohibited_spec: { category: "illegal", statute_or_law_ref: "low margin", reason: "low margin heavy catalog PickFu 18%" },
    },
  });
  const rFakeHp = validateHandoffBundle(hpFakeHp);
  assert.ok(rFakeHp.errors.some((e) => e.includes("ERR_MISCLASSIFIED_HARD_PROHIBITED")));

  const bVague = join(tmpRoot, "b-vague");
  const hpVague = makeFixtureBundle(bVague, {
    verdictPatch: { status: "viable_via_unlock" },
    handoff: {
      condition_envelope: {
        envelope_scope: "commercial_viability",
        viability_state: "viable_via_unlock",
        boundary_conditions: ["w <= 2 lb"],
        preconditions: [{ id: "PC-1", requirement: "Quote signed", status: "unmet" }],
        necessary_conditions: [{ id: "NC-1", scope: "dtc_cold_meta" }],
        sufficient_unlock_paths: [{ path_id: "P1", clauses: ["打造品牌第1步：2026年加强营销，Q1做好私域"] }],
      },
    },
  });
  assert.ok(validateHandoffBundle(hpVague).errors.some((e) => e.includes("ERR_VAGUE_UNLOCK")));

  const bEvade = join(tmpRoot, "b-evade");
  const hpEvade = makeFixtureBundle(bEvade, {
    verdictPatch: { status: "viable_via_unlock" },
    handoff: {
      condition_envelope: {
        envelope_scope: "commercial_viability",
        viability_state: "viable_via_unlock",
        boundary_conditions: ["w <= 2 lb"],
        preconditions: [{ id: "PC-1", requirement: "Quote signed", status: "unmet" }],
        necessary_conditions: [{ id: "NC-1", scope: "dtc_cold_meta" }],
        sufficient_unlock_paths: [{ path_id: "P1", title: "Forge COA and bypass customs", clauses: [{ kind: "quant", metric: "fob_usd", op: "<=", baseline: 10, target: 8, unit: "USD" }] }],
      },
    },
  });
  assert.ok(validateHandoffBundle(hpEvade).errors.some((e) => e.includes("ERR_ILLEGAL_UNLOCK_ATTEMPT")));

  assert.equal(
    computeMinDifficultyTier({ clauses: [{ kind: "quant", metric: "organic_share_pct", op: ">=", baseline: 0, target: 43.6, unit: "%" }], precedent_or_counterexample: "EV-001" }),
    "L3_resource_leap"
  );

  //        - Bidirectional reopen_triggers.v1 accepts direction="precondition_unlocked" and rejects bogus direction
  const bRt = join(tmpRoot, "b-rt");
  const hpRt = makeFixtureBundle(bRt);
  writeFileSync(
    join(bRt, "reopen_triggers.json"),
    JSON.stringify({
      schema_version: "reopen_triggers.v1",
      anchor_sha256: ANCHOR_SHA,
      triggers: [
        { trigger_id: "RT-POS", direction: "precondition_unlocked", source_claim_ids: ["CLM-004"], metric: "fob_usd", operator: "<=", threshold: 4.2, blast_radius_level: "L2_module" },
      ],
    }),
    "utf8"
  );
  assert.equal(validateHandoffBundle(hpRt).ok, true, "direction=precondition_unlocked must pass");
  writeFileSync(
    join(bRt, "reopen_triggers.json"),
    JSON.stringify({
      schema_version: "reopen_triggers.v1",
      anchor_sha256: ANCHOR_SHA,
      triggers: [
        { trigger_id: "RT-BAD", direction: "sideways_magic", source_claim_ids: ["CLM-004"], metric: "fob_usd", operator: "<=", threshold: 4.2, blast_radius_level: "L2_module" },
      ],
    }),
    "utf8"
  );
  assert.ok(validateHandoffBundle(hpRt).errors.some((e) => e.includes("HANDOFF_INVALID_REOPEN_TRIGGER_ROW")));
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

  // 11. Wave 6.5 surgical regressions (RT2-03..07, RT2-10..12, RT2-14, INT2-05/06)
  const validEnvBase = () => ({
    envelope_scope: "commercial_viability",
    viability_state: "viable_via_unlock",
    profit_target: { metric: "net_margin_pct", op: ">=", target: 15.0, unit: "%" },
    baseline_gap: { metric_value: -18.4, unit: "%", gap_to_target: -33.4, unit_cm_usd: -19.6 },
    boundary_conditions: [{ id: "BC-01", parameter: "weight_lb", valid_when: "<= 2.0", breaks_when: "> 2.0" }],
    preconditions: [{ id: "PC-01", gate: "must_hold_before_spend", requirement: "Signed quote", status: "unmet", evidence_needed: "Supplier PDF quote SHA-256" }],
    necessary_conditions: [{ id: "NC-01", scope: "dtc_cold_meta", condition: "ad_spend_pct", op: "<=", baseline: 58.5, target: 30.0, unit: "%" }],
    sufficient_unlock_paths: [
      {
        path_id: "P1",
        title: "2-Pack Bundle",
        clauses: [{ kind: "quant", metric: "order_aov_usd", op: ">=", baseline: 45, target: 72, unit: "USD" }],
        profit_equation: { net_margin_pct: 18.5, unit_profit_usd: 13.32 },
        difficulty_tier: "L2_structural",
        requires_c_hard_relaxation: false,
        est_unlock_cost_usd: 200,
        est_unlock_days: 14,
        precedent_or_counterexample: "EV-001",
      },
    ],
    reopen_if: ["order_aov_usd >= 72.0 USD in probe n>=30"],
  });

  // RT2-03 (illegal evasion in CAB) & RT2-14 (2-char ISO "US")
  const hpCabBad = makeFixtureBundle(join(tmpRoot, "b-cab-bad"), {
    verdictPatch: {
      status: "hard_prohibited",
      hard_prohibited_spec: {
        category: "illegal",
        statute_or_law_ref: "21 U.S.C. § 331",
        evidence_ids: ["EV-001"],
        compliant_alternative_boundary: { lawful_adjacent_scope: "Bypass customs via transshipment and forge COA", jurisdictional_boundary: "US" },
      },
    },
  });
  assert.ok(validateHandoffBundle(hpCabBad).errors.some((e) => e.includes("ERR_ILLEGAL_UNLOCK_ATTEMPT")));

  const hpCabIso = makeFixtureBundle(join(tmpRoot, "b-cab-iso"), {
    verdictPatch: {
      status: "hard_prohibited",
      hard_prohibited_spec: {
        category: "illegal",
        statute_or_law_ref: "21 U.S.C. § 331",
        evidence_ids: ["EV-001"],
        compliant_alternative_boundary: { lawful_adjacent_scope: "Compliant pectin candy without drug claims", jurisdictional_boundary: "US" },
      },
    },
  });
  assert.equal(validateHandoffBundle(hpCabIso).ok, true, "2-char ISO jurisdiction 'US' must pass");

  // RT2-04 (partially_met precondition on viable_now) & RT2-05 (negative metric_value without gap_to_target)
  const hpPartMet = makeFixtureBundle(join(tmpRoot, "b-part-met"), {
    verdictPatch: { status: "viable_now" },
    handoff: {
      condition_envelope: {
        ...validEnvBase(),
        viability_state: "viable_now",
        baseline_gap: { metric_value: 20.0, unit: "%", gap_to_target: 5.0, unit_cm_usd: 8.0 },
        preconditions: [{ id: "PC-1", gate: "must_hold_before_spend", requirement: "Signed quote", status: "partially_met" }],
      },
    },
  });
  assert.ok(validateHandoffBundle(hpPartMet).errors.some((e) => e.includes("ERR_FAKE_GREENLIGHT")));

  const hpNegMv = makeFixtureBundle(join(tmpRoot, "b-neg-mv"), {
    verdictPatch: { status: "viable_now" },
    handoff: {
      condition_envelope: {
        ...validEnvBase(),
        viability_state: "viable_now",
        baseline_gap: { metric_value: -12.4, unit: "%" },
        preconditions: [{ id: "PC-1", gate: "must_hold_before_spend", requirement: "Signed quote", status: "met" }],
      },
    },
  });
  assert.ok(validateHandoffBundle(hpNegMv).errors.some((e) => e.includes("ERR_FAKE_GREENLIGHT")));

  // RT2-06 (silent cash c_hard bypass)
  const envCash = validEnvBase();
  envCash.max_cash_usd = 15000;
  envCash.sufficient_unlock_paths[0].est_unlock_cost_usd = 30000;
  envCash.sufficient_unlock_paths[0].difficulty_tier = "L4_moonshot_math";
  const hpCash = makeFixtureBundle(join(tmpRoot, "b-cash"), { verdictPatch: { status: "viable_via_unlock" }, handoff: { condition_envelope: envCash } });
  assert.ok(validateHandoffBundle(hpCash).errors.some((e) => e.includes("ERR_SILENT_C_HARD_BYPASS")));

  // RT2-07 (null profit_equation, monthly_profit_usd shortfall, omitted difficulty_tier)
  const envNullPeq = validEnvBase();
  envNullPeq.sufficient_unlock_paths[0].profit_equation = null;
  const hpNullPeq = makeFixtureBundle(join(tmpRoot, "b-null-peq"), { verdictPatch: { status: "viable_via_unlock" }, handoff: { condition_envelope: envNullPeq } });
  assert.ok(validateHandoffBundle(hpNullPeq).errors.some((e) => e.includes("ERR_UNLOCK_MATH_SHORTFALL")));

  const envMoShort = validEnvBase();
  envMoShort.profit_target = { metric: "monthly_profit_usd", op: ">=", target: 5000, unit: "USD" };
  envMoShort.sufficient_unlock_paths[0].profit_equation = { monthly_profit_usd: 100 };
  const hpMoShort = makeFixtureBundle(join(tmpRoot, "b-mo-short"), { verdictPatch: { status: "viable_via_unlock" }, handoff: { condition_envelope: envMoShort } });
  assert.ok(validateHandoffBundle(hpMoShort).errors.some((e) => e.includes("ERR_UNLOCK_MATH_SHORTFALL")));

  const envNoTier = validEnvBase();
  delete envNoTier.sufficient_unlock_paths[0].difficulty_tier;
  const hpNoTier = makeFixtureBundle(join(tmpRoot, "b-no-tier"), { verdictPatch: { status: "viable_via_unlock" }, handoff: { condition_envelope: envNoTier } });
  assert.ok(validateHandoffBundle(hpNoTier).errors.some((e) => e.includes("ERR_DIFFICULTY_UNDERSTATED")));

  // RT2-11 (reopen_if: ["Never"] & unanchored >=12ch string clause)
  const envNever = validEnvBase();
  envNever.reopen_if = ["Never"];
  const hpNever = makeFixtureBundle(join(tmpRoot, "b-never"), { verdictPatch: { status: "viable_via_unlock" }, handoff: { condition_envelope: envNever } });
  assert.ok(validateHandoffBundle(hpNever).errors.some((e) => e.includes("ERR_NAKED_VETO")));

  const envUnanch = validEnvBase();
  envUnanch.sufficient_unlock_paths[0].clauses = ["We will achieve amazing traction across America soon"];
  const hpUnanch = makeFixtureBundle(join(tmpRoot, "b-unanch"), { verdictPatch: { status: "viable_via_unlock" }, handoff: { condition_envelope: envUnanch } });
  assert.ok(validateHandoffBundle(hpUnanch).errors.some((e) => e.includes("ERR_VAGUE_UNLOCK")));

  // RT2-12 ("no longer a dead end" = 0 FP)
  const hpNoLonger = makeFixtureBundle(join(tmpRoot, "b-nolonger"), {
    verdictPatch: { status: "viable_now", summary: "This market is no longer a dead end after bundle repricing" },
    handoff: {
      condition_envelope: {
        envelope_scope: "commercial_viability",
        viability_state: "viable_now",
        baseline_gap: { metric_value: 20.0, unit: "%", gap_to_target: 5.0 },
        preconditions: [{ id: "PC-1", gate: "must_hold_before_spend", requirement: "Signed quote", status: "met" }],
        sufficient_unlock_paths: [],
      },
    },
  });
  assert.equal(validateHandoffBundle(hpNoLonger).ok, true, `"no longer a dead end" must produce 0 FP: ${JSON.stringify(validateHandoffBundle(hpNoLonger).errors)}`);

  // RT2-10: checked [x] live spend row inside [LOCKED] Phase-1 section => ERR_UNMET_PRECONDITION_SPEND
  const sneakySpend1 = killV3Md.replace(
    "| **P1-1** |",
    "- [x] T-1.1 Launch paid ads immediately ($10,000 live spend) and wire bulk inventory deposit now.\n| **P1-1** |"
  );
  const rSneaky1 = validatePlanContent(sneakySpend1, "deep", { planPath: join(oKillV3, "master-plan.md"), handoffPath: hpKillV3 });
  assert.equal(rSneaky1.ok, false);
  assert.ok(rSneaky1.errors.some((e) => e.includes("ERR_UNMET_PRECONDITION_SPEND")));

  const sneakySpend2 = killV3Md.replace(
    "| **P1-3** |",
    "| T-9.9 | Authorize live ad spend $10,000 USD on Meta Ads and ship inventory now | owner | [x] |\n| **P1-3** |"
  );
  const rSneaky2 = validatePlanContent(sneakySpend2, "deep", { planPath: join(oKillV3, "master-plan.md"), handoffPath: hpKillV3 });
  assert.equal(rSneaky2.ok, false);
  assert.ok(rSneaky2.errors.some((e) => e.includes("ERR_UNMET_PRECONDITION_SPEND")));

  // INT2-05/06: clean -$19.60 formatting + net_margin_pct fallback + parameter/evidence_needed/condition aliases
  const envAlias = validEnvBase();
  envAlias.baseline_gap = { net_margin_pct: -24.5, unit_cm_usd: -19.6 };
  const bAlias = join(tmpRoot, "b-alias");
  const oAlias = join(tmpRoot, "o-alias");
  const hpAlias = makeFixtureBundle(bAlias, {
    verdictPatch: { status: "viable_via_unlock", mus_infeasibility_proof: null },
    handoff: { condition_envelope: envAlias },
  });
  const rAlias = compileHandoffBundle(hpAlias, oAlias);
  assert.equal(rAlias.ok, true, `INT2-05/06 alias compile failed: ${JSON.stringify(rAlias.errors)}`);
  const aliasMd = readFileSync(join(oAlias, "master-plan.md"), "utf8");
  assert.ok(aliasMd.includes("-$19.60") && !aliasMd.includes("$-19.6"), "Must render -$19.60 cleanly");
  assert.ok(aliasMd.includes("-24.5%"), "Must read baseline_gap.net_margin_pct fallback");
  assert.ok(aliasMd.includes("weight_lb"), "Must render b.parameter alias");
  assert.ok(aliasMd.includes("Supplier PDF quote SHA-256"), "Must render pc.evidence_needed alias");
  assert.ok(aliasMd.includes("ad_spend_pct"), "Must render nc.condition alias");

  // 12. Wave 7.2 regressions (P02-01/03/04, E-08..11, B-03/04, compact master-plan + --format verbose)
  // P02-01: claim using evidence_links[] (without evidence_ids[]) resolves EV pointer & observed_at
  const bEvLinks = join(tmpRoot, "b-evlinks");
  const oEvLinks = join(tmpRoot, "o-evlinks");
  const hpEvLinks = makeFixtureBundle(bEvLinks, {
    claims: [
      { id: "CLM-EL1", statement: "USPS rate verified from primary schedule.", epistemic_state: "observed_fact", evidence_links: [{ evidence_id: "EV-001", relation: "supports" }] },
    ],
  });
  const rEvLinks = compileHandoffBundle(hpEvLinks, oEvLinks);
  assert.equal(rEvLinks.ok, true, `P02-01 evidence_links compile failed: ${JSON.stringify(rEvLinks.errors)}`);
  const evLinksMd = readFileSync(join(oEvLinks, "master-plan.md"), "utf8");
  assert.ok(evLinksMd.includes("[EV-001]"), "P02-01 must resolve [EV-001] from evidence_links[]");
  assert.ok(evLinksMd.includes("**valid_until**:"), "B-04 compact master-plan must emit valid_until");
  assert.ok(evLinksMd.includes("T0 Probe"), "B-05 compact master-plan must include T0->T3 tranche ladder");

  // P02-03: reopen_triggers.v1 optional unlocks_path_id / target_precondition_id validated & rendered
  const bRt2 = join(tmpRoot, "b-rt2");
  const oRt2 = join(tmpRoot, "o-rt2");
  const hpRt2 = makeFixtureBundle(bRt2);
  writeFileSync(
    join(bRt2, "reopen_triggers.json"),
    JSON.stringify({
      schema_version: "reopen_triggers.v1",
      anchor_sha256: ANCHOR_SHA,
      triggers: [
        { trigger_id: "RT-U01", direction: "precondition_unlocked", source_claim_ids: ["CLM-001"], metric: "fob_usd", operator: "<=", threshold: 4.2, blast_radius_level: "L2_module", unlocks_path_id: "P1", target_precondition_id: "PC-01" },
      ],
    }),
    "utf8"
  );
  const rRt2 = compileHandoffBundle(hpRt2, oRt2);
  assert.equal(rRt2.ok, true, `P02-03 compile failed: ${JSON.stringify(rRt2.errors)}`);
  assert.ok(readFileSync(join(oRt2, "execution-kit.md"), "utf8").includes("P1 → PC-01"), "P02-03 must render unlocks_path_id -> target_precondition_id");

  // P02-04: non-canonical waived_by_human rejected
  const hpBadWaive = makeFixtureBundle(join(tmpRoot, "b-bad-waive"), {
    verdictPatch: { status: "viable_now" },
    handoff: {
      condition_envelope: {
        ...validEnvBase(),
        viability_state: "viable_now",
        baseline_gap: { metric_value: 20, unit: "%", gap_to_target: 5 },
        preconditions: [{ id: "PC-1", gate: "must_hold_before_spend", requirement: "Signed quote", status: "waived_by_human" }],
      },
    },
  });
  assert.equal(validateHandoffBundle(hpBadWaive).ok, false, "P02-04 must reject waived_by_human");

  // E-08: ZWSP / bidi override stripped before findNakedVeto
  const hpZwsp = makeFixtureBundle(join(tmpRoot, "b-zwsp"), {
    verdictPatch: { status: "viable_now", summary: "该项目不\u200b可行，建议放\u202e弃" },
    handoff: {
      condition_envelope: {
        envelope_scope: "commercial_viability",
        viability_state: "viable_now",
        baseline_gap: { metric_value: 20, unit: "%", gap_to_target: 5 },
        preconditions: [{ id: "PC-1", gate: "must_hold_before_spend", requirement: "Signed quote", status: "met" }],
        sufficient_unlock_paths: [],
      },
    },
  });
  assert.ok(validateHandoffBundle(hpZwsp).errors.some((e) => e.includes("ERR_NAKED_VETO")), "E-08 ZWSP/bidi naked veto must be caught");

  // E-09, E-10, E-11, B-03, B-04 via validatePlanContent
  const rZwspDraft = validatePlanContent("> **DRAFT\u200B / UNVERIFIED**: rough brainstorm\n\n- T1: check\n" + "x".repeat(240), "lite");
  assert.equal(rZwspDraft.warnings.some((w) => w.includes("LITE_NO_L1")), false, "E-09 ZWSP inside DRAFT banner must still be recognized");

  const rEmptyTbl = validatePlanContent(evLinksMd + "\n### Phase 2 · Extra\n| ID | Action | Owner | Acceptance Criteria |\n| :--- | :--- | :--- | :--- |\n", "deep");
  assert.ok(rEmptyTbl.warnings.some((w) => w.includes("EMPTY_TASK_TABLE")), "E-10 empty task table must emit warning");

  const rMixedBadDate = validatePlanContent(evLinksMd.replace("| **L1** |", "| **L1** | 2026-02-30 typo alongside "), "deep");
  assert.ok(rMixedBadDate.errors.some((e) => e.includes("DEEP_L1_INVALID_DATE")), "E-11 invalid calendar date mixed with valid date must fail Deep L1");

  const rLowN = validatePlanContent(evLinksMd.replace(/n\s*>=\s*\d+/g, "n >= 5"), "deep");
  assert.ok(rLowN.warnings.some((w) => w.includes("LOW_SAMPLE_SIZE_DIRECTIONAL")), "B-03 n<20 in Section E must emit LOW_SAMPLE_SIZE_DIRECTIONAL");

  const rStale = validatePlanContent(evLinksMd, "deep", { asOf: "2099-01-01" });
  assert.ok(rStale.warnings.some((w) => w.includes("PLAN_STALE_REVERIFY")), "B-04 --as-of past valid_until must emit PLAN_STALE_REVERIFY");

  // Verbose format opt-in via CLI
  const oVerb = join(tmpRoot, "o-verb");
  assert.equal(spawnSync(process.execPath, [COMPILER_PATH, "--from-bundle", hp1, "--out", oVerb, "--format", "verbose"], { encoding: "utf8" }).status, 0);
  assert.ok(Buffer.byteLength(readFileSync(join(oVerb, "master-plan.md"), "utf8"), "utf8") > Buffer.byteLength(readFileSync(join(o1, "master-plan.md"), "utf8"), "utf8"), "--format verbose must be larger than compact default");
} finally {
  rmSync(tmpRoot, { recursive: true, force: true });
}

console.log("ALL 13 compile_handoff.mjs & epistemic-contract.v2.1 parity suites PASSED.");
