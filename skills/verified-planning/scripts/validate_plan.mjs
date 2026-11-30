#!/usr/bin/env node
/**
 * Structural, evidence-provenance, workspace, L3-sweep, and audit-trace quality gate
 * for verified-planning SSOT deliverables (v1.4.0).
 *
 * Usage:
 *   node validate_plan.mjs <plan.md> [--tier lite|standard|deep]
 *     [--workspace <dir>] [--strict-workspace] [--sweep-l3]
 *     [--config <path>] [--check-trace <trace.jsonl>]
 */

import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, extname, join, relative, resolve } from "node:path";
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

// Deep L1 provenance pointer detector (URL, official doc/policy ref, local file/code path, backticked command/symbol, or live probe)
const L1_PROVENANCE_RE = /(?:https?:\/\/\S+|[\w./-]+\.(?:md|json|jsonl|mjs|js|ts|tsx|py|yml|yaml|liquid|sql|sh|xml|csv|toml|cfg|conf)\b|`[^`]{2,}`|\b(?:docs?|documentation|api|rfc\s*\d+|spec|specification|policy|official|changelog|release\s+notes|logs?|apm|metrics?|telemetry|benchmark|audit|probe|curl|grep|http\s*\d{3}|exit\s*0|doj|search\s+central|webmaster|stripe|aws|gcp|cloudflare|github|postgres(?:ql)?|redis)\b|官方|文档|政策|规范|条款|实测|抓包|日志|源码|代码|接口|庭审|现网|配置|脚本|监测)/i;

// Tech-layer false positive guard for L1-L4 evidence detection (e.g. "CPU L1 cache", "L3 BGP")
const TECH_LAYER_NOISE = /\bL[1-4]\s+(?:cache|switch|router|bgp|tcp|udp|load\s+balancer|network|protocol|forwarding|vlan)\b/i;

function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildTokenRegex(term) {
  const esc = escapeRegex(term.trim());
  if (!esc) return null;
  const asciiWord = /^[a-zA-Z0-9_.-]+$/.test(term.trim());
  return asciiWord ? new RegExp(`(?<![a-zA-Z0-9_])${esc}(?![a-zA-Z0-9_])`, "gi") : new RegExp(esc, "gi");
}

function stripLeadingFrontmatter(md) {
  const m = md.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!m) return md;
  const lines = m[1].split(/\r?\n/);
  let yamlKeyCount = 0;
  let allowTopLevelSeq = false;
  for (const line of lines) {
    if (!line.trim()) continue;
    if (/^(?:#{2,6}\s+|\|)/.test(line)) return md;
    if (/^[a-zA-Z0-9_-]+\s*:/.test(line)) {
      yamlKeyCount++;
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

/**
 * Filter out Non-Goals / Exclusions sections and L3 falsified/skip entries so negative memory
 * does not trigger active-plan risk or forbidden-term violations.
 */
function stripExclusionAndL3Lines(text) {
  const lines = text.split(/\r?\n/);
  const kept = [];
  let inExclusionSection = false;
  let exclusionLevel = 0;
  let inL3Section = false;
  let l3Level = 0;
  const L3_SKIP_LINE = /^(?:>\s*)?(?:[-*+]\s+|\d+[.)]\s+|\|\s*)?(?:[*_`\[\]\s]|[^\p{L}\p{N}\s]){0,8}L3\b/iu;
  const L3_HEADING = /^#{3,4}\s+(?:[*_`\[\]\s]|[^\p{L}\p{N}\s]){0,8}L3\b/iu;
  const L3_DISPOSITION_SKIP = /(?:permanently\s+skipped|skipped|dropped|rejected|falsified|prohibited|deprecated|banned\s+from\s+plan|永久跳过|已跳过|已证伪|放弃|严禁|禁用|不采用|不建|退役|纠偏)/i;

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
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
    if ((inL3Section || L3_SKIP_LINE.test(line.trim())) && L3_DISPOSITION_SKIP.test(line)) continue;
    if (!inExclusionSection) kept.push({ line, lineNumber: idx + 1 });
  }
  return kept;
}

