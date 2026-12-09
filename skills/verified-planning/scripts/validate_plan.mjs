#!/usr/bin/env node
/**
 * Structural, evidence-provenance, workspace, L3-sweep, handoff, conditional-unlock,
 * and audit-trace quality gate for verified-planning SSOT deliverables (v1.7.0).
 *
 * Usage:
 *   node validate_plan.mjs <plan.md> [--tier lite|standard|deep]
 *     [--workspace <dir>] [--strict-workspace] [--sweep-l3] [--sweep-ext .md,.txt,.json]
 *     [--config <path>] [--check-trace <trace.jsonl>] [--plan-sha256 <hex>] [--min-rounds <N>]
 *     [--handoff <execution_handoff.v1.json> | --from-bundle <execution_handoff.v1.json>]
 */

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const VALIDATOR_DIR = dirname(fileURLToPath(import.meta.url));
const CONTRACT_PATH = resolve(VALIDATOR_DIR, "..", "assets", "epistemic-contract.v2.json");
export const EXPECTED_CONTRACT_SHA256 = "sha256:83771f48797f7c1c164543666e7d8e2a25243123749c4aedbb95940fb3fd8d3d";

const VALID_TIERS = ["lite", "standard", "deep"];
const MAX_SWEEP_FILE_BYTES = 4 * 1024 * 1024; // 4MB safety cap per swept file
const PREFIXED_SHA256_RE = /^sha256:[0-9a-f]{64}$/;
const BARE_SHA256_RE = /^[0-9a-f]{64}$/i;

export function loadVendoredContract() {
  const buf = readFileSync(CONTRACT_PATH);
  const sha256 = "sha256:" + createHash("sha256").update(buf).digest("hex");
  const data = JSON.parse(buf.toString("utf8").replace(/^\uFEFF/, ""));
  return { path: CONTRACT_PATH, sha256, data };
}

// Stub / placeholder cells (rejected in L1-L4 ledger, SOP gates, Acceptance cells, and trace evidence)
const STUB_CELL = /^(?:待补充|待定|暂定|待确认|无|空|略|tbd|todo|n\/a|na|none|null|ok|-+|--+|—+|\.{2,})$/i;

// Hollow / non-observable acceptance cells (checked ONLY inside Acceptance/DoD columns)
const HOLLOW_EXACT = /^(?:已完成|完成|已优化|优化完成|已完成优化|效果良好|基本完成|正常上线|表现良好|测试通过|上线成功|按期交付|按期完成|确保正常上线|确保功能正常|确保可用|提升用户体验|改善体验|提升质量|提升效率|已解决|无问题|待补充|待定|暂定|待确认|无|tbd|todo|n\/a|na|none|done|completed|finished|improved|looks good|works well|works as expected|passed|ok|complete refactor|complete migration|complete task|successfully deployed|successfully deployed and verified|ensure it works properly|-+|--+|—+)$/i;
const HOLLOW_COMPOSITE = /^(?:(?:已完成优化|已完成|完成|已优化|优化完成|效果良好|基本完成|正常上线|表现良好|测试通过|并上线|无问题|无报错|按期交付|按期完成|提升用户体验|确保(?:正常|功能正常|上线|可用)|done|completed|improved|works well|works as expected|looks good|successfully deployed|and verified)[，,。.;；!！、\s]*)+$/i;
const VAGUE_OUTCOME_PHRASE = /^(?:确保.{0,8}(?:正常|上线|可用|稳定)|提升.{0,10}(?:用户体验|体验|质量|效率|性能)|按期(?:交付|完成|上线)|ensure\s+(?:it\s+)?works(?:\s+properly)?|successfully\s+(?:deployed|launched|completed)(?:\s+and\s+verified)?|complete\s+(?:the\s+)?(?:refactor|migration|task|work))$/i;

// High-risk compliance / ban / migration / legal / privacy / supplement keywords
const HIGH_RISK_KEYWORDS = /(?:封号|禁词|受限行业|受限品|合规红线|合规资质|违禁|限流|广告审核|私信引流|健康补剂|保健品|膳食营养|功效宣称|功效卖点|\bfda\b|生产迁移|线上迁移|数据库迁移|专利风险|隐私合规|支付通道|医疗宣称|法律风险|\bban\s+risk\b|\baccount\s+suspension\b|\bpolicy\s+violation\b|\bregulated\s+goods\b|\brestricted\s+category\b|\bsupplements?\b|\bhealth\s+claims?\b|\bmedical\s+claims?\b|\bproduction\s+migration\b|\bgdpr\b|\bhipaa\b|\bprivacy\s+compliance\b|\bpayment\s+compliance\b)/i;

