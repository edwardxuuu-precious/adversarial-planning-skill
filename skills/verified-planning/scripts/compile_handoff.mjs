#!/usr/bin/env node
/**
 * Generic 3-file Strategy-to-Execution Compiler for verified-planning (v1.7.0).
 * Reads plain-text `execution_handoff.v1.json` + JSONL snapshots (ZERO SQLite dependency;
 * 100% Node 20/22/24 zero-dependency compatible) and emits 4 verdict-aware modes:
 *   - viable_now / viable_conditional (legacy go / conditional): active 3-file Deep SSOT kit
 *   - epistemic_wall / paused_desk_ceiling: active 3-file kit + honest banked Mode-2 receipt
 *   - viable_via_unlock (legacy infeasible_with_mus): Conditional — Unlock Required full blueprint
 *   - hard_prohibited / retired_by_human (legacy killed_human_override): Terminated / Archived brief
 *
 * Usage:
 *   node compile_handoff.mjs --from-bundle <execution_handoff.v1.json> --out <output-dir> [--no-validate]
 */

import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
  getClaimEvidenceIds,
  loadVendoredContract,
  normalizeMatrixStatus,
  normalizeVerdictStatus,
  validateHandoffBundle,
  validatePlanContent,
} from "./validate_plan.mjs";

function addDaysIso(isoDate, days = 30) {
  const m = String(isoDate || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return isoDate;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) + days * 86400000;
  return new Date(ms).toISOString().slice(0, 10);
}

function capDrawerRows(rows, label, maxRows, compact) {
  if (!compact || rows.length <= maxRows) return rows;
  const kept = rows.slice(0, maxRows).map((r) => (r.length > 210 ? r.slice(0, 207) + "..." : r));
  kept.push(`| **${label}** | *(+${rows.length - maxRows} more rows in JSONL snapshot; use \`--format verbose\` to inline all)* |`);
  return kept;
}

const KILLED_STATUSES = new Set(["hard_prohibited", "retired_by_human"]);
const UNLOCK_STATUSES = new Set(["viable_via_unlock"]);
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