function hasUnnegatedPatternMatch(text, regex) {
  const kept = stripExclusionAndL3Lines(text).map((x) => x.line).join("\n");
  const GLOBAL_EXCLUSION_AFTER = /(?:permanently\s+skipped|banned\s+from\s+plan|removed\s+from\s+(?:scope|plan)|out\s+of\s+scope|excluded\s+from\s+(?:scope|plan)|永久跳过|已永久跳过|已移出(?:范围|计划)|不纳入(?:范围|计划)|严禁使用|禁止使用)/i;
  const re = new RegExp(regex.source, "gi");
  let m;
  while ((m = re.exec(kept)) !== null) {
    const windowBefore = kept.slice(Math.max(0, m.index - 120), m.index);
    const clauseBefore = windowBefore.split(/[\n。；;!！?？]/).pop() || "";
    const windowAfter = kept.slice(m.index + m[0].length, Math.min(kept.length, m.index + m[0].length + 100));
    const clauseAfter = windowAfter.split(/[\n。；;!！?？]/)[0] || "";
    if (!NEGATED_RISK_CLAUSE.test(clauseBefore) && !GLOBAL_EXCLUSION_AFTER.test(clauseAfter)) {
      return m[0];
    }
  }
  return null;
}

function hasUnnegatedHighRisk(text, extraKeywords = []) {
  const hit = hasUnnegatedPatternMatch(text, HIGH_RISK_KEYWORDS);
  if (hit) return hit;
  for (const kw of extraKeywords) {
    if (typeof kw !== "string" || kw.trim().length < 2) continue;
    const re = buildTokenRegex(kw);
    if (!re) continue;
    const customHit = hasUnnegatedPatternMatch(text, re);
    if (customHit) return customHit;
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
  if (STRONG_TASK_TABLE_HEADING.test(tbl.heading)) return true;
  const idIdx = tbl.headers.findIndex((h) => ID_HDR.test(h));
  const hasOwn = tbl.headers.some((h) => OWNERSHIP_HDR.test(h));
  const hasAct = tbl.headers.some((h, i) => ACTION_HDR.test(h) && !STATUS_HDR.test(h) && i !== idIdx && !OWNERSHIP_HDR.test(h));
  return hasAct && hasOwn && !EVIDENCE_LEDGER_HEADING_RE.test(tbl.heading);
}

/**
 * Extract substantive, distinct L1..L4 ledger entries + their bodies for provenance & L3 sweep checks.
 */
function findEvidenceTiers(text, tables) {
  const found = new Map();
  const tierBodies = { L1: [], L2: [], L3: [], L4: [] };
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
        tierBodies[lvl].push(otherCells);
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
        tierBodies[lvl].push(body);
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
    if (!usedLineIndices.has(i)) {
      if (!found.has(lvl)) found.set(lvl, `line:${i}`);
      tierBodies[lvl].push(rest);
      usedLineIndices.add(i);
    }
  }

  return { found, tierBodies, evidenceTableIndices };
}

/**
 * Extract banned/overturned backticked tokens from L3 entries without grabbing replacement terms
 * that appear after "->" / "changed to" / "use ... instead".
 */
