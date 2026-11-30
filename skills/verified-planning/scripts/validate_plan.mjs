#!/usr/bin/env node
/**
 * Structural quality gate for verified-planning SSOT deliverables.
 * Usage:
 *   node validate_plan.mjs <plan.md> [--tier lite|standard|deep]
 *   node validate_plan.mjs --tier=deep <plan.md>
 */

import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const VALID_TIERS = ["lite", "standard", "deep"];

// Stub / placeholder cells (rejected in L1-L4 ledger, SOP gates, and Acceptance cells)
const STUB_CELL = /^(?:待补充|待定|暂定|待确认|无|空|略|tbd|todo|n\/a|na|none|null|ok|-+|--+|—+|\.{2,})$/i;

// Hollow / non-observable acceptance cells (checked ONLY inside Acceptance/DoD columns)
const HOLLOW_EXACT = /^(?:已完成|完成|已优化|优化完成|已完成优化|效果良好|基本完成|正常上线|表现良好|测试通过|上线成功|按期交付|按期完成|确保正常上线|确保功能正常|确保可用|提升用户体验|改善体验|提升质量|提升效率|已解决|无问题|待补充|待定|暂定|待确认|无|tbd|todo|n\/a|na|none|done|completed|finished|improved|looks good|works well|works as expected|passed|ok|complete refactor|complete migration|complete task|successfully deployed|successfully deployed and verified|ensure it works properly|-+|--+|—+)$/i;
const HOLLOW_COMPOSITE = /^(?:(?:已完成优化|已完成|完成|已优化|优化完成|效果良好|基本完成|正常上线|表现良好|测试通过|并上线|无问题|无报错|按期交付|按期完成|提升用户体验|确保(?:正常|功能正常|上线|可用)|done|completed|improved|works well|works as expected|looks good|successfully deployed|and verified)[，,。.;；!！、\s]*)+$/i;
const VAGUE_OUTCOME_PHRASE = /^(?:确保.{0,8}(?:正常|上线|可用|稳定)|提升.{0,10}(?:用户体验|体验|质量|效率|性能)|按期(?:交付|完成|上线)|ensure\s+(?:it\s+)?works(?:\s+properly)?|successfully\s+(?:deployed|launched|completed)(?:\s+and\s+verified)?|complete\s+(?:the\s+)?(?:refactor|migration|task|work))$/i;

// High-risk compliance / ban / migration / legal / privacy / supplement keywords
const HIGH_RISK_KEYWORDS = /(?:封号|禁词|受限行业|受限品|合规红线|合规资质|违禁|限流|广告审核|私信引流|健康补剂|保健品|膳食营养|功效宣称|功效卖点|\bfda\b|生产迁移|线上迁移|数据库迁移|专利风险|隐私合规|支付通道|医疗宣称|法律风险|\bban\s+risk\b|\baccount\s+suspension\b|\bpolicy\s+violation\b|\bregulated\s+goods\b|\brestricted\s+category\b|\bsupplements?\b|\bhealth\s+claims?\b|\bmedical\s+claims?\b|\bproduction\s+migration\b|\bgdpr\b|\bhipaa\b|\bprivacy\s+compliance\b|\bpayment\s+compliance\b)/i;
const NEGATED_RISK_CLAUSE = /(?:无|不涉及|不含|并非|排除|不触碰|不在范围|范围外|非目标|跳过|\bno\b|\bnot\b|\bwithout\b|\bzero\b|\bout\s+of\s+scope\b|\bexcluded?\b|\bnon-goal\b|\bnon-|\bskip(?:ped|ping)?\b|\bexempt\b)/i;
const EXCLUSION_HEADING = /^#{1,4}\s+.*(?:exclusions?|non-?goals?|out\s+of\s+scope|非目标|不在范围|范围外|排除项)/i;
const DRAFT_BANNER_RE = /DRAFT\s*\/\s*UNVERIFIED/i;
const DRAFT_BANNER_NEGATED = /(?:(?:并非|不是|非)\s*|not\s+|no\s+longer\s+)DRAFT\s*\/\s*UNVERIFIED/i;

// Tech-layer false positive guard for L1-L4 evidence detection (e.g. "CPU L1 cache", "L3 BGP")
const TECH_LAYER_NOISE = /\bL[1-4]\s+(?:cache|switch|router|bgp|tcp|udp|load\s+balancer|network|protocol|forwarding|vlan)\b/i;