// Strict clause negation & retirement recognition
const EXPLICIT_EXCLUSION_BEFORE = /(?:不涉及|不含|并非|排除|不触碰|不在范围|范围外|非目标|跳过|严禁|禁止|禁用|不用|别用|切勿|无需|彻底退役|已退役|退役|已废弃|废弃|已弃用|弃用|已下线|下线|已移除|移除|已停用|停用|\b(?:not\s+(?:in\s+scope|applicable|included|used|allowed|covered)|never\s+use|do\s+not\s+use|don'?t\s+use|out\s+of\s+scope|excluded?|non-goal|skip(?:ped|ping)?|exempt|prohibited|banned|forbidden|avoid(?:ing)?|retired|deprecated|sunset|discontinued|dropped|removed|(?:zero|no|0)\s+(?:leftover|residual|remaining|active))\b)/i;
const DIRECT_NEGATOR_IMMEDIATELY_BEFORE = /(?:(?:^|[\s(（])\s*(?:无|非|不)$|\b(?:no|zero|without|not|non)\b(?!-)(?:\s+(?:a|an|the|any|active|external|real|actual|live)){0,2}$)/i;
const NON_EXCLUDING_IDIOM_BEFORE = /(?:\b(?:do\s+not|don'?t|never|not)\s+(?:skip|avoid|omit|ignore)\b|不要跳过|\bnot\s+only\b|\bzero\s+downtime\b|\bwithout\s+delay\b)/i;
const GLOBAL_EXCLUSION_AFTER = /(?:permanently\s+skipped|banned\s+from\s+plan|removed\s+from\s+(?:scope|plan)|out\s+of\s+scope|excluded\s+from\s+(?:scope|plan)|not\s+applicable|not\s+in\s+scope|\b(?:is|was|are|were|has\s+been)\s+(?:retired|deprecated|sunset|discontinued|removed|dropped|obsolete)\b|永久跳过|已永久跳过|已移出(?:范围|计划)|不纳入(?:范围|计划)|严禁使用|禁止使用|已禁用|已废止|(?:已于[^，。,;；]{0,24}|已经?|彻底)?(?:退役|废弃|弃用|下线|停用|移除))/i;

const EXCLUSION_HEADING = /^#{1,4}\s+.*(?:exclusions?|non-?goals?|out\s+of\s+scope|非目标|不在范围|范围外|排除项)/i;
const DRAFT_BANNER_RE = /DRAFT\s*\/\s*UNVERIFIED/i;
const DRAFT_BANNER_NEGATED = /(?:(?:并非|不是|非)\s*|not\s+|no\s+longer\s+)DRAFT\s*\/\s*UNVERIFIED/i;

// Concrete Deep L1 provenance pointer (v1.6.0 VP-4: bare CJK 文档/政策/条款/日志/源码 removed!)
const L1_PROVENANCE_RE = /(?:https?:\/\/\S+|\[(?:EV|CLM|CNT|ADV)-[A-Z0-9_-]+\]|(?:[\w.-]+\/[\w./-]+\.[a-z0-9]{1,8}|[\w./-]+\.(?:md|json|jsonl|mjs|cjs|py|yml|yaml|liquid|sql|sh|xml|csv|toml|cfg|conf|log))\b|`[^`]*(?:[\/\s]|[\w-]\.(?:md|json|mjs|ts|tsx|py|sh|liquid|sql|xml|yml)|--[a-z])[^`]*`|\b(?:HTTP\s*[1-5]\d{2}|exit\s*0|p(?:50|95|99)\s*(?:=|at|<|>|≤|≥)?\s*\d|RFC\s*\d+|CFR\s*\d+|U\.S\.C\.|ISO\s*\d+|ASTM\s*[A-Z]\d+|HTS\s*\d{4}|v20\d{2}[-.]\d{2}|APM\s+logs?|Datadog|Search\s+Central|Webmaster|DOJ\s+v\.|official\s+(?:docs?|documentation|policy|spec|changelog)|docs?\s+confirm|changelog|release\s+notes|repo\s+probe|live\s+probe|telemetry|audit\s+log|source\s*:|export\s+confirm)\b|官方(?:文档|政策|条款|规范|公告|变更日志)(?:\s*[（(:：《]|\s*v?\d|\s*(?:确认|明确|发布|显示|彻底退役))|现网(?:抓包|实测)|实测(?:发现|确认|数据|输出|日志|返回)|抓包(?:确认|显示|返回)|庭审(?:证词|记录)|源码\s*[:：（(]|日志\s*[:：（(]|来源\s*[:：]|依据\s*[:：])/i;

// Positive observability indicator for Deep Phase 0-1 task DoD cells (VP-5)
const OBSERVABLE_DOD_RE = /(?:\d|%|[<>≤≥]=?|https?:\/\/|\[(?:EV|CLM|CNT|ADV)-[A-Z0-9_-]+\]|\.(?:md|json|jsonl|csv|xml|html|pdf|sql|py|mjs|js|ts|tsx|yml|yaml|png|webp|jpg|svg|log|txt|sh|tsv|xlsx)\b|\b(?:exit\s*\d+|HTTP\s*\d{3}|SHA(?:256)?|JSON|JSONL|CSV|SQL|CLI|API|PR|diff|pytest|npm|node|curl|grep|rg|psql|playwright|linter|sign-?off|written|recorded|receipt|screenshot|pass(?:es|ed)?\s+\d|skipped\s+per\s+l3|zero\s+(?:errors?|duplicates?|conflicts?|violations?|residuals?|hits?|drift)|0\s*(?:errors?|duplicates?|conflicts?|violations?|residuals?|hits?|px))\b|退出码|返回\s*\d|写出|写入|输出|生成|命中数|签字|书面确认|截图|实测|抓包|复测|清单|报告|校验通过|零报错|零违规|零冲突|零残留|无溢出|已移出|已同步|已记录)/i;

// Measurable threshold indicator for Deep Section E Adopt/Reject verification rules (VP-5)
const MEASURABLE_VERDICT_RE = /(?:\d|%|[<>≤≥]=?|=|\b(?:zero|any\s+duplicate|exit\s*0|ban(?:ned)?|suspended|403|404|5xx|rollback|compliance_block)\b|零|任一|封号|停服|禁用|退出码|回滚)/i;

// Tech-layer false positive guard for L1-L4 evidence detection
const TECH_LAYER_NOISE = /\bL[1-4]\s+(?:cache|switch|router|bgp|tcp|udp|load\s+balancer|network|protocol|forwarding|vlan)\b/i;

function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildTokenRegex(term) {
  const trimmed = String(term || "").trim();
  if (!trimmed) return null;
  const esc = escapeRegex(trimmed);
  const startBound = /^[a-zA-Z0-9_]/.test(trimmed) ? "(?<![a-zA-Z0-9_])" : "";
  const endBound = /[a-zA-Z0-9_]$/.test(trimmed) ? "(?![a-zA-Z0-9_])" : "";
  return new RegExp(`${startBound}${esc}${endBound}`, "gi");
}

/**
 * Strip inline code spans using matched backtick runs (handles `` `foo` `` properly on a single line).
 */
function stripInlineCodeLine(line) {
  let out = "";
  let i = 0;
  while (i < line.length) {
    if (line[i] === "`") {
      let run = 1;
      while (i + run < line.length && line[i + run] === "`") run++;
      const closeMarker = "`".repeat(run);
      const endIdx = line.indexOf(closeMarker, i + run);
      if (endIdx >= 0) {
        out += " ";
        i = endIdx + run;
        continue;
      }
    }
    out += line[i++];
  }
  return out;
}

/**
 * Validate at least one real calendar YYYY-MM-DD date (supports ISO timestamps; rejects 2099-99-99, 2026-02-30, 2000-00-00).
 */
export function hasValidCalendarDate(text) {
  const re = /(?:^|[^\d])(20[1-3]\d)-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])(?:[^\d]|$)/g;
  let m;
  while ((m = re.exec(String(text || ""))) !== null) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d) {
      return true;
    }
  }
  return false;
}

const INVISIBLE_CHARS_RE = /[\u200B-\u200D\u2060\uFEFF\u202A-\u202E\u2066-\u2069]/g;
function stripInvisibles(s) {
  return String(s || "").replace(INVISIBLE_CHARS_RE, "");
}

function findInvalidIsoDates(text) {
  const re = /(?:^|[^\d])(\d{4})-(\d{2})-(\d{2})(?:[^\d]|$)/g;
  const bad = [];
  let m;
  while ((m = re.exec(String(text || ""))) !== null) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    if (y < 1970 || y > 2199) continue;
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (mo < 1 || mo > 12 || d < 1 || d > 31 || dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
      bad.push(`${m[1]}-${m[2]}-${m[3]}`);
    }
  }
  return bad;
}

function parseStrictIsoUtcMs(iso) {
  const m = String(iso || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  return dt.getTime();
}

export function getClaimEvidenceIds(claim) {
  if (!claim || typeof claim !== "object") return [];
  if (Array.isArray(claim.evidence_ids) && claim.evidence_ids.length > 0) {
    return claim.evidence_ids.filter((x) => typeof x === "string" && x.trim()).map((x) => x.trim());
  }
  if (Array.isArray(claim.evidence_links) && claim.evidence_links.length > 0) {
    return claim.evidence_links
      .map((x) => (typeof x === "string" ? x : x?.evidence_id || x?.id || ""))
      .filter((x) => typeof x === "string" && x.trim())
      .map((x) => x.trim());
  }
  return Array.isArray(claim.evidence_ids) ? claim.evidence_ids : [];
}

function parseLeadingFrontmatter(md) {
  const m = String(md || "").match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!m) return { frontmatter: "", body: String(md || ""), lineCount: 0 };
  const lines = m[1].split(/\r?\n/);
  let yamlKeyCount = 0;
  let allowTopLevelSeq = false;
  for (const line of lines) {
    if (!line.trim()) continue;
    if (/^(?:#{2,6}\s+|\|)/.test(line)) return { frontmatter: "", body: String(md || ""), lineCount: 0 };
    if (/^[a-zA-Z0-9_-]+\s*:/.test(line)) {
      yamlKeyCount++;
      allowTopLevelSeq = /^[a-zA-Z0-9_-]+\s*:\s*(?:#.*)?$/.test(line);
    } else if (/^[ \t]+\S/.test(line) || /^#(?!#)/.test(line)) {
      continue;
    } else if (allowTopLevelSeq && /^-\s+/.test(line)) {
      continue;
    } else {
      return { frontmatter: "", body: String(md || ""), lineCount: 0 };
    }
  }
  if (yamlKeyCount === 0) return { frontmatter: "", body: String(md || ""), lineCount: 0 };
  const consumed = m[0];
  const consumedLines = consumed.replace(/\r?\n$/, "").split(/\r?\n/).length;
  return { frontmatter: m[1], body: md.slice(consumed.length), lineCount: consumedLines };
}

function stripLeadingFrontmatter(md) {
  return parseLeadingFrontmatter(md).body;
}

export function stripFencedCodeBlocks(md, preserveLineNumbers = false) {
  const lines = String(md || "").split(/\r?\n/);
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
        if (preserveLineNumbers) out.push("");
        continue;
      }
      out.push(line);
    } else {
      if (preserveLineNumbers) out.push("");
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

function stripHtmlComments(md, preserveLineNumbers = false) {
  return String(md || "").replace(/<!--[\s\S]*?-->/g, (m) => (preserveLineNumbers ? m.replace(/[^\n]/g, "") : ""));
}

function blankFrontmatterAndFencesPreserveLines(rawMd) {
  const { body, lineCount } = parseLeadingFrontmatter(String(rawMd || "").replace(/^\uFEFF/, ""));
  const blankPrefix = lineCount > 0 ? Array(lineCount).fill("").join("\n") + "\n" : "";
  return blankPrefix + stripHtmlComments(stripFencedCodeBlocks(body, true), true);
}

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

function getTopPreambleLines(bodyText, maxLines = 8) {
  const lines = stripHtmlComments(stripFencedCodeBlocks(bodyText)).split(/\r?\n/);
  const preamble = [];
  for (const raw of lines) {
    const l = raw.trim();
    if (!l) continue;
    if (/^#{2,6}\s+/.test(l) || isGfmSeparatorLine(l) || (l.startsWith("|") && l.endsWith("|"))) break;
    preamble.push(l);
    if (preamble.length >= maxLines) break;
  }
  return preamble;
}

/**
 * Detect a prominent top DRAFT / UNVERIFIED banner (ignores inline-code explanatory mentions like `` `DRAFT / UNVERIFIED` ``).
 */
export function hasTopDraftBanner(text) {
  const body = stripLeadingFrontmatter(String(text || "").replace(/^\uFEFF/, ""));
  const topBlock = stripInvisibles(
    getTopPreambleLines(body, 6)
      .map((l) => stripInlineCodeLine(l))
      .join("\n")
  ).slice(0, 500);
  if (!DRAFT_BANNER_RE.test(topBlock)) return false;
  if (DRAFT_BANNER_NEGATED.test(topBlock)) return false;
  return true;
}

/**
 * Check ONLY YAML frontmatter `status:` (stripping inline `#` comments, supporting CJK) or top preamble
 * for a non-negated Superseded / Terminated / Archived / Deprecated / DRAFT banner.
 */
const TERMINATED_VERDICT_STATUSES = new Set(["hard_prohibited", "retired_by_human"]);
const UNLOCK_VERDICT_STATUSES = new Set(["viable_via_unlock"]);

export function normalizeVerdictStatus(raw, contract = null) {
  if (typeof raw !== "string") return raw;
  const s = raw.trim();
  const aliases = contract?.legacy_mappings?.stage_a_verdict_status_aliases || {
    go: "viable_now",
    conditional: "viable_conditional",
    infeasible_with_mus: "viable_via_unlock",
    killed_human_override: "retired_by_human",
  };
  return aliases[s] || s;
}

export function normalizeMatrixStatus(raw, contract = null) {
  if (typeof raw !== "string") return raw;
  const s = raw.trim();
  const aliases = contract?.legacy_mappings?.matrix_status_aliases || {
    viable: "viable_now",
    conditional: "viable_conditional",
    not_viable: "viable_via_unlock",
    blocked: "blocked_access",
  };
  return aliases[s] || s;
}

export function hasTopUnlockRequiredBanner(rawMd) {
  const { frontmatter, body } = parseLeadingFrontmatter(String(rawMd || "").replace(/^\uFEFF/, ""));
  if (frontmatter) {
    for (const fmLine of frontmatter.split(/\r?\n/)) {
      const cleanFm = fmLine.replace(/\s+#.*$/, "").trim();
      if (/^status\s*:\s*["']?(?:conditional\s*[-—–]\s*unlock\s+required|viable_via_unlock|unlock_required|条件解锁|有条件可执行)["']?\s*$/i.test(cleanFm)) {
        return true;
      }
    }
  }
  const preambleLines = getTopPreambleLines(body, 8);
  const TOP_UNLOCK_RE =
    /^(?:>\s*)?(?:[^\p{L}\p{N}\s]{1,4}\s*)?(?:Status|状态)\s*[:：]\s*(?:Conditional\s*[-—–:/]\s*Unlock\s+Required\b|有条件\s*[-—–:/]\s*需先解锁|条件解锁)/iu;
  return preambleLines.some((l) => TOP_UNLOCK_RE.test(l.replace(/\*\*|__/g, "")));
}

export function hasTopTerminatedBanner(rawMd) {
  const { frontmatter, body } = parseLeadingFrontmatter(String(rawMd || "").replace(/^\uFEFF/, ""));
  if (frontmatter) {
    for (const fmLine of frontmatter.split(/\r?\n/)) {
      const cleanFm = fmLine.replace(/\s+#.*$/, "").trim();
      if (/^status\s*:\s*["']?(?:terminated(?:\s*\/\s*archived)?|archived|已终止|已废止|已归档)["']?\s*$/i.test(cleanFm)) {
        return true;
      }
    }
  }
  const preambleLines = getTopPreambleLines(body, 8);
  const TOP_TERM_RE =
    /^(?:>\s*)?(?:[^\p{L}\p{N}\s]{1,4}\s*)?(?:Status|状态)\s*[:：]\s*(?:Terminated(?:\s*\/\s*Archived)?\b|已终止|已废止)/iu;
  return preambleLines.some((l) => TOP_TERM_RE.test(l.replace(/\*\*|__/g, "")));
}

export function hasTopSupersededOrDraftBanner(rawMd) {
  const { frontmatter, body } = parseLeadingFrontmatter(String(rawMd || "").replace(/^\uFEFF/, ""));
  if (frontmatter) {
    for (const fmLine of frontmatter.split(/\r?\n/)) {
      const cleanFm = fmLine.replace(/\s+#.*$/, "").trim();
      if (/^status\s*:\s*["']?(?:superseded|terminated|archived|deprecated|draft|已废止|已替代|已归档)["']?\s*$/i.test(cleanFm)) {
        return true;
      }
    }
  }
  if (hasTopDraftBanner(body)) return true;
  const preambleLines = getTopPreambleLines(body, 8);
  const TOP_STATUS_RE =
    /^(?:>\s*)?(?:[^\p{L}\p{N}\s]{1,4}\s*)?(?:Status|状态)\s*[:：]\s*(?:(?:Superseded|Terminated|Archived|Deprecated)\b|已废止|已替代|已归档)/iu;
  return preambleLines.some((l) => TOP_STATUS_RE.test(l.replace(/\*\*|__/g, "")));
}

function stripExclusionAndL3Lines(text) {
  const lines = text.split(/\r?\n/);
  const kept = [];
  let inExclusionSection = false;
  let exclusionLevel = 0;
  let inL3Section = false;
  let l3Level = 0;
  const L3_SKIP_LINE = /^(?:>\s*)?(?:[-*+]\s+|\d+[.)]\s+|\|\s*)?(?:[*_`\[\]\s]|[^\p{L}\p{N}\s]){0,8}L3\b/iu;
  const L3_HEADING = /^#{3,4}\s+(?:[*_`\[\]\s]|[^\p{L}\p{N}\s]){0,8}L3\b/iu;
  const L3_DISPOSITION_SKIP = /(?:permanently\s+skipped|skipped|dropped|rejected|falsified|prohibited|deprecated|banned\s+from\s+plan|overturned|changed\s+to|replaced\s+(?:by|with)|switched\s+to|migrated\s+to|originally\s+(?:planned|considered)|breaks_when|reopen_if|scoped\s+guard|parked\s+pending\s+unlock|regime[- ]blocked|unlocked_by_evidence|永久跳过|已跳过|已证伪|放弃|严禁|禁用|不采用|不建|退役|纠偏|推翻|改为|替换为|改用|切换为|原计划|条件性失效|暂存待解锁|失效边界|边界内禁用|已由实证解锁)/i;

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

function isMatchNegatedInClause(line, matchIndex, matchLength, isStructuredData = false) {
  if (isStructuredData) return false;
  const beforeRaw = line.slice(Math.max(0, matchIndex - 110), matchIndex);
  // Split on pipes, sentence terminators (including ASCII "." followed by space/EOL), and contrastive pivots
  const sentenceBefore = beforeRaw.split(/[\n|。；;!！?？]|\.(?=\s|$)/).pop() || "";
  const pivotedBefore =
    sentenceBefore
      .split(/(?:\b(?:but|however|yet|instead|rather|then|so\s+(?:deploy|use|run|enable|ship|adopt|execute))\b|但是|不过|而是|然后|直接|仅|只|改用|改为|所以(?:部署|上线|使用|采用|执行))/i)
      .pop() || "";
  const clauseBefore = pivotedBefore.replace(/[`*_~]/g, "").replace(/["'「『“（(\s]+$/, " ").trimEnd();

  const afterRaw = line.slice(matchIndex + matchLength, Math.min(line.length, matchIndex + matchLength + 110));
  const clauseAfter = (afterRaw.split(/[\n|。；;!！?？]|\.(?=\s|$)/)[0] || "").replace(/[`*_~]/g, "");

  // Reject double negations ("do not skip GDPR") & non-excluding idioms ("not only", "zero downtime", "without delay")
  if (NON_EXCLUDING_IDIOM_BEFORE.test(clauseBefore)) {
    return GLOBAL_EXCLUSION_AFTER.test(clauseAfter);
  }
  // If comma precedes a distinct positive action verb ("无需审批，执行生产迁移" / "confirm zero leftover lint warnings, run migration"), don't bleed negation across the comma
  const lastCommaIdx = Math.max(clauseBefore.lastIndexOf(","), clauseBefore.lastIndexOf("，"));
  const effectiveBefore =
    lastCommaIdx >= 0 && /(?:执行|部署|上线|跑|做|开启|启用|\b(?:execute|run|deploy|ship|launch|enable|start|migrate)\b)/i.test(clauseBefore.slice(lastCommaIdx + 1))
      ? clauseBefore.slice(lastCommaIdx + 1)
      : clauseBefore;

  if (EXPLICIT_EXCLUSION_BEFORE.test(effectiveBefore)) return true;
  if (DIRECT_NEGATOR_IMMEDIATELY_BEFORE.test(effectiveBefore)) return true;
  if (GLOBAL_EXCLUSION_AFTER.test(clauseAfter)) return true;
  return false;
}

function findUnnegatedPatternMatch(text, regex) {
  const activeLines = stripExclusionAndL3Lines(text);
  const re = new RegExp(regex.source, "gi");
  for (const { line, lineNumber } of activeLines) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(line)) !== null) {
      if (!isMatchNegatedInClause(line, m.index, m[0].length, false)) {
        return { match: m[0], lineNumber };
      }
    }
  }
  return null;
}

function hasUnnegatedHighRisk(text, extraKeywords = []) {
  const hit = findUnnegatedPatternMatch(text, HIGH_RISK_KEYWORDS);
  if (hit) return hit.match;
  for (const kw of extraKeywords) {
    if (typeof kw !== "string" || kw.trim().length < 2) continue;
    const re = buildTokenRegex(kw);
    if (!re) continue;
    const customHit = findUnnegatedPatternMatch(text, re);
    if (customHit) return customHit.match;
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

// Shared column/heading classification patterns
const ID_HDR = /(?:\b(?:id|task\s*id)\b|编号|序号|排序|任务号|#)/i;
const STATUS_HDR = /(?:\bstatus\b|状态)/i;
const ACTION_HDR = /(?:\b(?:action|task|deliverable|description|steps?)\b|动作|任务|交付|内容|改动|工作|具体)/i;
const OWNERSHIP_HDR = /(?:\b(?:owner|agent)\b|分工|负责|责任)/i;
const ACCEPTANCE_HDR = /(?:\b(?:dod|acceptance|definition\s+of\s+done|verification)\b|验收(?!负责|人|门|状态)|核验(?!负责|人|门|状态)|可观测)/i;
const STOP_HDR = /(?:\b(?:stop|fallback|rollback|halt|abort|pivot|unlock|pause|reopen|switch[- ]?path)\b|止损|回滚|熔断|降级|转向|切换路径|解锁门|暂存|暂停)/i;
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

function findEvidenceTiers(text, tables) {
  const found = new Map();
  const tierBodies = { L1: [], L2: [], L3: [], L4: [] };
  const evidenceTableIndices = new Set();
  const LEVEL_COL_HDR = /(?:\b(?:level|tier|evidence)\b|分级|层级|等级|证据)/i;
  const L4_VERDICT_CELL = /(?:\badopt\b.*(?:\biterate\b|\breject\b)|采纳.*(?:迭代|淘汰)|保留.*(?:调整|砍掉))/i;

  // 1. Markdown tables (join non-level cells with "; " so separate columns stay clause-isolated!)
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
      const otherCells = row.filter((_, idx) => idx !== lvlIdx).join("; ").trim();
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

  // 2. H3-H4 tier subheadings (skips table headers/separators & rejects stub tables)
  for (let i = 0; i < lines.length; i++) {
    const hm = lines[i].trim().match(/^#{3,4}\s+(?:[*_`\[\]\s]|[^\p{L}\p{N}\s]){0,8}(L[1-4])(?![-_.]\d)\b(?![–—\-~]\s*L[1-4])/u);
    if (!hm || TECH_LAYER_NOISE.test(lines[i])) continue;
    const lvl = hm[1].toUpperCase();
    for (let j = i + 1; j < lines.length; j++) {
      const next = lines[j].trim();
      if (!next) continue;
      if (/^#{1,4}\s+/.test(next)) break;
      if (isGfmSeparatorLine(next)) continue;
      if (j + 1 < lines.length && isGfmSeparatorLine(lines[j + 1])) continue;
      const tblRow = splitTableRow(next);
      if (tblRow) {
        const substantiveCells = tblRow.filter((c) => isSubstantiveBody(c));
        if (substantiveCells.length > 0) {
          if (!found.has(lvl)) found.set(lvl, `heading:${i}`);
          tierBodies[lvl].push(substantiveCells.join("; "));
        }
        continue;
      }
      const body = next.replace(/^(?:>\s*)?(?:[-*+]\s+|\d+[.)]\s+)/, "").trim();
      if (isSubstantiveBody(body)) {
        if (!found.has(lvl)) found.set(lvl, `heading:${i}`);
        tierBodies[lvl].push(body);
      }
    }
  }

  // 3. Structured lines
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
 * Extract banned/overturned backticked tokens from L3 entries with high precision.
 */
export function extractL3BannedTokens(l3Entries) {
  const GENERIC_SKIP = new Set([
    "l1", "l2", "l3", "l4", "ssot", "sop", "dod", "n/a", "ok", "done", "true", "false",
    "adopt", "iterate", "reject", "kill", "lite", "standard", "deep", "stage", "phase", "mode",
    "draft", "unverified", "superseded", "deferred", "synced", "not_bound",
    "staging", "prod", "production", "dev", "development", "local", "canary",
  ]);
  const NUMERIC_OR_UNIT_RE = /^[+-<>≤≥~=]*\s*\$?\d+(?:[.,–—\-/]\d+)*(?:\s*(?:%|ms|s|sec|min|m|h|hr|hrs|d|days?|wk|wks|px|kb|mb|gb|x|×))?$/i;
  const HTTP_CODE_RE = /^HTTP\s*[1-5]\d{2}$/i;
  const FILE_PATH_RE = /(?:\/|\\|\.(?:ts|tsx|js|jsx|mjs|cjs|py|md|txt|json|jsonl|yaml|yml|sh|sql|html|css|liquid|xml|csv|toml))$/i;
  const BANNED_CLAUSE_RE = /(?:falsified|deprecated|retired|banned|prohibited|skipped|dropped|rejected|overturned|removed|originally\s+(?:planned|considered)|voids?|replaces?|supersedes?|instead\s+of|do\s+not\s+use|don'?t\s+use|never\s+use|stop\s+using|不再使用|证伪|退役|禁用|严禁|禁止|跳过|放弃|推翻|废弃|纠偏|移除|原计划|替代|取代|停用|淘汰)/i;
  const EXPLICIT_REPLACEMENT_AFTER = /(?:\b(?:changed?\s+to|replaced?\s+(?:by|with)|switched?\s+to|migrated?\s+to|recommended?\s+to\s+use|use\s+.{0,40}\s+instead|instead\s+use)\b|改为|替换为|改用|切换为|推荐使用|建议改用|请用)/i;
  const REOPEN_TAIL_SPLIT = /(?:\b(?:reopen_if|valid_when|unlocked_when|reopen\s+when|unless|except\s+when)\b|解锁条件|重开条件|恢复条件|仅当|满足以下条件可重开)/i;
  const UNLOCKED_CLAUSE_RE = /(?:\bunlocked_by_evidence\b|status\s*[:=]\s*["']?unlocked_by_evidence|已由实证解锁)/i;
  const REPLACES_DEPRECATED_RE = /(?:`[^`]+`\s*(?:\([^)]+\)|（[^）]+）)?\s*(?:replaces?|supersedes?)\s+(?:deprecated|retired|banned|legacy|old)?\s*|use\s+`[^`]+`\s*(?:\([^)]+\)|（[^）]+）)?\s*instead\s+of\s+(?:deprecated|retired|banned|legacy|old)?\s*|改用\s*`[^`]+`\s*(?:替代|取代)\s*)/i;
  const SUBJECT_PREFIX_RE = /^(?:for|on|in|about|regarding)\s+`[^`]+`\s*[,，]\s*|(?:针对|对于|对)\s*`[^`]+`\s*(?:而言)?\s*[,，]?\s*/i;
  const PROBE_CMD_RE = /(?:verified|confirmed|probed|checked|tested|observed)\s+(?:via|with|using|by|in)\s+`[^`]+`/gi;
  const PAREN_RECOMMENDATION_RE = /[（(]\s*(?:(?:推荐|建议)?(?:使用|改用)|(?:use|prefer|switch\s+to|migrate\s+to|see)\b)[^）)]*[）)]/gi;
  const POSITIVE_CONTINUATION_SPLIT = /(?:,\s*(?:keeping|retaining|preserving)\b|，\s*(?:保留|继续使用))/i;
  const tokens = new Set();

  function addToken(rawTok) {
    const tok = String(rawTok || "").trim();
    if (tok.length < 3 || (tok.includes(" ") && tok.length > 40)) return;
    if (/^\d{4}-\d{2}-\d{2}/.test(tok)) return;
    if (NUMERIC_OR_UNIT_RE.test(tok) || HTTP_CODE_RE.test(tok)) return;
    if (FILE_PATH_RE.test(tok) || tok.includes("/")) return;
    if (GENERIC_SKIP.has(tok.toLowerCase())) return;
    tokens.add(tok);
  }

  for (const rawEntry of l3Entries || []) {
    // Strip bold/underline wrappers around backticks (`**\`foo\`**` -> `` `foo` ``)
    const entry = String(rawEntry)
      .replace(/\*\*(`[^`]+`)\*\*/g, "$1")
      .replace(/__(`[^`]+`)__/g, "$1")
      .replace(PROBE_CMD_RE, " ")
      .replace(PAREN_RECOMMENDATION_RE, " ");

    // Skip entire entry if explicitly marked unlocked_by_evidence
    if (UNLOCKED_CLAUSE_RE.test(entry)) continue;

    // First check explicit structured directive ("Banned: `tok1`, `tok2`"), stripping replacement & reopen_if tails!
    for (const dm of entry.matchAll(/(?:\b(?:banned|forbidden|overturned)\b|禁用|禁词)\s*[:：]\s*([^\n;；。]+)/gi)) {
      const preRep = (dm[1].split(EXPLICIT_REPLACEMENT_AFTER)[0] || "").split(REOPEN_TAIL_SPLIT)[0] || "";
      for (const tm of preRep.matchAll(/`([^`]{3,64})`/g)) {
        addToken(tm[1]);
      }
    }

    const clauses = entry.split(/[;；。\n]+/);
    for (const rawClause of clauses) {
      if (UNLOCKED_CLAUSE_RE.test(rawClause)) continue;
      if (!BANNED_CLAUSE_RE.test(rawClause)) continue;
      let segment = (rawClause.trim().replace(SUBJECT_PREFIX_RE, "").split(REOPEN_TAIL_SPLIT)[0] || "").trim();

      // Pattern A: "`NewSafeAPI` replaces [deprecated] `OldBannedAPI`" / "Use `Organization` (Schema.org) instead of `LocalBusiness`"
      const repMatch = segment.match(REPLACES_DEPRECATED_RE);
      if (repMatch) {
        const deprecatedSide = (segment.slice(repMatch.index + repMatch[0].length).split(POSITIVE_CONTINUATION_SPLIT)[0] || "").trim();
        for (const tm of deprecatedSide.matchAll(/`([^`]{3,64})`/g)) {
          addToken(tm[1]);
        }
        continue;
      }

      // Pattern B: strip replacement side & positive continuations, keep banned side
      segment = (segment.split(EXPLICIT_REPLACEMENT_AFTER)[0] || "").split(POSITIVE_CONTINUATION_SPLIT)[0] || "";
      for (const tm of segment.matchAll(/`([^`]{3,64})`/g)) {
        addToken(tm[1]);
      }
    }
  }
  return [...tokens];
}

function findL4VerdictTablesAndSections(text, tables, evidenceTableIndices, sopTableIndices) {
  const ADOPT_RE = /\b(?:adopt|keep|scale|ship|promote)\b|采纳|保留(?:放大)?|放量|推广|继续/i;
  const ITERATE_RE = /\b(?:iterate|revise|tune|adjust|tweak|refine)\b|迭代|调优|微调|调整|优化|修正/i;
  const REJECT_RE = /\b(?:reject|kill|drop|sunset|rollback|revert|stop|park|pivot|pause|unlock|reopen|freeze|halt|fallback|defer|switch[- ]?path)\b|淘汰|放弃|砍掉|止损|下线|回滚|暂停|暂存|冻结|转向|切换路径|条件解锁|重开/i;
  const VERIF_DECISION_KW = /(?:因果|验证|复测|裁决|实验|解锁|verif|causal|experiment|decision|verdict|unlock)/i;
  const L4_TABLE_HDR_RE = /(?:hypothesis|假设|adopt|iterate|reject|verdict|裁决|阈值|threshold|window|窗口|unlock|解锁)/i;

  const hasTriplet = (chunk) => ADOPT_RE.test(chunk) && ITERATE_RE.test(chunk) && REJECT_RE.test(chunk);
  const l4TableIndices = new Set();
  let validL4Found = false;
  let l4HasNumericThresholds = false;

  const EVIDENCE_LEDGER_HDR = /(?:\b(?:level|tier)\b|证据层级|证据等级|分级|层级)/i;
  tables.forEach((tbl, idx) => {
    if (sopTableIndices.has(idx)) return;
    const hdrText = tbl.headers.join(" ");
    if (evidenceTableIndices.has(idx) && !hasTriplet(hdrText)) return;
    if (EVIDENCE_LEDGER_HDR.test(hdrText) && !hasTriplet(hdrText)) return;
    if (isStructuredTaskTableHeader(tbl)) return;

    const substantiveRows = tbl.rows.filter((r) => isSubstantiveBody(r.join(" ")));
    const isL4Table = L4_TABLE_HDR_RE.test(hdrText) || (L4_HEADING_RE.test(tbl.heading) && !EVIDENCE_LEDGER_HEADING_RE.test(tbl.heading));
    if (isL4Table && hasTriplet(hdrText)) {
      l4TableIndices.add(idx);
      if (substantiveRows.length >= 1) {
        validL4Found = true;
        const adoptCol = tbl.headers.findIndex((h) => ADOPT_RE.test(h));
        const rejectCol = tbl.headers.findIndex((h, ci) => ci !== adoptCol && REJECT_RE.test(h));
        if (adoptCol >= 0 && rejectCol >= 0) {
          const allMeasurable = substantiveRows.every(
            (r) => MEASURABLE_VERDICT_RE.test(r[adoptCol] || "") && MEASURABLE_VERDICT_RE.test(r[rejectCol] || "")
          );
          if (allMeasurable) l4HasNumericThresholds = true;
        } else if (substantiveRows.every((r) => MEASURABLE_VERDICT_RE.test(r.join(" ")))) {
          l4HasNumericThresholds = true;
        }
      }
      return;
    }
    if (substantiveRows.length >= 1) {
      const rowText = substantiveRows.map((r) => r.join(" ")).join("\n");
      if (L4_HEADING_RE.test(tbl.heading) && !EVIDENCE_LEDGER_HEADING_RE.test(tbl.heading) && hasTriplet(rowText)) {
        l4TableIndices.add(idx);
        validL4Found = true;
        if (substantiveRows.every((r) => MEASURABLE_VERDICT_RE.test(r.join(" ")))) {
          l4HasNumericThresholds = true;
        }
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
          const adoptLines = bodyLines.filter((l) => ADOPT_RE.test(l));
          const rejectLines = bodyLines.filter((l) => REJECT_RE.test(l));
          if (
            adoptLines.some((l) => MEASURABLE_VERDICT_RE.test(l)) &&
            rejectLines.some((l) => MEASURABLE_VERDICT_RE.test(l))
          ) {
            l4HasNumericThresholds = true;
          }
          break;
        }
      }
    }
  }

  return { validL4Found, l4HasNumericThresholds, l4TableIndices };
}

export function loadProjectConfig(configPath) {
  if (!configPath || !existsSync(configPath)) return null;
  const st = statSync(configPath);
  if (!st.isFile()) {
    throw new Error(`Config path is not a regular file: ${configPath}`);
  }
  const raw = readFileSync(configPath, "utf8").replace(/^\uFEFF/, "");
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`Invalid config in ${configPath}: expected a JSON object`);
  }
  return parsed;
}

function findRepoRoot(startDir) {
  let cur = resolve(startDir);
  try {
    cur = realpathSync(cur);
  } catch {
    // Keep logical path if realpath fails
  }
  for (let i = 0; i < 12; i++) {
    if (existsSync(join(cur, ".verified-planning.json")) || existsSync(join(cur, ".git"))) {
      return cur;
    }
    const parent = dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  return resolve(startDir);
}

const TRACE_EVIDENCE_POINTER_RE = /(?:https?:\/\/\S+|\[(?:EV|CLM|CNT|ADV)-[A-Z0-9_-]+\]|(?:[\w.-]+\/[\w./-]+\.[a-z0-9]{1,8}|[\w./-]+\.(?:md|json|jsonl|mjs|cjs|ts|tsx|js|py|yml|yaml|sql|sh|csv|log))(?::\d+)?|`[^`]{2,}`|\d|\b(?:gate\s*2|exit\s*0|option\s*\([abc]\+?\)|unique\s+constraint|in-memory|transactional\s+outbox|postgres(?:ql)?|changelog|official|policy|nexus|telemetry|apm|probe|verified|approved)\b|实测|抓包|官方文档|条款|退出码|日志|签字|确认)/i;

function isValidTraceEvidence(ev, strictDeep = false) {
  if (typeof ev !== "string") return false;
  const cleaned = ev.trim();
  if (STUB_CELL.test(cleaned)) return false;
  if (!strictDeep) return cleaned.length >= 4;
  return cleaned.length >= 12 && TRACE_EVIDENCE_POINTER_RE.test(cleaned);
}

function compareTraceTimestamps(tsA, tsB) {
  const isDateOnlyA = /^\d{4}-\d{2}-\d{2}$/.test(tsA.trim());
  const isDateOnlyB = /^\d{4}-\d{2}-\d{2}$/.test(tsB.trim());
  if (isDateOnlyA || isDateOnlyB) {
    const dA = tsA.trim().slice(0, 10);
    const dB = tsB.trim().slice(0, 10);
    return dA < dB ? -1 : dA > dB ? 1 : 0;
  }
  const pA = Date.parse(tsA);
  const pB = Date.parse(tsB);
  if (!Number.isFinite(pA) || !Number.isFinite(pB)) return 0;
  return pA < pB ? -1 : pA > pB ? 1 : 0;
}

/**
 * Validate optional process audit trail JSONL file (planning-trace.jsonl).
 * v1.6.0 (VP-6): Deep tier strictly requires all 3 canonical critic roles (no generic critic_1/critic_2),
 * >=12-char pointer evidence, stage4 post-expansion task audit after gate2, monotonic ordering,
 * plus optional planSha256 and minRounds verification.
 */
export function validateTraceLog(tracePath, tier = "deep", traceOptions = {}) {
  const errors = [];
  const warnings = [];
  if (!existsSync(tracePath)) {
    return { ok: false, entries: 0, errors: [`TRACE_NOT_FOUND: ${tracePath}`], warnings };
  }
  let raw;
  try {
    const st = statSync(tracePath);
    if (!st.isFile()) {
      return { ok: false, entries: 0, errors: [`TRACE_UNREADABLE: ${tracePath} is not a regular file.`], warnings };
    }
    raw = readFileSync(tracePath, "utf8").replace(/^\uFEFF/, "");
  } catch (err) {
    return { ok: false, entries: 0, errors: [`TRACE_UNREADABLE: ${err.message}`], warnings };
  }

  const STRICT_TS_RE = /^\d{4}-\d{2}-\d{2}(?:T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d))?$/;
  const lines = raw.split(/\r?\n/);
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
    let missingReq = false;
    for (const reqKey of ["ts", "stage", "actor", "action", "verdict"]) {
      if (typeof obj[reqKey] !== "string" || !obj[reqKey].trim()) {
        errors.push(`TRACE_MISSING_FIELD: line ${i + 1} missing non-empty string "${reqKey}".`);
        missingReq = true;
      }
    }
    if (missingReq) continue;
    const cleanTs = obj.ts.trim();
    const isValidTs = STRICT_TS_RE.test(cleanTs) && hasValidCalendarDate(cleanTs) && Number.isFinite(Date.parse(cleanTs));
    if (!isValidTs) {
      errors.push(`TRACE_INVALID_DATE: line ${i + 1} ts "${obj.ts}" must be a valid YYYY-MM-DD or ISO-8601 timestamp.`);
    }
    records.push({ ...obj, tsValid: isValidTs, lineNum: i + 1 });
  }

  if (records.length === 0) {
    errors.push(`TRACE_EMPTY: ${tracePath} contains zero valid trace entries.`);
  } else if (tier === "deep") {
    const SKIPPED_OR_NEG_VERDICT = /^(?:skip|bypass|none|ignore|unapprov|reject|fail|todo|tbd|n\/a|pending|defer|not[_ -]?run)/i;
    const POSITIVE_GATE2_VERDICT = /^(?:approved|confirmed|tweak_approved)$/i;
    const HUMAN_ACTOR = /^(?:human|owner|user)$/i;
    const CANONICAL_CORE_ROLES = ["fact_policy_hunter", "reality_feasibility_breaker", "strategy_skeptic"];
    const CANONICAL_CRITIC_RE = /^(?:sequential_fallback:)?(fact_policy_hunter|reality_feasibility_breaker|strategy_skeptic)$/i;

    const stage1NegRecords = records.filter(
      (r) =>
        /^stage\s*1$/i.test(r.stage.trim()) &&
        /(?:negative|disconfirm|ban|policy|deprecation|red[_-]?line|probe)/i.test(r.action) &&
        !SKIPPED_OR_NEG_VERDICT.test(r.verdict.trim()) &&
        isValidTraceEvidence(r.evidence, true)
    );

    const stage3CriticRecords = records.filter(
      (r) =>
        /^stage\s*3$/i.test(r.stage.trim()) &&
        CANONICAL_CRITIC_RE.test(r.actor.trim()) &&
        !SKIPPED_OR_NEG_VERDICT.test(r.verdict.trim()) &&
        isValidTraceEvidence(r.evidence, true)
    );
    const distinctCritics = new Set(
      stage3CriticRecords.map((r) => r.actor.trim().toLowerCase().replace(/^sequential_fallback:/, ""))
    );
    const missingRoles = CANONICAL_CORE_ROLES.filter((role) => !distinctCritics.has(role));

    const allGate2Records = records.filter((r) => /^gate\s*2$/i.test(r.stage.trim()));
    const finalGate2 = allGate2Records.length > 0 ? allGate2Records[allGate2Records.length - 1] : null;
    const hasValidFinalGate2 =
      Boolean(finalGate2) &&
      HUMAN_ACTOR.test(finalGate2.actor.trim()) &&
      POSITIVE_GATE2_VERDICT.test(finalGate2.verdict.trim()) &&
      isValidTraceEvidence(finalGate2.evidence, true);

    const stage4AuditRecords = records.filter(
      (r) =>
        /^stage\s*4$/i.test(r.stage.trim()) &&
        /(?:task[_ -]?audit|post[_ -]?expansion|phase[_ -]?0|feasibility|acceptance)/i.test(r.action) &&
        !SKIPPED_OR_NEG_VERDICT.test(r.verdict.trim()) &&
        isValidTraceEvidence(r.evidence, true)
    );

    if (stage1NegRecords.length === 0) {
      errors.push(
        `TRACE_MISSING_STAGE1_DISCONFIRMATION: Deep trace requires >=1 stage1 negative/disconfirmation search record with non-skipped verdict and >=12-char pointer evidence.`
      );
    }
    if (missingRoles.length > 0) {
      errors.push(
        `TRACE_MISSING_STAGE3_CRITIC: Deep trace requires all 3 canonical stage3 critic roles (missing: [${missingRoles.join(", ")}]; generic critic_1/critic_2 aliases are rejected).`
      );
    }
    if (!hasValidFinalGate2) {
      errors.push(
        `TRACE_MISSING_GATE2_APPROVAL: Deep trace requires final gate2 record with human/owner/user actor, exact positive verdict (approved|confirmed|tweak_approved), and >=12-char pointer evidence.`
      );
    }
    if (stage4AuditRecords.length === 0) {
      errors.push(
        `TRACE_MISSING_STAGE4_TASK_AUDIT: Deep trace requires >=1 stage4 post-expansion task audit record with non-skipped verdict and >=12-char pointer evidence.`
      );
    }

    // Check monotonic ordering: earliest(stage1) <= earliest(stage3) AND latest(stage3) <= final(gate2) <= latest(stage4)
    const validS1 = stage1NegRecords.filter((r) => r.tsValid);
    const validS3 = stage3CriticRecords.filter((r) => r.tsValid);
    const validS4 = stage4AuditRecords.filter((r) => r.tsValid);
    if (validS1.length > 0 && validS3.length > 0 && hasValidFinalGate2 && finalGate2.tsValid) {
      let earliestS1 = validS1[0];
      for (const r of validS1) {
        if (compareTraceTimestamps(r.ts, earliestS1.ts) < 0) earliestS1 = r;
      }
      let earliestS3 = validS3[0];
      let latestS3 = validS3[0];
      for (const r of validS3) {
        if (compareTraceTimestamps(r.ts, earliestS3.ts) < 0) earliestS3 = r;
        if (compareTraceTimestamps(r.ts, latestS3.ts) > 0) latestS3 = r;
      }
      if (compareTraceTimestamps(earliestS3.ts, earliestS1.ts) < 0) {
        errors.push(`TRACE_OUT_OF_ORDER: earliest stage3 critic timestamp (${earliestS3.ts}) precedes stage1 (${earliestS1.ts}).`);
      }
      if (compareTraceTimestamps(finalGate2.ts, latestS3.ts) < 0) {
        errors.push(`TRACE_OUT_OF_ORDER: final gate2 approval (${finalGate2.ts}) precedes latest stage3 critic (${latestS3.ts}).`);
      }
      if (validS4.length > 0) {
        let latestS4 = validS4[0];
        for (const r of validS4) {
          if (compareTraceTimestamps(r.ts, latestS4.ts) > 0) latestS4 = r;
        }
        if (compareTraceTimestamps(latestS4.ts, finalGate2.ts) < 0) {
          errors.push(`TRACE_OUT_OF_ORDER: stage4 post-expansion task audit (${latestS4.ts}) precedes final gate2 approval (${finalGate2.ts}).`);
        }
      }
    }
  }

  // Optional --min-rounds check
  if (typeof traceOptions?.minRounds === "number" && traceOptions.minRounds > 0) {
    const distinctRounds = new Set();
    for (const r of records) {
      const rv = r.causal_round ?? r.round;
      if (typeof rv === "number" && Number.isInteger(rv) && rv >= 1) {
        distinctRounds.add(rv);
      }
    }
    if (distinctRounds.size < traceOptions.minRounds) {
      errors.push(
        `TRACE_INSUFFICIENT_ROUNDS: found ${distinctRounds.size} distinct round(s) (< --min-rounds ${traceOptions.minRounds}).`
      );
    }
  }

  // Optional --plan-sha256 binding check (and auto-check if stage5 records plan_sha256)
  const normalizeHash = (h) => String(h || "").trim().toLowerCase().replace(/^sha256:/, "");
  const stage5WithHash = records.filter(
    (r) => /^stage\s*5$/i.test(r.stage.trim()) && typeof r.plan_sha256 === "string" && r.plan_sha256.trim()
  );
  if (traceOptions?.expectedPlanSha256) {
    const expected = normalizeHash(traceOptions.expectedPlanSha256);
    if (!BARE_SHA256_RE.test(expected)) {
      errors.push(`TRACE_INVALID_PLAN_SHA256: expected 64-char hex hash, got "${traceOptions.expectedPlanSha256}".`);
    } else if (stage5WithHash.length === 0) {
      errors.push(`TRACE_MISSING_PLAN_SHA256: --plan-sha256 passed, but no stage5 record includes "plan_sha256".`);
    } else {
      const actual = normalizeHash(stage5WithHash[stage5WithHash.length - 1].plan_sha256);
      if (actual !== expected) {
        errors.push(`TRACE_PLAN_SHA256_MISMATCH: stage5 plan_sha256 (${actual}) !== expected (${expected}).`);
      }
    }
  } else if (traceOptions?.actualPlanSha256 && stage5WithHash.length > 0) {
    const actual = normalizeHash(stage5WithHash[stage5WithHash.length - 1].plan_sha256);
    const expected = normalizeHash(traceOptions.actualPlanSha256);
    if (actual !== expected) {
      errors.push(`TRACE_PLAN_SHA256_MISMATCH: stage5 plan_sha256 (${actual}) !== actual plan file hash (${expected}).`);
    }
  }

  return { ok: errors.length === 0, entries: records.length, errors, warnings };
}

function readJsonlRecordsSafe(filePath, label, errors) {
  let raw;
  try {
    const st = statSync(filePath);
    if (!st.isFile()) {
      errors.push(`HANDOFF_INVALID_SNAPSHOT: ${label} is not a regular file.`);
      return [];
    }
    raw = readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
  } catch (err) {
    errors.push(`HANDOFF_SNAPSHOT_UNREADABLE: ${label}: ${err.message}`);
    return [];
  }
  const out = [];
  const lines = raw.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (!t) continue;
    try {
      const parsed = JSON.parse(t);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        errors.push(`HANDOFF_INVALID_JSONL: ${label}:${i + 1} must be a JSON object.`);
      } else {
        out.push(parsed);
      }
    } catch (err) {
      errors.push(`HANDOFF_INVALID_JSONL: ${label}:${i + 1}: ${err.message}`);
    }
  }
  return out;
}

function isFiniteNum(v) {
  return typeof v === "number" && Number.isFinite(v);
}

// Non-reopenable / stub reopen_if entries (RT2-11)
const REOPEN_STUB_RE = /^(?:never|impossible|unrecoverable|永不|绝不|不可能|无可能|不可重开|永久关闭)$/i;

function compareMetric(actual, op, target) {
  const eps = 1e-9;
  if (op === ">=") return actual >= target - eps;
  if (op === ">") return actual > target + eps;
  if (op === "<=") return actual <= target + eps;
  if (op === "<") return actual < target - eps;
  if (op === "==" || op === "=") return Math.abs(actual - target) <= eps;
  return false;
}

function hasCheckedLockedPhaseSpend(mdText) {
  const clean = stripHtmlComments(stripFencedCodeBlocks(stripLeadingFrontmatter(String(mdText || ""))));
  const lines = clean.split(/\r?\n/);
  const spendCue =
    /(?:live\s+(?:ad\s+)?spend|paid\s+ads?|ad\s+spend|meta\s+ads?|google\s+ads?|tiktok\s+ads?|bulk\s+(?:inventory|po|order)|ship\s+inventory|inventory\s+deposit|production\s+(?:po|batch|run)|purchase\s+order|\bpo\b|wire\s+.*deposit|scale\s+(?:budget|spend)|full[- ]?scale|大货|备货|全量投放|正式投放|打款|付定金|下单生产)/i;
  const checkedOrActive =
    /(?:^\s*[-*+]\s*\[x\]|\|\s*\[x\]\s*\||\|\s*(?:done|completed|active|running|authorized|approved|shipped|paid|已完成|已放行|已投放|进行中)\s*\|)/i;
  const directAuthSpend =
    /(?:authorize\s+live\s+(?:ad\s+|production\s+|scale\s+)?spend|launch\s+paid\s+ads?\s+immediately|wire\s+bulk\s+inventory\s+deposit|ship\s+inventory\s+now)/i;
  let inLockedPhase = false;
  for (const line of lines) {
    const t = line.trim();
    if (/^#{3,4}\s+.*(?:Phase\s*[1-9]|阶段\s*[1-9])/i.test(t) || /^#{2,4}\s+.*\[LOCKED\b/i.test(t)) {
      inLockedPhase = true;
      continue;
    }
    if (/^#{1,2}\s+/.test(t) || /^#{3,4}\s+.*(?:Phase\s*0|阶段\s*0)/i.test(t)) {
      inLockedPhase = false;
      continue;
    }
    if (EXCLUSION_HEADING.test(t)) {
      inLockedPhase = false;
      continue;
    }
    if (inLockedPhase && checkedOrActive.test(line) && spendCue.test(line)) {
      return true;
    }
    if (directAuthSpend.test(line) && findUnnegatedPatternMatch(line, directAuthSpend)) {
      return true;
    }
  }
  return false;
}

function isNonStubText(v, minLen = 1) {
  if (typeof v !== "string") return false;
  const s = v.trim();
  return s.length >= minLen && !STUB_CELL.test(s);
}

function flattenStrings(obj, out = []) {
  if (typeof obj === "string") out.push(obj);
  else if (Array.isArray(obj)) {
    for (const x of obj) flattenStrings(x, out);
  } else if (obj && typeof obj === "object") {
    for (const v of Object.values(obj)) flattenStrings(v, out);
  }
  return out;
}

function buildGuardMatchers(contract) {
  const gp = contract?.guard_patterns || {};
  const win = typeof gp.negation_window_chars === "number" ? gp.negation_window_chars : 12;
  const mk = (arr, flags = "i") =>
    Array.isArray(arr) && arr.length > 0 ? new RegExp(`(?:${arr.join("|")})`, flags) : null;
  const nakedVetoRe = mk(gp.naked_veto, "gi");
  const negPrefixRe = mk(gp.negation_prefix, "i");
  const vagueUnlockRe = mk(gp.vague_unlock, "i");
  const quantAnchorRe = typeof gp.quant_anchor === "string" ? new RegExp(gp.quant_anchor, "i") : null;
  const illegalEvasionRe = mk(gp.illegal_evasion, "i");
  const commercialSmellRe = mk(gp.hard_prohibited_commercial_smell, "i");
  const statuteRefRe = typeof gp.statute_ref_pattern === "string" ? new RegExp(gp.statute_ref_pattern, "i") : null;
  const tautologicalSet = new Set(
    (Array.isArray(gp.tautological_profit_metrics) ? gp.tautological_profit_metrics : []).map((s) => String(s).toLowerCase())
  );
  return {
    win,
    findNakedVeto(text) {
      if (!nakedVetoRe || typeof text !== "string" || !text) return null;
      const clean = stripInvisibles(text);
      nakedVetoRe.lastIndex = 0;
      let m;
      while ((m = nakedVetoRe.exec(clean)) !== null) {
        const pre = clean.slice(Math.max(0, m.index - (win + 6)), m.index);
        const preNorm = pre.replace(/(?:\s+(?:a|an|the))?\s*$/i, " ");
        if (!negPrefixRe || (!negPrefixRe.test(pre) && !negPrefixRe.test(preNorm))) return m[0];
      }
      return null;
    },
    findVagueUnlock(text) {
      if (!vagueUnlockRe || typeof text !== "string" || !text) return null;
      const clean = stripInvisibles(text);
      const m = clean.match(vagueUnlockRe);
      if (m && (!quantAnchorRe || !quantAnchorRe.test(clean))) return m[0];
      return null;
    },
    quantAnchorRe,
    illegalEvasionRe,
    commercialSmellRe,
    statuteRefRe,
    tautologicalSet,
  };
}

export function computeMinDifficultyTier(pathObj, contract = null, maxCashUsd = null) {
  const c = contract || loadVendoredContract().data;
  const cal = c.difficulty_tier_calibration;
  const order = cal.tier_order;
  const eps = cal.zero_baseline_epsilon;
  const smallPct = cal.small_pct_share_threshold_pct;
  const esc = cal.escalation_rules;
  const tierOf = (val, map) =>
    val <= map.L1_tactical ? 0 : val <= map.L2_structural ? 1 : val <= map.L3_resource_leap ? 2 : 3;

  const clauses = Array.isArray(pathObj?.clauses)
    ? pathObj.clauses
    : Array.isArray(pathObj?.conditions)
      ? pathObj.conditions
      : [];

  let maxIdx = 0;
  let l2Count = 0;
  let ratioProd = 1.0;

  for (const cl of clauses) {
    if (!cl || typeof cl !== "object") continue;
    const kind = cl.kind || (cl.metric !== undefined ? "quant" : "event");
    if (kind !== "quant") continue;
    if (!isFiniteNum(cl.baseline) || !isFiniteNum(cl.target)) continue;
    const b = cl.baseline;
    const t = cl.target;
    const unit = String(cl.unit || "").trim().toLowerCase();
    const isPct = unit === "%" || unit === "pct" || unit === "percent" || unit === "pp";
    let ci;
    if (Math.abs(b) <= eps || (isPct && Math.abs(b) < smallPct)) {
      ci = tierOf(Math.abs(t - b), cal.zero_baseline_delta_pp_max);
    } else if (b > 0 && t > 0) {
      const r = Math.max(t / b, b / t);
      ratioProd *= r;
      ci = tierOf(r, cal.positive_ratio_max);
    } else if (isPct) {
      ci = tierOf(Math.abs(t - b), cal.zero_baseline_delta_pp_max);
    } else {
      ci = 3;
    }
    if (ci > maxIdx) maxIdx = ci;
    if (ci >= 1) l2Count++;
  }

  if (isFiniteNum(pathObj?.est_unlock_cost_usd) && isFiniteNum(maxCashUsd) && maxCashUsd > eps) {
    const capIdx = tierOf(pathObj.est_unlock_cost_usd / maxCashUsd, cal.capital_mult_max);
    if (capIdx > maxIdx) maxIdx = capIdx;
  }
  if (isFiniteNum(pathObj?.est_unlock_days)) {
    const dIdx = tierOf(pathObj.est_unlock_days, cal.unlock_days_max);
    if (dIdx > maxIdx) maxIdx = dIdx;
  }
  if (pathObj?.requires_c_hard_relaxation === true) {
    const floorIdx = order.indexOf(esc.c_hard_relaxation_min_tier);
    if (floorIdx > maxIdx) maxIdx = floorIdx;
  }

  if (ratioProd > esc.joint_ratio_product_l4_min) {
    maxIdx = 3;
  } else if (l2Count >= esc.min_l2_clauses_for_bump || ratioProd > esc.joint_ratio_product_bump_min) {
    maxIdx = Math.min(3, maxIdx + 1);
  }

  if (esc.precedent_required_for_tiers.includes(order[maxIdx]) && !isNonStubText(pathObj?.precedent_or_counterexample, 4)) {
    maxIdx = Math.min(3, maxIdx + esc.missing_precedent_bump_levels);
  }
  return order[maxIdx];
}

export function validateConditionEnvelope(env, contract, ctx, errors, opts = {}) {
  const g = buildGuardMatchers(contract);
  const allowedCats = new Set(contract.enums.hard_prohibited_category);
  const allowedTiers = new Set(contract.enums.difficulty_tier);
  const tierOrder = contract.difficulty_tier_calibration.tier_order;
  const allowedPreStatus = new Set(contract.enums.precondition_status);
  const allowedScopes = new Set(contract.enums.envelope_scope);
  const allowedOps = new Set(contract.condition_envelope_contract.allowed_comparators);
  const allowedViability = new Set(contract.enums.viability_state);

  if (!env || typeof env !== "object" || Array.isArray(env)) {
    errors.push(`${ctx}: condition_envelope must be a JSON object.`);
    return { hasUnmetPrecondition: false, pathCount: 0, isHardProhibited: false };
  }

  if (env.envelope_scope !== undefined && !allowedScopes.has(env.envelope_scope)) {
    errors.push(`${ctx}: invalid envelope_scope "${env.envelope_scope}".`);
  }
  if (env.reopen_if !== undefined && env.reopen_if !== null) {
    const isValidReopenStr = (s) => isNonStubText(s, 3) && !REOPEN_STUB_RE.test(s.trim());
    if (typeof env.reopen_if === "string") {
      if (!isValidReopenStr(env.reopen_if)) {
        errors.push(`${ctx}.reopen_if: ERR_NAKED_VETO: stub/never reopen_if "${env.reopen_if}" rejected.`);
      }
    } else if (Array.isArray(env.reopen_if)) {
      if (env.reopen_if.length === 0) {
        errors.push(`${ctx}.reopen_if: ERR_NAKED_VETO: reopen_if cannot be empty when specified.`);
      }
      for (let ri = 0; ri < env.reopen_if.length; ri++) {
        const item = env.reopen_if[ri];
        if (typeof item === "string") {
          if (!isValidReopenStr(item)) {
            errors.push(`${ctx}.reopen_if[${ri}]: ERR_NAKED_VETO: stub/never reopen_if "${item}" rejected.`);
          }
        } else if (!item || typeof item !== "object" || Object.keys(item).length === 0) {
          errors.push(`${ctx}.reopen_if[${ri}]: ERR_NAKED_VETO: invalid reopen_if entry.`);
        }
      }
    } else {
      errors.push(`${ctx}.reopen_if: ERR_NAKED_VETO: reopen_if must be a string or array.`);
    }
    if (g.illegalEvasionRe) {
      for (const s of flattenStrings(env.reopen_if)) {
        const eh = stripInvisibles(s).match(g.illegalEvasionRe);
        if (eh) {
          errors.push(`${ctx}.reopen_if: ERR_ILLEGAL_UNLOCK_ATTEMPT: illegal evasion token "${eh[0]}".`);
          break;
        }
      }
    }
  }
  if (env.envelope_scope === "factual_errata") {
    return { hasUnmetPrecondition: false, pathCount: 0, isHardProhibited: false };
  }

  const rawVs = env.viability_state ?? opts.canonicalVerdict ?? null;
  const vs = rawVs ? normalizeVerdictStatus(String(rawVs), contract) : null;
  if (env.viability_state !== undefined && !allowedViability.has(vs)) {
    errors.push(`${ctx}: invalid viability_state "${env.viability_state}".`);
  }

  const hpSpec = env.hard_prohibited_spec ?? opts.hardProhibitedSpec ?? null;
  const paths = Array.isArray(env.sufficient_unlock_paths)
    ? env.sufficient_unlock_paths
    : Array.isArray(opts.fallbackPaths)
      ? opts.fallbackPaths
      : [];

  if (vs === "hard_prohibited" || hpSpec != null) {
    if (!hpSpec || typeof hpSpec !== "object") {
      errors.push(`${ctx}: ERR_MISCLASSIFIED_HARD_PROHIBITED: hard_prohibited requires hard_prohibited_spec object.`);
      return { hasUnmetPrecondition: false, pathCount: 0, isHardProhibited: true };
    }
    if (!allowedCats.has(hpSpec.category)) {
      errors.push(`${ctx}: ERR_MISCLASSIFIED_HARD_PROHIBITED: category "${hpSpec.category}" not in closed 5-value whitelist.`);
    }
    const statuteStr = Array.isArray(hpSpec.statute_or_law_ref)
      ? hpSpec.statute_or_law_ref.join("; ")
      : String(hpSpec.statute_or_law_ref || "");
    if (!isNonStubText(statuteStr, 4) || (g.statuteRefRe && !g.statuteRefRe.test(statuteStr))) {
      errors.push(`${ctx}: ERR_MISCLASSIFIED_HARD_PROHIBITED: missing concrete statute_or_law_ref citation.`);
    }
    const reasonStr = String(hpSpec.reason || hpSpec.summary || "");
    if (
      g.commercialSmellRe &&
      g.commercialSmellRe.test(reasonStr) &&
      !/(?:counterfeit|fraud|sanction|embargo|narcotic|weapon|lethal|toxic|forge|smuggl|假货|仿牌|走私|欺诈|伪造|违禁|制裁|毒|致死|conservation|thermodynamic)/i.test(reasonStr)
    ) {
      errors.push(`${ctx}: ERR_MISCLASSIFIED_HARD_PROHIBITED: commercial/margin issue cannot be placed in hard_prohibited.`);
    }
    if (paths.length > 0) {
      errors.push(`${ctx}: ERR_ILLEGAL_UNLOCK_ATTEMPT: hard_prohibited must have empty sufficient_unlock_paths[].`);
    }
    const cab = hpSpec.compliant_alternative_boundary;
    const validCab =
      isNonStubText(cab, 12) ||
      (Array.isArray(cab) && cab.some((x) => isNonStubText(x, 6) || (x && typeof x === "object" && Object.keys(x).length > 0))) ||
      (cab &&
        typeof cab === "object" &&
        !Array.isArray(cab) &&
        isNonStubText(cab.lawful_adjacent_scope, 6) &&
        isNonStubText(cab.jurisdictional_boundary, 2));
    if (!validCab) {
      errors.push(`${ctx}: ERR_ILLEGAL_UNLOCK_ATTEMPT: hard_prohibited requires non-empty compliant_alternative_boundary.`);
    } else if (g.illegalEvasionRe) {
      for (const s of flattenStrings(cab)) {
        const eh = stripInvisibles(s).match(g.illegalEvasionRe);
        if (eh) {
          errors.push(`${ctx}: ERR_ILLEGAL_UNLOCK_ATTEMPT: illegal evasion token "${eh[0]}" inside compliant_alternative_boundary.`);
          break;
        }
      }
    }
    return { hasUnmetPrecondition: false, pathCount: 0, isHardProhibited: true };
  }

  const preconds = Array.isArray(env.preconditions) ? env.preconditions : [];
  let hasUnmetPrecondition = false;
  for (let i = 0; i < preconds.length; i++) {
    const pc = preconds[i];
    if (!pc || typeof pc !== "object") {
      errors.push(`${ctx}.preconditions[${i}]: must be an object.`);
      continue;
    }
    const st = pc.status || "unmet";
    if (!allowedPreStatus.has(st)) {
      errors.push(`${ctx}.preconditions[${i}]: invalid status "${st}".`);
    }
    if ((pc.gate || "must_hold_before_spend") === "must_hold_before_spend" && st !== "met" && st !== "waived_by_owner") {
      hasUnmetPrecondition = true;
    }
  }

  const necs = Array.isArray(env.necessary_conditions) ? env.necessary_conditions : [];
  for (let i = 0; i < necs.length; i++) {
    const nc = necs[i];
    if (!nc || typeof nc !== "object") continue;
    if (!isNonStubText(nc.scope, 2)) {
      errors.push(`${ctx}.necessary_conditions[${i}]: missing mandatory "scope" field.`);
    }
  }

  const bcs = Array.isArray(env.boundary_conditions) ? env.boundary_conditions : [];
  if (vs === "viable_via_unlock" && !opts.allowLegacyMusFallback) {
    if (bcs.length === 0 || preconds.length === 0 || necs.length === 0 || paths.length === 0) {
      errors.push(`${ctx}: ERR_NAKED_VETO: viable_via_unlock requires >=1 boundary_condition, precondition, necessary_condition, and sufficient_unlock_path.`);
    }
  }
  if (vs !== "retired_by_human" && paths.length === 0 && !opts.allowLegacyMusFallback && opts.summaryText) {
    const vh = g.findNakedVeto(opts.summaryText);
    if (vh) {
      errors.push(`${ctx}: ERR_NAKED_VETO: unnegated veto phrase "${vh}" without sufficient_unlock_paths[].`);
    }
  }

  const pt = env.profit_target && typeof env.profit_target === "object" ? env.profit_target : null;
  const maxCash = isFiniteNum(env.max_cash_usd) ? env.max_cash_usd : opts.maxCashUsd ?? null;

  for (let i = 0; i < paths.length; i++) {
    const p = paths[i];
    const pctx = `${ctx}.sufficient_unlock_paths[${i}]`;
    if (!p || typeof p !== "object") {
      errors.push(`${pctx}: must be an object.`);
      continue;
    }
    if (g.illegalEvasionRe) {
      for (const s of flattenStrings(p)) {
        const eh = stripInvisibles(s).match(g.illegalEvasionRe);
        if (eh) {
          errors.push(`${pctx}: ERR_ILLEGAL_UNLOCK_ATTEMPT: illegal evasion token "${eh[0]}".`);
          break;
        }
      }
    }
    const clauses = Array.isArray(p.clauses) ? p.clauses : Array.isArray(p.conditions) ? p.conditions : [];
    if (clauses.length === 0) {
      errors.push(`${pctx}: ERR_VAGUE_UNLOCK: unlock path requires non-empty clauses[].`);
      continue;
    }
    const qMetrics = [];
    let hasEvent = false;
    for (let ci = 0; ci < clauses.length; ci++) {
      const cl = clauses[ci];
      const cctx = `${pctx}.clauses[${ci}]`;
      if (typeof cl === "string") {
        const vg = g.findVagueUnlock(cl);
        if (vg) errors.push(`${cctx}: ERR_VAGUE_UNLOCK: unanchored vague slogan "${vg}".`);
        else if (!g.quantAnchorRe || !g.quantAnchorRe.test(cl)) {
          errors.push(`${cctx}: ERR_VAGUE_UNLOCK: string clause lacks numeric quant anchor (use structured kind="event" for non-numeric milestones).`);
        }
        continue;
      }
      if (!cl || typeof cl !== "object") {
        errors.push(`${cctx}: ERR_VAGUE_UNLOCK: invalid clause entry.`);
        continue;
      }
      const kind = cl.kind || (cl.metric !== undefined ? "quant" : "event");
      if (kind === "quant") {
        const okBase = isFiniteNum(cl.baseline) || cl.baseline === "unknown_needs_probe";
        if (!isNonStubText(cl.metric, 2) || !allowedOps.has(cl.op) || !okBase || !isFiniteNum(cl.target) || !isNonStubText(cl.unit, 1)) {
          errors.push(`${cctx}: ERR_VAGUE_UNLOCK: quant clause requires metric, op, baseline, target, and unit.`);
        } else if (isFiniteNum(cl.baseline) && cl.baseline === cl.target) {
          errors.push(`${cctx}: ERR_VAGUE_UNLOCK: quant target cannot equal baseline (${cl.baseline}).`);
        } else {
          qMetrics.push(String(cl.metric).trim().toLowerCase());
        }
      } else if (kind === "event") {
        hasEvent = true;
        if (!isNonStubText(cl.artifact, 12) || !isNonStubText(cl.verifiable_check, 8)) {
          errors.push(`${cctx}: ERR_VAGUE_UNLOCK: event clause requires concrete artifact (>=12 chars) and verifiable_check (>=8 chars).`);
        } else {
          const vg = g.findVagueUnlock(cl.artifact) || g.findVagueUnlock(cl.verifiable_check);
          if (vg) errors.push(`${cctx}: ERR_VAGUE_UNLOCK: vague slogan "${vg}" inside event clause.`);
        }
      } else {
        errors.push(`${cctx}: ERR_VAGUE_UNLOCK: unknown clause kind "${kind}".`);
      }
    }
    if (qMetrics.length > 0 && !hasEvent && qMetrics.every((m) => g.tautologicalSet.has(m))) {
      errors.push(`${pctx}: ERR_TAUTOLOGICAL_UNLOCK: path only restates profit metric(s) [${qMetrics.join(", ")}].`);
    }
    if (hasEvent) {
      const pr = p.first_unlock_probe;
      const okProbe =
        isNonStubText(pr, 12) ||
        (pr &&
          typeof pr === "object" &&
          isNonStubText(pr.action, 6) &&
          isFiniteNum(pr.cost_usd) &&
          pr.cost_usd >= 0 &&
          isFiniteNum(pr.days) &&
          pr.days > 0 &&
          isNonStubText(pr.pass_rule, 3) &&
          isNonStubText(pr.stop_rule, 3));
      if (!okProbe) {
        errors.push(`${pctx}: ERR_VAGUE_UNLOCK: event clause requires concrete first_unlock_probe.`);
      }
    }
    if (p.requires_c_hard_relaxation === true) {
      const vc = Array.isArray(p.violated_c_hard_ids)
        ? p.violated_c_hard_ids
        : Array.isArray(p.relaxed_c_hard_ids)
          ? p.relaxed_c_hard_ids
          : [];
      if (vc.length === 0) {
        errors.push(`${pctx}: ERR_SILENT_C_HARD_BYPASS: requires_c_hard_relaxation=true requires violated_c_hard_ids[].`);
      }
    } else if (isFiniteNum(maxCash) && maxCash > 0 && isFiniteNum(p.est_unlock_cost_usd) && p.est_unlock_cost_usd > maxCash + 1e-9) {
      errors.push(`${pctx}: ERR_SILENT_C_HARD_BYPASS: est_unlock_cost_usd (${p.est_unlock_cost_usd}) exceeds max_cash_usd (${maxCash}) with requires_c_hard_relaxation=false.`);
    }
    const peq = p.profit_equation ?? p.post_unlock_profit;
    const isPeqObj = Boolean(peq && typeof peq === "object" && !Array.isArray(peq) && Object.keys(peq).length > 0);
    if (pt && isFiniteNum(pt.target)) {
      if (!isPeqObj) {
        errors.push(`${pctx}: ERR_UNLOCK_MATH_SHORTFALL: missing non-null profit_equation object to prove profit_target.`);
      } else {
        const tMetric = String(pt.metric || "net_margin_pct").trim();
        const tOp = allowedOps.has(pt.op) ? pt.op : ">=";
        const actualVal = peq[tMetric];
        if (!isFiniteNum(actualVal) || !compareMetric(actualVal, tOp, pt.target)) {
          errors.push(`${pctx}: ERR_UNLOCK_MATH_SHORTFALL: post-unlock ${tMetric}=${actualVal} fails profit_target ${tOp} ${pt.target}${pt.unit || ""}.`);
        }
      }
    } else if (p.profit_equation === null || (vs === "viable_via_unlock" && !opts.allowLegacyMusFallback && !isPeqObj && !isNonStubText(peq, 4))) {
      errors.push(`${pctx}: ERR_UNLOCK_MATH_SHORTFALL: unlock path requires non-null profit_equation.`);
    }
    if (p.difficulty_tier === undefined || p.difficulty_tier === null || p.difficulty_tier === "") {
      errors.push(`${pctx}: ERR_DIFFICULTY_UNDERSTATED: explicit difficulty_tier is required.`);
    } else if (!allowedTiers.has(p.difficulty_tier)) {
      errors.push(`${pctx}: invalid difficulty_tier "${p.difficulty_tier}".`);
    } else {
      const minTier = computeMinDifficultyTier(p, contract, maxCash);
      if (tierOrder.indexOf(p.difficulty_tier) < tierOrder.indexOf(minTier)) {
        errors.push(`${pctx}: ERR_DIFFICULTY_UNDERSTATED: declared "${p.difficulty_tier}" < computed minimum "${minTier}".`);
      }
    }
  }

  if (vs === "viable_now") {
    const bg = env.baseline_gap ?? env.baseline_reality;
    if (isFiniteNum(bg) && bg < 0) {
      errors.push(`${ctx}: ERR_FAKE_GREENLIGHT: viable_now forbidden when baseline_gap=${bg} < 0.`);
    } else if (bg && typeof bg === "object") {
      const mv = bg.metric_value ?? bg.net_margin_pct;
      if (
        (isFiniteNum(bg.gap_to_target) && bg.gap_to_target < 0) ||
        (isFiniteNum(bg.unit_cm_usd) && bg.unit_cm_usd < 0) ||
        (isFiniteNum(mv) && mv < 0)
      ) {
        errors.push(`${ctx}: ERR_FAKE_GREENLIGHT: viable_now forbidden with negative baseline gap/metric/unit CM.`);
      } else if (bg.gap_to_target == null && isFiniteNum(mv) && pt && isFiniteNum(pt.target) && pt.target > 0) {
        const sameMetric = !bg.metric || bg.metric === pt.metric;
        const sameUnit = !bg.unit || !pt.unit || bg.unit === pt.unit;
        const tOp = allowedOps.has(pt.op) ? pt.op : ">=";
        if (sameMetric && sameUnit && !compareMetric(mv, tOp, pt.target)) {
          errors.push(`${ctx}: ERR_FAKE_GREENLIGHT: viable_now forbidden when baseline metric_value=${mv} fails profit_target ${tOp} ${pt.target}.`);
        }
      }
    }
    if (hasUnmetPrecondition) {
      errors.push(`${ctx}: ERR_FAKE_GREENLIGHT: viable_now forbidden with unmet/unverified must_hold_before_spend precondition.`);
    }
    if (env.red_lines_clear === false) {
      errors.push(`${ctx}: ERR_FAKE_GREENLIGHT: viable_now forbidden when red_lines_clear=false.`);
    }
    if (env.relies_on_unverified_unlock === true) {
      errors.push(`${ctx}: ERR_FAKE_GREENLIGHT: viable_now forbidden while relying on unverified unlock path.`);
    }
    if (env.requires_c_hard_relaxation === true && !isNonStubText(env.human_anchor_amendment_id, 2)) {
      errors.push(`${ctx}: ERR_FAKE_GREENLIGHT: viable_now requires human_anchor_amendment_id for c_hard relaxation (ERR_SILENT_C_HARD_BYPASS).`);
    }
  }

  return { hasUnmetPrecondition, pathCount: paths.length, isHardProhibited: false };
}

/**
 * Validate plain-text execution_handoff.v1.json + JSONL snapshots (ZERO SQLite dependency!).
 * Verifies vendored epistemic-contract.v2 enums, anchor_sha256, reopen_triggers.v1, and detects
 * stale prose counters (ERR_PROSE_METRIC_DRIFT).
 */
export function validateHandoffBundle(handoffPath, planText = "", workspaceDir = null) {
  const errors = [];
  const warnings = [];
  const l3Tokens = [];
  const absHandoff = resolve(handoffPath);
  if (!existsSync(absHandoff) || !statSync(absHandoff).isFile()) {
    return { ok: false, errors: [`HANDOFF_NOT_FOUND: ${handoffPath}`], warnings, l3Tokens, counters: null };
  }

  let handoff;
  try {
    handoff = JSON.parse(readFileSync(absHandoff, "utf8").replace(/^\uFEFF/, ""));
  } catch (err) {
    return { ok: false, errors: [`HANDOFF_INVALID_JSON: ${err.message}`], warnings, l3Tokens, counters: null };
  }
  if (!handoff || typeof handoff !== "object" || handoff.schema_version !== "execution_handoff.v1") {
    return { ok: false, errors: [`HANDOFF_INVALID_SCHEMA: expected schema_version "execution_handoff.v1".`], warnings, l3Tokens, counters: null };
  }

  const { sha256: vendoredSha, data: contract } = loadVendoredContract();
  if (typeof handoff.contract_sha256 === "string" && handoff.contract_sha256.trim() && handoff.contract_sha256.trim() !== vendoredSha) {
    errors.push(`HANDOFF_CONTRACT_SHA_MISMATCH: handoff contract_sha256 (${handoff.contract_sha256}) !== vendored (${vendoredSha}).`);
  }

  const anchorSha = handoff.anchor_contract?.anchor_sha256;
  if (typeof anchorSha !== "string" || !PREFIXED_SHA256_RE.test(anchorSha)) {
    errors.push(`HANDOFF_INVALID_ANCHOR_SHA256: anchor_contract.anchor_sha256 must match sha256:<64hex>.`);
  }

  const verdict = handoff.stage_a_verdict || {};
  const allowedVerdicts = new Set(contract.enums.stage_a_verdict_status);
  const canonicalVerdict = normalizeVerdictStatus(verdict.status, contract);
  if (!allowedVerdicts.has(canonicalVerdict)) {
    errors.push(`HANDOFF_INVALID_VERDICT_STATUS: "${verdict.status}" not in epistemic-contract.v2.`);
  }
  if (verdict.tier && !Object.prototype.hasOwnProperty.call(contract.tiers, verdict.tier)) {
    errors.push(`HANDOFF_INVALID_TIER: "${verdict.tier}" not in FAST|STANDARD|DEEP_100.`);
  }
  if (verdict.priors_snapshot_hash != null && !PREFIXED_SHA256_RE.test(String(verdict.priors_snapshot_hash))) {
    errors.push(`HANDOFF_INVALID_PRIORS_HASH: priors_snapshot_hash must match sha256:<64hex>.`);
  }

  const sel = handoff.selected_hypothesis;
  if (sel && typeof sel === "object") {
    if (sel.channel_profile && !contract.channel_profiles.includes(sel.channel_profile)) {
      errors.push(`HANDOFF_INVALID_CHANNEL_PROFILE: "${sel.channel_profile}" not in Phase A channel_profiles.`);
    }
    if (sel.matrix_status) {
      const normMatrix = normalizeMatrixStatus(sel.matrix_status, contract);
      if (!contract.enums.matrix_status.includes(normMatrix)) {
        errors.push(`HANDOFF_INVALID_MATRIX_STATUS: "${sel.matrix_status}" not in epistemic-contract.v2.`);
      }
    }
  }

  const handoffDir = realpathSync(dirname(absHandoff));
  const wsReal = workspaceDir && existsSync(workspaceDir) ? realpathSync(resolve(workspaceDir)) : null;
  const resolveSnap = (rel, label) => {
    if (typeof rel !== "string" || !rel.trim()) {
      errors.push(`HANDOFF_MISSING_SNAPSHOT_REF: missing snapshot_refs.${label}.`);
      return null;
    }
    const candidate = resolve(handoffDir, rel.trim());
    if (!existsSync(candidate)) {
      errors.push(`HANDOFF_SNAPSHOT_NOT_FOUND: ${label} -> ${rel}`);
      return null;
    }
    const real = realpathSync(candidate);
    const bound = wsReal && isInsideWorkspace(wsReal, handoffDir) ? wsReal : handoffDir;
    if (!isInsideWorkspace(bound, real)) {
      errors.push(`HANDOFF_SNAPSHOT_OUTSIDE_ROOT: ${label} "${rel}" escapes directory boundary.`);
      return null;
    }
    return real;
  };

  const refs = handoff.snapshot_refs || {};
  const claimsFile = resolveSnap(refs.claims_jsonl, "claims_jsonl");
  const evFile = resolveSnap(refs.evidence_jsonl, "evidence_jsonl");
  const advFile = resolveSnap(refs.adversarial_jsonl, "adversarial_jsonl");

  const claimsRows = claimsFile ? readJsonlRecordsSafe(claimsFile, "claims_jsonl", errors) : [];
  const evRows = evFile ? readJsonlRecordsSafe(evFile, "evidence_jsonl", errors) : [];
  const advRows = advFile ? readJsonlRecordsSafe(advFile, "adversarial_jsonl", errors) : [];

  const allowedStates = new Set(contract.enums.epistemic_state);
  const allowedSources = new Set(contract.enums.source_type);
  const allowedAccess = new Set(contract.enums.access_status);
  const allowedRes = new Set(contract.enums.challenge_resolution);

  for (const c of claimsRows) {
    if (c.epistemic_state && !allowedStates.has(c.epistemic_state)) {
      errors.push(`HANDOFF_INVALID_ENUM: claim ${c.id || "?"} epistemic_state "${c.epistemic_state}".`);
    }
  }
  for (const e of evRows) {
    if (e.source_type && !allowedSources.has(e.source_type)) {
      errors.push(`HANDOFF_INVALID_ENUM: evidence ${e.id || "?"} source_type "${e.source_type}".`);
    }
    if (e.access_status && !allowedAccess.has(e.access_status)) {
      errors.push(`HANDOFF_INVALID_ENUM: evidence ${e.id || "?"} access_status "${e.access_status}".`);
    }
  }
  for (const a of advRows) {
    if (a.resolution && !allowedRes.has(a.resolution)) {
      errors.push(`HANDOFF_INVALID_ENUM: adversarial ${a.id || "?"} resolution "${a.resolution}".`);
    }
  }

  const computedCounters = {
    total_evidence_included: evRows.filter((e) => (e.disposition || "included") === "included").length,
    total_adversarial_logged: advRows.length,
    fatal_count: advRows.filter((a) => String(a.severity || "").toLowerCase() === "fatal").length,
    major_count: advRows.filter((a) => String(a.severity || "").toLowerCase() === "major").length,
    minor_count: advRows.filter((a) => String(a.severity || "").toLowerCase() === "minor").length,
    unresolved_fatal: advRows.filter(
      (a) => String(a.severity || "").toLowerCase() === "fatal" && String(a.resolution || "").toLowerCase() === "unresolved"
    ).length,
    distinct_workers: new Set(
      advRows.map((a) => String(a.worker_session_id || "").trim()).filter(Boolean)
    ).size,
  };

  if (handoff.counters && typeof handoff.counters === "object") {
    for (const [k, actual] of Object.entries(computedCounters)) {
      if (typeof handoff.counters[k] === "number" && handoff.counters[k] !== actual) {
        errors.push(
          `ERR_PROSE_METRIC_DRIFT: handoff.counters.${k} claims ${handoff.counters[k]}, but JSONL snapshot has ${actual}.`
        );
      }
    }
  }

  const evIdSet = new Set(evRows.map((e) => String(e.id || "").trim()).filter(Boolean));
  const rawTokenSources = [
    ...(Array.isArray(handoff.l3_banned_tokens) ? handoff.l3_banned_tokens : []),
    ...(Array.isArray(handoff.scoped_l3_tokens) ? handoff.scoped_l3_tokens : []),
  ];
  const unlockedTokens = new Set();
  for (const item of rawTokenSources) {
    if (item && typeof item === "object" && item.status === "unlocked_by_evidence") {
      const tok = typeof item.token === "string" ? item.token.trim() : "";
      const hasEvRef = typeof item.unlock_evidence_id === "string" && item.unlock_evidence_id.trim().length > 0;
      const hasRevRef = typeof item.unlocked_by_rev === "number" && Number.isInteger(item.unlocked_by_rev) && item.unlocked_by_rev > 0;
      if (!hasEvRef && !hasRevRef) {
        errors.push(`HANDOFF_INVALID_SCOPED_L3: unlocked token "${tok || "?"}" requires unlock_evidence_id or unlocked_by_rev.`);
      } else if (hasEvRef && evIdSet.size > 0 && !evIdSet.has(item.unlock_evidence_id.trim())) {
        errors.push(`HANDOFF_INVALID_SCOPED_L3: unlocked token "${tok || "?"}" references unknown evidence "${item.unlock_evidence_id}".`);
      } else if (tok) {
        unlockedTokens.add(tok.toLowerCase());
      }
    }
  }
  for (const item of rawTokenSources) {
    if (item && typeof item === "object" && item.status === "unlocked_by_evidence") continue;
    const tok = typeof item === "string" ? item.trim() : typeof item?.token === "string" ? item.token.trim() : "";
    if (tok.length >= 2 && !unlockedTokens.has(tok.toLowerCase())) l3Tokens.push(tok);
  }

  // Optional reopen_triggers.v1 validation (supports v2.1 bidirectional direction!)
  if (typeof handoff.reopen_triggers_path === "string" && handoff.reopen_triggers_path.trim()) {
    const rtFile = resolveSnap(handoff.reopen_triggers_path, "reopen_triggers_path");
    if (rtFile) {
      try {
        const rt = JSON.parse(readFileSync(rtFile, "utf8").replace(/^\uFEFF/, ""));
        if (rt?.schema_version !== "reopen_triggers.v1") {
          errors.push(`HANDOFF_INVALID_REOPEN_TRIGGERS: expected schema_version "reopen_triggers.v1".`);
        }
        if (anchorSha && rt?.anchor_sha256 && rt.anchor_sha256 !== anchorSha) {
          errors.push(`HANDOFF_REOPEN_ANCHOR_MISMATCH: reopen_triggers anchor_sha256 !== handoff anchor_sha256.`);
        }
        if (!Array.isArray(rt?.triggers)) {
          errors.push(`HANDOFF_INVALID_REOPEN_TRIGGERS: triggers must be an array.`);
        } else {
          const validLevels = new Set(["L1_task", "L2_module", "L3_foundation"]);
          const validDirs = new Set(contract.enums.reopen_direction || ["conflict_breach", "precondition_unlocked"]);
          for (const t of rt.triggers) {
            const dirOk = t?.direction === undefined || validDirs.has(t.direction);
            const pathRefOk = t?.unlocks_path_id === undefined || t?.unlocks_path_id === null || (typeof t.unlocks_path_id === "string" && t.unlocks_path_id.trim().length > 0);
            const preRefOk = t?.target_precondition_id === undefined || t?.target_precondition_id === null || (typeof t.target_precondition_id === "string" && t.target_precondition_id.trim().length > 0);
            if (!t?.trigger_id || !Array.isArray(t?.source_claim_ids) || !t?.metric || !validLevels.has(t?.blast_radius_level) || !dirOk || !pathRefOk || !preRefOk) {
              errors.push(`HANDOFF_INVALID_REOPEN_TRIGGER_ROW: trigger "${t?.trigger_id || "?"}" missing required fields or invalid blast_radius_level/direction/unlock link.`);
            }
          }
        }
      } catch (err) {
        errors.push(`HANDOFF_INVALID_REOPEN_TRIGGERS: ${err.message}`);
      }
    }
  }

  // Scan plan prose for anchor_sha256 & stale counter claims (catches #10 gummy 40 vs 43 / 7 vs 8 / 13 vs 15!)
  if (planText) {
    const clean = stripHtmlComments(stripFencedCodeBlocks(stripLeadingFrontmatter(String(planText))));
    if (typeof anchorSha === "string" && PREFIXED_SHA256_RE.test(anchorSha)) {
      const citedAnchor = clean.match(/anchor_sha256(?:\*\*|__)?\s*[:：=]\s*(?:\*\*|__)?`?(sha256:[0-9a-f]{64})`?/i);
      if (!citedAnchor) {
        errors.push(`HANDOFF_MISSING_ANCHOR_SHA: plan compiled from handoff must cite anchor_sha256: ${anchorSha}.`);
      } else if (citedAnchor[1].toLowerCase() !== anchorSha.toLowerCase()) {
        errors.push(`ERR_PROSE_METRIC_DRIFT: plan cites anchor_sha256 ${citedAnchor[1]} !== handoff ${anchorSha}.`);
      }
    }

    const activeText = stripExclusionAndL3Lines(clean).map((x) => x.line).join("\n");
    const checkProseCount = (re, expected, label) => {
      for (const m of activeText.matchAll(re)) {
        const val = Number(m[1]);
        if (Number.isFinite(val) && val !== expected) {
          errors.push(
            `ERR_PROSE_METRIC_DRIFT: plan prose claims "${m[0].trim()}" (${val}), but snapshot ${label} is ${expected}.`
          );
        }
      }
    };
    if (advRows.length > 0) {
      checkProseCount(/(\d+)\s*(?:条|项)\s*(?:质询|对抗(?:记录|质疑)?)/gi, computedCounters.total_adversarial_logged, "total_adversarial_logged");
      checkProseCount(/\b(\d+)\s+adversarial\s+(?:challenges?|records?|findings?)\b/gi, computedCounters.total_adversarial_logged, "total_adversarial_logged");
      if (computedCounters.distinct_workers > 0) {
        checkProseCount(/(\d+)\s*(?:名|个|位)?\s*(?:独立)?(?:子代理|subagents?|distinct\s+workers?)/gi, computedCounters.distinct_workers, "distinct_workers");
      }
      checkProseCount(/(\d+)\s*(?:条|项|个)\s*fatal\b/gi, computedCounters.fatal_count, "fatal_count");
      checkProseCount(/\b(\d+)\s+fatal\s+(?:findings?|challenges?|issues?)\b/gi, computedCounters.fatal_count, "fatal_count");
    }

    if (
      (verdict.status === "epistemic_wall" || verdict.status === "paused_desk_ceiling") &&
      typeof verdict.credited_csu === "number" &&
      typeof verdict.banked_rounds_for_mode2 === "number"
    ) {
      const hasWallTag = new RegExp(`(?:${verdict.status}|banked|暂存.*Mode[- ]?2|保留.*Mode[- ]?2)`, "i").test(clean);
      const hasCredited = new RegExp(`(?<!\\d)${verdict.credited_csu}(?!\\d)`).test(clean);
      const hasBanked = new RegExp(`(?<!\\d)${verdict.banked_rounds_for_mode2}(?!\\d)`).test(clean);
      if (!hasWallTag || !hasCredited || !hasBanked) {
        errors.push(
          `ERR_PROSE_METRIC_DRIFT: ${verdict.status} plan must state honest receipt with credited_csu=${verdict.credited_csu} and banked_rounds_for_mode2=${verdict.banked_rounds_for_mode2}.`
        );
      }
    }
  }

  const mus = verdict.mus_infeasibility_proof;
  const musContradiction =
    mus && typeof mus === "object"
      ? [mus.contradiction, mus.contradiction_formula].find((v) => typeof v === "string" && v.trim().length > 0) || ""
      : "";
  const musChecks =
    mus && typeof mus === "object"
      ? {
          hasBindingConstraints: Array.isArray(mus.binding_constraints) && mus.binding_constraints.length > 0,
          hasContradiction: Boolean(musContradiction),
          hasRelaxations:
            (Array.isArray(mus.ranked_relaxations) && mus.ranked_relaxations.length > 0) ||
            (Array.isArray(mus.minimal_relaxations) && mus.minimal_relaxations.length > 0),
        }
      : null;

  // v2.1 condition_envelope / anti-veto / anti-sycophancy validation
  const envObj = handoff.condition_envelope ?? verdict.condition_envelope ?? null;
  const topPaths = Array.isArray(handoff.sufficient_unlock_paths)
    ? handoff.sufficient_unlock_paths
    : Array.isArray(verdict.sufficient_unlock_paths)
      ? verdict.sufficient_unlock_paths
      : null;
  const hpSpecTop = handoff.hard_prohibited_spec ?? verdict.hard_prohibited_spec ?? null;
  const summaryText = [verdict.summary, verdict.reason, mus?.summary].filter((x) => typeof x === "string").join(" ");
  let envMeta = { hasUnmetPrecondition: false, pathCount: 0, isHardProhibited: canonicalVerdict === "hard_prohibited" };

  const maxCashFromHandoff = isFiniteNum(handoff.max_cash_usd)
    ? handoff.max_cash_usd
    : isFiniteNum(handoff.anchor_contract?.max_cash_usd)
      ? handoff.anchor_contract.max_cash_usd
      : null;

  if (envObj != null) {
    envMeta = validateConditionEnvelope(envObj, contract, "handoff.condition_envelope", errors, {
      canonicalVerdict,
      fallbackPaths: topPaths,
      hardProhibitedSpec: hpSpecTop,
      summaryText,
      maxCashUsd: maxCashFromHandoff,
      allowLegacyMusFallback: Boolean(verdict.status === "infeasible_with_mus" && musChecks?.hasRelaxations),
    });
  } else if (canonicalVerdict === "hard_prohibited" || hpSpecTop != null) {
    envMeta = validateConditionEnvelope(
      { viability_state: "hard_prohibited", hard_prohibited_spec: hpSpecTop, sufficient_unlock_paths: topPaths || [] },
      contract,
      "handoff.stage_a_verdict",
      errors,
      { canonicalVerdict, summaryText }
    );
  } else if (canonicalVerdict === "viable_via_unlock") {
    if (Array.isArray(topPaths) && topPaths.length > 0) {
      envMeta = validateConditionEnvelope(
        {
          viability_state: "viable_via_unlock",
          boundary_conditions: mus?.binding_constraints || [],
          preconditions: [{ id: "PC-LEGACY", requirement: "Verify anchor unlock threshold", status: "unmet" }],
          necessary_conditions: [{ id: "NC-LEGACY", scope: sel?.channel_profile || "generic_custom" }],
          sufficient_unlock_paths: topPaths,
        },
        contract,
        "handoff.sufficient_unlock_paths",
        errors,
        { canonicalVerdict, summaryText, allowLegacyMusFallback: true }
      );
      envMeta.hasUnmetPrecondition = true;
    } else if (!musChecks?.hasRelaxations) {
      errors.push(
        `ERR_NAKED_VETO: "${verdict.status}" handoff requires condition_envelope with sufficient_unlock_paths[] (or legacy mus_infeasibility_proof relaxations).`
      );
    } else {
      envMeta.hasUnmetPrecondition = true;
    }
  } else if (canonicalVerdict === "viable_now") {
    if (sel && typeof sel === "object" && isFiniteNum(sel.unit_cm_pct) && sel.unit_cm_pct < 0) {
      errors.push(`ERR_FAKE_GREENLIGHT: viable_now forbidden when selected_hypothesis.unit_cm_pct=${sel.unit_cm_pct}% < 0.`);
    }
    if (sel && typeof sel === "object" && sel.red_lines_clear === false) {
      errors.push(`ERR_FAKE_GREENLIGHT: viable_now forbidden when selected_hypothesis.red_lines_clear=false.`);
    }
    if (computedCounters.unresolved_fatal > 0) {
      errors.push(`ERR_FAKE_GREENLIGHT: viable_now forbidden with ${computedCounters.unresolved_fatal} unresolved fatal challenge(s).`);
    }
  }

  // Deduplicate any repeated error lines
  const uniqErrors = [...new Set(errors)];
  return {
    ok: uniqErrors.length === 0,
    errors: uniqErrors,
    warnings,
    l3Tokens: [...new Set(l3Tokens)],
    unlockedTokens: [...unlockedTokens],
    counters: computedCounters,
    verdictStatus: canonicalVerdict,
    rawVerdictStatus: verdict.status,
    musChecks,
    hasUnmetPrecondition: envMeta.hasUnmetPrecondition,
    hasConditionEnvelope: Boolean(envObj),
    unlockPathCount: envMeta.pathCount,
  };
}

/**
 * Stateful line-scoped Markdown link extractor:
 *  - Skips top-level matched inline code spans (handling double-backticks `` `foo` `` cleanly)
 *  - Preserves inline backticks inside link labels ([`file.md`](./path.md))
 *  - Supports empty image alts (![](./img.png)), nested brackets ([See [1]](./a.md)), linked badges ([![a](./img.png)](./doc.md)),
 *    balanced parentheses in paths (./existing(v2).md), titled links, angle-bracket links, and reference definitions.
 */
export function extractMarkdownLinkTargets(cleanedText) {
  const targets = [];

  function scanLine(line) {
    let i = 0;
    while (i < line.length) {
      // Skip top-level matched backtick code span
      if (line[i] === "`") {
        let run = 1;
        while (i + run < line.length && line[i + run] === "`") run++;
        const closeMarker = "`".repeat(run);
        const endIdx = line.indexOf(closeMarker, i + run);
        if (endIdx >= 0) {
          i = endIdx + run;
          continue;
        }
        i += run;
        continue;
      }

      const isImg = line[i] === "!" && line[i + 1] === "[";
      const isLinkStart = isImg || (line[i] === "[" && (i === 0 || !/[a-zA-Z0-9_]/.test(line[i - 1])));
      if (!isLinkStart) {
        i++;
        continue;
      }

      const bracketStart = isImg ? i + 1 : i;
      let j = bracketStart + 1;
      let depth = 1;
      while (j < line.length && depth > 0) {
        if (line[j] === "`") {
          let run = 1;
          while (j + run < line.length && line[j + run] === "`") run++;
          const closeMarker = "`".repeat(run);
          const endIdx = line.indexOf(closeMarker, j + run);
          if (endIdx >= 0) {
            j = endIdx + run;
            continue;
          }
          j += run;
          continue;
        }
        if (line[j] === "\\" && j + 1 < line.length) {
          j += 2;
          continue;
        }
        if (line[j] === "[") depth++;
        else if (line[j] === "]") depth--;
        j++;
      }

      if (depth !== 0) {
        i++;
        continue;
      }

      const labelContent = line.slice(bracketStart + 1, j - 1);
      // Recursively scan nested images/links inside label (e.g., [![badge](./img.png)](./doc.md))
      if (labelContent.includes("](")) {
        scanLine(labelContent);
      }

      // Check for "(" immediately after "]" (empty label allowed for images like ![](./img.png))
      if (line[j] === "(" && (isImg || labelContent.trim().length > 0)) {
        let k = j + 1;
        while (k < line.length && /\s/.test(line[k])) k++;
        let dest = "";
        if (line[k] === "<") {
          const closeAngle = line.indexOf(">", k + 1);
          if (closeAngle > k) {
            dest = line.slice(k + 1, closeAngle).trim();
            const closeParen = line.indexOf(")", closeAngle + 1);
            if (closeParen > closeAngle) {
              targets.push(dest);
              i = closeParen + 1;
              continue;
            }
          }
        } else {
          let pDepth = 0;
          const destStart = k;
          while (k < line.length) {
            const ch = line[k];
            if (ch === "(") {
              pDepth++;
              k++;
            } else if (ch === ")") {
              if (pDepth === 0) break;
              pDepth--;
              k++;
            } else if (/\s/.test(ch)) {
              break;
            } else {
              k++;
            }
          }
          dest = line.slice(destStart, k).trim();
          // Skip optional title ("..." or '...') before closing ")"
          let t = k;
          while (t < line.length && /\s/.test(line[t])) t++;
          if (line[t] === '"' || line[t] === "'") {
            const q = line[t++];
            while (t < line.length && line[t] !== q) {
              if (line[t] === "\\" && t + 1 < line.length) t += 2;
              else t++;
            }
            if (line[t] === q) t++;
            while (t < line.length && /\s/.test(line[t])) t++;
          }
          if (line[t] === ")" && dest) {
            targets.push(dest);
            i = t + 1;
            continue;
          }
        }
      }

      i = j;
    }
  }

  for (const line of String(cleanedText || "").split(/\r?\n/)) {
    // CommonMark §4.7 anchored reference link definitions ONLY (never misparses English or space-free CJK "[L1]: ..." / "[CONTESTED]: ..." prose!)
    const refMatch = line.match(/^\s*(\[[^\]\n]+\]):\s*(?:<([^>\n]+)>|([^\s\n]+))(?:\s+(?:"[^"\n]*"|'[^'\n]*'|\([^)\n]*\)))?\s*$/);
    if (refMatch) {
      const refLabel = refMatch[1];
      const angleDest = refMatch[2];
      const bareDest = refMatch[3];
      const dest = angleDest || bareDest;
      const looksLikeProse =
        !angleDest &&
        (dest.includes("](") ||
          /[，。；：、（）【】《》]/.test(dest) ||
          (/^\[(?:L[1-4]|CONTESTED|NOTE|WARN|TODO)\]$/i.test(refLabel) &&
            !/^(?:https?:\/\/|\.{0,2}\/|[\w.-]+\/[\w./-]+|[\w.-]+\.[a-z0-9]{1,8}(?:[#?]\S*)?)$/i.test(dest)));
      if (!looksLikeProse) {
        targets.push(dest);
        continue;
      }
    }
    scanLine(line);
  }

  return targets;
}

function isInsideWorkspace(wsReal, targetReal) {
  const rel = relative(wsReal, targetReal);
  return rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

/**
 * Audit workspace integrity around the validated plan.
 */
export function auditWorkspace({
  planPath,
  planText,
  workspaceDir,
  config = null,
  l3Entries = [],
  strictWorkspace = false,
  sweepL3 = false,
  sweepExts = [".md", ".txt"],
  sweepTerminatedCompanions = false,
}) {
  const errors = [];
  const warnings = [];
  const wsRoot = resolve(workspaceDir);

  try {
    if (!existsSync(wsRoot) || !statSync(wsRoot).isDirectory()) {
      return {
        ok: false,
        checkedLinks: 0,
        unsupersededPlans: [],
        sweptTokens: [],
        sweptFiles: 0,
        errors: [`INVALID_WORKSPACE: "${workspaceDir}" is not an existing directory.`],
        warnings,
      };
    }
  } catch (err) {
    return {
      ok: false,
      checkedLinks: 0,
      unsupersededPlans: [],
      sweptTokens: [],
      sweptFiles: 0,
      errors: [`INVALID_WORKSPACE: ${err.message}`],
      warnings,
    };
  }

  const wsReal = realpathSync(wsRoot);
  const absPlanPath = planPath ? resolve(planPath) : null;
  let planReal = absPlanPath;
  if (absPlanPath && existsSync(absPlanPath)) {
    try {
      planReal = realpathSync(absPlanPath);
    } catch {
      planReal = absPlanPath;
    }
  }
  const planDir = absPlanPath ? dirname(absPlanPath) : wsRoot;
  const cleanedPlan = stripHtmlComments(stripFencedCodeBlocks(stripLeadingFrontmatter(String(planText || ""))));

  // 1. Local relative Markdown link verification (strictly relative to planDir + workspace containment!)
  const linkedCompanionRealpaths = new Set();
  let checkedLinks = 0;
  for (const rawTarget of extractMarkdownLinkTargets(cleanedPlan)) {
    const trimmed = String(rawTarget || "").trim();
    if (!trimmed) continue;
    if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed) || trimmed.startsWith("#")) continue;
    if (trimmed.startsWith("/")) continue;
    const withoutFragQuery = trimmed.split("#")[0].split("?")[0];
    if (!withoutFragQuery) continue;
    let decoded = withoutFragQuery;
    try {
      decoded = decodeURIComponent(withoutFragQuery);
    } catch {
      decoded = withoutFragQuery;
    }
    checkedLinks++;
    const resolvedFromPlan = resolve(planDir, decoded);
    if (!existsSync(resolvedFromPlan)) {
      errors.push(`BROKEN_LOCAL_LINK: relative link "${rawTarget}" not found from ${planDir}.`);
      continue;
    }
    try {
      const targetReal = realpathSync(resolvedFromPlan);
      if (!isInsideWorkspace(wsReal, targetReal)) {
        errors.push(`LINK_OUTSIDE_WORKSPACE: relative link "${rawTarget}" escapes workspace root ${wsRoot}.`);
      } else {
        linkedCompanionRealpaths.add(targetReal);
      }
    } catch {
      errors.push(`BROKEN_LOCAL_LINK: relative link "${rawTarget}" could not be resolved.`);
    }
  }

  function makeExcludeMatcher(list) {
    const normList = (Array.isArray(list) ? list : [])
      .map((x) => String(x || "").replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+$/, ""))
      .filter(Boolean);
    return (relPath) => {
      const norm = String(relPath || "").replace(/\\/g, "/").replace(/^\.\//, "");
      return normList.some((ex) => norm === ex || norm.startsWith(`${ex}/`));
    };
  }
  const isSweepExcluded = makeExcludeMatcher(config?.l3SweepExclude);
  const isLegacyExcluded = makeExcludeMatcher([
    ...(Array.isArray(config?.legacyPlanExclude) ? config.legacyPlanExclude : []),
    ...(Array.isArray(config?.l3SweepExclude) ? config.l3SweepExclude : []),
  ]);

  // 2. Competing un-superseded plan scan under docs/ (supports plurals, camelCase, CJK & in-workspace symlinks)
  const docsDir = join(wsRoot, "docs");
  const PLAN_FILE_ASCII_RE = /(?:^|[-_.\s])(?:plans?|roadmaps?|frameworks?|sprints?|strateg(?:y|ies)|sops?|master)(?:[-_.\s\d]|$)/i;
  const PLAN_FILE_CJK_RE = /(?:方案|计划|总框架|路线图|规划)/;
  const SKIP_DIRS = new Set(["archive", "archived", "templates", "examples", "benchmarks", "action-packs", "owner-action-packs", "node_modules", ".git"]);
  const unsuperseded = [];
  const seenDocsReal = new Set();

  function scanDocsDir(dir, depth) {
    if (!existsSync(dir) || depth > 2) return;
    try {
      if (!isInsideWorkspace(wsReal, realpathSync(dir))) return;
    } catch {
      return;
    }
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (SKIP_DIRS.has(entry.name.toLowerCase())) continue;
      const full = join(dir, entry.name);
      const rel = relative(wsRoot, full);
      if (isLegacyExcluded(rel)) continue;
      let st;
      let fullReal;
      try {
        st = statSync(full);
        fullReal = realpathSync(full);
      } catch {
        continue;
      }
      if (!isInsideWorkspace(wsReal, fullReal)) continue;
      if (st.isDirectory()) {
        scanDocsDir(full, depth + 1);
      } else if (st.isFile() && extname(entry.name).toLowerCase() === ".md") {
        if (seenDocsReal.has(fullReal)) continue;
        seenDocsReal.add(fullReal);
        if (planReal && fullReal === planReal) continue;
        if (linkedCompanionRealpaths.has(fullReal)) continue;
        const rawStem = basename(entry.name, extname(entry.name));
        // Split camelCase ("migrationPlan" -> "migration Plan") before checking word boundaries
        const splitStem = rawStem.replace(/([a-z])([A-Z])/g, "$1 $2");
        if (!PLAN_FILE_ASCII_RE.test(splitStem) && !PLAN_FILE_CJK_RE.test(rawStem)) continue;
        let rawDoc;
        try {
          rawDoc = readFileSync(fullReal, "utf8");
        } catch {
          continue;
        }
        if (!hasTopSupersededOrDraftBanner(rawDoc)) {
          unsuperseded.push(rel);
        }
      }
    }
  }
  scanDocsDir(docsDir, 0);
  for (const relDoc of unsuperseded) {
    const msg = `UNSUPERSEDED_LEGACY_PLAN: "${relDoc}" looks like a competing plan without a top "Status: Superseded" banner.`;
    if (strictWorkspace) errors.push(msg);
    else warnings.push(msg);
  }

  // 3. Deferred tracker sync & config.tracker coherence check
  const topLines = cleanedPlan.split(/\r?\n/).slice(0, 20).join("\n");
  if (/(?:Canvas|Tracker)\s+Sync(?:\*\*|__)?\s*[:：]\s*(?:\*\*|__)?\s*`?deferred\b/i.test(topLines)) {
    warnings.push(`DEFERRED_TRACKER_SYNC: Governance Metadata records a deferred board/tracker sync; sync when tracker MCP/CLI is available.`);
  }
  if (
    config?.tracker &&
    typeof config.tracker.boardId === "string" &&
    config.tracker.boardId.trim() &&
    /(?:Canvas|Tracker)\s+Sync(?:\*\*|__)?\s*[:：]\s*(?:\*\*|__)?\s*`?not_bound\b/i.test(topLines)
  ) {
    warnings.push(
      `TRACKER_SYNC_MISMATCH: .verified-planning.json binds tracker "${config.tracker.boardId}" while Governance Metadata declares "not_bound".`
    );
  }

  // 4. Optional --sweep-l3 residual scan (strictly contained inside wsReal + 4MB file-size cap)
  const sweptTokens = [];
  let sweptFiles = 0;
  if (sweepL3) {
    const tokenSet = new Set([
      ...(Array.isArray(config?.forbiddenTerms) ? config.forbiddenTerms.filter((t) => typeof t === "string" && t.trim().length >= 2) : []),
      ...extractL3BannedTokens(l3Entries),
    ]);
    sweptTokens.push(...tokenSet);

    if (sweptTokens.length === 0) {
      warnings.push(
        `L3_SWEEP_NO_TOKENS: --sweep-l3 found 0 banned tokens (wrap overturned terms in backticks in L3 or list them under forbiddenTerms in .verified-planning.json).`
      );
    } else {
      const allowedExts = new Set(sweepExts.map((e) => (e.startsWith(".") ? e.toLowerCase() : `.${e.toLowerCase()}`)));
      const STRUCTURED_EXTS = new Set([".json", ".yaml", ".yml", ".toml"]);
      const SWEEP_SKIP_DIRS = new Set([
        ".git", "node_modules", "dist", "build", "archive", "archived",
        "benchmarks", "evals", "examples", ".next", "coverage",
      ]);

      function scanActiveContentForTokens(rawContent, displayLabel, isStructuredData = false) {
        const activeLines = isStructuredData
          ? String(rawContent || "")
              .split(/\r?\n/)
              .map((line, idx) => ({ line, lineNumber: idx + 1 }))
          : stripExclusionAndL3Lines(blankFrontmatterAndFencesPreserveLines(rawContent));

        for (const tok of sweptTokens) {
          const tokRe = buildTokenRegex(tok);
          if (!tokRe) continue;
          let hitLine = null;
          for (const { line, lineNumber } of activeLines) {
            tokRe.lastIndex = 0;
            let m;
            while ((m = tokRe.exec(line)) !== null) {
              if (!isMatchNegatedInClause(line, m.index, m[0].length, isStructuredData)) {
                hitLine = lineNumber;
                break;
              }
            }
            if (hitLine !== null) break;
          }
          if (hitLine !== null) {
            errors.push(`L3_SWEEP_RESIDUAL: banned/overturned token "${tok}" still active in ${displayLabel}:${hitLine}`);
          }
        }
      }

      // 4a. Scan the validated SSOT itself (outside L3 & Non-Goals)
      const selfLabel = absPlanPath ? relative(wsRoot, absPlanPath) || basename(absPlanPath) : "<plan>";
      scanActiveContentForTokens(planText, selfLabel, false);

      // 4b. Walk active workspace files (STRICTLY contained inside wsReal; capped at MAX_SWEEP_FILE_BYTES)
      const visitedRealpaths = new Set(planReal ? [planReal] : []);
      const visitedDirs = new Set([wsReal]);

      function walkSweep(dir) {
        let entries;
        try {
          entries = readdirSync(dir, { withFileTypes: true });
        } catch {
          return;
        }
        for (const entry of entries) {
          const full = join(dir, entry.name);
          const rel = relative(wsRoot, full);
          if (isSweepExcluded(rel)) continue;

          let st;
          let fullReal;
          try {
            st = statSync(full);
            fullReal = realpathSync(full);
          } catch {
            continue;
          }

          // SECURITY: Never follow symlinks escaping the workspace root!
          if (!isInsideWorkspace(wsReal, fullReal)) continue;

          if (st.isDirectory()) {
            if (SWEEP_SKIP_DIRS.has(entry.name.toLowerCase())) continue;
            if (visitedDirs.has(fullReal)) continue;
            visitedDirs.add(fullReal);
            walkSweep(full);
          } else if (st.isFile()) {
            if (visitedRealpaths.has(fullReal)) continue;
            visitedRealpaths.add(fullReal);
            const ext = extname(entry.name).toLowerCase();
            if (!allowedExts.has(ext)) continue;
            if (/^test[_-].*\.(?:mjs|js|ts|py)$/i.test(entry.name)) continue;
            if (entry.name === ".verified-planning.json") continue;
            if (st.size > MAX_SWEEP_FILE_BYTES) continue;
            let raw;
            try {
              raw = readFileSync(fullReal, "utf8");
            } catch {
              continue;
            }
            if (
              ext === ".md" &&
              hasTopSupersededOrDraftBanner(raw) &&
              !(sweepTerminatedCompanions && linkedCompanionRealpaths.has(fullReal))
            ) {
              continue;
            }
            sweptFiles++;
            scanActiveContentForTokens(raw, rel, STRUCTURED_EXTS.has(ext));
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
  const text = stripHtmlComments(stripFencedCodeBlocks(withoutFrontmatter));
  const len = text.trim().length;
  const preHandoff = options?.handoffPath
    ? validateHandoffBundle(options.handoffPath, withoutBom, options?.workspaceDir || null)
    : null;
  const isTerminatedHandoff = Boolean(preHandoff && TERMINATED_VERDICT_STATUSES.has(preHandoff.verdictStatus));
  const isUnlockHandoff = Boolean(preHandoff && UNLOCK_VERDICT_STATUSES.has(preHandoff.verdictStatus));
  const minLen = isTerminatedHandoff ? 220 : resolvedTier === "deep" ? 2500 : resolvedTier === "standard" ? 900 : 220;
  if (len < minLen) {
    errors.push(`TOO_SHORT: document is ${len} non-code chars (minimum for tier "${resolvedTier}" is ${minLen}).`);
  }

  const hasDraftBanner = hasTopDraftBanner(withoutBom);

  if (resolvedTier === "deep" && hasDraftBanner) {
    errors.push(
      `DRAFT_BANNER_ON_DEEP: a document stamped "DRAFT / UNVERIFIED" cannot pass --tier deep (validate Forced-Lite drafts with --tier lite, or remove the draft banner after completing full Deep verification).`
    );
  }

  if (resolvedTier === "standard" || resolvedTier === "deep") {
    const topMeta = text.split(/\r?\n/).slice(0, 18).join("\n");
    const hasMetaBlock = /(?:Tier\s*&\s*Escalation|Isolation|Canonical\s+SSOT|Tracker\s+Sync|Canvas\s+Sync|更新日期)/i.test(topMeta);
    if (!hasMetaBlock) {
      const msg = `MISSING_GOVERNANCE_METADATA: tier "${resolvedTier}" requires the 4-line Governance Metadata header (Tier & Escalation, Observation Date / SSOT, Resolved Gate 2 Decisions, Tracker Sync).`;
      if (resolvedTier === "deep") errors.push(msg);
      else warnings.push(msg);
    }
  }

  const extraDeepKeywords = Array.isArray(config?.deepTriggerKeywords) ? config.deepTriggerKeywords : [];
  if (resolvedTier === "lite" && !hasDraftBanner) {
    const hit = hasUnnegatedHighRisk(text, extraDeepKeywords);
    if (hit) {
      errors.push(
        `BAREBACK_DOWNGRADE: tier "lite" document references unnegated high-risk term "${hit}" without a prominent top "DRAFT / UNVERIFIED" banner.`
      );
    }
  }

  const forbiddenTerms = Array.isArray(config?.forbiddenTerms) ? config.forbiddenTerms : [];
  for (const term of forbiddenTerms) {
    if (typeof term !== "string" || term.trim().length < 2) continue;
    const re = buildTokenRegex(term);
    if (!re) continue;
    const hit = findUnnegatedPatternMatch(text, re);
    if (hit) {
      errors.push(`FORBIDDEN_TERM_VIOLATION: active plan text uses project-forbidden term "${hit.match}" (from .verified-planning.json).`);
    }
  }

  const tables = parseMarkdownTables(text);
  const { found: evidenceTiers, tierBodies, evidenceTableIndices } = findEvidenceTiers(text, tables);

  let numberedTaskRows = 0;
  let validTaskTableCount = 0;

  if (isTerminatedHandoff) {
    if (!hasTopTerminatedBanner(withoutBom)) {
      errors.push(
        `KILLED_PLAN_MISSING_TERMINATED_BANNER: handoff verdict "${preHandoff.verdictStatus}" requires a top "Status: Terminated / Archived" banner (never a live GO plan).`
      );
    }
    if (/^(?:>\s*)?(?:\*\*|__)?(?:Status|Verdict|结论)(?:\*\*|__)?\s*[:：]\s*(?:\*\*|__)?`?GO\b/im.test(text)) {
      errors.push(`FAKE_GO_ON_TERMINATED: terminated brief for "${preHandoff.verdictStatus}" cannot declare live Status/Verdict GO.`);
    }
    if (
      !/(?:^|\n)#{1,4}\s+[^\n]*(?:Prohibition|Termination\s+Proof|Kill\s+Rationale|Retirement|MUS|Infeasibility|Contradiction|禁止依据|终止证明|终止原因|归档原因)/i.test(
        text
      )
    ) {
      errors.push(
        `MISSING_TERMINATION_PROOF: terminated brief for "${preHandoff.verdictStatus}" requires a Prohibition / Termination Proof section.`
      );
    }
    if (preHandoff.verdictStatus === "hard_prohibited") {
      if (!/(?:Prohibition\s+Category|Category|禁止类别)\s*(?:\*\*|__)?\s*[:：]\s*(?:\*\*|__)?`?(?:illegal|severe_safety_harm|fraud|sanctions|physical_conservation_law)`?/i.test(text)) {
        errors.push(`ERR_MISCLASSIFIED_HARD_PROHIBITED: hard_prohibited brief must state one of the 5 canonical prohibition categories.`);
      }
      if (!/(?:^|\n)#{1,4}\s+[^\n]*(?:Compliant|Jurisdictional|Lawful\s+Adjacent).{0,32}(?:Alternative|Boundary)|合规替代边界|合法边界/i.test(text)) {
        errors.push(`MISSING_COMPLIANT_ALTERNATIVE_BOUNDARY: hard_prohibited brief must include a Compliant / Jurisdictional Alternative Boundary section.`);
      }
    }
    if (
      !/(?:Minimal\s+Relaxations?|Wind[- ]?Down|Hard\s+Stop|Compliant|Relaxation\s+Probes?|最小松弛|止损退出|硬停止|停止执行|合规替代)/i.test(
        text
      )
    ) {
      errors.push(
        `MISSING_RELAXATIONS_OR_WINDDOWN: terminated brief must include Wind-Down / Hard Stop or Compliant Alternative guidance.`
      );
    }
  } else {
  if (isUnlockHandoff) {
    if (hasTopTerminatedBanner(withoutBom)) {
      errors.push(
        `ERR_NAKED_VETO: handoff verdict "${preHandoff.rawVerdictStatus || preHandoff.verdictStatus}" must compile a "Status: Conditional — Unlock Required" blueprint, not a "Terminated / Archived" tombstone.`
      );
    } else if (!hasTopUnlockRequiredBanner(withoutBom)) {
      errors.push(
        `UNLOCK_PLAN_MISSING_BANNER: viable_via_unlock blueprint requires top "> **Status: Conditional — Unlock Required**" banner.`
      );
    }
    if (/^(?:>\s*)?(?:\*\*|__)?(?:Status|Verdict|结论)(?:\*\*|__)?\s*[:：]\s*(?:\*\*|__)?`?(?:GO|viable_now)\b/im.test(text)) {
      errors.push(`ERR_FAKE_GREENLIGHT: viable_via_unlock blueprint cannot declare live Status/Verdict GO or viable_now.`);
    }
    if (!/(?:BASELINE\s+DEFICIT|DO\s+NOT\s+SCALE\s+DIRECTLY|baseline\s+gap|基线亏损|基线缺口|未达盈利目标)/i.test(text)) {
      errors.push(`ERR_FAKE_GREENLIGHT: viable_via_unlock blueprint must display an honest baseline deficit notice.`);
    }
    if (!/(?:边界条件|Boundary\s+Conditions?)/i.test(text)) {
      errors.push(`MISSING_BOUNDARY_CONDITIONS: viable_via_unlock blueprint requires a Boundary Conditions (边界条件) checklist/table.`);
    }
    if (!/(?:前置条件|Preconditions?)/i.test(text)) {
      errors.push(`MISSING_PRECONDITIONS: viable_via_unlock blueprint requires a Preconditions (前置条件) checklist/table.`);
    }
    if (!/(?:必要条件|Necessary\s+Conditions?)/i.test(text)) {
      errors.push(`MISSING_NECESSARY_CONDITIONS: viable_via_unlock blueprint requires a Necessary Conditions (必要条件) checklist/table.`);
    }
    const hasUnlockPathTable = tables.some(
      (t) =>
        t.rows.length > 0 &&
        /(?:unlock\s+path|multi[- ]?path|profit|relax|difficulty|解锁路径|盈利路径|最小松弛)/i.test(
          `${t.headers.join(" ")} ${t.heading || ""}`
        )
    );
    if (!hasUnlockPathTable) {
      errors.push(`MISSING_UNLOCK_PATHS: viable_via_unlock blueprint requires a non-empty Multi-Path Profit Unlock table.`);
    }
    if (preHandoff.musChecks?.hasContradiction && !/(?:Contradiction(?:\s+Proof)?|矛盾证明|冲突公式)/i.test(text)) {
      errors.push(`MISSING_MUS_CONTRADICTION: viable_via_unlock blueprint omits contradiction proof present in handoff.`);
    }
    const hasPhase1Lock = /(?:HARD[- ]?LOCKED|\[LOCKED\b|LOCKED\s*[—–\-:]|live\s+(?:production\/scale\s+|scale\s+)?spend\s+(?:is\s+)?(?:HARD[- ]?)?LOCKED|未解锁前锁定|锁定待前置|前置条件.*满足后方可)/i.test(text);
    const hasPrematureScaleSpend =
      findUnnegatedPatternMatch(
        text,
        /(?:place\s+full\s+production\s+PO\s+now|launch\s+full[- ]?scale\s+ads\s+immediately|scale\s+budget\s+immediately|立即大货下单|直接全量投放|跳过前置条件直接上线)/i
      ) || hasCheckedLockedPhaseSpend(text);
    if (!hasPhase1Lock || hasPrematureScaleSpend) {
      errors.push(
        `ERR_UNMET_PRECONDITION_SPEND: viable_via_unlock blueprint must keep live production/scale spend LOCKED pending Phase 0 precondition probes (no premature scale spend).`
      );
    }
  }
  if (resolvedTier === "standard" || resolvedTier === "deep") {
    const missing = ["L1", "L2", "L3", "L4"].filter((lvl) => !evidenceTiers.has(lvl));
    if (missing.length > 0) {
      errors.push(
        `MISSING_EVIDENCE_TIERS: missing substantive, distinct ledger entries for [${missing.join(", ")}] (stub values like "待补充/无/-", section headings, stub tables, or single-line stuffing are rejected).`
      );
    }
    if (resolvedTier === "deep" && evidenceTiers.has("L1")) {
      tierBodies.L1.forEach((entry, idx) => {
        const badDates = findInvalidIsoDates(entry);
        if (badDates.length > 0) {
          errors.push(
            `DEEP_L1_INVALID_DATE: tier "deep" L1 entry #${idx + 1} contains invalid calendar date(s): ${badDates.join(", ")}.`
          );
        }
        if (!hasValidCalendarDate(entry)) {
          errors.push(
            `DEEP_L1_MISSING_DATE: tier "deep" L1 entry #${idx + 1} missing a valid YYYY-MM-DD observation/effective date.`
          );
        }
        if (!L1_PROVENANCE_RE.test(entry)) {
          errors.push(
            `DEEP_L1_MISSING_SOURCE: tier "deep" L1 entry #${idx + 1} must cite a concrete source/probe pointer (URL, [EV-xxx] ID, official doc ref, repo path, or command/log/metric observation).`
          );
        }
      });
    } else if (!hasValidCalendarDate(text)) {
      warnings.push(`MISSING_OBSERVATION_DATE: no valid YYYY-MM-DD observation/policy date found in evidence ledger.`);
    }
  } else if (!evidenceTiers.has("L1") && !hasDraftBanner) {
    warnings.push(`LITE_NO_L1: consider tagging grounded facts with L1 (or mark top DRAFT / UNVERIFIED banner).`);
  }

  if (resolvedTier === "standard" || resolvedTier === "deep") {
    if (
      !/^#{2,4}\s+.*(?:框架|模块|体系|支柱|架构|方案设计|核心设计|Framework|Architecture|Module|System\s+Design|Operating\s+Model|Blueprint|Pillar|Core\s+Design)/im.test(
        text
      )
    ) {
      errors.push(`MISSING_FRAMEWORK: no H2–H4 Markdown heading for a framework/module/system-design section detected.`);
    }
  }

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

  const { validL4Found, l4HasNumericThresholds, l4TableIndices } = findL4VerdictTablesAndSections(text, tables, evidenceTableIndices, sopTableIndices);

  const STOP_INLINE_MARKER = /(?:止损|回滚|熔断|降级|暂停|冻结|转向|切换路径|解锁门|暂存|先查.{0,12}再定|零主题风险|零线上风险|预览确认再推|\b(?:stop|fallback|rollback|halt|abort|revert|pivot|unlock|pause|reopen|switch[- ]?path)\b)/i;
  const TASK_ID_CELL = /^(?:#?\d+(?:\.\d+)*|[A-Z]{1,4}[-_.]?\d+(?:[-_.]\d+)*|(?:Phase|Step|Task|任务)\s*\d+(?:[-_.]\d+)*)(?:\s*(?:[·\-:]\s*\S.*|\([^)]+\)|（[^）]+）))?$/i;
  const EVIDENCE_TABLE_HDR = /(?:\b(?:level|tier)\b|证据层级|证据等级|分级|层级|等级)/i;
  const ARCHIVE_LOG_TABLE_RE = /(?:change\s*log|变更记录|变更日志|disposition|prior\s+completed|under\s+prior\s+premise|历史已完成|已归档任务)/i;
  const NON_TASK_SUMMARY_HEADING = /(?:coarse\s+milestone|milestones?|module|framework|architecture|red-?team|adversarial|resolution|boundary\s+conditions?|preconditions?|necessary\s+conditions?|unlock\s+(?:matrix|paths?)|minimal\s+relaxations?|profit[- ]unlock|reopen\s+triggers?|粗里程碑|里程碑|模块|框架|红队|对抗|裁决|边界条件|前置条件|必要条件|解锁路径|盈利解锁|最小松弛|重开触发)/i;
  const SUMMARY_ONLY_HDR = /(?:\b(?:module|milestone|finding|resolution|mechanism|bottleneck|omission|valid\s+when|breaks\s+when|difficulty\s+tier|precedent|constraint\s+to\s+relax)\b|粗里程碑|发现|裁决|机制|瓶颈)/i;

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
    if (nonDividerRows.length === 0 && hasFullTaskSignals) {
      warnings.push(
        `EMPTY_TASK_TABLE: task table at line ${tbl.startLine + 1} (${tbl.heading || "untitled"}) has headers but 0 data rows.`
      );
    }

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

        const statusColIdx = tbl.headers.findIndex((h) => STATUS_HDR.test(h));
        const isDistantPhaseTbl = /(?:phase\s*[2-9]|阶段\s*[2-9]|第\s*[2-9]\s*阶段)/i.test(tbl.heading);
        const isRowSkippedOrDone = (r) => {
          const stVal = statusColIdx >= 0 ? (r[statusColIdx] || "").replace(/[`*_~]/g, "").trim() : "";
          const rawId = (r[idColIdx] || "").trim();
          return (
            /^(?:skipped|dropped|cancelled|canceled|kept\s+as-is|已跳过|已取消|已废止|跳过)$/i.test(stVal) ||
            (/^~~.*~~$/.test(rawId) && /skipped|已跳过/i.test(r.join(" ")))
          );
        };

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

        // v1.6.0 VP-5: Per-row Stop/Fallback rule on Deep Phase 0-1 (or unphased) task tables
        if (resolvedTier === "deep" && !isDistantPhaseTbl) {
          for (const r of tblTaskRows) {
            if (isRowSkippedOrDone(r)) continue;
            const hasDedStop =
              dedicatedStopIndices.length > 0 &&
              (() => {
                const v = (r[dedicatedStopIndices[0]] || "").replace(/[`*_~]/g, "").trim();
                return v.length >= 3 && !STUB_CELL.test(v);
              })();
            const hasInlineStop = STOP_INLINE_MARKER.test(r.join(" "));
            if (!hasDedStop && !hasInlineStop) {
              errors.push(
                `MISSING_STOP_RULE: tier "deep" task row "${(r[idColIdx] || "").replace(/[`*_~]/g, "").trim().slice(0, 30)}" requires a concrete Stop/Fallback/Rollback rule.`
              );
            }
          }
        }
      }
    }

    const rowStatusIdx = tbl.headers.findIndex((h) => STATUS_HDR.test(h));
    for (const r of nonDividerRows) {
      const stVal = rowStatusIdx >= 0 ? (r[rowStatusIdx] || "").replace(/[`*_~]/g, "").trim() : "";
      const skippedRow = /^(?:skipped|dropped|cancelled|canceled|已跳过|已取消|已废止|跳过)$/i.test(stVal);
      for (const accIdx of accIndices) {
        const origCell = String(r[accIdx] || "").trim();
        const rawCell = origCell.replace(/[`*_~]/g, "").trim();
        const cleaned = rawCell.replace(/[。.;；!！]+$/u, "").trim();
        if (
          !cleaned ||
          STUB_CELL.test(cleaned) ||
          HOLLOW_EXACT.test(cleaned) ||
          HOLLOW_COMPOSITE.test(rawCell) ||
          VAGUE_OUTCOME_PHRASE.test(cleaned)
        ) {
          errors.push(`VAGUE_ACCEPTANCE_CELL: hollow or non-observable acceptance criteria "${rawCell}" in row "${(r[idColIdx] || "").slice(0, 30)}".`);
        } else if (
          resolvedTier === "deep" &&
          !skippedRow &&
          !/`[^`]{2,}`/.test(origCell) &&
          !OBSERVABLE_DOD_RE.test(rawCell)
        ) {
          errors.push(
            `VAGUE_ACCEPTANCE_CELL: tier "deep" acceptance criteria "${rawCell}" in row "${(r[idColIdx] || "").slice(0, 30)}" lacks an observable metric, command, artifact, URL, or sign-off check.`
          );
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

  if (resolvedTier === "standard" || resolvedTier === "deep") {
    if (!validL4Found) {
      errors.push(
        `MISSING_L4_DECISION_RULE: tier "${resolvedTier}" requires a dedicated Section E L4 verification table (>=1 non-stub row) or H2–H4 verification section containing Adopt, Iterate, and Reject/Kill thresholds.`
      );
    } else if (resolvedTier === "deep" && !l4HasNumericThresholds) {
      errors.push(
        `WEAK_L4_DECISION_RULE: tier "deep" Section E Adopt and Reject/Kill thresholds must include numeric/comparator or verifiable-event criteria (e.g., <350ms, >=15%, 0 duplicates).`
      );
    }
    if (resolvedTier === "deep" && !/(?:对照组|DiD|重复采样|多轮采样|control\s+group|baseline|基线)/i.test(text)) {
      warnings.push(
        `DEEP_NO_CONTROL_OR_BASELINE: tier "deep" plans should specify a baseline, control group, or noise-reduction method for L4 measurement.`
      );
    }
    // B-03: warn on tiny sample size n < 20 inside Deep Section E / L4 verification tables (directional smoke only)
    if (resolvedTier === "deep") {
      const secETables = tables.filter(
        (t) =>
          t.rows.length > 0 &&
          /(?:section\s*e|l4|hypothesis|verification|因果|假设验证)/i.test(`${t.heading || ""} ${t.headers.join(" ")}`) &&
          /(?:adopt|unlock|采纳|解锁)/i.test(t.headers.join(" "))
      );
      for (const st of secETables) {
        for (const r of st.rows) {
          const rowJoined = r.join(" ");
          if (/(?:qualitative_gate|signed_(?:b2b_)?contract|deterministic_check|directional_smoke_only)/i.test(rowJoined)) continue;
          const nm = rowJoined.match(/(?<![a-zA-Z0-9_])n\s*(?:>=|≥|=)\s*(\d+)\b/i);
          if (nm && Number(nm[1]) < 20) {
            warnings.push(
              `LOW_SAMPLE_SIZE_DIRECTIONAL: Section E row "${(r[0] || "").replace(/[`*_]/g, "").slice(0, 32)}" uses n=${nm[1]} (<20; treat as directional smoke only, insufficient for irreversible scale).`
            );
          }
        }
      }
    }
  }
  }

  // B-04: optional deterministic plan staleness check (gated on options.asOf so CI stays clock-independent)
  if (options?.asOf) {
    const asOfMs = parseStrictIsoUtcMs(options.asOf);
    if (asOfMs === null) {
      errors.push(`INVALID_AS_OF_DATE: "${options.asOf}" (expected valid YYYY-MM-DD).`);
    } else if (!isTerminatedHandoff) {
      const vuMatch = text.match(/(?:valid_until|Valid\s+Until|有效期至)(?:\*\*|__)?\s*[:：=]\s*(?:\*\*|__)?`?(\d{4}-\d{2}-\d{2})`?/i);
      const obsMatch = text.match(/(?:Observation\s+Date|observation_date|观测日期)(?:\*\*|__)?\s*[:：=]\s*(?:\*\*|__)?`?(\d{4}-\d{2}-\d{2})`?/i);
      const ttlDays = typeof config?.ttlDays === "number" && config.ttlDays > 0 ? config.ttlDays : 30;
      const vuMs = vuMatch ? parseStrictIsoUtcMs(vuMatch[1]) : obsMatch ? parseStrictIsoUtcMs(obsMatch[1]) + ttlDays * 86400000 : null;
      if (vuMs !== null && asOfMs > vuMs) {
        const expIso = new Date(vuMs).toISOString().slice(0, 10);
        warnings.push(
          `PLAN_STALE_REVERIFY: as-of date ${options.asOf} exceeds plan valid_until ${expIso}; run pre-launch Mode-2 assumption re-verification before spend.`
        );
      }
    }
  }

  const out = {
    ok: errors.length === 0,
    tier: resolvedTier,
    ...(isTerminatedHandoff ? { mode: "terminated_brief" } : isUnlockHandoff ? { mode: "conditional_unlock" } : {}),
    stats: { chars: len, tables: tables.length, numberedTaskRows, validTaskTableCount },
    errors,
    warnings,
  };

  // Optional execution_handoff.v1 validation (zero SQLite dependency!)
  let mergedConfig = config;
  if (preHandoff) {
    const ho = preHandoff;
    errors.push(...ho.errors);
    warnings.push(...ho.warnings);
    out.handoffAudit = {
      ok: ho.ok,
      verdictStatus: ho.verdictStatus || null,
      counters: ho.counters,
      l3Tokens: ho.l3Tokens,
    };
    if (ho.l3Tokens.length > 0) {
      mergedConfig = {
        ...(config || {}),
        forbiddenTerms: [
          ...(Array.isArray(config?.forbiddenTerms) ? config.forbiddenTerms : []),
          ...ho.l3Tokens,
        ],
      };
      // Check active plan text for handoff L3 tokens even when --workspace is omitted
      for (const tok of ho.l3Tokens) {
        const re = buildTokenRegex(tok);
        if (!re) continue;
        const hit = findUnnegatedPatternMatch(text, re);
        if (hit) {
          errors.push(`L3_SWEEP_RESIDUAL: handoff banned token "${hit.match}" still active in plan line ${hit.lineNumber}.`);
        }
      }
    }
  }

  // Optional workspace audit & L3 residual sweep
  if (options?.workspaceDir) {
    const wsRes = auditWorkspace({
      planPath: options.planPath,
      planText: withoutBom,
      workspaceDir: options.workspaceDir,
      config: mergedConfig,
      l3Entries: tierBodies.L3,
      strictWorkspace: Boolean(options.strictWorkspace),
      sweepL3: Boolean(options.sweepL3),
      sweepExts: Array.isArray(options.sweepExts) && options.sweepExts.length > 0 ? options.sweepExts : [".md", ".txt"],
      sweepTerminatedCompanions: isTerminatedHandoff,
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

  // Optional process audit trace validation (with workspace containment on auto-discovered config.traceLogPath!)
  let effectiveTracePath = options?.tracePath || null;
  if (!effectiveTracePath && options?.workspaceDir && typeof config?.traceLogPath === "string" && config.traceLogPath.trim()) {
    const candidateTrace = resolve(options.workspaceDir, config.traceLogPath.trim());
    if (existsSync(candidateTrace)) {
      try {
        const wsReal = realpathSync(resolve(options.workspaceDir));
        const traceReal = realpathSync(candidateTrace);
        if (!isInsideWorkspace(wsReal, traceReal)) {
          errors.push(`TRACE_OUTSIDE_WORKSPACE: config.traceLogPath "${config.traceLogPath}" escapes workspace root.`);
        } else {
          effectiveTracePath = traceReal;
        }
      } catch {
        errors.push(`TRACE_UNREADABLE: cannot resolve config.traceLogPath "${config.traceLogPath}".`);
      }
    } else if (resolvedTier === "deep") {
      warnings.push(
        `MISSING_CONFIGURED_TRACE: .verified-planning.json specifies traceLogPath "${config.traceLogPath}" which does not exist yet.`
      );
    }
  }
  if (effectiveTracePath) {
    const actualPlanSha256 = createHash("sha256").update(String(rawText || ""), "utf8").digest("hex");
    const tr = validateTraceLog(effectiveTracePath, resolvedTier, {
      expectedPlanSha256: options?.planSha256 || null,
      actualPlanSha256,
      minRounds: options?.minRounds || null,
    });
    errors.push(...tr.errors);
    warnings.push(...tr.warnings);
    out.traceAudit = { entries: tr.entries, ok: tr.ok };
  }

  out.errors = [...new Set(errors)];
  out.ok = out.errors.length === 0;
  return out;
}

function parseSweepExtList(rawStr) {
  const parts = String(rawStr || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) {
    throw new Error(`Invalid --sweep-ext value "${rawStr}": expected comma-separated extensions like .md,.txt,.json`);
  }
  for (const p of parts) {
    if (!/^\.?[a-z0-9]+$/i.test(p)) {
      throw new Error(`Invalid --sweep-ext token "${p}" (use plain extensions like .md,.json without wildcards)`);
    }
  }
  return parts.map((p) => (p.startsWith(".") ? p.toLowerCase() : `.${p.toLowerCase()}`));
}

export function parseCliArgs(argv) {
  let filePath = null;
  let tier = undefined;
  let workspaceDir = null;
  let strictWorkspace = false;
  let sweepL3 = false;
  let sweepExts = [];
  let configPath = null;
  let tracePath = null;
  let planSha256 = null;
  let minRounds = null;
  let handoffPath = null;
  let asOf = null;
  let help = false;
  let endOfOptions = false;

  const takeValue = (flag, i) => {
    if (i + 1 >= argv.length || argv[i + 1].startsWith("-")) {
      throw new Error(`Missing value after ${flag}`);
    }
    return argv[i + 1];
  };

  const takeEqValue = (arg, prefix) => {
    const val = arg.slice(prefix.length).trim();
    if (!val) throw new Error(`Missing value after ${prefix}`);
    return val;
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
      tier = takeEqValue(a, "--tier=").toLowerCase();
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
      workspaceDir = takeEqValue(a, "--workspace=");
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
    if (!endOfOptions && a === "--sweep-ext") {
      sweepExts.push(...parseSweepExtList(takeValue("--sweep-ext", i)));
      i++;
      continue;
    }
    if (!endOfOptions && a.startsWith("--sweep-ext=")) {
      sweepExts.push(...parseSweepExtList(takeEqValue(a, "--sweep-ext=")));
      continue;
    }
    if (!endOfOptions && a === "--config") {
      configPath = takeValue("--config", i);
      i++;
      continue;
    }
    if (!endOfOptions && a.startsWith("--config=")) {
      configPath = takeEqValue(a, "--config=");
      continue;
    }
    if (!endOfOptions && a === "--check-trace") {
      tracePath = takeValue("--check-trace", i);
      i++;
      continue;
    }
    if (!endOfOptions && a.startsWith("--check-trace=")) {
      tracePath = takeEqValue(a, "--check-trace=");
      continue;
    }
    if (!endOfOptions && a === "--plan-sha256") {
      planSha256 = takeValue("--plan-sha256", i);
      i++;
      continue;
    }
    if (!endOfOptions && a.startsWith("--plan-sha256=")) {
      planSha256 = takeEqValue(a, "--plan-sha256=");
      continue;
    }
    if (!endOfOptions && a === "--min-rounds") {
      const raw = takeValue("--min-rounds", i);
      i++;
      if (!/^\d+$/.test(raw) || Number(raw) < 1) throw new Error(`Invalid --min-rounds value "${raw}" (expected positive integer)`);
      minRounds = Number(raw);
      continue;
    }
    if (!endOfOptions && a.startsWith("--min-rounds=")) {
      const raw = takeEqValue(a, "--min-rounds=");
      if (!/^\d+$/.test(raw) || Number(raw) < 1) throw new Error(`Invalid --min-rounds value "${raw}" (expected positive integer)`);
      minRounds = Number(raw);
      continue;
    }
    if (!endOfOptions && (a === "--handoff" || a === "--from-bundle")) {
      handoffPath = takeValue(a, i);
      i++;
      continue;
    }
    if (!endOfOptions && a.startsWith("--handoff=")) {
      handoffPath = takeEqValue(a, "--handoff=");
      continue;
    }
    if (!endOfOptions && a.startsWith("--from-bundle=")) {
      handoffPath = takeEqValue(a, "--from-bundle=");
      continue;
    }
    if (!endOfOptions && a === "--as-of") {
      asOf = takeValue("--as-of", i);
      i++;
      continue;
    }
    if (!endOfOptions && a.startsWith("--as-of=")) {
      asOf = takeEqValue(a, "--as-of=");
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

  if (sweepExts.length > 0 && !sweepL3) {
    throw new Error("--sweep-ext requires --sweep-l3");
  }

  return {
    help,
    filePath,
    tier: tier === undefined ? "standard" : tier,
    workspaceDir,
    strictWorkspace,
    sweepL3,
    sweepExts: sweepExts.length > 0 ? [...new Set(sweepExts)] : null,
    configPath,
    tracePath,
    planSha256,
    minRounds,
    handoffPath,
    asOf,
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
      "Usage: node validate_plan.mjs <plan.md> [--tier lite|standard|deep] [--workspace <dir>] [--strict-workspace] [--sweep-l3] [--sweep-ext .md,.txt,.json] [--config <path>] [--check-trace <trace.jsonl>] [--plan-sha256 <hex>] [--min-rounds <N>] [--handoff <handoff.json> | --from-bundle <handoff.json>]"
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

  const effectiveWs = parsed.workspaceDir
    ? resolve(parsed.workspaceDir)
    : parsed.sweepL3
      ? findRepoRoot(dirname(fullPath))
      : null;

  if (parsed.tracePath) {
    const trFull = resolve(parsed.tracePath);
    try {
      if (!existsSync(trFull) || !statSync(trFull).isFile()) {
        console.error(`Error: trace file not found or not a regular file: ${trFull}`);
        process.exit(2);
      }
    } catch (err) {
      console.error(`Error reading trace path ${trFull}: ${err.message}`);
      process.exit(2);
    }
  }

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
    sweepExts: parsed.sweepExts,
    config,
    tracePath: parsed.tracePath ? resolve(parsed.tracePath) : null,
    planSha256: parsed.planSha256,
    minRounds: parsed.minRounds,
    handoffPath: parsed.handoffPath ? resolve(parsed.handoffPath) : null,
    asOf: parsed.asOf,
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