export function extractL3BannedTokens(l3Entries) {
  const GENERIC_SKIP = new Set([
    "l1", "l2", "l3", "l4", "ssot", "sop", "dod", "n/a", "ok", "done", "true", "false",
    "adopt", "iterate", "reject", "kill", "lite", "standard", "deep", "stage", "phase", "mode",
    "draft", "unverified", "superseded", "deferred", "synced", "not_bound",
  ]);
  const BANNED_CLAUSE_RE = /(?:falsified|deprecated|retired|banned|prohibited|skipped|dropped|rejected|overturned|removed|originally\s+planned|voids?|证伪|退役|禁用|严禁|禁止|跳过|放弃|推翻|废弃|纠偏|移除|原计划)/i;
  const REPLACEMENT_SPLIT_RE = /(?:->|→|=>|\b(?:changed\s+to|replaced\s+(?:by|with)|switched\s+to|migrated\s+to|use\s+.{0,30}\s+instead|instead\s+use)\b|改为|替换为|改用|切换为)/i;
  const tokens = new Set();

  for (const entry of l3Entries || []) {
    const clauses = String(entry).split(/[;；。\n]+/);
    for (const clause of clauses) {
      if (!BANNED_CLAUSE_RE.test(clause)) continue;
      // Only take the pre-replacement half so new replacement APIs/schemas are never treated as banned!
      const preReplacement = clause.split(REPLACEMENT_SPLIT_RE)[0] || "";
      for (const m of preReplacement.matchAll(/`([^`]{3,64})`/g)) {
        const tok = m[1].trim();
        if (!tok || tok.includes(" ") && tok.length > 40) continue;
        if (/^\d{4}-\d{2}-\d{2}$/.test(tok) || /^\d+(?:\.\d+)?%?$/.test(tok)) continue;
        if (GENERIC_SKIP.has(tok.toLowerCase())) continue;
        tokens.add(tok);
      }
    }
  }
  return [...tokens];
}

/**
 * Identify Section E L4 Causal Verification tables and sections.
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
        validL4Found = true;
      }
    }
  });

  if (!validL4Found) {
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const hm = lines[i].match(/^(#{2,4})\s+(.+)$/);
      if (!hm) continue;
      const lvl = hm[1].length;
      const title = hm[2];
      if (EVIDENCE_LEDGER_HEADING_RE.test(title)) continue;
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

/**
 * Load optional project-level .verified-planning.json configuration.
 */
export function loadProjectConfig(configPath) {
  if (!configPath || !existsSync(configPath)) return null;
  const raw = readFileSync(configPath, "utf8");
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`Invalid config in ${configPath}: expected a JSON object`);
  }
  return parsed;
}

/**
 * Validate optional process audit trail JSONL file (planning-trace.jsonl).
 */
export function validateTraceLog(tracePath, tier = "deep", isDraft = false) {
  const errors = [];
  const warnings = [];
  if (!existsSync(tracePath)) {
    return { ok: false, entries: 0, errors: [`TRACE_NOT_FOUND: ${tracePath}`], warnings };
  }
  const lines = readFileSync(tracePath, "utf8").split(/\r?\n/);
  const records = [];
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;
    let obj;
    try {
      obj = JSON.parse(trimmed);
    } catch {
      errors.push(`TRACE_INVALID_JSON: line ${i + 1} is not valid JSON.`);
      continue;
    }
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
      errors.push(`TRACE_INVALID_RECORD: line ${i + 1} must be a JSON object.`);
      continue;
    }
    for (const reqKey of ["ts", "stage", "actor", "action", "verdict"]) {
      if (typeof obj[reqKey] !== "string" || !obj[reqKey].trim()) {
        errors.push(`TRACE_MISSING_FIELD: line ${i + 1} missing non-empty string "${reqKey}".`);
      }
    }
    if (typeof obj.ts === "string" && !/(?:^|[^\d])20\d{2}-\d{2}-\d{2}(?:[^\d]|$)/.test(obj.ts)) {
      warnings.push(`TRACE_NON_ISO_TS: line ${i + 1} ts "${obj.ts}" lacks YYYY-MM-DD date.`);
    }
    records.push(obj);
  }

  if (records.length === 0) {
    errors.push(`TRACE_EMPTY: ${tracePath} contains zero valid trace entries.`);
  } else if (tier === "deep" && !isDraft) {
    const hasStage1Neg = records.some(
      (r) =>
        /stage\s*1|search/i.test(r.stage) &&
        /(?:negative|disconfirm|ban|policy|deprecation|red[_-]?line|probe)/i.test(`${r.action} ${r.verdict}`)
    );
    const hasStage3Critic = records.some(
      (r) =>
        /stage\s*3|red[_-]?team|critic/i.test(r.stage) ||
        /fact_policy_hunter|reality_feasibility_breaker|strategy_skeptic/i.test(r.actor)
    );
    const hasGate2 = records.some(
      (r) => /gate\s*2/i.test(r.stage) && /approved|confirmed|tweak_approved/i.test(r.verdict)
    );
    if (!hasStage1Neg) {
      errors.push(`TRACE_MISSING_STAGE1_DISCONFIRMATION: Deep trace requires >=1 Stage 1 negative/disconfirmation search or probe record.`);
    }
    if (!hasStage3Critic) {
      errors.push(`TRACE_MISSING_STAGE3_CRITIC: Deep trace requires >=1 Stage 3 adversarial critic record.`);
    }
    if (!hasGate2) {
      errors.push(`TRACE_MISSING_GATE2_APPROVAL: Deep trace requires >=1 Gate 2 human approval record.`);
    }
  }

  return { ok: errors.length === 0, entries: records.length, errors, warnings };
}

/**
 * Audit workspace integrity around the validated plan:
 *  - Local relative Markdown links inside the plan
 *  - Un-superseded competing plans under docs/
 *  - Deferred tracker sync reminder
 *  - Optional --sweep-l3 scan for residual banned/overturned tokens
 */
export function auditWorkspace({
  planPath,
  planText,
  workspaceDir,
  config = null,
  l3Entries = [],
  strictWorkspace = false,
  sweepL3 = false,
}) {
  const errors = [];
  const warnings = [];
  const wsRoot = resolve(workspaceDir);
  const absPlanPath = planPath ? resolve(planPath) : null;
  const planDir = absPlanPath ? dirname(absPlanPath) : wsRoot;
  const cleanedPlan = stripFencedCodeBlocks(stripLeadingFrontmatter(String(planText || "")));

  // 1. Local relative Markdown link verification
  const linkBody = cleanedPlan.replace(/`[^`]+`/g, "");
  let checkedLinks = 0;
  for (const m of linkBody.matchAll(/\]\(((?!https?:|#|mailto:|customization:|file:|<)[^)\s]+)\)/g)) {
    const rawRel = m[1].split("#")[0];
    if (!rawRel) continue;
    checkedLinks++;
    const fromPlan = resolve(planDir, rawRel);
    const fromWs = resolve(wsRoot, rawRel);
    if (!existsSync(fromPlan) && !existsSync(fromWs)) {
      errors.push(`BROKEN_LOCAL_LINK: relative link "${rawRel}" not found from ${planDir} or ${wsRoot}.`);
    }
  }

  // 2. Competing un-superseded plan scan under docs/
  const docsDir = join(wsRoot, "docs");
  const PLAN_FILE_RE = /(?:plan|roadmap|framework|sprint|strategy|sop|master)/i;
  const SUPERSEDED_BANNER_RE = /(?:Status\s*:\s*(?:Superseded|Terminated|Archived|Deprecated)|DRAFT\s*\/\s*UNVERIFIED)/i;
  const SKIP_DIRS = new Set(["archive", "archived", "templates", "examples", "benchmarks", "owner-action-packs", "node_modules", ".git"]);
  const unsuperseded = [];

  function scanDocsDir(dir, depth) {
    if (!existsSync(dir) || depth > 2) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (SKIP_DIRS.has(entry.name.toLowerCase())) continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        scanDocsDir(full, depth + 1);
      } else if (entry.isFile() && extname(entry.name).toLowerCase() === ".md") {
        if (absPlanPath && resolve(full) === absPlanPath) continue;
        if (!PLAN_FILE_RE.test(entry.name)) continue;
        const head = stripLeadingFrontmatter(readFileSync(full, "utf8")).split(/\r?\n/).slice(0, 25).join("\n");
        if (!SUPERSEDED_BANNER_RE.test(head)) {
          unsuperseded.push(relative(wsRoot, full));
        }
      }
    }
  }
  scanDocsDir(docsDir, 0);
  for (const relDoc of unsuperseded) {
    const msg = `UNSUPERSEDED_LEGACY_PLAN: "${relDoc}" looks like a competing plan without a "Status: Superseded" banner.`;
    if (strictWorkspace) errors.push(msg);
    else warnings.push(msg);
  }

  // 3. Deferred tracker / canvas sync reminder
  const topLines = cleanedPlan.split(/\r?\n/).slice(0, 20).join("\n");
  if (/(?:Canvas|Tracker)\s+Sync\*?\*?\s*:\s*deferred\b/i.test(topLines)) {
    warnings.push(`DEFERRED_TRACKER_SYNC: Governance Metadata records a deferred board/tracker sync; sync when tracker MCP/CLI is available.`);
  }

  // 4. Optional --sweep-l3 residual scan across active workspace docs
  const sweptTokens = [];
  let sweptFiles = 0;
  if (sweepL3) {
    const tokenSet = new Set([
      ...(Array.isArray(config?.forbiddenTerms) ? config.forbiddenTerms.filter((t) => typeof t === "string" && t.trim().length >= 2) : []),
      ...extractL3BannedTokens(l3Entries),
    ]);
    sweptTokens.push(...tokenSet);

    if (sweptTokens.length > 0) {
      const customExcludes = Array.isArray(config?.l3SweepExclude) ? config.l3SweepExclude : [];
      const SWEEP_SKIP_DIRS = new Set([
        ".git", "node_modules", "dist", "build", "archive", "archived",
        "benchmarks", "evals", "examples", ".next", "coverage",
      ]);

      function isExcludedRel(relPath) {
        const norm = relPath.replace(/\\/g, "/");
        return customExcludes.some((ex) => {
          const clean = String(ex).replace(/\\/g, "/").replace(/\/+$/, "");
          return clean && (norm === clean || norm.startsWith(`${clean}/`));
        });
      }

      function walkSweep(dir) {
        if (!existsSync(dir)) return;
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
          const full = join(dir, entry.name);
          const rel = relative(wsRoot, full);
          if (isExcludedRel(rel)) continue;
          if (entry.isDirectory()) {
            if (SWEEP_SKIP_DIRS.has(entry.name.toLowerCase())) continue;
            walkSweep(full);
          } else if (entry.isFile()) {
            if (absPlanPath && resolve(full) === absPlanPath) continue;
            const ext = extname(entry.name).toLowerCase();
            if (ext !== ".md" && ext !== ".txt") continue;
            if (/^test[_-]/i.test(entry.name)) continue;
            const raw = readFileSync(full, "utf8");
            const body = stripLeadingFrontmatter(raw);
            // Skip explicitly Superseded/Terminated historical files
            if (SUPERSEDED_BANNER_RE.test(body.split(/\r?\n/).slice(0, 20).join("\n"))) continue;
            sweptFiles++;
            const activeLines = stripExclusionAndL3Lines(stripFencedCodeBlocks(body));
            for (const tok of sweptTokens) {
              const tokRe = buildTokenRegex(tok);
              if (!tokRe) continue;
              for (const { line, lineNumber } of activeLines) {
                tokRe.lastIndex = 0;
                const m = tokRe.exec(line);
                if (!m) continue;
                const before = line.slice(Math.max(0, m.index - 80), m.index);
                const after = line.slice(m.index + m[0].length, m.index + m[0].length + 80);
                if (
                  NEGATED_RISK_CLAUSE.test(before) ||
                  /(?:严禁|禁止|禁用|跳过|移出|弃用|\b(?:ban(?:ned)?|prohibit(?:ed)?|deprecated|never\s+use|do\s+not\s+use)\b)/i.test(before + " " + after)
                ) {
                  continue;
                }
                errors.push(`L3_SWEEP_RESIDUAL: banned/overturned token "${tok}" still active in ${rel}:${lineNumber}`);
                break; // One report per token per file to stay readable
              }
            }
          }
        }
      }
      walkSweep(wsRoot);
    }
  }

  return {
    ok: errors.length === 0,
    checkedLinks,
    unsupersededPlans: unsuperseded,
    sweptTokens,
    sweptFiles,
    errors,
    warnings,
  };
}

export function validatePlanContent(rawText, tier, options = {}) {
  const errors = [];
  const warnings = [];
  const resolvedTier = tier === undefined ? "standard" : String(tier).toLowerCase();
  const config = options?.config || null;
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

  // 1. Bareback downgrade guard on Lite (including project-configured deepTriggerKeywords)
  const extraDeepKeywords = Array.isArray(config?.deepTriggerKeywords) ? config.deepTriggerKeywords : [];
  if (resolvedTier === "lite" && !hasDraftBanner) {
    const hit = hasUnnegatedHighRisk(text, extraDeepKeywords);
    if (hit) {
      errors.push(
        `BAREBACK_DOWNGRADE: tier "lite" document references unnegated high-risk term "${hit}" without a prominent top "DRAFT / UNVERIFIED" banner.`
      );
    }
  }

  // 1b. Project-configured forbiddenTerms guard (active sections outside L3 / Non-Goals)
  const forbiddenTerms = Array.isArray(config?.forbiddenTerms) ? config.forbiddenTerms : [];
  for (const term of forbiddenTerms) {
    if (typeof term !== "string" || term.trim().length < 2) continue;
    const re = buildTokenRegex(term);
    if (!re) continue;
    const hit = hasUnnegatedPatternMatch(text, re);
    if (hit) {
      errors.push(`FORBIDDEN_TERM_VIOLATION: active plan text uses project-forbidden term "${hit}" (from .verified-planning.json).`);
    }
  }

  const tables = parseMarkdownTables(text);

  // 2. Structured substantive L1-L4 evidence ledger + Deep L1 provenance check
  const { found: evidenceTiers, tierBodies, evidenceTableIndices } = findEvidenceTiers(text, tables);
  if (resolvedTier === "standard" || resolvedTier === "deep") {
    const missing = ["L1", "L2", "L3", "L4"].filter((lvl) => !evidenceTiers.has(lvl));
    if (missing.length > 0) {
      errors.push(
        `MISSING_EVIDENCE_TIERS: missing substantive, distinct ledger entries for [${missing.join(", ")}] (stub values like "待补充/无/-", section headings, or single-line stuffing are rejected).`
      );
    }
    const l1Combined = tierBodies.L1.join("\n");
    if (resolvedTier === "deep" && evidenceTiers.has("L1")) {
      if (!/\b20\d{2}-\d{2}-\d{2}\b/.test(l1Combined)) {
        errors.push(
          `DEEP_L1_MISSING_DATE: tier "deep" requires at least one YYYY-MM-DD observation/effective date inside L1 evidence entries.`
        );
      }
      if (!L1_PROVENANCE_RE.test(l1Combined)) {
        errors.push(
          `DEEP_L1_MISSING_SOURCE: tier "deep" L1 entries must cite an explicit source/probe pointer (URL, official doc/policy ref, repo path, or live command/log observation).`
        );
      }
    } else if (!/\b20\d{2}-\d{2}-\d{2}\b/.test(text)) {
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

  // 4. Structured SOP table check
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

  const { validL4Found, l4TableIndices } = findL4VerdictTablesAndSections(text, tables, evidenceTableIndices);

  // 5. Structured Task Tables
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

  const out = {
    ok: errors.length === 0,
    tier: resolvedTier,
    stats: { chars: len, tables: tables.length, numberedTaskRows, validTaskTableCount },
    errors,
    warnings,
  };

  // Optional workspace audit & L3 residual sweep
  if (options?.workspaceDir) {
    const wsRes = auditWorkspace({
      planPath: options.planPath,
      planText: withoutBom,
      workspaceDir: options.workspaceDir,
      config,
      l3Entries: tierBodies.L3,
      strictWorkspace: Boolean(options.strictWorkspace),
      sweepL3: Boolean(options.sweepL3),
    });
    errors.push(...wsRes.errors);
    warnings.push(...wsRes.warnings);
    out.workspaceAudit = {
      checkedLinks: wsRes.checkedLinks,
      unsupersededPlans: wsRes.unsupersededPlans,
      sweptTokens: wsRes.sweptTokens,
      sweptFiles: wsRes.sweptFiles,
    };
  }

  // Optional process audit trace validation
  if (options?.tracePath) {
    const tr = validateTraceLog(options.tracePath, resolvedTier, hasDraftBanner);
    errors.push(...tr.errors);
    warnings.push(...tr.warnings);
    out.traceAudit = { entries: tr.entries, ok: tr.ok };
  }

  out.ok = errors.length === 0;
  return out;
}

export function parseCliArgs(argv) {
  let filePath = null;
  let tier = undefined;
  let workspaceDir = null;
  let strictWorkspace = false;
  let sweepL3 = false;
  let configPath = null;
  let tracePath = null;
  let help = false;
  let endOfOptions = false;

  const takeValue = (flag, i) => {
    if (i + 1 >= argv.length || argv[i + 1].startsWith("-")) {
      throw new Error(`Missing value after ${flag}`);
    }
    return argv[i + 1];
  };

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
      tier = takeValue("--tier", i).toLowerCase();
      i++;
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
    if (!endOfOptions && a === "--workspace") {
      workspaceDir = takeValue("--workspace", i);
      i++;
      continue;
    }
    if (!endOfOptions && a.startsWith("--workspace=")) {
      workspaceDir = a.slice("--workspace=".length);
      continue;
    }
    if (!endOfOptions && a === "--strict-workspace") {
      strictWorkspace = true;
      continue;
    }
    if (!endOfOptions && a === "--sweep-l3") {
      sweepL3 = true;
      continue;
    }
    if (!endOfOptions && a === "--config") {
      configPath = takeValue("--config", i);
      i++;
      continue;
    }
    if (!endOfOptions && a.startsWith("--config=")) {
      configPath = a.slice("--config=".length);
      continue;
    }
    if (!endOfOptions && a === "--check-trace") {
      tracePath = takeValue("--check-trace", i);
      i++;
      continue;
    }
    if (!endOfOptions && a.startsWith("--check-trace=")) {
      tracePath = a.slice("--check-trace=".length);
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

  return {
    help,
    filePath,
    tier: tier === undefined ? "standard" : tier,
    workspaceDir,
    strictWorkspace,
    sweepL3,
    configPath,
    tracePath,
  };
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
    console.log(
      "Usage: node validate_plan.mjs <plan.md> [--tier lite|standard|deep] [--workspace <dir>] [--strict-workspace] [--sweep-l3] [--config <path>] [--check-trace <trace.jsonl>]"
    );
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

  const effectiveWs = parsed.workspaceDir ? resolve(parsed.workspaceDir) : parsed.sweepL3 ? dirname(fullPath) : null;
  let config = null;
  try {
    const cfgFile = parsed.configPath
      ? resolve(parsed.configPath)
      : effectiveWs && existsSync(join(effectiveWs, ".verified-planning.json"))
        ? join(effectiveWs, ".verified-planning.json")
        : null;
    if (parsed.configPath && !existsSync(cfgFile)) {
      throw new Error(`Config file not found: ${cfgFile}`);
    }
    if (cfgFile) config = loadProjectConfig(cfgFile);
  } catch (err) {
    console.error(`Error loading config: ${err.message}`);
    process.exit(2);
  }

  const result = validatePlanContent(content, parsed.tier, {
    planPath: fullPath,
    workspaceDir: effectiveWs,
    strictWorkspace: parsed.strictWorkspace,
    sweepL3: parsed.sweepL3,
    config,
    tracePath: parsed.tracePath ? resolve(parsed.tracePath) : null,
  });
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