function stripLeadingFrontmatter(md) {
  const m = md.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!m) return md;
  const lines = m[1].split(/\r?\n/);
  let yamlKeyCount = 0;
  let allowTopLevelSeq = false;
  for (const line of lines) {
    if (!line.trim()) continue;
    // Reject Markdown H2+ headings or table lines
    if (/^(?:#{2,6}\s+|\|)/.test(line)) return md;
    if (/^[a-zA-Z0-9_-]+\s*:/.test(line)) {
      yamlKeyCount++;
      // Only allow column-0 "- item" YAML sequence lines immediately under a block-empty key ("tags:")
      allowTopLevelSeq = /^[a-zA-Z0-9_-]+\s*:\s*(?:#.*)?$/.test(line);
    } else if (/^[ \t]+\S/.test(line) || /^#(?!#)/.test(line)) {
      continue;
    } else if (allowTopLevelSeq && /^-\s+/.test(line)) {
      continue;
    } else {
      return md;
    }
  }
  if (yamlKeyCount === 0) return md;
  return md.slice(m[0].length);
}

/**
 * CommonMark line-by-line fenced code block stripper.
 */
export function stripFencedCodeBlocks(md) {
  const lines = md.split(/\r?\n/);
  const out = [];
  let inFence = false;
  let fenceChar = "";
  let fenceLen = 0;

  for (const line of lines) {
    if (!inFence) {
      const m = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
      if (m) {
        const marker = m[1];
        const info = m[2] || "";
        if (marker[0] === "`" && info.includes("`")) {
          out.push(line);
          continue;
        }
        inFence = true;
        fenceChar = marker[0];
        fenceLen = marker.length;
        continue;
      }
      out.push(line);
    } else {
      const closeRe = new RegExp(`^ {0,3}${fenceChar}{${fenceLen},}[ \\t]*$`);
      if (closeRe.test(line)) {
        inFence = false;
        fenceChar = "";
        fenceLen = 0;
      }
    }
  }
  return out.join("\n");
}

/**
 * Pipe-aware GFM table row splitter: respects backslash-escaped pipes (\|) and inline code spans (`a | b`).
 */
export function splitTableRow(line) {
  const trimmed = line.trim();
  const cells = [];
  let current = "";
  let inCodeTicks = 0;
  let unescapedPipeCount = 0;

  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === "`") {
      let run = 1;
      while (i + run < trimmed.length && trimmed[i + run] === "`") run++;
      if (inCodeTicks === 0) inCodeTicks = run;
      else if (inCodeTicks === run) inCodeTicks = 0;
      current += trimmed.slice(i, i + run);
      i += run - 1;
      continue;
    }
    if (inCodeTicks === 0 && ch === "\\" && trimmed[i + 1] === "|") {
      current += "|";
      i++;
      continue;
    }
    if (inCodeTicks === 0 && ch === "|") {
      unescapedPipeCount++;
      cells.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  if (unescapedPipeCount === 0) return null;

  if (trimmed.startsWith("|") && cells.length > 0 && cells[0] === "") cells.shift();
  if (/(?<!\\)\|\s*$/.test(trimmed) && cells.length > 0 && cells[cells.length - 1] === "") cells.pop();
  return cells;
}

function isGfmSeparatorLine(line) {
  const t = line.trim();
  if (!t.includes("|")) return false;
  return /^\|?\s*:?-{1,}:?\s*(?:\|\s*:?-{1,}:?\s*)+\|?$/.test(t);
}

/**
 * Parse all GFM tables (with or without outer pipes, single or multi-hyphen separators).
 */
export function parseMarkdownTables(text) {
  const lines = text.split(/\r?\n/);
  const tables = [];
  let i = 0;
  let currentHeading = "";

  while (i < lines.length) {
    if (/^#{1,6}\s+/.test(lines[i])) {
      currentHeading = lines[i].trim();
    }
    if (i + 1 < lines.length && isGfmSeparatorLine(lines[i + 1])) {
      const headers = splitTableRow(lines[i]);
      const sepCells = splitTableRow(lines[i + 1]);
      if (headers && sepCells && headers.length >= 2 && sepCells.length >= 2) {
        const rows = [];
        const startLine = i;
        i += 2;
        while (i < lines.length && lines[i].trim() !== "" && !/^#{1,6}\s+/.test(lines[i])) {
          const row = splitTableRow(lines[i]);
          if (!row) break;
          rows.push(row);
          i++;
        }
        tables.push({ headers, rows, heading: currentHeading, startLine });
        continue;
      }
    }
    i++;
  }
  return tables;
}

function hasTopDraftBanner(text) {
  const body = stripLeadingFrontmatter(text);
  const lines = body.split(/\r?\n/);
  const preamble = [];
  for (const raw of lines) {
    const l = raw.trim();
    if (!l) continue;
    if (/^#{2,6}\s+/.test(l) || isGfmSeparatorLine(l) || (l.startsWith("|") && l.endsWith("|"))) break;
    preamble.push(l);
    if (preamble.length >= 6) break;
  }
  const topBlock = preamble.join("\n").slice(0, 500);
  if (!DRAFT_BANNER_RE.test(topBlock)) return false;
  if (DRAFT_BANNER_NEGATED.test(topBlock)) return false;
  return true;
}

function hasUnnegatedHighRisk(text) {
  const lines = text.split(/\r?\n/);
  const kept = [];
  let inExclusionSection = false;
  let exclusionLevel = 0;
  let inL3Section = false;
  let l3Level = 0;
  const L3_SKIP_LINE = /^(?:>\s*)?(?:[-*+]\s+|\d+[.)]\s+|\|\s*)?(?:[*_`\[\]\s]|[^\p{L}\p{N}\s]){0,8}L3\b/iu;
  const L3_HEADING = /^#{3,4}\s+(?:[*_`\[\]\s]|[^\p{L}\p{N}\s]){0,8}L3\b/iu;
  const L3_DISPOSITION_SKIP = /(?:permanently\s+skipped|skipped|dropped|rejected|falsified|prohibited|banned\s+from\s+plan|永久跳过|已跳过|已证伪|放弃|严禁|禁用|不采用|不建)/i;
  // On general non-L3 lines, only unambiguous plan-exclusion phrases cancel a high-risk keyword
  const GLOBAL_EXCLUSION_AFTER = /(?:permanently\s+skipped|banned\s+from\s+plan|removed\s+from\s+(?:scope|plan)|out\s+of\s+scope|excluded\s+from\s+(?:scope|plan)|永久跳过|已永久跳过|已移出(?:范围|计划)|不纳入(?:范围|计划))/i;

  for (const line of lines) {
    const h = line.match(/^(#{1,6})\s+/);
    if (h) {
      const level = h[1].length;
      if (EXCLUSION_HEADING.test(line)) {
        inExclusionSection = true;
        exclusionLevel = level;
        continue;
      }
      if (inExclusionSection && level <= exclusionLevel) {
        inExclusionSection = false;
      }
      if (L3_HEADING.test(line)) {
        inL3Section = true;
        l3Level = level;
      } else if (inL3Section && level <= l3Level) {
        inL3Section = false;
      }
    }
    // Skip L3 anti-regression lines/subsections whose disposition explicitly skips/rejects the risky item
    if ((inL3Section || L3_SKIP_LINE.test(line.trim())) && L3_DISPOSITION_SKIP.test(line)) continue;
    if (!inExclusionSection) kept.push(line);
  }

  const filtered = kept.join("\n");
  const re = new RegExp(HIGH_RISK_KEYWORDS.source, "gi");
  let m;
  while ((m = re.exec(filtered)) !== null) {
    const windowBefore = filtered.slice(Math.max(0, m.index - 120), m.index);
    const clauseBefore = windowBefore.split(/[\n。；;!！?？]/).pop() || "";
    const windowAfter = filtered.slice(m.index + m[0].length, Math.min(filtered.length, m.index + m[0].length + 100));
    const clauseAfter = windowAfter.split(/[\n。；;!！?？]/)[0] || "";
    if (!NEGATED_RISK_CLAUSE.test(clauseBefore) && !GLOBAL_EXCLUSION_AFTER.test(clauseAfter)) {
      return m[0];
    }
  }
  return null;
}

function isSubstantiveBody(body) {
  const cleaned = String(body || "")
    .replace(/[`*_~]/g, "")
    .trim();
  if (!cleaned) return false;
  if (STUB_CELL.test(cleaned)) return false;
  return cleaned.replace(/\s+/g, "").length >= 6;
}

// Shared column/heading classification patterns (used consistently across Section A, C, D, E so tables are never misclassified)
const ID_HDR = /(?:\b(?:id|task\s*id)\b|编号|序号|排序|任务号|#)/i;
const STATUS_HDR = /(?:\bstatus\b|状态)/i;
const ACTION_HDR = /(?:\b(?:action|task|deliverable|description|steps?)\b|动作|任务|交付|内容|改动|工作|具体)/i;
const OWNERSHIP_HDR = /(?:\b(?:owner|agent)\b|分工|负责|责任)/i;
const ACCEPTANCE_HDR = /(?:\b(?:dod|acceptance|definition\s+of\s+done|verification)\b|验收(?!负责|人|门|状态)|核验(?!负责|人|门|状态)|可观测)/i;
const STOP_HDR = /(?:\b(?:stop|fallback|rollback|halt|abort)\b|止损|回滚|熔断|降级)/i;
const EVIDENCE_LEDGER_HEADING_RE = /(?:evidence\s+ledger|证据台账|证据总账|证据清单|证据分级|\bL1\s*[–—\-~]\s*L4\b)/i;
const L4_HEADING_RE = /(?:L4|因果|验证|复测|裁决|实验|verif|causal|experiment|decision|verdict)/i;
const STRONG_TASK_TABLE_HEADING = /(?:task\s*list|backlog|action\s+items?|任务清单|任务总表|执行清单|\btasks?\b)/i;
const WEAK_PHASE_HEADING = /\bphase\s*[01]\b/i;
const LEVEL_COL_EXPLICIT = /(?:\b(?:level|tier)\b|分级|层级|等级|证据层级|证据等级)/i;
const VERDICT_HDR_TRIPLET = (hdrText) =>
  /(?:\badopt\b|采纳|保留|放量)/i.test(hdrText) &&
  /(?:\biterate\b|迭代|调优|调整)/i.test(hdrText) &&
  /(?:\breject\b|\bkill\b|淘汰|放弃|砍掉|止损)/i.test(hdrText);

function isStructuredTaskTableHeader(tbl) {
  const hdrText = tbl.headers.join(" ");
  // Exclude Section A ledgers & Section E L4 verdict tables unless they genuinely have an Action column
  const accIdxSet = new Set(
    tbl.headers.map((h, i) => (ACCEPTANCE_HDR.test(h) && !STATUS_HDR.test(h) && !OWNERSHIP_HDR.test(h) ? i : -1)).filter((i) => i >= 0)
  );
  const ownIdxSet = new Set(tbl.headers.map((h, i) => (OWNERSHIP_HDR.test(h) && !accIdxSet.has(i) ? i : -1)).filter((i) => i >= 0));
  const idIdx = tbl.headers.findIndex((h) => ID_HDR.test(h));
  const hasAct = tbl.headers.some(
    (h, i) => ACTION_HDR.test(h) && !STATUS_HDR.test(h) && i !== idIdx && !accIdxSet.has(i) && !ownIdxSet.has(i)
  );
  const hasAcc = accIdxSet.size > 0;
  if (!hasAct || !hasAcc) return false;
  if (VERDICT_HDR_TRIPLET(hdrText)) return false;
  if (EVIDENCE_LEDGER_HEADING_RE.test(tbl.heading) && tbl.headers.some((h) => LEVEL_COL_EXPLICIT.test(h))) return false;
  return idIdx >= 0 || tbl.headers.length >= 4;
}

function isLikelyBrokenTaskTable(tbl) {
  // Recognizes a task table even if missing Acceptance Criteria (e.g., "| ID | Action | Evidence | Owner |") so findEvidenceTiers never swallows it
  if (STRONG_TASK_TABLE_HEADING.test(tbl.heading)) return true;
  const idIdx = tbl.headers.findIndex((h) => ID_HDR.test(h));
  const hasOwn = tbl.headers.some((h) => OWNERSHIP_HDR.test(h));
  const hasAct = tbl.headers.some((h, i) => ACTION_HDR.test(h) && !STATUS_HDR.test(h) && i !== idIdx && !OWNERSHIP_HDR.test(h));
  return hasAct && hasOwn && !EVIDENCE_LEDGER_HEADING_RE.test(tbl.heading);
}

/**
 * Extract substantive, distinct L1..L4 ledger entries from:
 * 1) Evidence tables (excluding Section D task tables, broken task tables, and Section E L4 verdict tables),
 * 2) H3-H4 tier subheadings followed by >=1 substantive body line,
 * 3) Distinct structured lines.
 */
function findEvidenceTiers(text, tables) {
  const found = new Map();
  const evidenceTableIndices = new Set();
  const LEVEL_COL_HDR = /(?:\b(?:level|tier|evidence)\b|分级|层级|等级|证据)/i;
  const L4_VERDICT_CELL = /(?:\badopt\b.*(?:\biterate\b|\breject\b)|采纳.*(?:迭代|淘汰)|保留.*(?:调整|砍掉))/i;

  // 1. Markdown tables
  tables.forEach((tbl, tblIdx) => {
    if (isStructuredTaskTableHeader(tbl) || isLikelyBrokenTaskTable(tbl)) return;
    const isNonLedgerL4Table =
      L4_HEADING_RE.test(tbl.heading) && !EVIDENCE_LEDGER_HEADING_RE.test(tbl.heading);
    if (isNonLedgerL4Table && (L4_VERDICT_CELL.test(tbl.headers.join(" ")) || L4_VERDICT_CELL.test(tbl.rows.map((r) => r.join(" ")).join(" ")))) {
      return;
    }

    const explicitLvlIdx = tbl.headers.findIndex((h) => LEVEL_COL_HDR.test(h));
    const isSectionAHeading = EVIDENCE_LEDGER_HEADING_RE.test(tbl.heading);
    if (explicitLvlIdx < 0 && !isSectionAHeading) return;
    const lvlIdx = explicitLvlIdx >= 0 ? explicitLvlIdx : 0;

    let matchedInTable = 0;
    for (let rIdx = 0; rIdx < tbl.rows.length; rIdx++) {
      const row = tbl.rows[rIdx];
      const cell = (row[lvlIdx] || "").replace(/[`*_~]/g, "").trim();
      const m = cell.match(/^(?:[^\p{L}\p{N}]|\s)*(L[1-4])(?![-_.]\d)\b/u);
      if (!m) continue;
      if (TECH_LAYER_NOISE.test(cell)) continue;
      if (/\bL[1-4]\s*[–—\-~]\s*L[1-4]\b/i.test(cell)) continue;
      const otherCells = row.filter((_, idx) => idx !== lvlIdx).join(" ").trim();
      if (isSubstantiveBody(otherCells)) {
        const lvl = m[1].toUpperCase();
        if (!found.has(lvl)) found.set(lvl, `table:${tbl.startLine}:${rIdx}`);
        matchedInTable++;
      }
    }
    if (matchedInTable > 0) evidenceTableIndices.add(tblIdx);
  });

  const lines = text.split(/\r?\n/);

  // 2. H3-H4 tier subheadings ("### L1 · Verified Truth", rejecting compound IDs like "### L4-1")
  for (let i = 0; i < lines.length; i++) {
    const hm = lines[i].trim().match(/^#{3,4}\s+(?:[*_`\[\]\s]|[^\p{L}\p{N}\s]){0,8}(L[1-4])(?![-_.]\d)\b(?![–—\-~]\s*L[1-4])/u);
    if (!hm || TECH_LAYER_NOISE.test(lines[i])) continue;
    const lvl = hm[1].toUpperCase();
    for (let j = i + 1; j < lines.length; j++) {
      const next = lines[j].trim();
      if (!next) continue;
      if (/^#{1,4}\s+/.test(next)) break;
      const body = next.replace(/^(?:>\s*)?(?:[-*+]\s+|\d+[.)]\s+)/, "").trim();
      if (isSubstantiveBody(body)) {
        if (!found.has(lvl)) found.set(lvl, `heading:${i}`);
        break;
      }
    }
  }

  // 3. Structured lines (rejecting compound IDs like "- **L1-1**")
  const usedLineIndices = new Set();
  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i].trim();
    if (!rawLine || /^#{1,6}\s+/.test(rawLine) || rawLine.startsWith("|")) continue;
    if (TECH_LAYER_NOISE.test(rawLine)) continue;

    const m = rawLine.match(
      /^(?:>\s*)?(?:[-*+]\s+|\d+[.)]\s+)?(?:[*_`\[\]\s]|[^\p{L}\p{N}\s]){0,8}(L[1-4])(?![-_.]\d)\b(?:[*_`\]]){0,4}\s*([:：\-—·（(\s].*)$/u
    );
    if (!m) continue;
    const lvl = m[1].toUpperCase();
    const rest = m[2].replace(/^[:：\-—·\s]+/, "").trim();
    if (/^[–—\-~]\s*L[1-4]\b/i.test(m[2].trim())) continue;
    if (!isSubstantiveBody(rest)) continue;
    if (!found.has(lvl) && !usedLineIndices.has(i)) {
      found.set(lvl, `line:${i}`);
      usedLineIndices.add(i);
    }
  }

  return { found, evidenceTableIndices };
}

