# Good vs Bad Calibration Examples & Antipatterns

Consult this file whenever calibrating trigger boundaries, tier escalations, L1–L4 grading, isolated red-team briefs, task acceptance criteria, Hard Stop discipline, or conflict sweeps.

---

## 1. Trigger & Routing Calibration (Positive ✅ vs Negative ❌)

### ✅ Correct Triggers
1. **Deep Master Framework**: *"帮我做一份 AcmeSupply 2026 SEO×GEO 专家级框架、SOP 和分阶段任务清单"*
   - **Why**: Project-level SSOT + restricted industry + fast-moving search/AI rules -> **Mode 1 (`Deep`)**.
2. **Standard Module Plan**: *"帮我制定文章索引模块重构的分阶段执行方案与任务拆解"*
   - **Why**: Multi-week cross-module work with real rework risk, no finance/payment or external policy ban trap -> **Mode 1 (`Standard`)**. *(Note: a payment/finance refactor like "支付模块重构" triggers **`Deep`** per `SKILL.md` Section 2.)*
3. **Lite Sprint List**: *"走 Lite 列个本周 5 篇旧博客 301 跳转的任务清单"*
   - **Why**: <= 1 week, single module, 100% reversible, non-SSOT -> **Mode 1 (`Lite`)**.
4. **Mid-Flight Conflict**: *"做到一半确认西海岸仓库其实是 3PL，没有门头招牌，和原计划的 GBP 冲突了"*
   - **Why**: Contradicts an active module premise -> **Mode 2 (Conflict Reopen, Level 2)**.

### ❌ Negative Cases (MUST NOT Trigger `verified-planning`)
1. **0→1 Product Discovery**: *"我想做面向美国宝妈的 AI 陪伴硬件，帮我调研需求、竞品和定位"* -> Route to **`product-discovery-loop`**.
2. **One-Off Fact Lookup**: *"帮我核实一下 Google FAQPage 富摘要现在还能不能出展示"* -> Route to **`research`**.
3. **Direct Bug Fix / Code**: *"登录接口报 500，帮我查原因并修掉"* -> Route to **`poteto-mode`** (or direct code execution).
4. **Code Interface / Signature Sketch**: *"写代码前帮我设计这几个 TS 模块的接口类型和目录边界"* -> Route to **`architect`**.
5. **Ongoing Execution of Existing Plan**: *"按现有总框架推进 Phase 1 的下一个工作包"* / *"跑 `docs/iteration-framework.json` 迭代"* -> Route to **`project-iteration-loop`**, **`orchestrate-projects`**, or direct execution.
6. **Mechanical Q&A / Translation / Git / Script**: *"帮我解释一下这份 SOP"* / *"写个脚本把任务清单导出 CSV"* / *"git commit 刚才改好的任务清单"* -> Execute directly; do NOT hijack into Mode 1.

---

## 2. Nine High-Failure Step Comparisons (❌ Wrong vs ✅ Right)

### Pair 1 · Tier Selection & Mid-Flight Escalation
- **❌ 错误示范（漏报高危红线，盲跑 Lite）**：
  > 用户说“帮我列个本周站外引流任务清单”。Agent 一看写着“本周”，按 `Lite` 直接写出：“1. 注册 Google Business Profile 填西海岸仓库地址；2. 发 3 条 YouTube 带购买链接的测评视频。”
  - **错在哪**：未做反向政策查雷；撞见受限品类 + 3PL 仓封号红线仍停留在 `Lite`，直接产出致死方案。
- **✅ 正确示范（盘中单向升档）**：
  > Stage 0 发现该项目属于受限行业且含外部平台账号动作 -> **立即升档至 `Deep`**，1 句话亮明原因：“监测到受限品类与外部平台封号风险，已自动升至 `Deep` 档并启动政策反向排雷。”

### Pair 2 · Evidence Ledger (`L1`–`L4` 分层防吹牛)
- **❌ 错误示范（相关当因果、跨样本硬套、忽略时效）**：
  > “行业研究表明屏蔽 AI 爬虫流量跌 23%，且加 FAQPage Schema 可直接拉升 Google AI 摘要引用，本月上线后流量预计上涨 30%。”
  - **错在哪**：① `FAQPage` 富摘要已于 2026-05-07 退役；② 把**新闻出版商**研究（人工降幅 13.9%）硬套 B2B 电商；③ 把未验证预期当确定收益。
