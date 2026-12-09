# Adversarial Planning Skill (`verified-planning`)

[English](./README.md) | 简体中文

[![CI](https://github.com/edwardxuuu-precious/adversarial-planning-skill/actions/workflows/ci.yml/badge.svg)](https://github.com/edwardxuuu-precious/adversarial-planning-skill/actions/workflows/ci.yml)
![Version](https://img.shields.io/badge/version-1.7.0-blue)
![Node](https://img.shields.io/badge/node-%3E%3D18-brightgreen)
![Dependencies](https://img.shields.io/badge/dependencies-zero-success)
![License](https://img.shields.io/badge/license-MIT-lightgrey)

一套独立、证据驱动的 Agent Skill：把项目目标沉淀为**经过对抗式检验的唯一真源（SSOT）框架、SOP 与滚动任务清单**，并在执行中途遇到现实事实冲突时，按爆炸半径完成**外科手术式重排**。

原生适配 **Google Antigravity**、**OpenAI Codex** 与 **Claude Code** 三端自动触发 Hook。零第三方依赖。

---

## 为什么做这个 Skill

常规 AI 规划提示词通常有四个高频失效点：

1. **过时经验与漏查红线** — 复述过时的旧规则或行业迷思，不核验最新官方一手文档，也不主动反向检索封号、合规与弃用陷阱。
2. **同上下文自我背书** — 写方案的同一个上下文给自己做审查，盲区根本暴露不出来，直到上线踩坑。
3. **不可核验的任务表与僵尸文档** — 验收标准写成 `"完成"` / `"已优化"` 这类空话，不给冲突旧方案打 `Superseded` 横幅，也不清理仓库行动包里残留的废弃方案词汇。
4. **执行中途遇到冲突就失控** — 干到一半发现现实条件和原方案打架，要么悄悄硬凑（偏离原计划），要么把整份主文档全推倒重写。

`verified-planning` 用**硬门控 SOP**、**上下文隔离的多角色红队对抗**、**确定性结构与仓库级代码校验器**和**执行期冲突分级重开**一次性解决这四个问题。

---

## 双运行模式

### Mode 1 · 从零构建或重构规划（6 阶段硬门控 SOP）

```text
Stage 0: 现实摸底        -> 实测仓库/线上现状 + 读取可选 .verified-planning.json，声明 Tier，Gate 1（<=5 个阻塞问题）
Stage 1: 四轨检索        -> 一手带日期文档 + 弃用核查 + 强制反向封号/踩坑检索 + 真实产物实测
Stage 2: 证据账本与初稿  -> 结论分 L1–L4（含 [CONTESTED]），写机制化模块骨架（先不展开细碎任务）
Stage 3: 隔离红队对抗    -> 剥离上下文的 3 角色审查（事实合规 / 现实可行性 / 策略 ROI），最多 3 轮收敛
Stage 4: Gate 2 与展开   -> 1 页骨架签字（支持单次局部非风险微调快速通道）-> 治理头 + A–E 结构 + 可观测 DoD 与停损
Stage 5: 落地与强校验    -> 落盘 SSOT、运行 validate_plan.mjs --tier <tier> --workspace .（退出码 0）、旧方案标 Superseded
```

### Mode 2 · 执行期事实冲突重开（4 步外科手术式修复）

当执行到一半发现新事实、接口报错（`403`/退役）或政策变更与原方案冲突时：

1. **局部暂停与三路实测分支** — 只冻结受影响分支（不阻塞无关并行轨道），先最小实测再分流：
   - **证实为 `L1`** → 进入爆炸半径定级
   - **证伪 / 瞬时抖动**（`502`/`429`/超时）→ 立即解冻，零文档修改
   - **暂无法证实 / 受阻** → 标为 `pending_verification`，无关轨道继续推进，输出等待简报
2. **爆炸半径定级（`Level 1 / 2 / 3`）**：
   - **Level 1（单任务微调）** → 原地修改任务，不重开整套框架
   - **Level 2（模块 / 分支前提失效）** → 只对受影响切片做外科手术式重开（若替代方案触及高风险合规/封号红线，绝不豁免反向政策核查；涉及重大价值/成本变化或线上回滚时先审批再动）
   - **Level 3（核心前提崩塌）** → 双门协议（**Gate L3-A**：转向 vs 止损终止 → 若转向则保留未受损轨道进入 Mode 1 `Deep` → **Gate 2**）
3. **条件四处收口与自动化残留清扫** — 推翻的词条记入 `L3`，执行 `validate_plan.mjs <plan.md> --tier <ssot_doc_tier> --workspace . --sweep-l3` 机器核验主文档与仓库零残留，同步已有 `GEMINI.md`/`AGENTS.md`/`CLAUDE.md` 与绑定的外部看板/追踪器。
4. **4 行 Delta 简报** — 简洁汇报：已证实新事实、Level 1/2/3 判定依据、改/删/增/未受影响项清单、校验/清扫与同步状态。完整示范见 [`examples/sample-mode2-delta.md`](./examples/sample-mode2-delta.md)。

---

## 确定性三档分级矩阵

| 档位 | 触发规则 | 最低流水线 |
| :--- | :--- | :--- |
| **`Lite`** | **同时满足 4 条**：单模块或 `<=1` 周；100% 内部且低成本可逆；无易变外部政策/合规风险；非项目级 SSOT。 | Stage 0 实测 + 定向核验 + 1 位轻量挑刺 → 精简 A/B/D + `validate_plan.mjs --tier lite`。 |
| **`Standard`** | **默认档**（合并多份历史冲突方案的最低档）：跨模块或 2 周～1 季度复用规划，无 `Deep` 触发器。 | Stage 0–5 + 四轨检索 + 1 轮隔离红队（1–2 角色）+ Gate 2 + 完整 A–E + `--tier standard`。 |
| **`Deep`** | **命中任 1 条即触发**：项目级主框架 / 多月 SSOT；受限行业、平台封号、合规/法律/专利/隐私/资金/生产迁移，或 `.verified-planning.json` 中的 `deepTriggerKeywords`；易变外部算法；用户要求深度/专家级多轮审查。 | 多波次四轨检索 + 2–3 轮 3 角色隔离红队 + Gate 2 + 展开后 Phase 0–1 任务专项复核 + `--tier deep --workspace .`（可选 `--check-trace`）。 |

**内建动态护栏：**
- **自包含证据底线（`E1–E5`）**：不依赖外部 Research Skill 也能独立开箱使用。
- **单向中途升级**：发现多份历史方案冲突自动由 `Lite -> Standard`；遇到核心规则弃用、封号红线或首轮红队 `fatal` 缺陷自动升至 `Deep`。
- **`Forced-Lite`（`DRAFT / UNVERIFIED`）快速通道**：当用户明确坚持对高风险课题先要一份轻量草稿时，强制在顶部打 `DRAFT / UNVERIFIED` 横幅、**仅在聊天中输出**，严禁覆盖正式 SSOT 或项目指令文件。

---

## 代码级强约束（不止是提示词）

| 组件 | 强制保障内容 |
| :--- | :--- |
| **三端自动路由 Hook**（[`hook.mjs`](./skills/verified-planning/scripts/hook.mjs)） | 同时支持 **Antigravity**（`PreInvocation`）、**Codex**（`UserPromptSubmit`）与 **Claude Code**（`UserPromptSubmit`）。自动读取仓库 `.verified-planning.json` 中的项目级高风险词与 SSOT 路径提示，精准避让代码修复/查资料/兄弟 Skill，支持 `VERIFIED_PLANNING_HOOK=off` 关闭。 |
| **结构 + 证据 + 仓库 + 轨迹强校验器**（[`validate_plan.mjs`](./skills/verified-planning/scripts/validate_plan.mjs)） | 强制校验：(1) `L1–L4` 台账、`Deep` 档 `L1` 有效日历 `YYYY-MM-DD` 日期与来源指针、框架模块、SOP 门禁、任务列可观测 DoD 与停损规则、Section E 采纳/迭代/淘汰裁决及 `Forced-Lite` 横幅（治理头缺失告警）；(2) `--workspace <dir>` 防越界本地断链、未标 `Superseded` 旧方案（`--strict-workspace`）及延迟/不匹配同步告警；(3) `--sweep-l3` 同步清扫主文档自身与全仓库（支持 `--sweep-ext`）中残留的 `L3` 禁用词与 `forbiddenTerms`；(4) `--check-trace <jsonl>` 防伪造的 `Deep` 过程审计轨迹校验。 |
| **统一回归自检 & 双轨评测集**（[`verify_all.mjs`](./skills/verified-planning/scripts/verify_all.mjs) & [`evals/`](./evals/README.md)） | **239 条 Hook 分类用例 + 13 套 E2E 并发/Claude/配置套件 + 44 套 Validator 回归套件 + 10 套 3 文件编译器与契约哈希套件 + 6 场景三端 JSONL Transcript+Outcome 双轨评测 + CI 实检黄金样例与轨迹**，零依赖 `<1s` 跑完。 |

---

## 快速开始

### 1. 克隆并安装（Antigravity / Codex / Claude Code）

```bash
git clone https://github.com/edwardxuuu-precious/adversarial-planning-skill.git
cd adversarial-planning-skill

# 安装到 Antigravity（~/.gemini/config/plugins/verified-planning）
./install.sh --antigravity

# 安装到 OpenAI Codex（~/.codex/skills/verified-planning + 安全合并 ~/.codex/hooks.json）
./install.sh --codex

# 安装到 Claude Code（~/.claude/skills/verified-planning + 安全合并 ~/.claude/settings.json）
./install.sh --claude-code

# 一键安装全部三端（或 --both 仅装 Antigravity + Codex）
./install.sh --all

# 仅演练查看改动，不写入任何文件
./install.sh --dry-run --all

# 干净卸载 Skill 并仅剥离 verified-planning 的 Hook 条目（不伤及其他配置）
./install.sh --uninstall --all
```

### 2. 本地一键验收

```bash
node skills/verified-planning/scripts/verify_all.mjs
```

### 3. 校验规划文档（含仓库联动、L3 残留清扫与过程轨迹审计）

```bash
# 基础结构 + Deep L1 来源/日期硬校验
node skills/verified-planning/scripts/validate_plan.mjs examples/sample-deep-plan.md --tier deep

# 完整仓库联动校验 + 项目配置 + L3 禁用词清扫 + 审计轨迹校验
node skills/verified-planning/scripts/validate_plan.mjs docs/master-plan.md \
  --tier deep \
  --workspace . \
  --strict-workspace \
  --sweep-l3 \
  --check-trace docs/planning-trace.jsonl
```

### 4. 可选项目级配置（`.verified-planning.json`）

可在任意业务仓库根目录放置 `.verified-planning.json`，按项目定制高风险自动升级词与禁用词，无需修改全局 Skill（模板见 [`examples/sample-verified-planning.json`](./examples/sample-verified-planning.json)）：

```json
{
  "defaultSsotPath": "docs/master-plan.md",
  "deepTriggerKeywords": ["billing migration", "webhook outbox", "pci cardholder"],
  "forbiddenTerms": ["SyncWebhookV1", "MemoryIdempotencyMap", "LegacyTaxCache24h"],
  "l3SweepExclude": ["docs/archive", "benchmarks"],
  "legacyPlanExclude": ["docs/infra-inventory.md"],
  "tracker": { "type": "github-issues", "boardId": "billing-migration-2026" },
  "traceLogPath": "docs/planning-trace.jsonl"
}
```

### 5. 关闭自动 Hook 触发

```bash
export VERIFIED_PLANNING_HOOK=off
```

---

## 黄金样例与行为评测集

- **CI 实检完整 `Deep` 主框架样例**：[`examples/sample-deep-plan.md`](./examples/sample-deep-plan.md)
- **Mode 2 Level 2 外科手术式重开与 4 行简报样例**：[`examples/sample-mode2-delta.md`](./examples/sample-mode2-delta.md)
- **过程审计轨迹样例（`JSONL`）**：[`examples/sample-planning-trace.jsonl`](./examples/sample-planning-trace.jsonl)
- **项目级配置模板**：[`examples/sample-verified-planning.json`](./examples/sample-verified-planning.json)
- **LLM 行为评测套件（6 大漂移防线 + Transcript 评分脚本）**：[`evals/README.md`](./evals/README.md) · [`evals/scenarios.json`](./evals/scenarios.json)

---

## 开源许可

[MIT](./LICENSE) © 2026 Edward (`edwardxuuu-precious`)
