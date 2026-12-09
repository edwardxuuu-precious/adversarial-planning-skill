#!/usr/bin/env node
/**
 * Generic 3-file Strategy-to-Execution Compiler for verified-planning (v1.6.0).
 * Reads plain-text `execution_handoff.v1.json` + JSONL snapshots (ZERO SQLite dependency;
 * 100% Node 20/22/24 zero-dependency compatible) and emits:
 *   1. master-plan.md         (Lean SSOT hub with deterministic L1-L4 projection & honest CSU receipt)
 *   2. execution-kit.md       (Copy-pasteable channel-agnostic / adapter-populated action bundle)
 *   3. unit-econ-receipt.json (Pinned quantitative receipt linked to priors_snapshot_hash)
 *   + optional pass-through of reopen_triggers.json & seed-targets.csv
 *
 * Usage:
 *   node compile_handoff.mjs --from-bundle <execution_handoff.v1.json> --out <output-dir> [--no-validate]
 */

import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
  validateHandoffBundle,
  validatePlanContent,
} from "./validate_plan.mjs";

const KILLED_STATUSES = new Set(["infeasible_with_mus", "killed_human_override"]);
const WALL_STATUSES = new Set(["epistemic_wall", "paused_desk_ceiling"]);

function isWithin(rootReal, targetReal) {
  const rel = relative(rootReal, targetReal);
  return rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

function readJsonl(filePath) {
  const raw = readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
  const rows = [];
  for (const line of raw.split(/\r?\n/)) {
    const t = line.trim();
    if (!t) continue;
    rows.push(JSON.parse(t));
  }
  return rows;
}

function escapePipe(text) {
  return String(text ?? "")
    .replace(/\r?\n+/g, " ")
    .replace(/\|/g, "\\|")
    .trim();
}

function isoDateOnly(raw) {
  const m = String(raw || "").match(/(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : new Date().toISOString().slice(0, 10);
}

/**
 * Deterministic projection from epistemic-contract.v2 claims + evidence -> verified-planning L1-L4 drawers.
 */
export function projectDrawers(claims, evidence, l3BannedTokens = [], fallbackDate = "2026-01-01") {
  const evById = new Map();
  for (const e of evidence) {
    if (e && typeof e.id === "string") evById.set(e.id, e);
  }
  const drawers = { L1: [], L2: [], L3: [], L4: [], CONTESTED: [], QUARANTINED: [] };

  for (const c of claims) {
    const cid = c.id || "CLM-?";
    const stmt = escapePipe(c.statement || "(empty claim)");
    const st = c.epistemic_state || "unknown";
    const evIds = Array.isArray(c.evidence_ids) ? c.evidence_ids : [];
    const linkedEv = evIds.map((id) => evById.get(id)).filter(Boolean);
    const accessible = linkedEv.filter((e) => e.access_status === "read" || e.access_status === "partial");
    const firstDate = accessible.find((e) => /^\d{4}-\d{2}-\d{2}$/.test(String(e.observed_at || "")))?.observed_at || fallbackDate;
    const pointerParts = accessible.slice(0, 2).map((e) => {
      const ref = e.source_ref ? ` ${e.source_ref}` : "";
      return `[${e.id}]${ref}`;
    });
    const pointerStr = pointerParts.length > 0 ? pointerParts.join(", ") : `[${cid}]`;

    if (st === "owner_input" || st === "unknown") {
      const blockNote = linkedEv.find((e) => e.block_reason)?.block_reason;
      drawers.QUARANTINED.push(`[${cid}] (${st}${blockNote ? `, ${blockNote}` : ""}): ${stmt}`);
      continue;
    }
    if (st === "overturned") {
      const toks = Array.isArray(c.banned_tokens) && c.banned_tokens.length > 0
        ? ` — banned: ${c.banned_tokens.map((t) => `\`${t}\``).join(", ")}`
        : "";
      drawers.L3.push(`Falsified [${cid}] (${firstDate}, ${pointerStr}): ${stmt}${toks} -> permanently skipped.`);
      continue;
    }
    if (st === "contested") {
      drawers.CONTESTED.push(`[${cid}] (${firstDate}, ${pointerStr}): ${stmt}`);
      continue;
    }
    if (st === "hypothesis") {
      drawers.L4.push(`[${cid}]: ${stmt} (unverified project causality; routed to Section E).`);
      continue;
    }
    if (st === "inference") {
      const priorsNote = c.priors_snapshot_hash ? ` (priors: \`${c.priors_snapshot_hash.slice(0, 19)}...\`)` : "";
      drawers.L4.push(`[${cid}] (inference${priorsNote}): ${stmt}`);
      continue;
    }
    if (st === "observed_fact" || st === "validated_outcome") {
      drawers.L1.push(`${firstDate} ${pointerStr} — ${stmt} [${cid}, ${st}]`);
      continue;
    }
    if (st === "source_backed_claim") {
      const hasPrimary = accessible.some(
        (e) => e.source_type === "primary_owner" || e.source_type === "first_hand_debrief"
      );
      if (hasPrimary) {
        drawers.L1.push(`${firstDate} ${pointerStr} — ${stmt} [${cid}]`);
      } else if (accessible.length > 0) {
        drawers.L2.push(`${firstDate} ${pointerStr} — ${stmt} (external benchmark, correlation != causation; verify transfer boundary) [${cid}]`);
      } else {
        drawers.QUARANTINED.push(`[${cid}] (inaccessible/stale source): ${stmt}`);
      }
    }
  }

  for (const item of l3BannedTokens || []) {
    const tok = typeof item === "string" ? item.trim() : String(item?.token || "").trim();
    if (!tok) continue;
    const already = drawers.L3.some((line) => line.includes(`\`${tok}\``));
    if (!already) {
      const reason = typeof item === "object" && item?.reason ? escapePipe(item.reason) : "overturned in adversarial audit";
      const ref = typeof item === "object" && item?.claim_id ? ` [${item.claim_id}]` : "";
      const rd = typeof item === "object" && item?.causal_round != null ? ` (Round ${item.causal_round})` : "";
      drawers.L3.push(`Banned: \`${tok}\`${ref}${rd} — ${reason} -> permanently skipped.`);
    }
  }

  return drawers;
}

function formatRelaxationRow(r) {
  if (typeof r === "string") {
    return { constraint: "-", delta: r.trim() || "?", note: "Re-evaluate after Gate L3-A" };
  }
  if (!r || typeof r !== "object") {
    return { constraint: "?", delta: "?", note: "Re-evaluate after Gate L3-A" };
  }
  const constraint = r.constraint || r.param || r.lever || r.label || "?";
  const fromVal = r.from ?? r.current_bound;
  const toVal = r.to ?? r.relaxed_bound;
  const unitRaw = typeof r.unit === "string" ? r.unit.trim() : "";
  const unitSuffix = !unitRaw ? "" : unitRaw === "%" ? "%" : ` ${unitRaw}`;
  const hasFromTo =
    fromVal !== undefined && fromVal !== null && fromVal !== "" &&
    toVal !== undefined && toVal !== null && toVal !== "";
  const deltaPctNum =
    typeof r.delta_pct === "number" && Number.isFinite(r.delta_pct)
      ? r.delta_pct
      : typeof r.delta_pct === "string" && r.delta_pct.trim() !== "" && Number.isFinite(Number(r.delta_pct))
        ? Number(r.delta_pct)
        : null;
  const pctSuffix =
    deltaPctNum !== null
      ? ` (${deltaPctNum > 0 ? "+" : ""}${deltaPctNum}%)`
      : typeof r.delta_pct === "string" && r.delta_pct.trim()
        ? ` (${r.delta_pct.trim()})`
        : "";

  const hasDelta = r.delta !== undefined && r.delta !== null && String(r.delta).trim() !== "";
  const hasNewVal = r.new_value !== undefined && r.new_value !== null && String(r.new_value).trim() !== "";

  let delta = "?";
  if (hasFromTo) {
    delta = `${fromVal} -> ${toVal}${unitSuffix}${pctSuffix}`;
  } else if (hasDelta && hasNewVal) {
    const dStr = typeof r.delta === "number" ? `${r.delta}${unitSuffix}` : String(r.delta).trim();
    const nStr = typeof r.new_value === "number" ? `${r.new_value}${unitSuffix}` : String(r.new_value).trim();
    delta = `${dStr} (-> ${nStr})${pctSuffix}`;
  } else if (hasDelta) {
    const dStr = typeof r.delta === "number" ? `${r.delta}${unitSuffix}` : String(r.delta).trim();
    delta = `${dStr}${pctSuffix}`;
  } else if (hasNewVal) {
    const nStr = typeof r.new_value === "number" ? `${r.new_value}${unitSuffix}` : String(r.new_value).trim();
    delta = `${nStr}${pctSuffix}`;
  } else if (typeof r.summary === "string" && r.summary.trim()) {
    delta = r.summary.trim();
  }

  const note =
    r.note ||
    r.impact ||
    (r.clears_full_box === false
      ? "Clears MUS only; secondary constraints remain after Gate L3-A"
      : "Re-evaluate after Gate L3-A");
  return { constraint: String(constraint), delta: String(delta), note: String(note) };
}

function buildKilledMasterPlan({ handoff, counters, drawers, obsDate, linkedFiles }) {
  const verdict = handoff.stage_a_verdict || {};
  const anchor = handoff.anchor_contract || {};
  const mus = verdict.mus_infeasibility_proof;
  const contradictionText =
    mus && typeof mus === "object"
      ? [mus.contradiction, mus.contradiction_formula].find((v) => typeof v === "string" && v.trim().length > 0)?.trim() || ""
      : "";
  const statusLabel = verdict.status === "infeasible_with_mus" ? "Infeasible (MUS)" : "Killed (Human Override)";

  const lines = [
    `> **Status: Terminated / Archived** on ${obsDate} (verdict: \`${verdict.status}\`; reason: ${escapePipe(mus?.summary || contradictionText || verdict.reason || "Stage A verdict terminated branch — do NOT execute live")}).`,
    "",
    `# ${escapePipe(handoff.project_id || "Project")} — Infeasibility & Minimal-Relaxation Brief`,
    "",
    `> **Tier & Escalation**: Deep (${escapePipe(verdict.tier || "DEEP_100")} | ${statusLabel}) | **Isolation**: subagent (${counters.distinct_workers} subagents, ${counters.total_adversarial_logged} adversarial challenges, ${counters.fatal_count} fatal findings)`,
    `> **Observation Date**: ${obsDate} | **anchor_sha256**: \`${anchor.anchor_sha256}\` | **priors_snapshot_hash**: \`${verdict.priors_snapshot_hash || "none"}\``,
    `> **Stage A Receipt**: status=\`${verdict.status}\`, credited_csu=\`${verdict.credited_csu ?? 0}\` / \`${verdict.target_csu ?? 0}\`, raw_attempts=\`${verdict.raw_attempts ?? 0}\`, banked_rounds_for_mode2=\`${verdict.banked_rounds_for_mode2 ?? 0}\``,
    `> **Companion Files**: ${linkedFiles.map((f) => `[${f}](./${f})`).join(" · ")} | **Tracker Sync**: not_bound`,
    "",
    "---",
    "",
    "## 1. Original Anchor & Binding Constraints",
    `- **Root Intent**: ${escapePipe(anchor.root_intent || "See anchor_contract.json")}`,
    ...(Array.isArray(anchor.c_hard) && anchor.c_hard.length > 0
      ? anchor.c_hard.map((c) => `- **Hard Constraint**: ${escapePipe(typeof c === "string" ? c : c.rule || JSON.stringify(c))}`)
      : ["- **Hard Constraints**: recorded in `anchor_contract.json`."]),
    "",
    "## 2. Minimal Unsatisfiable Subset (MUS) / Termination Proof",
  ];

  if (mus && typeof mus === "object") {
    if (mus.summary) lines.push(`- **Summary**: ${escapePipe(mus.summary)}`);
    if (Array.isArray(mus.binding_constraints) && mus.binding_constraints.length > 0) {
      const fmtBinding = (x) => {
        if (typeof x === "string") return x;
        if (x && typeof x === "object" && x.constraint) {
          return `${x.constraint}${x.operator || ""}${x.bound ?? ""}${x.unit || ""}`;
        }
        return JSON.stringify(x);
      };
      lines.push(`- **Binding Constraints**: ${mus.binding_constraints.map((x) => `\`${escapePipe(fmtBinding(x))}\``).join(", ")}`);
    }
    if (contradictionText) lines.push(`- **Contradiction Proof**: \`${escapePipe(contradictionText)}\``);
    if (Array.isArray(mus.evidence_ids) && mus.evidence_ids.length > 0) {
      lines.push(`- **Supporting Evidence**: ${mus.evidence_ids.map((x) => `\`${escapePipe(x)}\``).join(", ")}`);
    }
    const rawRelaxations =
      Array.isArray(mus.ranked_relaxations) && mus.ranked_relaxations.length > 0
        ? mus.ranked_relaxations
        : Array.isArray(mus.minimal_relaxations)
          ? mus.minimal_relaxations
          : [];
    if (rawRelaxations.length > 0) {
      lines.push("", "### Ranked Minimal Relaxations (Requires Explicit Anchor Amendment)", "| Rank | Constraint to Relax | Required Delta | Unlocked Viability Note |", "| :--- | :--- | :--- | :--- |");
      rawRelaxations.forEach((r, idx) => {
        const row = formatRelaxationRow(r);
        lines.push(`| #${idx + 1} | ${escapePipe(row.constraint)} | ${escapePipe(row.delta)} | ${escapePipe(row.note)} |`);
      });
    }
  } else {
    lines.push("- Terminated without a quantitative MUS object; review `adversarial-log.jsonl` fatal overturn records before reconsidering.");
  }

  lines.push(
    "",
    "## 3. Anti-Regression Memory (`L3` Graveyard — Do Not Repeat)",
    ...(drawers.L3.length > 0 ? drawers.L3.map((x) => `- **L3**: ${x}`) : ["- **L3**: Verified clean — see `adversarial-log.jsonl` for kill rationale."]),
    "",
    "## 4. Surviving Evidence (`L1` / `L2` Preserved)",
    ...(drawers.L1.length > 0 ? drawers.L1.slice(0, 12).map((x) => `- **L1**: ${x}`) : [`- **L1**: ${obsDate} official handoff snapshot verified clean (${counters.total_evidence_included} included evidence rows).`]),
    ...(drawers.L2.length > 0 ? drawers.L2.slice(0, 6).map((x) => `- **L2**: ${x}`) : []),
    "",
    "## 5. Stage B · Deferred Parking Lot Candidates (Post-Verdict Only)",
    ...(Array.isArray(handoff.stage_b_parking_lot_refs) && handoff.stage_b_parking_lot_refs.length > 0
      ? handoff.stage_b_parking_lot_refs.map((p) => `- \`${escapePipe(p)}\` *(quarantined during mainline run; requires new Anchor Lock to explore)*`)
      : ["- None recorded."]),
    "",
    "> **Hard Stop**: Because Stage A terminated this hypothesis, **no `GO` execution roadmap or live spend tasks were generated**. See [execution-kit.md](./execution-kit.md) strictly for safe wind-down / optional relaxation-probe steps.",
    ""
  );
  return lines.join("\n");
}