function fmtUsd(val, decimals = null) {
  const n = Number(val);
  if (!Number.isFinite(n)) return String(val ?? "?");
  const abs = Math.abs(n);
  const s = decimals !== null ? abs.toFixed(decimals) : Number.isInteger(abs) ? abs.toFixed(0) : abs.toFixed(2);
  return n < 0 ? `-$${s}` : `$${s}`;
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
    const evIds = getClaimEvidenceIds(c);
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
      const tokList = Array.isArray(c.banned_tokens) ? c.banned_tokens : [];
      const activeToks = [];
      const unlockedNotes = [];
      for (const t of tokList) {
        if (typeof t === "string" && t.trim()) activeToks.push(`\`${t.trim()}\``);
        else if (t && typeof t === "object" && t.token) {
          if (t.status === "unlocked_by_evidence") {
            unlockedNotes.push(`\`${t.token}\` (unlocked_by_evidence: ${t.unlock_evidence_id || `rev ${t.unlocked_by_rev || "?"}`})`);
          } else {
            activeToks.push(`\`${t.token}\``);
          }
        }
      }
      const toks = activeToks.length > 0 ? ` — banned: ${activeToks.join(", ")}` : "";
      const env = c.condition_envelope && typeof c.condition_envelope === "object" ? c.condition_envelope : null;
      const bw = Array.isArray(env?.breaks_when) ? env.breaks_when.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join("; ") : typeof env?.breaks_when === "string" ? env.breaks_when : "";
      const ri = Array.isArray(env?.reopen_if) ? env.reopen_if.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join("; ") : typeof env?.reopen_if === "string" ? env.reopen_if : "";
      const scopeSuffix = bw || ri
        ? ` (scoped guard${bw ? `; breaks_when: ${bw}` : ""}${ri ? `; reopen_if: ${ri}` : ""})`
        : " -> regime-blocked (reopen_if new L1 evidence clears boundary).";
      if (unlockedNotes.length > 0 && activeToks.length === 0) {
        drawers.L3.push(`Unlocked [${cid}] (${firstDate}, ${pointerStr}): ${unlockedNotes.join(", ")} — status: unlocked_by_evidence.`);
      } else {
        drawers.L3.push(`Falsified [${cid}] (${firstDate}, ${pointerStr}): ${stmt}${toks}${scopeSuffix}`);
      }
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
    if (item && typeof item === "object" && item.status === "unlocked_by_evidence") {
      const ut = String(item.token || "").trim();
      if (ut && !drawers.L3.some((line) => line.includes(`\`${ut}\``))) {
        const ref = item.unlock_evidence_id || (item.unlocked_by_rev ? `rev ${item.unlocked_by_rev}` : "verified L1");
        drawers.L3.push(`Unlocked token \`${ut}\` — status: unlocked_by_evidence (${escapePipe(ref)}).`);
      }
      continue;
    }
    const tok = typeof item === "string" ? item.trim() : String(item?.token || "").trim();
    if (!tok) continue;
    const already = drawers.L3.some((line) => line.includes(`\`${tok}\``));
    if (!already) {
      const reason = typeof item === "object" && item?.reason ? escapePipe(item.reason) : "overturned in tested regime";
      const ref = typeof item === "object" && item?.claim_id ? ` [${item.claim_id}]` : "";
      const rd = typeof item === "object" && item?.causal_round != null ? ` (Round ${item.causal_round})` : "";
      const bw = typeof item === "object" && item?.breaks_when ? `; breaks_when: ${escapePipe(item.breaks_when)}` : "";
      const ri = typeof item === "object" && item?.reopen_if ? `; reopen_if: ${escapePipe(item.reopen_if)}` : "";
      drawers.L3.push(`Banned: \`${tok}\`${ref}${rd} — ${reason}${bw}${ri} -> scoped guard (parked pending unlock).`);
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

function formatClauseCompact(cl) {
  if (typeof cl === "string") return cl.trim();
  if (!cl || typeof cl !== "object") return "?";
  const kind = cl.kind || (cl.metric !== undefined ? "quant" : "event");
  if (kind === "quant") {
    const u = String(cl.unit || "").trim();
    const uSuf = !u ? "" : u === "%" ? "%" : ` ${u}`;
    return `\`${cl.metric}\` ${cl.baseline} -> ${cl.op || ""} ${cl.target}${uSuf}`.replace(/\s+/g, " ").trim();
  }
  const summary = cl.summary ? String(cl.summary).trim() : `${cl.artifact || "?"} (check: ${cl.verifiable_check || "?"})`;
  return summary;
}

function formatProbeCompact(pr) {
  if (typeof pr === "string") return pr.trim();
  if (!pr || typeof pr !== "object") return "Define minimal verification probe before spend";
  const cost = typeof pr.cost_usd === "number" ? `$${pr.cost_usd}` : "";
  const days = typeof pr.days === "number" ? `${pr.days}d` : "";
  const budget = [cost, days].filter(Boolean).join(" / ");
  const pass = pr.pass_rule ? ` | pass: ${pr.pass_rule}` : "";
  const stop = pr.stop_rule ? ` | pause: ${pr.stop_rule}` : "";
  return `${pr.action || "Run cheap probe"}${budget ? ` (${budget})` : ""}${pass}${stop}`;
}

function buildKilledMasterPlan({ handoff, counters, drawers, obsDate, linkedFiles, canonicalVerdict }) {
  const verdict = handoff.stage_a_verdict || {};
  const anchor = handoff.anchor_contract || {};
  const env = handoff.condition_envelope ?? verdict.condition_envelope ?? null;
  const hp = handoff.hard_prohibited_spec ?? env?.hard_prohibited_spec ?? verdict.hard_prohibited_spec ?? null;
  const isProhibited = canonicalVerdict === "hard_prohibited";
  const statusLabel = isProhibited ? "Hard Prohibited" : "Retired (Human Decision)";
  const reasonText =
    hp?.reason || hp?.summary || verdict.reason || verdict.summary ||
    (isProhibited ? "Prohibited under closed legal/safety/physics whitelist — zero illegal unlock paths" : "Retired by explicit human decision");

  const lines = [
    `> **Status: Terminated / Archived** on ${obsDate} (verdict: \`${canonicalVerdict}\`${verdict.status && verdict.status !== canonicalVerdict ? ` [legacy: \`${verdict.status}\`]` : ""}; reason: ${escapePipe(reasonText)}).`,
    "",
    `# ${escapePipe(handoff.project_id || "Project")} — ${isProhibited ? "Hard Prohibition & Compliant Boundary Brief" : "Retirement & Archive Brief"}`,
    "",
    `> **Tier & Escalation**: Deep (${escapePipe(verdict.tier || "DEEP_100")} | ${statusLabel}) | **Isolation**: subagent (${counters.distinct_workers} subagents, ${counters.total_adversarial_logged} adversarial challenges, ${counters.fatal_count} fatal findings)`,
    `> **Observation Date**: ${obsDate} | **anchor_sha256**: \`${anchor.anchor_sha256}\` | **priors_snapshot_hash**: \`${verdict.priors_snapshot_hash || "none"}\``,
    `> **Stage A Receipt**: status=\`${canonicalVerdict}\`, credited_csu=\`${verdict.credited_csu ?? 0}\` / \`${verdict.target_csu ?? 0}\`, raw_attempts=\`${verdict.raw_attempts ?? 0}\`, banked_rounds_for_mode2=\`${verdict.banked_rounds_for_mode2 ?? 0}\``,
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
    isProhibited ? "## 2. Prohibition Proof & Statutory Authority" : "## 2. Termination Proof & Retirement Rationale",
  ];

  if (isProhibited && hp && typeof hp === "object") {
    const statuteStr = Array.isArray(hp.statute_or_law_ref) ? hp.statute_or_law_ref.join("; ") : String(hp.statute_or_law_ref || "unspecified");
    lines.push(
      `- **Prohibition Category**: \`${escapePipe(hp.category || "illegal")}\` *(closed 5-value whitelist)*`,
      `- **Authority / Statute Ref**: \`${escapePipe(statuteStr)}\``,
      ...(Array.isArray(hp.evidence_ids) && hp.evidence_ids.length > 0
        ? [`- **Supporting Evidence**: ${hp.evidence_ids.map((x) => `\`${escapePipe(x)}\``).join(", ")}`]
        : []),
      `- **Sufficient Unlock Paths**: \`[]\` *(strictly disallowed for prohibited conduct)*`,
      "",
      "## 3. Compliant / Jurisdictional Alternative Boundary",
    );
    const cab = hp.compliant_alternative_boundary;
    if (typeof cab === "string") {
      lines.push(`- ${escapePipe(cab)}`);
    } else if (Array.isArray(cab)) {
      for (const item of cab) lines.push(`- ${escapePipe(typeof item === "string" ? item : JSON.stringify(item))}`);
    } else if (cab && typeof cab === "object") {
      if (cab.lawful_adjacent_scope) lines.push(`- **Lawful Adjacent Scope**: ${escapePipe(cab.lawful_adjacent_scope)}`);
      if (cab.required_license_or_redesign) lines.push(`- **Required License / Redesign**: ${escapePipe(cab.required_license_or_redesign)}`);
      if (cab.jurisdictional_boundary) lines.push(`- **Jurisdictional Boundary**: ${escapePipe(cab.jurisdictional_boundary)}`);
    } else {
      lines.push("- Define an adjacent lawful product/jurisdiction before initiating any new anchored discovery run.");
    }
  } else {
    lines.push(
      `- **Decision**: Retired by human override (${escapePipe(verdict.reason || verdict.summary || "see adversarial-log.jsonl")}).`,
      `- **Reopen Policy**: May be restarted only under an explicit new Anchor Lock and owner authorization.`
    );
  }

  lines.push(
    "",
    `## ${isProhibited ? "4" : "3"}. Boundary-Scoped Anti-Regression Memory (\`L3\`)`,
    ...(drawers.L3.length > 0 ? drawers.L3.map((x) => `- **L3**: ${x}`) : ["- **L3**: Verified clean — see `adversarial-log.jsonl` for retirement rationale."]),
    "",
    `## ${isProhibited ? "5" : "4"}. Surviving Evidence (\`L1\` / \`L2\` Preserved)`,
    ...(drawers.L1.length > 0 ? drawers.L1.slice(0, 12).map((x) => `- **L1**: ${x}`) : [`- **L1**: ${obsDate} official handoff snapshot verified clean (${counters.total_evidence_included} included evidence rows).`]),
    ...(drawers.L2.length > 0 ? drawers.L2.slice(0, 6).map((x) => `- **L2**: ${x}`) : []),
    "",
    `## ${isProhibited ? "6" : "5"}. Stage B · Deferred Parking Lot Candidates (Post-Verdict Only)`,
    ...(Array.isArray(handoff.stage_b_parking_lot_refs) && handoff.stage_b_parking_lot_refs.length > 0
      ? handoff.stage_b_parking_lot_refs.map((p) => `- \`${escapePipe(p)}\` *(quarantined during mainline run; requires new Anchor Lock to explore)*`)
      : ["- None recorded."]),
    "",
    `> **Hard Stop**: Because Stage A classified this scope as \`${canonicalVerdict}\`, **no live execution roadmap or spend tasks were generated**. See [execution-kit.md](./execution-kit.md) strictly for safe wind-down steps.`,
    ""
  );
  return lines.join("\n");
}

function buildConditionalUnlockMasterPlan({ handoff, counters, drawers, obsDate, linkedFiles, reopenTriggers, canonicalVerdict, format = "compact" }) {
  const verdict = handoff.stage_a_verdict || {};
  const anchor = handoff.anchor_contract || {};
  const sel = handoff.selected_hypothesis || {};
  const mus = verdict.mus_infeasibility_proof;
  const env = handoff.condition_envelope ?? verdict.condition_envelope ?? {};
  const credited = verdict.credited_csu ?? 0;
  const target = verdict.target_csu ?? 0;
  const banked = verdict.banked_rounds_for_mode2 ?? Math.max(0, target - credited);
  const channel = sel.channel_profile || "generic_custom";
  const title = sel.title || handoff.project_id || "Strategy Unlock Blueprint";

  const contradictionText =
    mus && typeof mus === "object"
      ? [mus.contradiction, mus.contradiction_formula].find((v) => typeof v === "string" && v.trim().length > 0)?.trim() || ""
      : "";
  const rawRelaxations =
    mus && typeof mus === "object"
      ? Array.isArray(mus.ranked_relaxations) && mus.ranked_relaxations.length > 0
        ? mus.ranked_relaxations
        : Array.isArray(mus.minimal_relaxations)
          ? mus.minimal_relaxations
          : []
      : [];
  const unlockPaths = Array.isArray(env.sufficient_unlock_paths) && env.sufficient_unlock_paths.length > 0
    ? env.sufficient_unlock_paths
    : Array.isArray(handoff.sufficient_unlock_paths) && handoff.sufficient_unlock_paths.length > 0
      ? handoff.sufficient_unlock_paths
      : Array.isArray(verdict.sufficient_unlock_paths)
        ? verdict.sufficient_unlock_paths
        : [];

  const pt = env.profit_target && typeof env.profit_target === "object" ? env.profit_target : null;
  const bg = env.baseline_gap ?? env.baseline_reality ?? null;
  const targetStr = pt
    ? `${pt.metric || "net_margin_pct"} ${pt.op || ">="} ${pt.target}${pt.unit === "%" ? "%" : ` ${pt.unit || ""}`}`.trim()
    : "target net margin >= 15.0% (confirm in unit-econ-receipt.json)";
  const bgVal = bg && typeof bg === "object" ? (bg.metric_value ?? bg.net_margin_pct ?? bg.current_value) : undefined;
  const bgUnit = bg && typeof bg === "object" ? (bg.unit ?? (bg.net_margin_pct != null ? "%" : "")) : "";
  const bgUnitSuf = bgUnit === "%" ? "%" : bgUnit ? ` ${bgUnit}` : "";
  const bgGap =
    bg && typeof bg === "object"
      ? bg.gap_to_target ??
        (typeof bgVal === "number" && Number.isFinite(bgVal) && pt && typeof pt.target === "number" && Number.isFinite(pt.target) && (!bgUnit || !pt.unit || bgUnit === pt.unit)
          ? Number((bgVal - pt.target).toFixed(2))
          : undefined)
      : undefined;
  const deficitStr =
    typeof bg === "number"
      ? `baseline gap ${bg}`
      : bg && typeof bg === "object"
        ? `baseline ${bgVal ?? "?"}${bgUnitSuf}${bgGap != null ? `, gap_to_target=${bgGap}${bgUnit === "%" ? "%" : ""}` : ""}${bg.unit_cm_usd != null ? `, unit_cm=${fmtUsd(bg.unit_cm_usd, 2)}` : ""}`
        : mus?.summary || contradictionText || (sel.unit_cm_pct != null ? `baseline unit_cm_pct=${sel.unit_cm_pct}% below target` : "baseline fails current constraint box");

  const l1Rows = drawers.L1.length > 0
    ? drawers.L1.map((x) => `| **L1** | ${escapePipe(x)} |`)
    : [`| **L1** | ${obsDate} \`execution_handoff.v1.json\` snapshot verified (${counters.total_evidence_included} included evidence rows; \`anchor_sha256\` pinned). |`];
  const l2Rows = drawers.L2.length > 0
    ? drawers.L2.map((x) => `| **L2** | ${escapePipe(x)} |`)
    : [`| **L2** | N/A — external empirical benchmarks pinned in [unit-econ-receipt.json](./unit-econ-receipt.json) (correlation != causation). |`];
  const l3Rows = drawers.L3.length > 0
    ? drawers.L3.map((x) => `| **L3** | ${escapePipe(x)} |`)
    : [`| **L3** | Scoped baseline regime guard — no separate banned copy tokens recorded (${counters.total_adversarial_logged} adversarial challenges reviewed). |`];
  const l4Rows = drawers.L4.length > 0
    ? drawers.L4.map((x) => `| **L4** | ${escapePipe(x)} |`)
    : [`| **L4** | Unverified unlock-path economics & conversion for \`${escapePipe(sel.hypothesis_id || "H-001")}\`; routed to Phase 0 unlock probes and Section E gates. |`];
  const contestedRows = drawers.CONTESTED.map((x) => `| **[CONTESTED]** | ${escapePipe(x)} |`);

  const fmtBinding = (x) =>
    typeof x === "string" ? x : x && typeof x === "object" && x.constraint ? `${x.constraint}${x.operator || ""}${x.bound ?? ""}${x.unit || ""}` : JSON.stringify(x);

  const bcs = Array.isArray(env.boundary_conditions) && env.boundary_conditions.length > 0
    ? env.boundary_conditions
    : Array.isArray(mus?.binding_constraints) && mus.binding_constraints.length > 0
      ? mus.binding_constraints.map((c, idx) => ({ id: `BC-0${idx + 1}`, param: fmtBinding(c), valid_when: "Within relaxed bound (see B.2)", breaks_when: `Current bound ${fmtBinding(c)}`, step_impact: "Triggers baseline deficit" }))
      : [{ id: "BC-01", param: "baseline_constraint_box", valid_when: "At least one unlock path P1..Pk clears target", breaks_when: deficitStr, step_impact: "Negative baseline gap" }];

  const pcs = Array.isArray(env.preconditions) && env.preconditions.length > 0
    ? env.preconditions
    : [{ id: "PC-01", gate: "must_hold_before_spend", requirement: "Verify chosen unlock lever with written quotes / primary receipt (plus Gate L3-A if relaxing c_hard)", status: "unmet", verifiable_check: "Signed quote / test receipt with SHA-256" }];

  const ncs = Array.isArray(env.necessary_conditions) && env.necessary_conditions.length > 0
    ? env.necessary_conditions
    : [{ id: "NC-01", scope: channel, metric: "contribution_after_acquisition", op: ">=", baseline: sel.unit_cm_pct ?? 0, target: pt?.target ?? 15.0, unit: "%", why_irreplaceable: `Required inside scope "${channel}" to clear target profitability (${targetStr}).` }];

  const p0Tasks = [];
  pcs.slice(0, 3).forEach((pc, idx) => {
    const reqTxt = pc.requirement || pc.statement || pc.condition || "Verify precondition";
    p0Tasks.push({
      id: `P0-${idx + 1}`,
      action: `Verify precondition \`${escapePipe(pc.id || `PC-0${idx + 1}`)}\` (${escapePipe(pc.status || "unmet")}): ${escapePipe(reqTxt)}`,
      owner: "Owner + Agent",
      dod: escapePipe(pc.verifiable_check || pc.verification_check || pc.evidence_needed || "Primary receipt / quote logged with SHA-256 and exit 0 validation"),
      stop: `Pause scale spend if \`${escapePipe(pc.id || `PC-0${idx + 1}`)}\` remains unmet; switch to sibling unlock path or hold`,
    });
  });
  unlockPaths.slice(0, 2).forEach((p, idx) => {
    const pid = p.path_id || `P${idx + 1}`;
    p0Tasks.push({
      id: `P0-${p0Tasks.length + 1}`,
      action: `Execute cheapest \`first_unlock_probe\` for **${escapePipe(pid)}** (\`${escapePipe(p.difficulty_tier || "L2_structural")}\`): ${escapePipe(formatProbeCompact(p.first_unlock_probe))}`,
      owner: "Owner + Agent",
      dod: `Logged probe readout JSON (\`n\` + metric vs pass rule) for ${escapePipe(pid)} with SHA-256 receipt`,
      stop: `Pivot / switch to next unlock path if stop rule fires; zero production spend before Phase 0 sign-off`,
    });
  });
  if (p0Tasks.length < 2) {
    p0Tasks.push({
      id: `P0-${p0Tasks.length + 1}`,
      action: "Lock anchor & run multi-lever `solve_profit_envelope` / low-cost supplier & channel quotes for top minimal relaxation",
      owner: "Owner + Agent",
      dod: ">= 3 written primary quotes or test receipts logged with `validate_plan.mjs --tier deep --sweep-l3` exit 0",
      stop: "Keep Phase 1 LOCKED until >= 1 joint unlock path clears profit target; record Gate L3-A if relaxing c_hard",
    });
  }
  p0Tasks.push({
    id: `P0-${p0Tasks.length + 1}`,
    action: "Gate L3-A / Mode 2B Readiness Review: confirm unlocked precondition evidence (`L1`) and explicit Owner sign-off before unlocking Phase 1",
    owner: "Owner",
    dod: "Written sign-off flipping precondition status `unmet -> met` (+ `HUMAN_ANCHOR_AMENDMENT` if `c_hard` relaxed)",
    stop: "Hard Stop: Phase 1 live production/scale spend stays HARD-LOCKED until written Owner sign-off",
  });

  const openL4 = Array.isArray(handoff.open_l4_hypotheses) && handoff.open_l4_hypotheses.length > 0
    ? handoff.open_l4_hypotheses
    : [
        {
          id: "L4-UNLOCK-01",
          claim_id: (sel.claim_ids && sel.claim_ids[0]) || "CLM-001",
          statement: "Selected unlock path clears baseline deficit and achieves profit target on bounded probe",
          window_days: 14,
          min_sample_size: 30,
          baseline_or_control: `Baseline snapshot (${deficitStr})`,
          adopt_rule: `net_margin_pct >= ${pt?.target ?? 15.0}% AND all preconditions == met (n >= 30) -> Mode 2B promote`,
          iterate_rule: "gap closes >= 50% -> adjust bundle/channel levers & re-probe 7d",
          reject_rule: "gap closes < 50% OR compliance_block > 0 -> keep locked, pivot to next unlock path or park",
        },
      ];

  const triggerCount = Array.isArray(reopenTriggers?.triggers) ? reopenTriggers.triggers.length : 0;
  const legacyNote = verdict.status && verdict.status !== canonicalVerdict ? ` [legacy: \`${verdict.status}\`]` : "";
  const validUntil = addDaysIso(obsDate, 30);
  const compact = format !== "verbose";

  if (compact) {
    const cL1 = capDrawerRows(l1Rows, "L1", 2, true);
    const cL2 = capDrawerRows(l2Rows, "L2", 1, true);
    const cL4 = capDrawerRows(l4Rows, "L4", 1, true);
    const cP0 = pcs.slice(0, 2).map((pc, i) => ({
      id: `P0-${i + 1}`,
      action: `Verify \`${escapePipe(pc.id || `PC-0${i + 1}`)}\` (${escapePipe(pc.status || "unmet")}): ${escapePipe(pc.requirement || pc.statement || pc.condition || "precondition")}`,
      owner: "Owner",
      dod: escapePipe(pc.verifiable_check || pc.verification_check || pc.evidence_needed || "SHA-256 receipt"),
      stop: "Keep P1 locked if unmet",
    }));
    if (unlockPaths.length > 0) {
      const p0 = unlockPaths[0];
      cP0.push({ id: `P0-${cP0.length + 1}`, action: `Run ${escapePipe(p0.path_id || "P1")} probe: ${escapePipe(formatProbeCompact(p0.first_unlock_probe))}`, owner: "Owner", dod: "Probe JSON w/ n & SHA-256", stop: "Pivot path if stop fires" });
    }
    cP0.push({ id: `P0-${cP0.length + 1}`, action: "Gate L3-A sign-off before Phase 1", owner: "Owner", dod: "Written sign-off `met`", stop: "HARD-LOCKED until signed" });
    const cLines = [
      `> **Status: Conditional — Unlock Required** (${obsDate}, \`${canonicalVerdict}\`${legacyNote}; **[BASELINE DEFICIT — DO NOT SCALE DIRECTLY]**: ${escapePipe(deficitStr)} — scale spend **HARD-LOCKED**).`,
      `# ${escapePipe(title)} — Unlock Blueprint`,
      `> **Tier**: Deep (\`${escapePipe(channel)}\`, \`${escapePipe(normalizeMatrixStatus(sel.matrix_status || "viable_via_unlock"))}\`) | subagent (${counters.distinct_workers} subagents, ${counters.total_adversarial_logged} adversarial challenges, ${counters.fatal_count} fatal findings) | **Observation Date**: ${obsDate} | **valid_until**: ${validUntil} | **Canonical SSOT**: \`master-plan.md\` | **anchor_sha256**: \`${anchor.anchor_sha256}\` | **Gate 2**: \`${escapePipe(targetStr)}\` | **${credited} / ${target}** CSUs (**${banked}** banked for Mode-2) | **Tracker Sync**: not_bound | ${linkedFiles.map((f) => `[${f}](./${f})`).join(" ")}`,
      "## Section A · Ledger",
      "| Level | Fact / Date / Source |",
      "| :--- | :--- |",
      ...cL1,
      ...cL2,
      ...l3Rows,
      ...cL4,
      ...contestedRows,
      ...(mus && typeof mus === "object"
        ? [
            ...(contradictionText ? [`- **Contradiction Proof**: \`${escapePipe(contradictionText)}\``] : []),
            ...(Array.isArray(mus.evidence_ids) && mus.evidence_ids.length > 0
              ? [`- **Supporting Evidence**: ${mus.evidence_ids.map((x) => `\`${escapePipe(x)}\``).join(", ")}`]
              : []),
          ]
        : []),
      "## Section B · Envelope Framework",
      "### B.1.1 边界条件",
      "| ID | Param | Valid | Breaks |",
      "| :--- | :--- | :--- | :--- |",
      ...bcs.slice(0, 4).map((b, i) =>
        typeof b === "string"
          ? `| BC-0${i + 1} | — | Rule | ${escapePipe(b)} |`
          : `| ${escapePipe(b.id || `BC-0${i + 1}`)} | ${escapePipe(b.param || b.parameter || b.metric || b.name || "-")} | ${escapePipe(b.valid_when || "-")} | ${escapePipe(b.breaks_when || "-")} |`
      ),
      "### B.1.2 前置条件",
      "| ID | Requirement | Status | Check |",
      "| :--- | :--- | :--- | :--- |",
      ...pcs.slice(0, 4).map((pc, i) =>
        `| ${escapePipe(pc.id || `PC-0${i + 1}`)} | ${escapePipe(pc.requirement || pc.statement || pc.condition || "-")} | ${escapePipe(pc.status || "unmet")} | ${escapePipe(pc.verifiable_check || pc.verification_check || pc.evidence_needed || "SHA-256 receipt")} |`
      ),
      "### B.1.3 必要条件",
      "| ID | Scope | Metric | Base -> Target |",
      "| :--- | :--- | :--- | :--- |",
      ...ncs.slice(0, 4).map((nc, i) => {
        const u = String(nc.unit || "").trim();
        const uSuf = !u ? "" : u === "%" ? "%" : ` ${u}`;
        const bt = nc.target !== undefined ? `${nc.baseline ?? "?"} -> ${nc.op || ""} ${nc.target}${uSuf}` : escapePipe(nc.requirement || "-");
        return `| ${escapePipe(nc.id || `NC-0${i + 1}`)} | ${escapePipe(nc.scope || channel)} | ${escapePipe(nc.metric || nc.condition || nc.lever || nc.param || "-")} | ${escapePipe(bt)} |`;
      }),
      "### B.2 Unlock Paths",
      ...(unlockPaths.length > 0
        ? [
            "| Path | Tier | Levers (AND) | Profit | Cost/d | c_hard | Probe |",
            "| :--- | :--- | :--- | :--- | :--- | :--- | :--- |",
            ...unlockPaths.slice(0, 3).map((p, idx) => {
              const pid = p.path_id || `P${idx + 1}`;
              const ptitle = p.title || p.label || pid;
              const clauses = Array.isArray(p.clauses) ? p.clauses : Array.isArray(p.conditions) ? p.conditions : [];
              const peq = p.profit_equation ?? p.post_unlock_profit;
              const profitStr = typeof peq === "string"
                ? peq
                : peq && typeof peq === "object"
                  ? `${peq.net_margin_pct != null ? `${peq.net_margin_pct}%` : ""}${peq.unit_profit_usd != null ? ` (${fmtUsd(peq.unit_profit_usd, 2)})` : ""}${peq.monthly_profit_usd != null ? ` (${fmtUsd(peq.monthly_profit_usd)}/mo)` : ""}`.trim() || JSON.stringify(peq)
                  : "receipt";
              const ct = `${p.est_unlock_cost_usd != null ? fmtUsd(p.est_unlock_cost_usd) : "?"}/${p.est_unlock_days != null ? `${p.est_unlock_days}d` : "?"}`;
              const chIds = Array.isArray(p.violated_c_hard_ids) ? p.violated_c_hard_ids : Array.isArray(p.relaxed_c_hard_ids) ? p.relaxed_c_hard_ids : [];
              return `| **${escapePipe(pid)}** · ${escapePipe(ptitle)} | \`${escapePipe(p.difficulty_tier || "L2_structural")}\` | ${escapePipe(clauses.map(formatClauseCompact).join(" AND ") || "—")} | ${escapePipe(profitStr)} | ${escapePipe(ct)} | ${p.requires_c_hard_relaxation ? escapePipe(chIds.join(",") || "Yes") : "No"} | ${escapePipe(formatProbeCompact(p.first_unlock_probe))} |`;
            }),
          ]
        : []),
      ...(rawRelaxations.length > 0
        ? [
            "### Ranked Minimal Relaxations",
            "| Rank | Constraint | Delta | Note |",
            "| :--- | :--- | :--- | :--- |",
            ...rawRelaxations.slice(0, 4).map((r, idx) => {
              const row = formatRelaxationRow(r);
              return `| #${idx + 1} | ${escapePipe(row.constraint)} | ${escapePipe(row.delta)} | ${escapePipe(row.note)} |`;
            }),
          ]
        : unlockPaths.length === 0
          ? ["| Path | Tier | Levers | Profit |", "| :--- | :--- | :--- | :--- |", "| **P1** | `L3_resource_leap` | Run `solve_profit_envelope` | Pending |"]
          : []),
      "## Section C · SOP",
      "| Stage | Actions | Gate | Owner |",
      "| :--- | :--- | :--- | :--- |",
      "| S0 Lock | Pin anchor, deficit, `L3` | `validate_plan.mjs --tier deep --sweep-l3` exit 0 | Agent |",
      "| S1 Probe | Run `first_unlock_probe` + 6 ops gates | `L1` receipt + SHA-256 | Owner |",
      `| S2 Go-Live | **[LOCKED]** Mode 2B (${triggerCount} trig) → Rung-1 | Owner sign-off + n met | Owner |`,
      "## Section D · Tasks (`T0→T3`)",
      "### Phase 0 · Unlock Probes (`T0`)",
      "| ID | Action | Owner | Acceptance (DoD) | Stop / Pivot / Unlock |",
      "| :--- | :--- | :--- | :--- | :--- |",
      ...cP0.map((t) => `| **${t.id}** | ${t.action} | ${t.owner} | ${t.dod} | ${t.stop} |`),
      "### Phase 1 · Go-Live (`[LOCKED]`)",
      "| ID | Action | Owner | Acceptance (DoD) | Stop / Pivot / Unlock |",
      "| :--- | :--- | :--- | :--- | :--- |",
      `| **P1-1** | **[LOCKED]** Launch Rung-1 POC (\`T1\`) post-2B | Owner | \`status=met\` + HTTP 200 (or >=30 targets) | Halt on policy warn |`,
      `| **P1-2** | **[LOCKED]** Run ${openL4[0].window_days || 14}d (n>=${openL4[0].min_sample_size || 30}) vs baseline | Agent | \`poc-readout.json\` w/ n & SHA-256 | Halt at 50% budget |`,
      `| **P1-3** | **[LOCKED]** Log \`real_test_receipt\` or 2B Delta | Agent | JSON w/ SHA-256 & exit 0 | Pause scale; Gate L3-A |`,
      "*Tranches*: `T0 Probe`→`T1 Pilot`[LOCKED]→`T2 Expand`(marginal-EV reset)→`T3 Scale`.",
      "## Section E · L4 Verification",
      "| Hypothesis | Window | Baseline | Adopt / Unlock | Iterate | Pause / Pivot / Unlock |",
      "| :--- | :--- | :--- | :--- | :--- | :--- |",
      ...openL4.slice(0, 2).map(
        (h) => `| **${escapePipe(h.id || "L4-1")}**: ${escapePipe(h.statement)} | ${escapePipe(h.window_days || 14)}d (n>=${escapePipe(h.min_sample_size || 30)}) | ${escapePipe(h.baseline_or_control || "Baseline")} | ${escapePipe(h.adopt_rule)} | ${escapePipe(h.iterate_rule)} | ${escapePipe(h.reject_rule)} |`
      ),
      "",
    ];
    return cLines.join("\n");
  }

  const lines = [
    `> **Status: Conditional — Unlock Required** on ${obsDate} (verdict: \`${canonicalVerdict}\`${legacyNote}; **[BASELINE DEFICIT — DO NOT SCALE DIRECTLY]**: ${escapePipe(deficitStr)} — live production/scale spend is **HARD-LOCKED** until preconditions flip \`met\`).`,
    "",
    `# ${escapePipe(title)} — Conditional Viability & Profit-Unlock Blueprint`,
    "",
    `> **Tier & Escalation**: Deep (${escapePipe(verdict.tier || "DEEP_100")} | Conditional Unlock, channel: \`${escapePipe(channel)}\`, matrix: \`${escapePipe(normalizeMatrixStatus(sel.matrix_status || "viable_via_unlock"))}\`) | **Isolation**: subagent (${counters.distinct_workers} subagents, ${counters.total_adversarial_logged} adversarial challenges, ${counters.fatal_count} fatal findings)`,
    `> **Observation Date**: ${obsDate} | **Canonical SSOT**: \`master-plan.md\` (supersedes: none) | **anchor_sha256**: \`${anchor.anchor_sha256}\``,
    `> **Honest Baseline & Profit Target**: Target \`${escapePipe(targetStr)}\` | Current: **${escapePipe(deficitStr)}** | Priors: \`${verdict.priors_snapshot_hash || "none"}\``,
    `> **Tracker Sync**: not_bound | **3-File Kit**: ${linkedFiles.map((f) => `[${f}](./${f})`).join(" · ")}`,
    `> **Stage A Receipt**: status=\`${canonicalVerdict}\` | **${credited} / ${target}** CSUs credited (${verdict.revoked_csu ?? 0} revoked, ${verdict.raw_attempts ?? credited} raw attempts, ${verdict.barriers_completed ?? 0} barriers; **${banked}** banked for Mode-2 positive/negative reopen).`,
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
  ];

  if (mus && typeof mus === "object") {
    lines.push("### Quantitative Baseline Deficit Proof (MUS Witness)");
    if (mus.summary) lines.push(`- **Summary**: ${escapePipe(mus.summary)}`);
    if (Array.isArray(mus.binding_constraints) && mus.binding_constraints.length > 0) {
      lines.push(`- **Binding Constraints**: ${mus.binding_constraints.map((x) => `\`${escapePipe(fmtBinding(x))}\``).join(", ")}`);
    }
    if (contradictionText) lines.push(`- **Contradiction Proof**: \`${escapePipe(contradictionText)}\``);
    if (Array.isArray(mus.evidence_ids) && mus.evidence_ids.length > 0) {
      lines.push(`- **Supporting Evidence**: ${mus.evidence_ids.map((x) => `\`${escapePipe(x)}\``).join(", ")}`);
    }
    lines.push("");
  }

  lines.push(
    "---",
    "",
    "## Section B · Conditional Viability Envelope & Modular Framework",
    "",
    "### B.1.1 · 边界条件（Boundary Conditions — Regime & Inflection Points）",
    "",
    "| ID | Parameter / Regime | Valid When | Breaks When | Step Impact / Note |",
    "| :--- | :--- | :--- | :--- | :--- |",
    ...bcs.map((b, i) => {
      if (typeof b === "string") return `| \`BC-0${i + 1}\` | — | See rule | ${escapePipe(b)} | — |`;
      return `| \`${escapePipe(b.id || `BC-0${i + 1}`)}\` | ${escapePipe(b.param || b.parameter || b.metric || b.name || "-")} | ${escapePipe(b.valid_when || "-")} | ${escapePipe(b.breaks_when || "-")} | ${escapePipe(b.step_impact || b.note || "-")} |`;
    }),
    "",
    "### B.1.2 · 前置条件（Preconditions — Must Hold Before Spend）",
    "",
    "| ID | Gate | Precondition Requirement | Status | Verifiable Check |",
    "| :--- | :--- | :--- | :--- | :--- |",
    ...pcs.map((pc, i) =>
      `| \`${escapePipe(pc.id || `PC-0${i + 1}`)}\` | \`${escapePipe(pc.gate || "must_hold_before_spend")}\` | ${escapePipe(pc.requirement || pc.statement || pc.condition || "-")} | \`${escapePipe(pc.status || "unmet")}\` | ${escapePipe(pc.verifiable_check || pc.verification_check || pc.evidence_needed || "Primary receipt + SHA-256")} |`
    ),
    "",
    "### B.1.3 · 必要条件（Necessary Conditions — Mandatory Scope for Target Profit）",
    "",
    "| ID | Scope | Metric / Condition | Baseline -> Target | Rationale |",
    "| :--- | :--- | :--- | :--- | :--- |",
    ...ncs.map((nc, i) => {
      const u = String(nc.unit || "").trim();
      const uSuf = !u ? "" : u === "%" ? "%" : ` ${u}`;
      const bt = nc.target !== undefined ? `${nc.baseline ?? "?"} -> ${nc.op || ""} ${nc.target}${uSuf}` : escapePipe(nc.requirement || "-");
      return `| \`${escapePipe(nc.id || `NC-0${i + 1}`)}\` | \`${escapePipe(nc.scope || channel)}\` | \`${escapePipe(nc.metric || nc.condition || nc.lever || nc.param || "-")}\` | ${escapePipe(bt)} | ${escapePipe(nc.why_irreplaceable || nc.rationale || nc.note || "Irreplaceable in declared scope")} |`;
    }),
    "",
    "### B.2 · Multi-Path Sufficient Profit-Unlock Matrix (`OR` Across Paths · `AND` Inside Each Path)",
    ""
  );

  if (unlockPaths.length > 0) {
    lines.push(
      "| Path | Difficulty Tier | Joint AND-Bundled Levers | Post-Unlock Profit Math | Est. Cost / Time | `c_hard` Relax? | Precedent / Counter-Example | Cheapest First Unlock Probe |",
      "| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |"
    );
    unlockPaths.forEach((p, idx) => {
      const pid = p.path_id || `P${idx + 1}`;
      const ptitle = p.title || p.label || pid;
      const clauses = Array.isArray(p.clauses) ? p.clauses : Array.isArray(p.conditions) ? p.conditions : [];
      const leverStr = clauses.map(formatClauseCompact).join(" **AND** ") || "—";
      const peq = p.profit_equation ?? p.post_unlock_profit;
      const profitStr =
        typeof peq === "string"
          ? peq
          : peq && typeof peq === "object"
            ? `${peq.net_margin_pct != null ? `${peq.net_margin_pct}% net` : ""}${peq.unit_profit_usd != null ? ` (${fmtUsd(peq.unit_profit_usd, 2)}/unit)` : ""}${peq.monthly_profit_usd != null ? ` (${fmtUsd(peq.monthly_profit_usd)}/mo)` : ""}${peq.formula ? ` [${peq.formula}]` : ""}`.trim() || JSON.stringify(peq)
            : "See unit-econ-receipt.json";
      const ct = `${p.est_unlock_cost_usd != null ? fmtUsd(p.est_unlock_cost_usd) : "?"} / ${p.est_unlock_days != null ? `${p.est_unlock_days}d` : "?"}`;
      const chIds = Array.isArray(p.violated_c_hard_ids) ? p.violated_c_hard_ids : Array.isArray(p.relaxed_c_hard_ids) ? p.relaxed_c_hard_ids : [];
      const chStr = p.requires_c_hard_relaxation ? `Yes (${chIds.join(", ") || "Gate L3-A"})` : "No";
      lines.push(
        `| **${escapePipe(pid)}** · ${escapePipe(ptitle)} | \`${escapePipe(p.difficulty_tier || "L2_structural")}\` | ${escapePipe(leverStr)} | ${escapePipe(profitStr)} | ${escapePipe(ct)} | ${escapePipe(chStr)} | ${escapePipe(p.precedent_or_counterexample || "Unverified (bump +1)")} | ${escapePipe(formatProbeCompact(p.first_unlock_probe))} |`
      );
    });
    lines.push("");
  }

  if (rawRelaxations.length > 0) {
    lines.push(
      "### Ranked Minimal Relaxations (1D MUS Witness — Requires Explicit Anchor Amendment if `c_hard`)",
      "",
      "| Rank | Constraint to Relax | Required Delta | Unlocked Viability Note |",
      "| :--- | :--- | :--- | :--- |",
      ...rawRelaxations.map((r, idx) => {
        const row = formatRelaxationRow(r);
        return `| #${idx + 1} | ${escapePipe(row.constraint)} | ${escapePipe(row.delta)} | ${escapePipe(row.note)} |`;
      }),
      ""
    );
  } else if (unlockPaths.length === 0) {
    lines.push(
      "| Path | Difficulty Tier | Joint AND-Bundled Levers | Post-Unlock Profit Math |",
      "| :--- | :--- | :--- | :--- |",
      "| **P1** *(pending solver)* | `L3_resource_leap` | Run `solve_profit_envelope` to populate quantified joint levers | Pending receipt |",
      ""
    );
  }

  lines.push(
    "### B.3 · Mechanism Modules (Unlock-First Architecture)",
    `- **Module 1 · Cheap Unlock Probe Engine**: Tests unmet preconditions (\`${pcs.length}\` item(s)) via reversible Phase 0 probes in [execution-kit.md](./execution-kit.md) before locking capital. *Boundary*: zero bulk PO or full-scale ad spend while locked. *Cost of omission*: burning capital directly on negative baseline math.`,
    `- **Module 2 · Pinned Profit-Equation Guardrail**: Anchors every unlock path to [unit-econ-receipt.json](./unit-econ-receipt.json) (\`target: ${escapePipe(targetStr)}\`, not \`0%\` breakeven). *Boundary*: re-solve whenever quote/tariff/CAC moves > 10%. *Cost of omission*: mistaking breakeven for real profit.`,
    `- **Module 3 · Bidirectional Mode-2 Promotion & Protection**: Binds ${triggerCount} reopen trigger(s) — \`precondition_unlocked\` promotes this blueprint to active execution via Mode 2B once Phase 0 verifies \`L1\` proof; \`conflict_breach\` pauses impacted tasks cleanly. *Cost of omission*: permanent burial of unlockable ideas OR runaway losses.`,
    "",
    "---",
    "",
    "## Section C · Two-Stage Unlock-to-Launch SOP Pipeline",
    "",
    "| Stage | Objective | Standard Inputs | Key Actions | Hard Quality Gate | Owner / Agent Split |",
    "| :--- | :--- | :--- | :--- | :--- | :--- |",
    "| **Stage 0 · Lock Deficit** | Seal baseline & scoped `L3` | `execution_handoff.v1.json`, `unit-econ-receipt.json` | Pin `anchor_sha256`, honest deficit, and active `L3` guards (excluding `unlocked_by_evidence`) | `validate_plan.mjs --tier deep --workspace . --sweep-l3` exits `0` | Agent + Owner |",
    "| **Stage 1 · Unlock Probes** | Test cheapest `first_unlock_probe` | Phase 0 table, `execution-kit.md` probe assets | Collect written quotes, licensing checks, or bounded demand signals for `P1/P2/P3` | Primary `L1` receipt + SHA-256 logged for each targeted precondition | Owner + Agent |",
    "| **Stage 2 · Precondition Gate** | Verify unlock & `c_hard` auth | Probe readouts, profit receipt | Confirm chosen path clears target profit (`net_margin >= target`); run Gate L3-A if relaxing `c_hard` | All `must_hold_before_spend` flip `met` + written Owner approval | Owner approval |",
    "| **Stage 3 · Post-Unlock Go-Live** | **[LOCKED]** Execute bounded POC | Mode 2B promoted plan, `reopen_triggers.json` | Activate Phase 1 DAG only after Stage 2 passes; emit `poc-readout.json` | Sample `n` met; explicit Section E Unlock/Iterate/Park decision | Owner + Agent |",
    "",
    "---",
    "",
    "## Section D · Rolling Phased Task List (Unlock-First DAG)",
    "",
    "### Phase 0 · Condition-Unlock POC Ladder (`EXECUTABLE NOW` — Cheap Reversible Probes)",
    "",
    "| ID | Action / Deliverable | Owner / Agent | Acceptance Criteria (DoD) | Stop / Pivot / Unlock Rule |",
    "| :--- | :--- | :--- | :--- | :--- |",
    ...p0Tasks.map((t) => `| **${escapePipe(t.id)}** | ${escapePipe(t.action)} | ${escapePipe(t.owner)} | ${escapePipe(t.dod)} | ${escapePipe(t.stop)} |`),
    "",
    "### Phase 1 · Post-Unlock Go-Live DAG (`[LOCKED — HARD-LOCKED Pending Phase 0 Preconditions & Owner Sign-Off]`)",
    "",
    "| ID | Action / Deliverable | Owner / Agent | Acceptance Criteria (DoD) | Stop / Pivot / Unlock Rule |",
    "| :--- | :--- | :--- | :--- | :--- |",
    `| **P1-1** | **[LOCKED]** After Mode 2B confirms preconditions \`met\`, publish minimal Rung-1 live POC assets from [execution-kit.md](./execution-kit.md) | Owner + Agent | Precondition receipt \`status=met\` + live endpoint HTTP 200 (or >= 30 seeded targets queued) | Hard Stop: do not launch until Phase 0 clears; pause immediately on policy warning |`,
    `| **P1-2** | **[LOCKED]** Run pre-registered Rung-1 observation window (${openL4[0].window_days || 14}d, n >= ${openL4[0].min_sample_size || 30}) vs baseline | Agent + Owner | \`poc-readout.json\` with sample \`n\`, post-unlock margin, and Section E verdict | Halt spend at 50% budget if readout misses threshold by > 50%; pivot to sibling path |`,
    `| **P1-3** | **[LOCKED]** Record live \`real_test_receipt\` (\`validated_outcome\`) or emit 4-line Mode-2 Delta via \`reopen_triggers.json\` | Agent | Outcome JSON committed with \`artifact_sha256\` and validator exit 0 | Pause before any irreversible rollback or scale PO; invoke Gate L3-A if core thesis shifts |`,
    "",
    "*Phase 2–3 (Coarse Milestones — LOCKED until Phase 1 passes Section E Adopt gate):* Scale to Rung-2 mini-pilot / initial production batch with updated `unit-econ-receipt.json`; retire superseded `L3` guard tokens as `unlocked_by_evidence`.",
    "",
    "---",
    "",
    "## Section E · L4 Condition-Unlock & Causal Verification Table",
    "",
    "| Hypothesis / Unlock Gate | Observation Window | Primary Metric + Baseline / Control Method | Adopt / Unlock Threshold | Iterate Condition | Pause / Pivot / Unlock Trigger |",
    "| :--- | :--- | :--- | :--- | :--- | :--- |",
    ...openL4.map(
      (h) =>
        `| **${escapePipe(h.id || "L4-1")}** (${escapePipe(h.claim_id || "CLM")}): ${escapePipe(h.statement)} | ${escapePipe(h.window_days || 14)} days (n >= ${escapePipe(h.min_sample_size || 30)}) | ${escapePipe(h.baseline_or_control || "Baseline deficit snapshot")} | ${escapePipe(h.adopt_rule)} | ${escapePipe(h.iterate_rule)} | ${escapePipe(h.reject_rule)} |`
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
  );
  return lines.join("\n");
}