- **✅ 正确示范（四抽屉隔离 + 样本标注 + L4 挂实验）**：
  > - **`L1`**：2026-05-07 Google Search Central 确认 `FAQPage` 富摘要退役；2026-11-29 实测 `acmesupply.example` 6 大 AI 爬虫均返回 200 非 JS 直出 HTML。
  > - **`L2`**：Rutgers/Wharton 工作论文显示**新闻出版商**屏蔽 AI 爬虫后总访问 `-23.1%` / 人工 `-13.9%`（样本非 B2B 电商，相关≠因果，仅作不误封检索爬虫的避坑参考）。
  > - **`L3`**：已证伪——不再将 `FAQPage` 富摘要视作排名杠杆。
  > - **`L4`**：本次核心商业页改版对实际 Google 首页排名与询盘的拉动**尚未验证**，挂接 Day-14 / Day-30 四层复测与未改对照组 `adopt/iterate/reject` 裁决。

### Pair 3 · Context-Isolated Adversarial Red-Team（隔离红队 vs 假自查）
- **❌ 错误示范（同上下文假自查 + 空泛点评）**：
  > 主 Agent 写完 3000 字草稿后自问：“请检查有没有漏洞？”自答：“整体很完整，建议后续注意内容质量和用户体验。”
  - **错在哪**：无上下文隔离、无反证检索、无现网探针，全是空话。
- **✅ 正确示范（脱敏派发独立只读子 Agent + 无实证丢弃 + L3 留痕）**：
  > 主 Agent 剥离出纯论断与外部渠道动作，并行派发只读子 Agent `fact_policy_hunter`、`reality_feasibility_breaker`、`strategy_skeptic`。
  > - `fact_policy_hunter` 查到 YouTube *Sale of Regulated Goods* 条款（`severity: fatal`, `proof: <URL + clause>`）-> 裁决 `overturn`，删除简介买货链并记入 **`L3`**。
  > - `reality_feasibility_breaker` 抓包发现 `/blogs/news/tagged/restricted-term` 在公网可索引 -> 直接提升为 Phase 0 紧急任务 `P0-2`。
  > - 无来源/无数据的泛泛意见直接丢弃。

### Pair 4 · Human Gate 2（先拍骨架，不盲铺 40 条废任务）
- **❌ 错误示范（闷头一跑到底）**：
  > 没确认整体取舍就直接写出 8000 字文档 + 35 条细任务 + 改完整个画布，结果用户回复“我们今年不做 TikTok，也没预算投公关”，返工一半。
- **✅ 正确示范（1 页纸 Gate 2 骨架拍板）**：
  > Stage 3 红队收敛后暂停，先交 **1 页纸摘要**（核心模块、红队排掉的致命坑、**明确不做什么**、阶段节奏与待拍板分叉），用户点头后再展开 SOP、滚动清单并跑 `validate_plan.mjs`。

### Pair 5 · Rolling Task List & Acceptance Criteria（可观测验收 vs 空洞废话）
- **❌ 错误示范（缺字段 + 不可测验收 + 编造远期细工单）**：
  > `| T1 | 优化首页和产品页 SEO，提升排名 | 已完成优化，效果良好 |`
  > `| T25 | 第 4 个月第 2 周给新增的 12 篇长尾文做二轮内链微调 | done. |`
  - **错在哪**：缺少 Owner/Agent 与依赖列；“已完成优化，效果良好 / done.”无法验证；提前 4 个月编造细节。
- **✅ 正确示范（规范 Markdown 表格 + 5 要素齐全 + 可过 `validate_plan.mjs`）**：

  | 编号 | 具体动作 | 价值 / 风险与依赖 | 负责方 | 硬核验标准（DoD）与止损 |
  | :--- | :--- | :--- | :--- | :--- |
  | **P0-1** | 给 20 篇 `noindex` 杂草文 + `/pages/data-sharing-opt-out` 写 `seo.hidden = 1` 移出 Sitemap | 消除 GSC `Submitted URL marked noindex` 冲突；零主题风险；无前置依赖 | **Agent**（Admin API） | 重抓 `sitemap_articles_1.xml` & `sitemap_pages_1.xml`，21 个 URL 命中数 `= 0`；**止损**：若任一 URL 查出有效外部反链则暂停移出转人工裁决 |

  *(远期 Phase 3 仅留粗里程碑：`视 Day-30 复测 adopt/iterate/reject 裁决决定是否扩容计算器与下一批集群`)*