function buildActiveMasterPlan({ handoff, counters, drawers, obsDate, linkedFiles, reopenTriggers }) {
  const verdict = handoff.stage_a_verdict || {};
  const anchor = handoff.anchor_contract || {};
  const sel = handoff.selected_hypothesis || {};
  const isWall = WALL_STATUSES.has(verdict.status);
  const credited = verdict.credited_csu ?? 0;
  const target = verdict.target_csu ?? 0;
  const banked = verdict.banked_rounds_for_mode2 ?? Math.max(0, target - credited);
  const channel = sel.channel_profile || "generic_custom";
  const title = sel.title || handoff.project_id || "Strategy Master Plan";

  const l1Rows = drawers.L1.length > 0
    ? drawers.L1.map((x) => `| **L1** | ${escapePipe(x)} |`)
    : [`| **L1** | ${obsDate} \`execution_handoff.v1.json\` snapshot verified (${counters.total_evidence_included} included evidence rows; \`anchor_sha256\` pinned). |`];
  const l2Rows = drawers.L2.length > 0
    ? drawers.L2.map((x) => `| **L2** | ${escapePipe(x)} |`)
    : [`| **L2** | N/A — external empirical benchmarks pending or already bound in [unit-econ-receipt.json](./unit-econ-receipt.json) (correlation != causation). |`];
  const l3Rows = drawers.L3.length > 0
    ? drawers.L3.map((x) => `| **L3** | ${escapePipe(x)} |`)
    : [`| **L3** | Verified clean — no prior-plan assumptions overturned in Stage A (${counters.total_adversarial_logged} adversarial challenges reviewed). |`];
  const l4Rows = drawers.L4.length > 0
    ? drawers.L4.map((x) => `| **L4** | ${escapePipe(x)} |`)
    : [`| **L4** | Unverified real-world conversion and unit-economics realization for \`${escapePipe(sel.hypothesis_id || "H-001")}\`; routed to Section E numeric POC gates. |`];
  const contestedRows = drawers.CONTESTED.map((x) => `| **[CONTESTED]** | ${escapePipe(x)} |`);

  const openL4 = Array.isArray(handoff.open_l4_hypotheses) && handoff.open_l4_hypotheses.length > 0
    ? handoff.open_l4_hypotheses
    : [
        {
          id: "L4-01",
          claim_id: (sel.claim_ids && sel.claim_ids[0]) || "CLM-001",
          statement: "Rung-1 live POC achieves unit contribution and conversion thresholds vs control baseline",
          window_days: 14,
          min_sample_size: 30,
          baseline_or_control: "Untouched baseline cohort / pre-registered prior",
          adopt_rule: `conversion >= 15% AND unit_cm_pct >= ${sel.unit_cm_pct ?? 35}% (n >= 30)`,
          iterate_rule: "conversion 8%..14.9% -> revise offer/channel copy and retest 7d",
          reject_rule: "conversion < 8% OR compliance_block > 0 -> halt spend & trigger Mode 2",
        },
      ];

  const customTasks = Array.isArray(handoff.phase_tasks) && handoff.phase_tasks.length > 0 ? handoff.phase_tasks : null;
  const p0Rows = customTasks
    ? customTasks.filter((t) => String(t.phase || "P0").toUpperCase() === "P0")
    : [
        {
          id: "P0-1",
          action: `Lock immutable anchor (\`${escapePipe(sel.hypothesis_id || "H-001")}\`), verify pinned unit-econ math in [unit-econ-receipt.json](./unit-econ-receipt.json) and confirm zero L3 banned terms in [execution-kit.md](./execution-kit.md)`,
          owner: "Agent",
          dod: "`validate_plan.mjs --tier deep --workspace . --sweep-l3` exits 0 with 0 errors and 0 L3 residuals",
          stop: "Halt compilation if any L3 banned term or ERR_PROSE_METRIC_DRIFT fires",
        },
        {
          id: "P0-2",
          action: `Complete Rung-0 zero/low-spend prerequisite probes (vendor spec/RFQ quotes, compliance slot verification, target list check) for \`${escapePipe(channel)}\``,
          owner: "Owner + Agent",
          dod: "Written quotes/responses logged for >= 3 independent candidates with SHA-256 receipt in evidence ledger",
          stop: "Freeze Phase 1 spend if landed cost increases > 15% or any red-line compliance slot returns blocked",
        },
        {
          id: "P0-3",
          action: "Human sign-off on Rung-1 POC budget cap, kill threshold, and authorization before any external spend or live outreach",
          owner: "Owner",
          dod: "Explicit written sign-off recorded in Governance Metadata with max spend cap <= min_cash_usd",
          stop: "Hard Stop: zero paid spend, external publishing, or binding PO before Owner sign-off",
        },
      ];
  const p1Rows = customTasks
    ? customTasks.filter((t) => String(t.phase || "").toUpperCase() === "P1")
    : [
        {
          id: "P1-1",
          action: `Publish minimal Rung-1 POC assets drafted in [execution-kit.md](./execution-kit.md) for \`${escapePipe(channel)}\` with baseline telemetry tracking enabled`,
          owner: "Owner + Agent",
          dod: "Live endpoint/outreach assets return HTTP 200 (or >= 30 seeded targets queued) with tracking IDs verified",
          stop: "Pause launch immediately if any platform policy warning or 403/suspension signal fires",
        },
        {
          id: "P1-2",
          action: `Run time-boxed Rung-1 observation window (${openL4[0].window_days || 14}d, n >= ${openL4[0].min_sample_size || 30}) against pre-registered baseline and evaluate Section E thresholds`,
          owner: "Agent + Owner",
          dod: "Output `poc-readout.json` with exact sample size n, delta vs baseline, and explicit Adopt/Iterate/Reject verdict",
          stop: "Rollback / halt spend at 50% budget if conversion is < 50% of reject threshold or any policy violation occurs",
        },
        {
          id: "P1-3",
          action: "Write observed live metrics back to outcome ledger (`real_test_receipt` for `validated_outcome`) or trigger Mode-2 surgical reopen via `reopen_triggers.json`",
          owner: "Agent",
          dod: "Outcome JSON committed with `artifact_sha256` and exit 0 on post-POC validation (or 4-line Mode-2 Delta emitted)",
          stop: "Pause before any irreversible rollback or scale PO; require Gate L3-A if core premise collapses",
        },
      ];

  const wallReceiptLine = isWall
    ? `> **Honest CSU Receipt (\`${verdict.status}\`)**: Executed **${credited} / ${target}** desk CSUs (${verdict.raw_attempts ?? credited} raw attempts, ${verdict.barriers_completed ?? 0} sequential barriers) before hitting diminishing-gain ceiling; **${banked} rounds banked for Mode-2** live POC reopen (zero padded AI theater). Full 3-file execution kit compiled below.`
    : `> **Stage A Receipt**: status=\`${verdict.status}\` | **${credited} / ${target}** CSUs credited (${verdict.revoked_csu ?? 0} revoked, ${verdict.raw_attempts ?? credited} raw attempts, ${verdict.barriers_completed ?? 0} barriers; **${banked}** banked for Mode-2).`;

  const triggerCount = Array.isArray(reopenTriggers?.triggers) ? reopenTriggers.triggers.length : 0;

  return [
    `# ${escapePipe(title)} — Verified Master Execution Plan`,
    "",
    `> **Tier & Escalation**: Deep (${escapePipe(verdict.tier || "DEEP_100")} handoff, channel: \`${escapePipe(channel)}\`, matrix: \`${escapePipe(sel.matrix_status || verdict.status)}\`) | **Isolation**: subagent (${counters.distinct_workers} subagents, ${counters.total_adversarial_logged} adversarial challenges, ${counters.fatal_count} fatal findings)`,
    `> **Observation Date**: ${obsDate} | **Canonical SSOT**: \`master-plan.md\` (supersedes: none) | **anchor_sha256**: \`${anchor.anchor_sha256}\``,
    `> **Resolved Gate 2 Decisions**: Selected \`${escapePipe(sel.hypothesis_id || "H-001")}\` (\`red_lines_clear=${String(sel.red_lines_clear ?? true)}\`, \`unit_cm_pct=${sel.unit_cm_pct ?? "see-receipt"}\`, \`min_cash_usd=${sel.min_cash_usd ?? "see-receipt"}\`, priors: \`${verdict.priors_snapshot_hash || "none"}\`)`,
    `> **Tracker Sync**: not_bound | **3-File Kit**: ${linkedFiles.map((f) => `[${f}](./${f})`).join(" · ")}`,
    wallReceiptLine,
    "",
    "---",
    "",
    "## Section A · Evidence Ledger (`L1`–`L4` + `[CONTESTED]`)",
    "",
    "| Level | Findings, Observation Date & Source / Scope Boundary |",
    "| :--- | :--- |",
    ...l1Rows,
    ...l2Rows,
    ...l3Rows,
    ...l4Rows,
    ...contestedRows,
    "",
    ...(drawers.QUARANTINED.length > 0
      ? [
          "### Quarantined Inputs & Inaccessible Signals (Never Promoted to `L1`)",
          ...drawers.QUARANTINED.slice(0, 12).map((q) => `- ${escapePipe(q)}`),
          "",
        ]
      : []),
    "---",
    "",
    "## Section B · Modular Execution Framework",
    "",
    "### Module 1 · Anchor-Locked Positioning & Audience Wedge",
    `- **Mechanism / Bottleneck Solved**: Locks all execution copy and channel targeting to root intent (*"${escapePipe(anchor.root_intent || "See anchor_contract.json")}"*) and validated \`${escapePipe(sel.hypothesis_id || "H-001")}\` positioning in [execution-kit.md](./execution-kit.md).`,
    `- **Applicability & Hard Boundary**: Bound strictly by \`anchor_sha256\`; immutable \`c_hard\` rules (${(anchor.c_hard || []).length} rule(s)) may not be relaxed silently. Off-anchor ideas remain in Stage B parking lot.`,
    "- **Cost of Omission**: Campaign messaging drifts into rejected myths (`L3`) or targets low-intent segments that break acquisition economics.",
    "",
    "### Module 2 · Pinned Unit Economics & Cashflow Guardrail",
    `- **Mechanism / Bottleneck Solved**: Anchors pricing, landed cost, channel cost, and cash trough directly to executed receipt [unit-econ-receipt.json](./unit-econ-receipt.json) (pinned \`priors_snapshot_hash\`) so optimistic back-of-envelope drift is blocked.`,
    "- **Applicability & Hard Boundary**: Covers all Phase 0–2 spend commitments; any FX/tariff/quote shift > 10–15% triggers re-calculation before releasing POs.",
    "- **Cost of Omission**: Hidden freight cliffs, fee layers, or working-capital troughs silently turn positive gross margin into negative cashflow.",
    "",
    "### Module 3 · Cheapest-First Staged POC & Anti-Regression Gate",
    `- **Mechanism / Bottleneck Solved**: Sequences Rung-0 quotes/compliance checks ahead of Rung-1 small-budget live demand proof inside [execution-kit.md](./execution-kit.md), preventing irreversible inventory or tooling commitments before first-party validation.`,
    `- **Applicability & Hard Boundary**: Enforces zero active \`L3\` banned tokens across all deliverable Markdown files via \`--sweep-l3\` and binds ${triggerCount} Mode-2 reopen trigger(s).`,
    "- **Cost of Omission**: Premature capital lock-in on unverified desk-research causality (`L4`).",
    "",
    "### Module 4 · Closed-Loop Telemetry & Mode-2 Surgical Reopen",
    `- **Mechanism / Bottleneck Solved**: Maps live POC anomalies through a 3-way probe (Confirmed \`L1\` vs transient \`429/502/503\` vs \`pending_verification\`) back to exact round claims, preserving untouched \`surviving_tracks\` and spending the **${banked}** banked Mode-2 rounds only where facts actually contradict assumptions.`,
    "- **Applicability & Hard Boundary**: Covers post-launch execution; live external rollbacks always pause for explicit human approval.",
    "- **Cost of Omission**: Silent local improvisation leaves stale SSOT/copy behind, or single noisy errors trigger panic full rewrites.",
    "",
    "---",
    "",
    "## Section C · End-to-End SOP Pipeline",
    "",
    "| Stage | Objective | Standard Inputs | Key Actions | Hard Quality Gate | Owner / Agent Split |",
    "| :--- | :--- | :--- | :--- | :--- | :--- |",
    "| **Stage 0 · Lock** | Seal baseline & L3 hygiene | `execution_handoff.v1.json`, `unit-econ-receipt.json`, `execution-kit.md` | Verify `anchor_sha256`, counters, links, and zero banned `L3` tokens across all docs | `validate_plan.mjs --tier deep --workspace . --sweep-l3` exits `0` | Agent + Owner |",
    "| **Stage 1 · Rung-0** | Clear prerequisites at minimal cost | Copy-paste spec sheet, compliance slots, vendor list | Collect written quotes/terms; verify regulatory & platform policy slots | `>= 3` written quotes & `0` blocked red-line compliance slots | Owner + Agent |",
    "| **Stage 2 · Rung-1** | Execute bounded live POC | Approved budget cap, `execution-kit.md` assets, control baseline | Run pre-registered observation window; capture raw telemetry receipt | Sample size `n` met; `poc-readout.json` with SHA-256 & DiD/baseline readout | Owner + Agent |",
    "| **Stage 3 · Decide** | Promote, iterate, or reopen | `poc-readout.json`, `reopen_triggers.json` | Apply Section E `Adopt/Iterate/Reject` rules; log `real_test_receipt` or run Mode-2 delta | Explicit verdict recorded; live rollback paused for human approval if triggered | Owner approval + Agent |",
    "",
    "---",
    "",
    "## Section D · Rolling Phased Task List",
    "",
    "### Phase 0 · Baseline Lock, Prerequisites & Authorization (Executable Now)",
    "",
    "| ID | Action / Deliverable | Owner / Agent | Acceptance Criteria (DoD) | Stop / Rollback Rule |",
    "| :--- | :--- | :--- | :--- | :--- |",
    ...p0Rows.map((t) => `| **${escapePipe(t.id)}** | ${escapePipe(t.action)} | ${escapePipe(t.owner)} | ${escapePipe(t.dod)} | ${escapePipe(t.stop)} |`),
    "",
    "### Phase 1 · Minimal Live POC & Telemetry Readout (Executable After Phase 0 Sign-Off)",
    "",
    "| ID | Action / Deliverable | Owner / Agent | Acceptance Criteria (DoD) | Stop / Rollback Rule |",
    "| :--- | :--- | :--- | :--- | :--- |",
    ...p1Rows.map((t) => `| **${escapePipe(t.id)}** | ${escapePipe(t.action)} | ${escapePipe(t.owner)} | ${escapePipe(t.dod)} | ${escapePipe(t.stop)} |`),
    "",
    `*Phase 2–3 (Coarse Milestones — expand ONLY after Section E readout passes Adopt gate):* Scale to Rung-2 mini-pilot / initial production batch with updated \`unit-econ-receipt.json\`; expand secondary channel variants only after primary cohort achieves positive contribution margin.`,
    "",
    "---",
    "",
    "## Section E · L4 Causal Verification & Decision Table",
    "",
    "| Hypothesis | Observation Window | Primary Metric + Baseline / Control Method | Adopt Threshold | Iterate Condition | Reject / Kill Signal |",
    "| :--- | :--- | :--- | :--- | :--- | :--- |",
    ...openL4.map(
      (h) =>
        `| **${escapePipe(h.id || "L4-1")}** (${escapePipe(h.claim_id || "CLM")}): ${escapePipe(h.statement)} | ${escapePipe(h.window_days || 14)} days (n >= ${escapePipe(h.min_sample_size || 30)}) | ${escapePipe(h.baseline_or_control || "Control group baseline comparison")} | ${escapePipe(h.adopt_rule)} | ${escapePipe(h.iterate_rule)} | ${escapePipe(h.reject_rule)} |`
    ),
    "",
    ...(Array.isArray(handoff.stage_b_parking_lot_refs) && handoff.stage_b_parking_lot_refs.length > 0
      ? [
          "---",
          "",
          "## Stage B · Deferred Parking Lot (Post-Verdict Reference Only)",
          ...handoff.stage_b_parking_lot_refs.map((p) => `- \`${escapePipe(p)}\` — deferred outside locked mainline scope.`),
          "",
        ]
      : []),
  ].join("\n");
}