/**
 * Identify Section E L4 Causal Verification tables and sections.
 * Excludes Section A Evidence Ledger tables & Evidence Ledger headings (e.g. "Evidence Ledger (L1–L4)").
 */
function findL4VerdictTablesAndSections(text, tables, evidenceTableIndices) {
  const ADOPT_RE = /\b(?:adopt|keep|scale|ship|promote)\b|采纳|保留(?:放大)?|放量|推广|继续/i;
  const ITERATE_RE = /\b(?:iterate|revise|tune|adjust|tweak|refine)\b|迭代|调优|微调|调整|优化|修正/i;
  const REJECT_RE = /\b(?:reject|kill|drop|sunset|rollback|revert|stop)\b|淘汰|放弃|砍掉|止损|下线|回滚/i;
  const VERIF_DECISION_KW = /(?:因果|验证|复测|裁决|实验|verif|causal|experiment|decision|verdict)/i;
  const L4_TABLE_HDR_RE = /(?:hypothesis|假设|adopt|iterate|reject|verdict|裁决|阈值|threshold|window|窗口)/i;

  const hasTriplet = (chunk) => ADOPT_RE.test(chunk) && ITERATE_RE.test(chunk) && REJECT_RE.test(chunk);
  const l4TableIndices = new Set();
  let validL4Found = false;

  // 1. Structured L4 / Verification tables (NEVER skip Section D task tables via l4TableIndices!)
  const EVIDENCE_LEDGER_HDR = /(?:\b(?:level|tier)\b|证据层级|证据等级|分级|层级)/i;
  tables.forEach((tbl, idx) => {
    const hdrText = tbl.headers.join(" ");
    if (evidenceTableIndices.has(idx) && !hasTriplet(hdrText)) return;
    if (EVIDENCE_LEDGER_HDR.test(hdrText) && !hasTriplet(hdrText)) return;
    const isTaskTbl = isStructuredTaskTableHeader(tbl);
    const substantiveRows = tbl.rows.filter((r) => isSubstantiveBody(r.join(" ")));
    const isL4Table = L4_TABLE_HDR_RE.test(hdrText) || (L4_HEADING_RE.test(tbl.heading) && !EVIDENCE_LEDGER_HEADING_RE.test(tbl.heading));
    if (!isTaskTbl && isL4Table && hasTriplet(hdrText)) {
      l4TableIndices.add(idx);
      if (substantiveRows.length >= 1) validL4Found = true;
      return;
    }
    if (substantiveRows.length >= 1) {
      const rowText = substantiveRows.map((r) => r.join(" ")).join("\n");
      if (!isTaskTbl && L4_HEADING_RE.test(tbl.heading) && !EVIDENCE_LEDGER_HEADING_RE.test(tbl.heading) && hasTriplet(rowText)) {
        l4TableIndices.add(idx);
        validL4Found = true;
      } else if (/(?:adopt\s*\/\s*iterate\s*\/\s*reject|保留.*迭代.*淘汰)/i.test(rowText) && /复测|REPORT|因果|对照组|DiD|hypothesis|verdict/i.test(rowText)) {
        // Task/SOP table containing explicit Day-14/Day-30 causal verdict row satisfies validL4Found WITHOUT being excluded from Section D!
        validL4Found = true;
      }
    }
  });

  // 2. Dedicated H2-H4 L4 / Causal Verification section with substantive non-table body lines (excludes Section A Evidence Ledger headings!)
  if (!validL4Found) {
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const hm = lines[i].match(/^(#{2,4})\s+(.+)$/);
      if (!hm) continue;
      const lvl = hm[1].length;
      const title = hm[2];
      if (EVIDENCE_LEDGER_HEADING_RE.test(title)) continue;
      // H3-H4 subheadings must include a verification/decision keyword (prevents "### L4 · Unverified" inside Section A from satisfying Section E!)
      if (lvl >= 3 && !VERIF_DECISION_KW.test(title)) continue;
      if (L4_HEADING_RE.test(title)) {
        const bodyLines = [];
        for (let j = i + 1; j < lines.length; j++) {
          const nextH = lines[j].match(/^(#{1,6})\s+/);
          if (nextH && nextH[1].length <= lvl) break;
          const trimmed = lines[j].trim();
          if (!trimmed || trimmed.startsWith("|") || isGfmSeparatorLine(trimmed)) continue;
          if (isSubstantiveBody(trimmed)) bodyLines.push(trimmed);
        }
        const body = bodyLines.join("\n");
        if (bodyLines.length >= 2 && hasTriplet(body)) {
          validL4Found = true;
          break;
        }
      }
    }
  }

  return { validL4Found, l4TableIndices };
}

export function validatePlanContent(rawText, tier) {
  const errors = [];
  const warnings = [];
  const resolvedTier = tier === undefined ? "standard" : String(tier).toLowerCase();
  const emptyStats = { chars: 0, tables: 0, numberedTaskRows: 0, validTaskTableCount: 0 };

  if (!VALID_TIERS.includes(resolvedTier)) {
    return {
      ok: false,
      tier: resolvedTier,
      stats: emptyStats,
      errors: [`INVALID_TIER: "${tier}" (expected lite|standard|deep).`],
      warnings,
    };
  }

  const withoutBom = String(rawText || "").replace(/^\uFEFF/, "");
  const withoutFrontmatter = stripLeadingFrontmatter(withoutBom);
  const text = stripFencedCodeBlocks(withoutFrontmatter);
  const len = text.trim().length;
  const minLen = resolvedTier === "deep" ? 2500 : resolvedTier === "standard" ? 900 : 220;
  if (len < minLen) {
    errors.push(`TOO_SHORT: document is ${len} non-code chars (minimum for tier "${resolvedTier}" is ${minLen}).`);
  }

  const hasDraftBanner = hasTopDraftBanner(text);

  // 1. Bareback downgrade guard on Lite
  if (resolvedTier === "lite" && !hasDraftBanner) {
    const hit = hasUnnegatedHighRisk(text);
    if (hit) {
      errors.push(
        `BAREBACK_DOWNGRADE: tier "lite" document references unnegated high-risk term "${hit}" without a prominent top "DRAFT / UNVERIFIED" banner.`
      );
    }
  }

  const tables = parseMarkdownTables(text);

  // 2. Structured substantive L1-L4 evidence ledger check
  const { found: evidenceTiers, evidenceTableIndices } = findEvidenceTiers(text, tables);
  if (resolvedTier === "standard" || resolvedTier === "deep") {
    const missing = ["L1", "L2", "L3", "L4"].filter((lvl) => !evidenceTiers.has(lvl));
    if (missing.length > 0) {
      errors.push(
        `MISSING_EVIDENCE_TIERS: missing substantive, distinct ledger entries for [${missing.join(", ")}] (stub values like "待补充/无/-", section headings, or single-line stuffing are rejected).`
      );
    }
    if (!/\b20\d{2}-\d{2}-\d{2}\b/.test(text)) {
      warnings.push(`MISSING_OBSERVATION_DATE: no YYYY-MM-DD observation/policy date found in evidence ledger.`);
    }
  } else if (!evidenceTiers.has("L1") && !hasDraftBanner) {
    warnings.push(`LITE_NO_L1: consider tagging grounded facts with L1 (or mark top DRAFT / UNVERIFIED banner).`);
  }

  // 3. Framework / Module H2-H4 heading check
  if (resolvedTier === "standard" || resolvedTier === "deep") {
    if (
      !/^#{2,4}\s+.*(?:框架|模块|体系|支柱|架构|方案设计|核心设计|Framework|Architecture|Module|System\s+Design|Operating\s+Model|Blueprint|Pillar|Core\s+Design)/im.test(
        text
      )
    ) {
      errors.push(`MISSING_FRAMEWORK: no H2–H4 Markdown heading for a framework/module/system-design section detected.`);
    }
  }

  // 4. Structured SOP table check (also tag SOP table indices so they aren't miscounted as Section D task tables!)
  const STAGE_HDR = /(?:阶段|Stage)/i;
  const GATE_HDR = /(?:门禁|Gate|质检|验收门)/i;
  const sopTableIndices = new Set();
  let validSopFound = false;

  tables.forEach((tbl, idx) => {
    const stageIdx = tbl.headers.findIndex((h) => STAGE_HDR.test(h));
    const gateIdx = tbl.headers.findIndex((h, cIdx) => cIdx !== stageIdx && GATE_HDR.test(h));
    if (stageIdx < 0 || gateIdx < 0) return;
    sopTableIndices.add(idx);
    const goodRows = tbl.rows.filter((r) => {
      const sCell = (r[stageIdx] || "").replace(/[`*_~]/g, "").trim();
      const gCell = (r[gateIdx] || "").replace(/[`*_~]/g, "").trim();
      return sCell.length >= 2 && gCell.length >= 3 && !STUB_CELL.test(gCell) && !HOLLOW_EXACT.test(gCell);
    });
    if (goodRows.length >= 2) {
      validSopFound = true;
    }
  });

  if ((resolvedTier === "standard" || resolvedTier === "deep") && !validSopFound) {
    errors.push(
      `MISSING_SOP_GATES: tier "${resolvedTier}" requires a structured SOP table with distinct Stage/阶段 and Gate/门禁 columns and >=2 non-empty, substantive Gate rows.`
    );
  }

  // Identify Section E L4 tables before Section D scanning (excluding Section A evidence tables!)
  const { validL4Found, l4TableIndices } = findL4VerdictTablesAndSections(text, tables, evidenceTableIndices);

  // 5. Structured Task Tables (exclude Evidence, SOP, L4, Change Log, and genuine non-task summary tables; validate EVERY candidate task table!)
  const STOP_INLINE_MARKER = /(?:止损|回滚|熔断|降级|暂停|冻结|先查.{0,12}再定|零主题风险|零线上风险|预览确认再推|\b(?:stop|fallback|rollback|halt|abort|revert)\b)/i;
  const TASK_ID_CELL = /^(?:#?\d+(?:\.\d+)*|[A-Z]{1,4}[-_.]?\d+(?:[-_.]\d+)*|(?:Phase|Step|Task|任务)\s*\d+(?:[-_.]\d+)*)(?:\s*(?:[·\-:]\s*\S.*|\([^)]+\)|（[^）]+）))?$/i;
  const EVIDENCE_TABLE_HDR = /(?:\b(?:level|tier)\b|证据层级|证据等级|分级|层级|等级)/i;
  const ARCHIVE_LOG_TABLE_RE = /(?:change\s*log|变更记录|变更日志|disposition|prior\s+completed|under\s+prior\s+premise|历史已完成|已归档任务)/i;
  const NON_TASK_SUMMARY_HEADING = /(?:coarse\s+milestone|milestones?|module|framework|architecture|red-?team|adversarial|resolution|粗里程碑|里程碑|模块|框架|红队|对抗|裁决)/i;
  const SUMMARY_ONLY_HDR = /(?:\b(?:module|milestone|finding|resolution|mechanism|bottleneck|omission)\b|粗里程碑|发现|裁决|机制|瓶颈)/i;

  let numberedTaskRows = 0;
  let validTaskTableCount = 0;
  let invalidTaskTableCount = 0;
  let anyAcceptanceCol = false;
  let anyOwnershipCol = false;
  let anyStopRule = false;

  tables.forEach((tbl, tblIdx) => {
    // Skip Section A Evidence tables, Section C SOP tables, Section E L4 Verdict tables, and Change Log / Prior-Work Disposition tables
    if (evidenceTableIndices.has(tblIdx) || sopTableIndices.has(tblIdx) || l4TableIndices.has(tblIdx)) return;
    if (
      !isLikelyBrokenTaskTable(tbl) &&
      tbl.headers.some((h) => EVIDENCE_TABLE_HDR.test(h)) &&
      !tbl.headers.some((h) => ACCEPTANCE_HDR.test(h) && !STATUS_HDR.test(h))
    ) {
      return;
    }
    if (
      (ARCHIVE_LOG_TABLE_RE.test(tbl.heading) || ARCHIVE_LOG_TABLE_RE.test(tbl.headers.join(" "))) &&
      !tbl.headers.some((h) => ACCEPTANCE_HDR.test(h) && !STATUS_HDR.test(h))
    ) {
      return;
    }

    const idColIdx = Math.max(0, tbl.headers.findIndex((h) => ID_HDR.test(h)));
    // Exclude STATUS_HDR ("验收状态"/"Verification Status") and OWNERSHIP_HDR ("验收负责人") from accIndices!
    const accIndices = tbl.headers
      .map((h, idx) => (ACCEPTANCE_HDR.test(h) && !STATUS_HDR.test(h) && !OWNERSHIP_HDR.test(h) ? idx : -1))
      .filter((idx) => idx >= 0);
    const ownIndices = tbl.headers
      .map((h, idx) => (OWNERSHIP_HDR.test(h) && !accIndices.includes(idx) ? idx : -1))
      .filter((idx) => idx >= 0);
    const actionIndices = tbl.headers
      .map((h, idx) =>
        ACTION_HDR.test(h) && !STATUS_HDR.test(h) && idx !== idColIdx && !accIndices.includes(idx) && !ownIndices.includes(idx) ? idx : -1
      )
      .filter((idx) => idx >= 0);
    const stopIndices = tbl.headers.map((h, idx) => (STOP_HDR.test(h) ? idx : -1)).filter((idx) => idx >= 0);

    // Only STRONG task-list headings ("任务清单", "Task List") override NON_TASK_SUMMARY_HEADING/SUMMARY_ONLY_HDR;
    // bare "Phase 0/1" headings ("### Phase 1 Architecture Modules") still skip genuine summary tables unless full task columns exist!
    const isStrongTaskHeading = STRONG_TASK_TABLE_HEADING.test(tbl.heading);
    const isWeakPhaseHeading = WEAK_PHASE_HEADING.test(tbl.heading);
    const isNonTaskSummaryHeading = NON_TASK_SUMMARY_HEADING.test(tbl.heading) && !isStrongTaskHeading;
    const hasSummaryOnlyCols = tbl.headers.some((h) => SUMMARY_ONLY_HDR.test(h));
    const hasFullTaskSignals = actionIndices.length > 0 && accIndices.length > 0;
    const hasAnyTaskCols = actionIndices.length > 0 || ownIndices.length > 0 || accIndices.length > 0 || stopIndices.length > 0;

    if (!isStrongTaskHeading && (isNonTaskSummaryHeading || hasSummaryOnlyCols) && !hasFullTaskSignals) return;
    if (!hasAnyTaskCols && !isStrongTaskHeading && !isWeakPhaseHeading) return;

    if (accIndices.length > 0) anyAcceptanceCol = true;
    if (ownIndices.length > 0) anyOwnershipCol = true;

    const nonDividerRows = tbl.rows.filter((r) => {
      const nonEmptyCells = r.filter((c) => c.replace(/[`*_~]/g, "").trim() !== "").length;
      return nonEmptyCells > 1;
    });

    const tblTaskRows = nonDividerRows.filter((r) => {
      const idCell = (r[idColIdx] || "").replace(/[`*_~]/g, "").trim();
      return TASK_ID_CELL.test(idCell);
    });
    numberedTaskRows += tblTaskRows.length;

    // Validate EVERY candidate task table
    if (tblTaskRows.length > 0) {
      if (resolvedTier !== "lite" && (tbl.headers.length < 4 || accIndices.length === 0 || ownIndices.length === 0 || actionIndices.length === 0)) {
        invalidTaskTableCount++;
        errors.push(
          `INCOMPLETE_TASK_TABLE: task table at line ${tbl.startLine + 1} (${tbl.heading || "untitled"}) must have >=4 distinct columns including ID, Action, Ownership, and Acceptance Criteria.`
        );
      } else if (accIndices.length > 0 && ownIndices.length > 0 && actionIndices.length > 0) {
        let emptyRequiredCells = 0;
        for (const r of tblTaskRows) {
          const actVal = (r[actionIndices[0]] || "").replace(/[`*_~]/g, "").trim();
          const ownVal = (r[ownIndices[0]] || "").replace(/[`*_~]/g, "").trim();
          if (!actVal || STUB_CELL.test(actVal)) {
            errors.push(`EMPTY_TASK_ACTION: empty or stub Action cell in task row "${(r[idColIdx] || "").slice(0, 30)}".`);
            emptyRequiredCells++;
          }
          if (!ownVal || STUB_CELL.test(ownVal)) {
            errors.push(`EMPTY_TASK_OWNER: empty or stub Ownership cell in task row "${(r[idColIdx] || "").slice(0, 30)}".`);
            emptyRequiredCells++;
          }
        }
        if (emptyRequiredCells === 0) validTaskTableCount++;

        const dedicatedStopIndices = stopIndices.filter((idx) => !accIndices.includes(idx));
        if (dedicatedStopIndices.length > 0) {
          const filledStops = tblTaskRows.filter((r) => {
            const v = (r[dedicatedStopIndices[0]] || "").replace(/[`*_~]/g, "").trim();
            return v.length >= 3 && !STUB_CELL.test(v);
          }).length;
          if (filledStops > 0) anyStopRule = true;
        }
        if (!anyStopRule) {
          const rowText = tblTaskRows.map((r) => r.join(" ")).join("\n");
          if (STOP_INLINE_MARKER.test(rowText)) anyStopRule = true;
        }
      }
    }

    // Validate ONLY Acceptance/DoD column cells on non-divider rows (strip ~ consistently so ~~done~~ cannot bypass!)
    for (const r of nonDividerRows) {
      for (const accIdx of accIndices) {
        const rawCell = (r[accIdx] || "").replace(/[`*_~]/g, "").trim();
        const cleaned = rawCell.replace(/[。.;；!！]+$/u, "").trim();
        if (
          !cleaned ||
          STUB_CELL.test(cleaned) ||
          HOLLOW_EXACT.test(cleaned) ||
          HOLLOW_COMPOSITE.test(rawCell) ||
          VAGUE_OUTCOME_PHRASE.test(cleaned)
        ) {
          errors.push(`VAGUE_ACCEPTANCE_CELL: hollow or non-observable acceptance criteria "${rawCell}" in row "${(r[idColIdx] || "").slice(0, 30)}".`);
        }
      }
    }
  });

  if (resolvedTier === "standard" || resolvedTier === "deep") {
    if (numberedTaskRows === 0) {
      errors.push(`MISSING_TASK_TABLE: no concrete numbered task rows (e.g., P0-1, #1, T1, A1, S1-1, 1.1) found in dedicated Section D task tables.`);
    } else if (validTaskTableCount === 0 && invalidTaskTableCount === 0) {
      errors.push(
        `INCOMPLETE_TASK_TABLE: task table must have >=4 distinct columns including ID, Action, Ownership, and Acceptance Criteria, with non-empty Action and Owner cells.`
      );
    }
    if (!anyAcceptanceCol) {
      errors.push(`MISSING_ACCEPTANCE_COL: no table column header for Acceptance Criteria ("验收标准" / "核验标准" / "DoD" / "Acceptance") found.`);
    }
    if (!anyOwnershipCol) {
      errors.push(`MISSING_OWNERSHIP: no table column header for Ownership ("Owner" / "Agent" / "分工" / "负责") found.`);
    }
    if (validTaskTableCount > 0 && !anyStopRule) {
      errors.push(
        `MISSING_STOP_RULE: tier "${resolvedTier}" task table requires Stop/Fallback/Rollback guardrails (dedicated Stop/止损/回滚 column or explicit inline stop markers in task rows).`
      );
    }
  } else {
    if (numberedTaskRows === 0 && tables.length === 0 && !/^\s*(?:[-*]|\d+\.)\s+/m.test(text)) {
      errors.push(`MISSING_TASK_LIST: no task table or structured task list found.`);
    }
  }

  // 6. Scoped L4 Causal Decision Rules
  if (resolvedTier === "standard" || resolvedTier === "deep") {
    if (!validL4Found) {
      errors.push(
        `MISSING_L4_DECISION_RULE: tier "${resolvedTier}" requires a dedicated Section E L4 verification table (>=1 non-stub row) or H2–H4 verification section containing Adopt, Iterate, and Reject/Kill thresholds.`
      );
    }
    if (resolvedTier === "deep" && !/(?:对照组|DiD|重复采样|多轮采样|control\s+group|baseline|基线)/i.test(text)) {
      warnings.push(
        `DEEP_NO_CONTROL_OR_BASELINE: tier "deep" plans should specify a baseline, control group, or noise-reduction method for L4 measurement.`
      );
    }
  }

  return {
    ok: errors.length === 0,
    tier: resolvedTier,
    stats: { chars: len, tables: tables.length, numberedTaskRows, validTaskTableCount },
    errors,
    warnings,
  };
}

export function parseCliArgs(argv) {
  let filePath = null;
  let tier = undefined;
  let help = false;
  let endOfOptions = false;

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!endOfOptions && a === "--") {
      endOfOptions = true;
      continue;
    }
    if (!endOfOptions && (a === "--help" || a === "-h")) {
      help = true;
      continue;
    }
    if (!endOfOptions && a === "--tier") {
      if (tier !== undefined) throw new Error("Duplicate --tier flag");
      if (i + 1 >= argv.length || argv[i + 1].startsWith("-")) {
        throw new Error("Missing value after --tier (expected lite|standard|deep)");
      }
      tier = argv[++i].toLowerCase();
      if (!VALID_TIERS.includes(tier)) {
        throw new Error(`Invalid --tier value "${tier}" (expected lite|standard|deep)`);
      }
      continue;
    }
    if (!endOfOptions && a.startsWith("--tier=")) {
      if (tier !== undefined) throw new Error("Duplicate --tier flag");
      tier = a.slice("--tier=".length).toLowerCase();
      if (!VALID_TIERS.includes(tier)) {
        throw new Error(`Invalid --tier value "${tier}" (expected lite|standard|deep)`);
      }
      continue;
    }
    if (!endOfOptions && a.startsWith("-")) {
      throw new Error(`Unknown flag: ${a}`);
    }
    if (!filePath) {
      filePath = a;
    } else {
      throw new Error(`Unexpected extra positional argument: ${a}`);
    }
  }

  return { help, filePath, tier: tier === undefined ? "standard" : tier };
}

function main() {
  let parsed;
  try {
    parsed = parseCliArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(2);
  }
  if (parsed.help) {
    console.log("Usage: node validate_plan.mjs <plan.md> [--tier lite|standard|deep]");
    process.exit(0);
  }
  if (!parsed.filePath) {
    console.error("Error: missing <plan.md> path");
    process.exit(2);
  }
  const fullPath = resolve(parsed.filePath);
  if (!existsSync(fullPath)) {
    console.error(`Error: file not found: ${fullPath}`);
    process.exit(2);
  }
  let content;
  try {
    const st = statSync(fullPath);
    if (!st.isFile()) {
      console.error(`Error: path is not a regular file: ${fullPath}`);
      process.exit(2);
    }
    content = readFileSync(fullPath, "utf8");
  } catch (err) {
    console.error(`Error reading file ${fullPath}: ${err.message}`);
    process.exit(2);
  }

  const result = validatePlanContent(content, parsed.tier);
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