### Pair 6 · Mid-Flight Level 2 Conflict Reopen（4 处清扫 vs 悄悄打补丁）
- **❌ 错误示范（局部跳过，真源烂尾）**：
  > 用户确认西海岸仓库是 3PL 仓后，Agent 仅在聊天里回复“那跳过 GBP”，主框架、动作包、`GEMINI.md` 和画布里的 GBP 卡片全没动 -> 下个对话失忆复发。
- **✅ 正确示范（Level 2 外科手术式重开 + 4 行 Delta）**：
  > 1. 冻结实体档案分支，无关主线继续；确认 3PL 仓为 `L1` 硬事实，定性 **Level 2**；
  > 2. 写入主框架 **`L3`**（永久跳过 GBP/Bing Places/ABC，全站禁 `LocalBusiness`）；
  > 3. 全局 grep `GBP` / `LocalBusiness`（并运行 `validate_plan.mjs <plan.md> --tier <ssot_doc_tier> --workspace . --sweep-l3` 校验零残留），同步清理 4 处（主框架 + 行动包 + 已有 `GEMINI.md`/`AGENTS.md`/`CLAUDE.md` + 外部看板/画布或记 `Tracker Sync: deferred`）；
  > 4. 仅汇报 **4 行 Delta 变更单**。

### Pair 7 · Hard Stop vs Hybrid `"先出规划并立刻执行 Phase 0"`
- **❌ 错误示范（越权抢跑或未审细任务直接改生产）**：
  > 用户只说“帮我做一份重构规划”，Agent 顺手改了 6 个源码文件；或者用户说“出规划并马上跑 Phase 0”，Agent 在 Gate 2 只批了模块骨架，还没让用户看过展开后的 Phase 0 具体任务表就直接去改线上 API。
- **✅ 正确示范（纯规划硬停靠；混合请求先落完 Stage 5，再对高危 Phase 0 要 1 行确认）**：
  > - 纯规划请求：Stage 5 跑完 `validate_plan.mjs` 落盘即**硬停靠**，汇报 SSOT 路径与 Phase 0 下一步；
  > - 混合请求（“出规划并马上跑 Phase 0”）：先过 Gate 2 `(a+)` 并**走完整个 Stage 5**（校验、旧文档标 `Superseded`、画布同步）；随后只直接执行低风险内部可逆 Agent 任务，凡涉及生产/线上/不可逆写入**必先贴出展开后的 Phase 0 任务表等 1 行确认**，执行完再把状态回写进 SSOT 和画布。

### Pair 8 · Forced-Lite on High-Risk Topic（强行降档快轨 vs 裸奔污染真源）
- **❌ 错误示范（默许裸降档，甚至覆盖正式 SSOT 和画布）**：
  > 用户说“帮我做一个跨境健康补剂 Q2 增长总框架，今天只有 5 分钟，先走 Lite”。Agent 既没贴封条，又直接覆盖了正式 `docs/master-plan.md` 还同步进了外部看板/画布。
- **✅ 正确示范（Guardrail 4 快轨：顶部封条 + 仅聊不落真源）**：
  > 立刻启用 Forced-Lite 快轨：首行（任何 YAML frontmatter 之后、H2/表格之前）硬贴 `> **DRAFT / UNVERIFIED**: skipped policy disconfirmation & adversarial red-team; brainstorming only, do not execute live.`；豁免 Stage 1 检索、Stage 3 红队与 Gate 2，**默认仅在聊天输出**（严禁覆盖正式 SSOT、严禁标旧计划 `Superseded`、严禁改 `GEMINI.md` 或同步画布）；文末明确提示上线前须升级 `Deep` 排雷。

### Pair 9 · Mode 2 Probe-Before-Mutating（先验新信号，不闻风就改框架）
- **❌ 错误示范（把单次偶发报错当成推翻前提）**：
  > 执行某一步时 Shopify API 偶发返回一次 `502`，Agent 立刻宣布“Admin API 批量改 Sitemap 走不通”，直接把原框架改成手工改 Liquid 模板。
- **✅ 正确示范（先做最小验证探针再决定改不改规划）**：
  > 判定 `502` 属未证实的瞬时信号，先跑 1 次只读重试/状态探针；确认只是临时网络抖动后**不改原框架**；仅当实测证实为真实硬事实（如官方 API 权限限制或 Owner 拍板约束）才进入 Step 2 定级修改。