function buildExecutionKit({ handoff, counters, drawers, obsDate, isKilled, qaAdjustments, reopenTriggers }) {
  const verdict = handoff.stage_a_verdict || {};
  const sel = handoff.selected_hypothesis || {};
  const kit = handoff.kit_sections && typeof handoff.kit_sections === "object" ? handoff.kit_sections : {};
  const channel = sel.channel_profile || "generic_custom";

  if (isKilled) {
    return [
      `> **Status: Terminated / Archived** on ${obsDate} — Stage A verdict is \`${verdict.status}\`. Wind-down / relaxation probes only; zero live launch steps.`,
      "",
      `# ${escapePipe(handoff.project_id || "Project")} — Wind-Down & Relaxation Probe Kit`,
      "",
      `Linked hub: [master-plan.md](./master-plan.md) · Quantitative receipt: [unit-econ-receipt.json](./unit-econ-receipt.json)`,
      "",
      "## 1. Forbidden / Overturned Claims (`L3`)",
      ...(drawers.L3.length > 0 ? drawers.L3.map((x) => `- **L3**: ${x}`) : ["- None extracted."]),
      "",
      "## 2. Optional Low-Cost Relaxation Checks (Only If Owner Approves Amending Anchor)",
      kit.relaxation_probes
        ? String(kit.relaxation_probes).trim()
        : "- Do not execute live ads, outreach, or POs under current `c_hard` constraints.\n- If relaxing a binding MUS constraint, record a formal Gate L3-A decision and start a fresh anchored discovery run.",
      "",
    ].join("\n");
  }

  const lines = [
    `# ${escapePipe(sel.title || handoff.project_id || "Project")} — Copy-Paste Execution Kit`,
    "",
    `> **Hub**: [master-plan.md](./master-plan.md) · **Economics Receipt**: [unit-econ-receipt.json](./unit-econ-receipt.json) · **Channel Profile**: \`${escapePipe(channel)}\` · **Observation Date**: ${obsDate}`,
    `> **anchor_sha256**: \`${handoff.anchor_contract?.anchor_sha256 || ""}\` · **Ledger Snapshot**: ${counters.total_evidence_included} included evidence rows, ${counters.total_adversarial_logged} adversarial challenges`,
    "",
    "---",
    "",
    "## 1. Target ICP, Messaging Matrix & Forbidden Claims",
    kit.icp_messaging
      ? String(kit.icp_messaging).trim()
      : [
          `- **Selected Hypothesis**: \`${escapePipe(sel.hypothesis_id || "H-001")}\` — ${escapePipe(sel.title || "TBD by domain adapter")}`,
          `- **Supporting Claim IDs**: ${(sel.claim_ids || []).map((id) => `\`${escapePipe(id)}\``).join(", ") || "See claims.jsonl"}`,
          "- **Value Wedge**: Populate exact buyer persona, verbatim pain quotes, and 3-tier reality-alternative comparison (`status_quo` / `cheap_workaround` / `incumbent`).",
        ].join("\n"),
    "",
    "### Non-Negotiable Exclusions / Out of Scope (`L3` Anti-Regression Guard)",
    ...(drawers.L3.length > 0
      ? drawers.L3.map((x) => `- **L3**: ${x}`)
      : ["- No overturned banned tokens recorded."]),
    "",
    "---",
    "",
    "## 2. Vendor / Build Specification & 4-Slot Compliance Checklist",
    kit.supply_compliance
      ? String(kit.supply_compliance).trim()
      : [
          "- **Copy-Paste Spec / RFQ Sheet**: Insert exact dimensions, weight/SLA tolerances, MOQ ladder, Incoterms, and lead-time ceiling.",
          "- **4-Slot Compliance Checklist**:",
          "  1. *Safety / Regulatory*: verify applicable standard & test report before launch.",
          "  2. *Privacy / Data*: verify age/consent/data-protection policy.",
          "  3. *IP / Trademark / Copyright*: confirm clearance before creative spend.",
          "  4. *Trade / Platform Policy*: confirm tariff/HTS code or platform category rules.",
        ].join("\n"),
    "",
    "---",
    "",
    `## 3. Channel GTM, Copy & Asset Drafts (\`${escapePipe(channel)}\`)`,
    kit.gtm_creative
      ? String(kit.gtm_creative).trim()
      : [
          "- **Hooks / Scripts / Sequences**: Insert adapter-generated ready-to-ship scripts, outreach emails, or listing copy (automatically scanned by `--sweep-l3` against all overturned `L3` tokens).",
          "- **Landing Page / Offer Wireframe**: Above-the-fold claim (5-second cold blind-read clean), proof block, objection handlers, pricing/terms, clear CTA.",
        ].join("\n"),
    "",
    "---",
    "",
    "## 4. Cheapest-First 3-Rung POC Validation Ladder",
    kit.poc_ladder
      ? String(kit.poc_ladder).trim()
      : [
          "| Rung | Budget Cap | Validation Action | Primary Evidence Produced | PASS | ITERATE | KILL |",
          "| :--- | :--- | :--- | :--- | :--- | :--- | :--- |",
          "| **Rung 0** | `$0–$50` | Quotes, compliance slot check, 10–15 target screen | Written quotes + policy docs | `>= 3` compliant quotes inside cost cap | 1–2 quotes high -> negotiate specs | Any non-compensatory red line blocked |",
          "| **Rung 1** | `$150–$500` | Small live demand / sample / outreach test | First-party telemetry (`poc-readout.json`) | Meets Section E Adopt threshold (`n >= 30`) | Middle band -> 1 offer/copy tweak + retest | Below Reject threshold or policy block |",
          "| **Rung 2** | `$1,000–$3,000` | Mini-pilot / initial fulfillment batch | Real orders + returns + margin receipt | Positive contribution margin & SLA met | Minor fulfillment defect -> patch SOP | Negative unit margin or defect `> 5%` |",
        ].join("\n"),
    "",
    "---",
    "",
    "## 5. Carried-Forward Owner Q&A Execution Adjustments",
    ...(Array.isArray(qaAdjustments) && qaAdjustments.length > 0
      ? [
          "| QA ID | Previous Plan | Adjusted Execution |",
          "| :--- | :--- | :--- |",
          ...qaAdjustments.map(
            (q) => `| \`${escapePipe(q.qa_id || q.id || "QA")}\` | ${escapePipe(q.previous_plan || "-")} | ${escapePipe(q.adjusted_execution || "-")} |`
          ),
        ]
      : ["- None recorded in handoff snapshot."]),
    "",
    "---",
    "",
    "## 6. Mode-2 Live Reopen Triggers Summary",
    ...(Array.isArray(reopenTriggers?.triggers) && reopenTriggers.triggers.length > 0
      ? [
          "| Trigger ID | Metric & Threshold | Min Sample / Window | Blast Radius | Banked Re-Entry Budget | Source Claims |",
          "| :--- | :--- | :--- | :--- | :--- | :--- |",
          ...reopenTriggers.triggers.map(
            (t) =>
              `| \`${escapePipe(t.trigger_id)}\` | \`${escapePipe(t.metric)} ${escapePipe(t.operator)} ${escapePipe(t.threshold)}\` | n >= ${escapePipe(t.min_sample_size ?? "-")} / ${escapePipe(t.window_days ?? "-")}d | \`${escapePipe(t.blast_radius_level)}\` | ${escapePipe(t.pdl_reentry_budget_csu ?? 5)} CSU | ${(t.source_claim_ids || []).map((c) => `\`${escapePipe(c)}\``).join(", ")} |`
          ),
        ]
      : ["- No explicit `reopen_triggers.json` bound; apply standard Mode-2 3-way probe (`references/conflict-reopen.md`)."]),
    "",
  ];
  return lines.join("\n");
}

export function compileHandoffBundle(handoffPath, outDir, { validate = true } = {}) {
  const absHandoff = resolve(handoffPath);
  const absOut = resolve(outDir);
  const preCheck = validateHandoffBundle(absHandoff, "", null);
  if (!preCheck.ok) {
    return {
      ok: false,
      outDir: absOut,
      files: [],
      errors: preCheck.errors,
      warnings: preCheck.warnings,
    };
  }

  const handoff = JSON.parse(readFileSync(absHandoff, "utf8").replace(/^\uFEFF/, ""));
  const handoffDir = realpathSync(dirname(absHandoff));
  const refs = handoff.snapshot_refs || {};
  const claims = readJsonl(resolve(handoffDir, refs.claims_jsonl));
  const evidence = readJsonl(resolve(handoffDir, refs.evidence_jsonl));

  let qaAdjustments = [];
  if (typeof refs.qa_adjustments_json === "string" && refs.qa_adjustments_json.trim()) {
    const qp = resolve(handoffDir, refs.qa_adjustments_json.trim());
    if (existsSync(qp) && isWithin(handoffDir, realpathSync(qp))) {
      const parsedQa = JSON.parse(readFileSync(qp, "utf8").replace(/^\uFEFF/, ""));
      qaAdjustments = Array.isArray(parsedQa) ? parsedQa : Array.isArray(parsedQa?.adjustments) ? parsedQa.adjustments : [];
    }
  }

  let reopenTriggers = null;
  let reopenSrcPath = null;
  if (typeof handoff.reopen_triggers_path === "string" && handoff.reopen_triggers_path.trim()) {
    const rp = resolve(handoffDir, handoff.reopen_triggers_path.trim());
    if (existsSync(rp) && isWithin(handoffDir, realpathSync(rp))) {
      reopenSrcPath = realpathSync(rp);
      reopenTriggers = JSON.parse(readFileSync(reopenSrcPath, "utf8").replace(/^\uFEFF/, ""));
    }
  }

  const obsDate = isoDateOnly(handoff.generated_at);
  const isKilled = KILLED_STATUSES.has(handoff.stage_a_verdict?.status);
  const drawers = projectDrawers(claims, evidence, handoff.l3_banned_tokens || [], obsDate);

  mkdirSync(absOut, { recursive: true });
  const emittedFiles = ["master-plan.md", "execution-kit.md", "unit-econ-receipt.json"];
  const linkedFiles = ["execution-kit.md", "unit-econ-receipt.json"];

  // 1. Write unit-econ-receipt.json (copy verified upstream file or synthesize compact deterministic receipt)
  const receiptOutPath = join(absOut, "unit-econ-receipt.json");
  const sel = handoff.selected_hypothesis || {};
  const errors = [];
  if (typeof sel.unit_econ_receipt_path === "string" && sel.unit_econ_receipt_path.trim()) {
    const srcReceipt = resolve(handoffDir, sel.unit_econ_receipt_path.trim());
    if (existsSync(srcReceipt) && statSync(srcReceipt).isFile() && isWithin(handoffDir, realpathSync(srcReceipt))) {
      const buf = readFileSync(srcReceipt);
      if (typeof sel.unit_econ_receipt_sha256 === "string" && sel.unit_econ_receipt_sha256.trim()) {
        const actualSha = "sha256:" + createHash("sha256").update(buf).digest("hex");
        if (actualSha !== sel.unit_econ_receipt_sha256.trim()) {
          errors.push(`UNIT_ECON_SHA_MISMATCH: ${actualSha} !== ${sel.unit_econ_receipt_sha256}`);
        }
      }
      writeFileSync(receiptOutPath, buf);
    } else {
      errors.push(`UNIT_ECON_RECEIPT_NOT_FOUND: ${sel.unit_econ_receipt_path}`);
    }
  } else {
    const receipt = {
      schema_version: "unit-econ-receipt.v1",
      source: "handoff_summary",
      generated_at: handoff.generated_at || `${obsDate}T00:00:00Z`,
      project_id: handoff.project_id || null,
      hypothesis_id: sel.hypothesis_id || null,
      channel_profile: sel.channel_profile || "generic_custom",
      verdict_status: handoff.stage_a_verdict?.status || null,
      anchor_sha256: handoff.anchor_contract?.anchor_sha256 || null,
      priors_snapshot_hash: handoff.stage_a_verdict?.priors_snapshot_hash || null,
      unit_cm_pct: sel.unit_cm_pct ?? null,
      min_cash_usd: sel.min_cash_usd ?? null,
      red_lines_clear: sel.red_lines_clear ?? null,
    };
    writeFileSync(receiptOutPath, JSON.stringify(receipt, null, 2) + "\n", "utf8");
  }

  // Optional pass-through files: reopen_triggers.json & seed-targets.csv
  if (reopenSrcPath) {
    const rtDst = join(absOut, "reopen_triggers.json");
    if (realpathSync(reopenSrcPath) !== resolve(rtDst)) {
      copyFileSync(reopenSrcPath, rtDst);
    }
    emittedFiles.push("reopen_triggers.json");
    linkedFiles.push("reopen_triggers.json");
  }
  if (typeof handoff.seed_targets_csv_path === "string" && handoff.seed_targets_csv_path.trim()) {
    const csvSrc = resolve(handoffDir, handoff.seed_targets_csv_path.trim());
    if (existsSync(csvSrc) && statSync(csvSrc).isFile() && isWithin(handoffDir, realpathSync(csvSrc))) {
      const csvDst = join(absOut, "seed-targets.csv");
      if (realpathSync(csvSrc) !== resolve(csvDst)) {
        copyFileSync(csvSrc, csvDst);
      }
      emittedFiles.push("seed-targets.csv");
      linkedFiles.push("seed-targets.csv");
    }
  }

  // 2. Write master-plan.md & execution-kit.md
  const masterMd = isKilled
    ? buildKilledMasterPlan({ handoff, counters: preCheck.counters, drawers, obsDate, linkedFiles })
    : buildActiveMasterPlan({ handoff, counters: preCheck.counters, drawers, obsDate, linkedFiles, reopenTriggers });
  const kitMd = buildExecutionKit({
    handoff,
    counters: preCheck.counters,
    drawers,
    obsDate,
    isKilled,
    qaAdjustments,
    reopenTriggers,
  });

  const masterPath = join(absOut, "master-plan.md");
  const kitPath = join(absOut, "execution-kit.md");
  writeFileSync(masterPath, masterMd, "utf8");
  writeFileSync(kitPath, kitMd, "utf8");

  const warnings = [...preCheck.warnings];
  let validation = null;
  if (validate) {
    const res = validatePlanContent(masterMd, "deep", {
      planPath: masterPath,
      workspaceDir: absOut,
      strictWorkspace: true,
      sweepL3: true,
      handoffPath: absHandoff,
    });
    errors.push(...res.errors);
    warnings.push(...res.warnings);
    validation = {
      mode: isKilled ? "killed_infeasibility_brief" : "deep_ssot_kit",
      ok: res.ok,
      stats: res.stats,
      workspaceAudit: res.workspaceAudit,
      handoffAudit: res.handoffAudit,
    };
  }

  const uniqErrors = [...new Set(errors)];
  return {
    ok: uniqErrors.length === 0,
    verdictStatus: handoff.stage_a_verdict?.status || null,
    isKilled,
    outDir: absOut,
    files: emittedFiles,
    counters: preCheck.counters,
    l3TokensSwept: preCheck.l3Tokens,
    validation,
    errors: uniqErrors,
    warnings: [...new Set(warnings)],
  };
}

export function parseCompilerArgs(argv) {
  let handoffPath = null;
  let outDir = null;
  let validate = true;
  let help = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") {
      help = true;
    } else if (a === "--from-bundle" || a === "--handoff") {
      if (i + 1 >= argv.length) throw new Error(`Missing value after ${a}`);
      handoffPath = argv[++i];
    } else if (a.startsWith("--from-bundle=")) {
      handoffPath = a.slice("--from-bundle=".length);
    } else if (a.startsWith("--handoff=")) {
      handoffPath = a.slice("--handoff=".length);
    } else if (a === "--out" || a === "-o") {
      if (i + 1 >= argv.length) throw new Error(`Missing value after ${a}`);
      outDir = argv[++i];
    } else if (a.startsWith("--out=")) {
      outDir = a.slice("--out=".length);
    } else if (a === "--no-validate") {
      validate = false;
    } else if (a.startsWith("-")) {
      throw new Error(`Unknown flag: ${a}`);
    } else if (!handoffPath) {
      handoffPath = a;
    } else {
      throw new Error(`Unexpected extra positional argument: ${a}`);
    }
  }
  return { help, handoffPath, outDir, validate };
}

function main() {
  let parsed;
  try {
    parsed = parseCompilerArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(2);
  }
  if (parsed.help) {
    console.log("Usage: node compile_handoff.mjs --from-bundle <execution_handoff.v1.json> --out <output-dir> [--no-validate]");
    process.exit(0);
  }
  if (!parsed.handoffPath || !parsed.outDir) {
    console.error("Error: both --from-bundle <handoff.json> and --out <dir> are required.");
    process.exit(2);
  }
  const result = compileHandoffBundle(parsed.handoffPath, parsed.outDir, { validate: parsed.validate });
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.ok ? 0 : 1);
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
  main();
}