function buildActiveMasterPlan({ handoff, counters, drawers, obsDate, linkedFiles, reopenTriggers, format = "compact" }) {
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
  const validUntil = addDaysIso(obsDate, 30);

  if (format !== "verbose") {
    const cL1 = capDrawerRows(l1Rows, "L1", 2, true);
    const cL2 = capDrawerRows(l2Rows, "L2", 1, true);
    const cL4 = capDrawerRows(l4Rows, "L4", 1, true);
    const cP0 = customTasks
      ? p0Rows.slice(0, 3)
      : [
          { id: "P0-1", action: `Lock \`${escapePipe(sel.hypothesis_id || "H-001")}\`, check [unit-econ-receipt.json](./unit-econ-receipt.json) & zero \`L3\` in [execution-kit.md](./execution-kit.md)`, owner: "Agent", dod: "`validate_plan.mjs --tier deep --sweep-l3` exit 0", stop: "Halt on L3 residual or drift" },
          { id: "P0-2", action: `Run Rung-0 quotes, 6 ops-readiness slots & 90d calendar blackout check (\`${escapePipe(channel)}\`)`, owner: "Owner", dod: ">=3 written quotes w/ SHA-256", stop: "Freeze P1 if cost >15% or blocked" },
          { id: "P0-3", action: "Approve Rung-1 budget cap & stop rule before external spend", owner: "Owner", dod: "Written sign-off <= min_cash_usd", stop: "Hard Stop: zero spend pre-sign-off" },
        ];
    const cP1 = customTasks
      ? p1Rows.slice(0, 3)
      : [
          { id: "P1-1", action: "Publish minimal Rung-1 POC assets w/ baseline telemetry", owner: "Owner", dod: "HTTP 200 or >=30 targets queued", stop: "Pause on policy warning/403" },
          { id: "P1-2", action: `Run ${openL4[0].window_days || 14}d POC (n>=${openL4[0].min_sample_size || 30}) vs control baseline`, owner: "Agent", dod: "`poc-readout.json` w/ n & verdict", stop: "Halt at 50% budget if <50% floor" },
          { id: "P1-3", action: "Record `real_test_receipt` or emit Mode-2 Delta", owner: "Agent", dod: "JSON w/ SHA-256 & exit 0", stop: "Pause scale PO; Gate L3-A if broken" },
        ];
    const cWall = isWall
      ? `> **${verdict.status}**: **${credited} / ${target}** CSUs; **${banked} rounds banked for Mode-2**.`
      : `> **Stage A**: \`${verdict.status}\` | **${credited} / ${target}** CSUs (**${banked}** banked for Mode-2).`;
    return [
      `# ${escapePipe(title)} — Master Plan`,
      `> **Tier**: Deep (\`${escapePipe(channel)}\`, \`${escapePipe(sel.matrix_status || verdict.status)}\`) | subagent (${counters.distinct_workers} subagents, ${counters.total_adversarial_logged} adversarial challenges, ${counters.fatal_count} fatal findings) | **Observation Date**: ${obsDate} | **valid_until**: ${validUntil} | **Canonical SSOT**: \`master-plan.md\` | **anchor_sha256**: \`${anchor.anchor_sha256}\` | **Gate 2**: \`${escapePipe(sel.hypothesis_id || "H-001")}\` | **Tracker Sync**: not_bound | ${linkedFiles.map((f) => `[${f}](./${f})`).join(" ")}`,
      cWall,
      "## Section A · Ledger",
      "| Level | Fact / Date / Source |",
      "| :--- | :--- |",
      ...cL1,
      ...cL2,
      ...l3Rows,
      ...cL4,
      ...contestedRows,
      "## Section B · Framework",
      `- **M1 Positioning**: locks \`${escapePipe(sel.hypothesis_id || "H-001")}\` (${(anchor.c_hard || []).length} \`c_hard\`) — prevents \`L3\` drift.`,
      `- **M2 Unit Econ**: pins [unit-econ-receipt.json](./unit-econ-receipt.json) (priors \`${verdict.priors_snapshot_hash || "none"}\`); re-solve on >10–15% shift.`,
      `- **M3 Staged POC**: Rung-0 quotes, 6 ops gates & blackouts before Rung-1 ([execution-kit.md](./execution-kit.md), ${triggerCount} trig).`,
      `- **M4 Mode-2 Reopen**: 3-way probe (${banked} banked CSUs); pauses before live rollbacks.`,
      "## Section C · SOP",
      "| Stage | Actions | Gate | Owner |",
      "| :--- | :--- | :--- | :--- |",
      "| S0 Lock | Verify anchor, counters, zero `L3` | `validate_plan.mjs --tier deep --sweep-l3` exit 0 | Agent |",
      "| S1 Rung-0 | Quotes, 6 ops gates, blackouts | >=3 quotes, 0 blocked red lines | Owner |",
      "| S2 Rung-1 | Run `T1` POC vs baseline | n met; `poc-readout.json` SHA-256 | Owner |",
      "| S3 Decide | Apply Sec E; `real_test_receipt` | Verdict logged; rollback approved | Owner |",
      "## Section D · Tasks (`T0→T3`)",
      "### Phase 0 · Prerequisites (`T0`)",
      "| ID | Action | Owner | Acceptance (DoD) | Stop / Rollback |",
      "| :--- | :--- | :--- | :--- | :--- |",
      ...cP0.map((t) => `| **${escapePipe(t.id)}** | ${escapePipe(t.action)} | ${escapePipe(t.owner)} | ${escapePipe(t.dod)} | ${escapePipe(t.stop)} |`),
      "### Phase 1 · Minimal POC (`T1`)",
      "| ID | Action | Owner | Acceptance (DoD) | Stop / Rollback |",
      "| :--- | :--- | :--- | :--- | :--- |",
      ...cP1.map((t) => `| **${escapePipe(t.id)}** | ${escapePipe(t.action)} | ${escapePipe(t.owner)} | ${escapePipe(t.dod)} | ${escapePipe(t.stop)} |`),
      "*Tranches*: `T0 Probe`→`T1 Pilot`→`T2 Expand`(marginal-EV reset)→`T3 Scale` (`--format verbose` for full text).",
      "## Section E · L4 Verification",
      "| Hypothesis | Window | Baseline | Adopt | Iterate | Reject / Kill |",
      "| :--- | :--- | :--- | :--- | :--- | :--- |",
      ...openL4.slice(0, 2).map(
        (h) => `| **${escapePipe(h.id || "L4-1")}**: ${escapePipe(h.statement)} | ${escapePipe(h.window_days || 14)}d (n>=${escapePipe(h.min_sample_size || 30)}) | ${escapePipe(h.baseline_or_control || "Control baseline")} | ${escapePipe(h.adopt_rule)} | ${escapePipe(h.iterate_rule)} | ${escapePipe(h.reject_rule)} |`
      ),
      "",
    ].join("\n");
  }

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

function buildExecutionKit({ handoff, counters, drawers, obsDate, isKilled, isUnlock, canonicalVerdict, qaAdjustments, reopenTriggers }) {
  const verdict = handoff.stage_a_verdict || {};
  const sel = handoff.selected_hypothesis || {};
  const kit = handoff.kit_sections && typeof handoff.kit_sections === "object" ? handoff.kit_sections : {};
  const channel = sel.channel_profile || "generic_custom";

  if (isKilled) {
    const isProhibited = canonicalVerdict === "hard_prohibited";
    return [
      `> **Status: Terminated / Archived** on ${obsDate} — Stage A verdict is \`${canonicalVerdict}\`. Wind-down only; zero live launch steps.`,
      "",
      `# ${escapePipe(handoff.project_id || "Project")} — ${isProhibited ? "Prohibition Wind-Down & Lawful Scope Kit" : "Retirement & Wind-Down Kit"}`,
      "",
      `Linked hub: [master-plan.md](./master-plan.md) · Quantitative receipt: [unit-econ-receipt.json](./unit-econ-receipt.json)`,
      "",
      "## 1. Boundary-Scoped Anti-Regression Exclusions (`L3`)",
      ...(drawers.L3.length > 0 ? drawers.L3.map((x) => `- **L3**: ${x}`) : ["- None extracted."]),
      "",
      isProhibited ? "## 2. Compliant Wind-Down & Adjacent Lawful Exploration" : "## 2. Safe Wind-Down Steps",
      kit.relaxation_probes
        ? String(kit.relaxation_probes).trim()
        : isProhibited
          ? "- Stop all work inside the prohibited scope immediately; do not attempt evasion or workarounds.\n- If exploring the lawful adjacent scope listed in [master-plan.md](./master-plan.md), open a fresh anchored run."
          : "- Archive active drafts and cancel unstarted tasks; record owner sign-off.\n- To restart later, open a fresh anchored discovery run.",
      "",
    ].join("\n");
  }

  if (isUnlock) {
    const env = handoff.condition_envelope ?? verdict.condition_envelope ?? {};
    const unlockPaths = Array.isArray(env.sufficient_unlock_paths)
      ? env.sufficient_unlock_paths
      : Array.isArray(handoff.sufficient_unlock_paths)
        ? handoff.sufficient_unlock_paths
        : [];
    return [
      `> **Status: Conditional — Unlock Required** on ${obsDate} — **[BASELINE DEFICIT — DO NOT SCALE DIRECTLY]**. Execute Phase 0 low-cost unlock probes below; Phase 1+ production spend is **HARD-LOCKED** until preconditions flip \`met\`.`,
      "",
      `# ${escapePipe(sel.title || handoff.project_id || "Project")} — Condition-Unlock Probe & Action Kit`,
      "",
      `> **Hub**: [master-plan.md](./master-plan.md) · **Economics Receipt**: [unit-econ-receipt.json](./unit-econ-receipt.json) · **Channel Profile**: \`${escapePipe(channel)}\` · **anchor_sha256**: \`${handoff.anchor_contract?.anchor_sha256 || ""}\``,
      "",
      "---",
      "",
      "## 1. Scoped Anti-Regression Guards (`L3` — Active Until Unlocked by Evidence)",
      ...(drawers.L3.length > 0 ? drawers.L3.map((x) => `- **L3**: ${x}`) : ["- No active banned copy tokens recorded."]),
      "",
      "---",
      "",
      "## 2. Copy-Paste Precondition & Unlock Probe Assets (Phase 0 — Executable Now)",
      kit.unlock_probes
        ? String(kit.unlock_probes).trim()
        : kit.relaxation_probes
          ? String(kit.relaxation_probes).trim()
          : [
              ...(unlockPaths.length > 0
                ? unlockPaths.map(
                    (p, idx) =>
                      `- **${escapePipe(p.path_id || `P${idx + 1}`)}** (\`${escapePipe(p.difficulty_tier || "L2_structural")}\`): ${escapePipe(formatProbeCompact(p.first_unlock_probe))}`
                  )
                : ["- Send copy-paste RFQ / spec-sheet inquiry to >= 3 independent suppliers targeting the minimal relaxation cost/MOQ bound."]),
              "- Request written compliance / licensing / partnership confirmation with effective date & SHA-256 receipt.",
              "- Prepare bounded offer/pricing smoke test (zero inventory PO) to measure unlocked conversion & unit economics.",
            ].join("\n"),
      "",
      "---",
      "",
      "## 3. Cheapest-First 3-Rung Condition-Unlock POC Ladder",
      "| Rung | Budget Cap | Gate Status | Probe Action | PASS (Unlock) | ITERATE | PAUSE / SWITCH PATH |",
      "| :--- | :--- | :--- | :--- | :--- | :--- | :--- |",
      "| **Rung 0** | `$0–$50` | **OPEN NOW** | Quotes, MOQ negotiation, licensing/policy slot check, weight/spec trim | Written `L1` proof clears precondition bound | Within 15% of bound -> negotiate / revise bundle | Bound missed -> pivot to next `P1/P2/P3` path |",
      "| **Rung 1** | `$50–$300` | **OPEN AFTER RUNG 0** | Pre-order / LOI / sample / outreach check on *unlocked* offer | Clears Section E unlock threshold (`n >= 30`) | Closes >= 50% of deficit -> 1 tweak & re-probe | Closes < 50% -> hold locked & switch path |",
      "| **Rung 2** | `$1,000–$3,000` | **[LOCKED]** | Post-unlock mini-pilot batch (Mode 2B promoted) | Live net margin `>= target` & SLA met | Minor ops defect -> patch SOP | Negative CM -> freeze scale & trigger Mode 2 |",
      "",
      "---",
      "",
      "## 4. Carried-Forward Owner Q&A Execution Adjustments",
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
      "## 5. Bidirectional Mode-2 Reopen Triggers (`precondition_unlocked` & `conflict_breach`)",
      ...(Array.isArray(reopenTriggers?.triggers) && reopenTriggers.triggers.length > 0
        ? [
            "| Trigger ID | Direction | Metric & Threshold | Min Sample / Window | Blast Radius | Budget | Source Claims |",
            "| :--- | :--- | :--- | :--- | :--- | :--- | :--- |",
            ...reopenTriggers.triggers.map(
              (t) =>
                `| \`${escapePipe(t.trigger_id)}\` | \`${escapePipe(t.direction || "conflict_breach")}\` | \`${escapePipe(t.metric)} ${escapePipe(t.operator)} ${escapePipe(t.threshold)}\` | n >= ${escapePipe(t.min_sample_size ?? "-")} / ${escapePipe(t.window_days ?? "-")}d | \`${escapePipe(t.blast_radius_level)}\` | ${escapePipe(t.pdl_reentry_budget_csu ?? 5)} CSU | ${(t.source_claim_ids || []).map((c) => `\`${escapePipe(c)}\``).join(", ")} |`
            ),
          ]
        : ["- When a Phase 0 quote, license, or demand probe clears an unmet precondition, trigger **Mode 2B (Positive Precondition Unlock)** per `references/conflict-reopen.md` to promote Phase 1 without rebuilding from scratch."]),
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
    "## 6. Mode-2 Live Reopen Triggers Summary (Bidirectional)",
    ...(Array.isArray(reopenTriggers?.triggers) && reopenTriggers.triggers.length > 0
      ? [
          "| Trigger ID | Direction | Metric & Threshold | Unlock Target | Min Sample / Window | Blast Radius | Banked Budget | Source Claims |",
          "| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |",
          ...reopenTriggers.triggers.map((t) => {
            const uTarget = [t.unlocks_path_id, t.target_precondition_id].filter(Boolean).join(" → ") || "—";
            return `| \`${escapePipe(t.trigger_id)}\` | \`${escapePipe(t.direction || "conflict_breach")}\` | \`${escapePipe(t.metric)} ${escapePipe(t.operator)} ${escapePipe(t.threshold)}\` | ${escapePipe(uTarget)} | n >= ${escapePipe(t.min_sample_size ?? "-")} / ${escapePipe(t.window_days ?? "-")}d | \`${escapePipe(t.blast_radius_level)}\` | ${escapePipe(t.pdl_reentry_budget_csu ?? 5)} CSU | ${(t.source_claim_ids || []).map((c) => `\`${escapePipe(c)}\``).join(", ")} |`;
          }),
        ]
      : ["- No explicit `reopen_triggers.json` bound; apply standard Mode-2 3-way probe (`references/conflict-reopen.md`)."]),
    "",
  ];
  return lines.join("\n");
}

export function compileHandoffBundle(handoffPath, outDir, { validate = true, format = "compact" } = {}) {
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

  const { data: contract } = loadVendoredContract();
  const obsDate = isoDateOnly(handoff.generated_at);
  const canonicalVerdict = normalizeVerdictStatus(handoff.stage_a_verdict?.status, contract);
  const isKilled = KILLED_STATUSES.has(canonicalVerdict);
  const isUnlock = UNLOCK_STATUSES.has(canonicalVerdict);
  const mergedTokens = [
    ...(Array.isArray(handoff.l3_banned_tokens) ? handoff.l3_banned_tokens : []),
    ...(Array.isArray(handoff.scoped_l3_tokens) ? handoff.scoped_l3_tokens : []),
  ];
  const drawers = projectDrawers(claims, evidence, mergedTokens, obsDate);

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
    ? buildKilledMasterPlan({ handoff, counters: preCheck.counters, drawers, obsDate, linkedFiles, canonicalVerdict })
    : isUnlock
      ? buildConditionalUnlockMasterPlan({ handoff, counters: preCheck.counters, drawers, obsDate, linkedFiles, reopenTriggers, canonicalVerdict, format })
      : buildActiveMasterPlan({ handoff, counters: preCheck.counters, drawers, obsDate, linkedFiles, reopenTriggers, format });
  const kitMd = buildExecutionKit({
    handoff,
    counters: preCheck.counters,
    drawers,
    obsDate,
    isKilled,
    isUnlock,
    canonicalVerdict,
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
      mode: isKilled ? "terminated_brief" : isUnlock ? "conditional_unlock" : "deep_ssot_kit",
      ok: res.ok,
      stats: res.stats,
      workspaceAudit: res.workspaceAudit,
      handoffAudit: res.handoffAudit,
    };
  }

  const uniqErrors = [...new Set(errors)];
  return {
    ok: uniqErrors.length === 0,
    verdictStatus: canonicalVerdict,
    rawVerdictStatus: handoff.stage_a_verdict?.status || null,
    isKilled,
    isUnlockRequired: isUnlock,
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
  let format = "compact";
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
    } else if (a === "--format") {
      if (i + 1 >= argv.length) throw new Error("Missing value after --format");
      format = argv[++i];
      if (format !== "compact" && format !== "verbose") throw new Error(`Invalid --format "${format}" (expected compact|verbose)`);
    } else if (a.startsWith("--format=")) {
      format = a.slice("--format=".length);
      if (format !== "compact" && format !== "verbose") throw new Error(`Invalid --format "${format}" (expected compact|verbose)`);
    } else if (a.startsWith("-")) {
      throw new Error(`Unknown flag: ${a}`);
    } else if (!handoffPath) {
      handoffPath = a;
    } else {
      throw new Error(`Unexpected extra positional argument: ${a}`);
    }
  }
  return { help, handoffPath, outDir, validate, format };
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
  const result = compileHandoffBundle(parsed.handoffPath, parsed.outDir, { validate: parsed.validate, format: parsed.format });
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
