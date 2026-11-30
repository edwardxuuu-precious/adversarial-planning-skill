# Adversarial Planning Skill (`verified-planning`)

[English](./README.md) | 简体中文

[![CI](https://github.com/edwardxuuu-precious/adversarial-planning-skill/actions/workflows/ci.yml/badge.svg)](https://github.com/edwardxuuu-precious/adversarial-planning-skill/actions/workflows/ci.yml)
![Version](https://img.shields.io/badge/version-1.3.0-blue)
![Node](https://img.shields.io/badge/node-%3E%3D18-brightgreen)
![Dependencies](https://img.shields.io/badge/dependencies-zero-success)
![License](https://img.shields.io/badge/license-MIT-lightgrey)

一套独立、证据驱动的 Agent Skill：把项目目标沉淀为**经过对抗式检验的唯一真源（SSOT）框架、SOP 与滚动任务清单**，并在执行中途遇到现实事实冲突时，按爆炸半径完成**外科手术式重排**。

原生适配 **Google Antigravity** 与 **OpenAI Codex**（亦可用于 **Claude Code** 及其他兼容 Agent Skills 的运行时）。零第三方依赖。

---

## 为什么做这个 Skill

常规 AI 规划提示词通常有四个高频失效点：

1. **过时经验与漏查红线** — 复述过时的旧规则或行业迷思，不核验最新官方一手文档，也不主动反向检索封号、合规与弃用陷阱。
2. **同上下文自我背书** — 写方案的同一个上下文给自己做审查，盲区根本暴露不出来，直到上线踩坑。
3. **不可核验的任务表** — 验收标准写成 `"完成"` / `"已优化"` 这类空话，且不把仓库里旧的冲突方案标记为 `Superseded`。
4. **执行中途遇到冲突就失控** — 干到一半发现现实条件和原方案打架，要么悄悄硬凑（偏离原计划），要么把整份主文档全推倒重写。

`verified-planning` 用**硬门控 SOP**、**上下文隔离的多角色红队对抗**、**确定性代码校验器**和**执行期冲突分级重开**一次性解决这四个问题。

---

## 双运行模式

### Mode 1 · 从零构建或重构规划（6 阶段硬门控 SOP）

```text
Stage 0: 现实摸底        -> 实测仓库/线上现状、隔离未证实假设、声明 Tier、Gate 1（<=5 个阻塞问题）
Stage 1: 四轨检索        -> 一手带日期文档 + 弃用核查 + 强制反向封号/踩坑检索 + 真实产物实测
Stage 2: 证据账本与初稿  -> 结论分 L1–L4（含 [CONTESTED]），写机制化模块骨架（先不展开细碎任务）
Stage 3: 隔离红队对抗    -> 剥离上下文的 3 角色审查（事实合规 / 逻辑顺序 / 落地可行性），最多 3 轮收敛
Stage 4: Gate 2 与展开   -> 1 页骨架签字 -> 治理头 + A–E 结构 + 可观测验收标准（DoD）与停损条件
Stage 5: 落地与强校验    -> 落盘 SSOT、运行 validate_plan.mjs（退出码必须为 0）、旧方案标 Superseded、同步文档/画布
```

### Mode 2 · 执行期事实冲突重开（4 步外科手术式修复）

当执行到一半发现新事实、API 限制或政策变更与原方案冲突时：

1. **局部暂停与三路实测分支** — 只冻结受影响分支（不阻塞无关并行轨道），先最小实测再分流：
   - **证实为 `L1`** → 进入爆炸半径定级
   - **证伪 / 瞬时抖动** → 立即解冻，零文档修改
   - **暂无法证实 / 受阻** → 标为 `pending_verification`，无关轨道继续推进，输出等待简报
2. **爆炸半径定级（`Level 1 / 2 / 3`）**：
   - **Level 1（单任务微调）** → 原地修改任务，不重开整套框架
   - **Level 2（模块 / 分支前提失效）** → 只对受影响切片做外科手术式重开（若替代方案触及高风险合规/封号红线，绝不豁免反向政策核查；涉及重大价值/成本变化或线上回滚时先审批再动）
   - **Level 3（核心前提崩塌）** → 双门协议（**Gate L3-A**：转向 vs 止损终止 → 若转向则保留未受损轨道进入 Mode 1 `Deep` → **Gate 2**）
3. **条件四处收口与复验** — 推翻的规则记入 `L3`，仅同步真实存在的载体（SSOT + `validate_plan.mjs`、仓库引用、已有 `GEMINI.md`/`AGENTS.md`、可选画布同步）。
4. **4 行 Delta 简报** — 简洁汇报：已证实新事实、Level 1/2/3 判定依据、改/删/增/未受影响项清单、四处同步与校验状态，无需重读全文。

---

## 确定性三档分级矩阵

| 档位 | 触发规则 | 最低流水线 |
| :--- | :--- | :--- |
| **`Lite`** | **同时满足 4 条**：单模块或 `<=1` 周；100% 内部且低成本可逆；无易变外部政策/合规风险；非项目级 SSOT。 | Stage 0 实测 + 定向核验 + 1 位轻量挑刺 → 精简 A/B/D + `validate_plan.mjs --tier lite`。 |
| **`Standard`** | **默认档**（合并多份历史冲突方案的最低档）：跨模块或 2 周～1 季度复用规划，无 `Deep` 触发器。 | Stage 0–5 + 四轨检索 + 1 轮隔离红队（1–2 角色）+ Gate 2 + 完整 A–E + `--tier standard`。 |
| **`Deep`** | **命中任 1 条即触发**：项目级主框架 / 多月 SSOT；受限行业、平台封号、合规/法律/专利/隐私/资金/生产迁移；易变外部算法；用户明确要求深度/专家级多轮审查。 | 多波次四轨检索 + 2–3 轮 3 角色隔离红队 + Gate 2 + 展开后 Phase 0–1 任务专项复核 + `--tier deep`。 |

**内建动态护栏：**
- **单向中途升级**：发现多份历史方案冲突自动由 `Lite -> Standard`；遇到核心规则弃用、封号红线或首轮红队 `fatal` 缺陷自动升至 `Deep`。
- **`Forced-Lite`（`DRAFT / UNVERIFIED`）快速通道**：当用户明确坚持对高风险课题先要一份轻量草稿时，强制在顶部打 `DRAFT / UNVERIFIED` 横幅、**仅在聊天中输出**，严禁覆盖正式 SSOT 或项目指令文件。

---

## 代码级强约束（不止是提示词）

| 组件 | 强制保障内容 |
| :--- | :--- |
| **自动路由 Hook**（[`hook.mjs`](./skills/verified-planning/scripts/hook.mjs)） | 双端支持（Antigravity `PreInvocation`、Codex `UserPromptSubmit`）。精准识别 Mode 1 与 Mode 2 意图，自动避让写代码、修 Bug、单次查资料、其他专业 Skill 与日常执行任务；带会话防抖，支持 `VERIFIED_PLANNING_HOOK=off` 一键关闭。 |
| **确定性结构校验器**（[`validate_plan.mjs`](./skills/verified-planning/scripts/validate_plan.mjs)） | 支持 CommonMark 代码块屏蔽与管道符转义的 GFM 解析器，硬性检查治理元数据、`L1–L4` 证据账本、模块骨架、SOP 准入/退出/回滚门控、任务编号列、可观测 DoD（拦截 `"完成"` / `"Done"` 等套话）、停损条件、L4 采纳/迭代/淘汰判定及 `Forced-Lite` 顶部横幅。 |
| **统一回归自检套件**（[`verify_all.mjs`](./skills/verified-planning/scripts/verify_all.mjs)） | 经 7 轮独立对抗式红队训练打磨：**173 条 Hook 分类用例 + 8 套 E2E 并发/大负载套件 + 25 套 Validator 防绕过回归套件 + 清单/断链/可移植性静态审计**，零依赖 `<1s` 跑完。 |

---

## 快速开始

### 1. 克隆并安装

```bash
git clone https://github.com/edwardxuuu-precious/adversarial-planning-skill.git
cd adversarial-planning-skill

# 安装到 Antigravity（~/.gemini/config/plugins/verified-planning）
./install.sh --antigravity

# 安装到 OpenAI Codex（~/.codex/skills/verified-planning 并安全合并 ~/.codex/hooks.json）
./install.sh --codex

# 同时安装到 Antigravity 与 Codex
./install.sh --both

# 或仅将 Skill 目录安装到 Claude Code（~/.claude/skills/verified-planning）
./install.sh --claude-code

# 仅演练查看改动，不写入任何文件
./install.sh --dry-run --both
```

> **推荐用法**：直接将仓库克隆到 `~/.gemini/config/plugins/verified-planning`，日后只需 `git pull` 即可原地更新 Antigravity 插件，再执行 `./install.sh --codex` 让 Codex 软链共享同一份真源。

### 2. 本地一键验收

```bash
node skills/verified-planning/scripts/verify_all.mjs
```

正常通过输出：

```text
PASS: test_hook.mjs -> ALL 173 classification cases + 8 E2E/concurrency/large-payload hook suites PASSED.
PASS: test_validator.mjs -> ALL 25 validate_plan.mjs regression suites (100% self-contained & CI-portable, covering R2..R7) PASSED.
PASS: static integrity (v1.3.0, SKILL.md=8877B, short_description=55c, 6 md files, 0 broken links, 0 hardcoded /Users/ paths, hooks.json smoke OK).
```

### 3. 单独校验任意规划文档

```bash
node skills/verified-planning/scripts/validate_plan.mjs path/to/your-master-plan.md --tier deep
# 支持档位：lite | standard | deep | forced-lite
```

### 4. 关闭自动 Hook 触发

```bash
export VERIFIED_PLANNING_HOOK=off
```

关闭后仍可随时通过 `$verified-planning` 或 `/verified-planning` 显式调用。

---

## 适用边界速查

| 场景 | 是否使用 `verified-planning` | 归属处理 |
| :--- | :---: | :--- |
| 制定项目主框架、阶段路线图、端到端 SOP 或滚动任务清单 | **是（Mode 1）** | `verified-planning` |
| 合并多份互相冲突的历史旧方案为唯一真源 | **是（Mode 1，>=Standard）** | `verified-planning` |
| 执行中途发现现实事实 / API / 政策与原计划冲突 | **是（Mode 2）** | `verified-planning` |
| 0→1 产品方向、市场验证与差异化定位 | 否 | 产品探索工作流 |
| 单次事实检索或文档查阅 | 否 | 常规检索 / Research |
| 直接改代码、修 Bug、接口设计草图或按既有计划推进执行 | 否 | 编码 / 执行类 Agent |

完整正反例与 9 组步骤级正确（✅）/ 错误（❌）示范见 [`references/examples-and-antipatterns.md`](./skills/verified-planning/references/examples-and-antipatterns.md)。

---

## 仓库目录结构

```text
.
├── plugin.json                                        # Antigravity 插件清单（v1.3.0）
├── hooks.json                                         # Antigravity PreInvocation Hook 注册
├── install.sh                                         # 跨端安装脚本（支持 --antigravity/--codex/--both/--claude-code/--dry-run）
├── LICENSE                                            # MIT 许可证
├── README.md                                          # 英文说明文档
├── README.zh-CN.md                                    # 中文说明文档
├── .github/workflows/ci.yml                           # GitHub Actions 持续集成（Node 20 & 22）
└── skills/verified-planning/
    ├── SKILL.md                                       # 精简核心路由与硬门控 SOP（8.8 KB）
    ├── agents/openai.yaml                             # Codex Skill 元数据
    ├── references/
    │   ├── search-and-evidence.md                     # Stage 0–2：实测摸底、假设隔离、四轨检索、L1–L4 账本
    │   ├── adversarial-panel.md                       # Stage 3：3 角色隔离红队、升级协议与 R6 处理矩阵
    │   ├── deliverable-contract.md                    # Stage 4–5：Forced-Lite、Gate 2、A–E 交付契约与旧文档废止规则
    │   ├── conflict-reopen.md                         # Mode 2：三路探针、Level 1/2/3 分级、四处收口与 4 行简报
    │   └── examples-and-antipatterns.md               # 触发校准 + 9 组正确 vs 错误示范
    └── scripts/
        ├── hook.mjs                                   # 双端自动触发 Hook（零依赖）
        ├── validate_plan.mjs                          # 确定性规划结构与质量校验器
        ├── test_hook.mjs                              # 173 条分类 + 8 套 E2E 并发/大负载测试
        ├── test_validator.mjs                         # 25 套校验器防绕过回归测试
        └── verify_all.mjs                             # 统一测试、清单、断链与可移植性验收入口
```

---

## 开源许可

[MIT](./LICENSE) © 2026 Edward (`edwardxuuu-precious`)
