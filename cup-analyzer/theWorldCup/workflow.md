# 2026世界杯分析工作流程

## 赛事概览

- **时间**: 2026年6月11日 ~ 7月19日
- **地点**: 美国、加拿大、墨西哥
- **规模**: 48支球队，12个小组，每组4队
- **赛制**: 小组前2名 + 8个最佳第3名 → 32强单场淘汰制

### 赛程数据（与 crawler-server 统一）

- **主文件**：`theWorldCup/data/c75.js`（及同目录 `l75.js`、`bs75.js`；杯赛 `scheduleCrawler` **不**拉取 `td`）。
- **更新**：在 **`cup-analyzer/crawler-server`** 下执行 **`npx cross-env CUP_ANALYZER_CUP=theWorldCup node crawlers/scheduleCrawler.js`**（各系统相同；`package.json` 未单独封装世界杯赛程 npm 脚本）。若在 Bash / macOS 终端，也可写 `CUP_ANALYZER_CUP=theWorldCup node crawlers/scheduleCrawler.js`。手写 PowerShell/cmd 见 [crawler-server/README.md](../crawler-server/README.md)「Windows 与手动设置环境变量」。会写入 `theWorldCup/data/`，并把赛程主文件**同步拷贝**到 `crawler-server/match_center/c75.js`。
- **序号映射**：`config.resolveScheduleData('75', …)` 指向 **`theWorldCup/data/c75.js`**（国家队/杯赛场景与 `clubMatchAnalyzer` 的衔接见 `crawler-server/config` 与 `match_center/README.md`）。

## 三大阶段工作流

### 阶段一：赛前准备（世界杯开始前）

```
1. 爬取48队大名单
   └─ node crawlers/squadCrawler.js

2. 生成初选大名单 Markdown（按小组分类，人数通常多于正式26人）
   └─ node processors/squadProcessor.js
   └─ 输出到: squad/group-{A~L}/{球队名}.md

3. 手工确认最终26人并写入 squad-final（可先初始化再裁剪）
   └─ node processors/squadFinalInitializer.js
   └─ 输出到: squad-final/group-{A~L}/{球队名}.md（每队裁剪为恰好26人）；初始化会在 `## 统计摘要` 前插入 **`## 伤停` / `## 伤疑`** 占位，赛前在对应文件中填写（每行 `球衣号-姓名`）
   └─ 详见: squad-final/README.md

4. 生成球队画像
   └─ npx cross-env CUP_ANALYZER_CUP=theWorldCup node processors/teamProfileGenerator.js --team <序号>（默认优先读 squad-final，无则回退 player_center JSON；若已填伤停/伤疑，画像「二、球队阵容」中会多出 **### 伤停 / ### 伤疑**）
   └─ npx cross-env CUP_ANALYZER_CUP=theWorldCup node processors/preMatchReportGenerator.js --season <赛季目录> --round <轮次> --home-profile <主队画像相对路径> --away-profile <客队画像相对路径> --update <home|away|both>
   └─ 可选: --source raw 仅用 JSON；--team <序号> 只生成一队
   └─ 输出到: teamProfile/group-{A~L}/{球队名}.md
   └─ 分析: 年龄结构、身高、身价、位置深度、打法、目标

5. 生成历史比赛画像（画像主体 + 每场比赛首发）
   └─ npx cross-env CUP_ANALYZER_CUP=theWorldCup node processors/historyMatchGenerator.js --team <序号>
   └─ 读取: 优先使用 theWorldCup/basicData/**/lineup.json；缺失时联网抓取球探详情页解析阵型、首发、替补（可加 --no-crawl 只读本地）
   └─ 输出到: historyMatch/group-{A~L}/{球队名}.md

6. 生成策略分析报告
   └─ node processors/strategyAnalyzer.js
   └─ 输出到: strategy/ 目录下4个分析文件

7. 东恒手动补充
   └─ 编辑 description/{球队名}.md（球队背景、教练、战术、核心球员等）
```

### 阶段二：赛中分析（比赛开始后）

每场比赛流程：

```
赛前2-3天:
  1. 大名单与预测块：以 **`theWorldCup/squad-final/group-*/{队名}.md`** 为准（与 `teamProfile` 同源）；赛前更新该文件中的 **伤停 / 伤疑** 后可重跑 `teamProfileGenerator`。
     生成单场用文案（预测首发、预测替补=除首发与伤停外全部球员、伤疑、伤停；国家队无「落选」行）：
     `cd cup-analyzer/crawler-server && CUP_ANALYZER_CUP=theWorldCup node processors/matchSquadGenerator.js --home <主队序号> --away <客队序号>`
     **可选（赛中用球探赛程统计国家队本赛事出场，与联赛俱乐部流水线同源）**：需要 `player_center` 中该队大名单与 `*-new.json` 出场统计时，编辑 `crawler-server/config/squadTarget.js`：
     - teamSerial：该队球探**国家队**序号
     - leagueSerial：`'75'`（世界杯序号）
     - isNation：true（杯赛格式 c75、G\* 迭代）
     - matchByName：不设（默认 true，国家队用**全名**匹配）
     - roundSerial：不填或删除
     - teamChineseName：国家队中文名  
     然后 `npm run crawl:player-list` → `npm run analyze:club-domestic`（输出 `output/player_center/{teamSerial}-new.json`）。
  2. 收集素材、笔记 → news/{阶段}/{对阵}/
  3. 预测首发阵容（可与 `matchSquadGenerator` 输出对照）
  4. 交锋、近况、未来赛程、球探伤病摘要：`cd cup-analyzer/crawler-server`，在 `config/squadTarget.js` 填写本场 **`matchSerial`**，执行 **`npm run crawl:match-statistics`**（亦可 `-- --match <序号>`），将输出并入笔记或 `news/...`。（与 **`npm run generate:cycle-report`** 同源；国家队 `squad-final` 伤停与球探页不一致时以 `squad-final` 为准。）详见 [crawler-server/README.md](../crawler-server/README.md)「matchStatisticsCrawler」。
  5. 盘口：本赛事**无**球探 `l/bs/td` 盘路榜，**不得**套用联赛报告里「盘路数据 / 大小球盘路 / 75分钟」三块的标准填空。亚盘章节以 **初盘与临场**、步骤 **5b** 的 Fair / Market / Δ、以及 **`data/冠军赔率.md` 与球队画像中的国家队档次定位** 为主；**禁止**无依据的盘口臆测。若个别场次从其它来源有可量化统计并写入报告，小节标题与句式可对齐 `epl/report/25-26/round-14/arsenal_vs_brentford.md` 对应段落并**标注来源**。
  5b. 格雷厄姆式亚盘安全边际：记录 Market（初盘/临场）→ 写 Fair（合理让球）与一行推导链 → 算 Δ → 标注三档结论（值得投 / 观望 / 反向投），定义见下 **「亚盘安全边际（格雷厄姆式）」**
  6. 查看策略文件（出线形势、挑对手分析）
  7. 生成赛前报告 → `theWorldCup/report/{阶段}/{轮次}/{主队}_vs_{客队}.md`（大名单块见 **「赛前报告与大名单正文约定」**）

赛前2小时:
  8. 确认实际首发
  9. 更新临场盘口，并用 Fair / Market / Δ 复核三档结论（见「亚盘安全边际」）
  10. 最终投注决策

赛后:
  10. 爬取赛后数据: 在 `cup-analyzer/crawler-server` 使用 `matchDataCrawler` 等（比赛 ID 来自 `data/c75` 或赛后页）
  11. 赛后复盘 → postMatchSummary/{阶段}/{轮次}/{主队}_vs_{客队}.md
  12. 更新赛程数据: 先 `cd cup-analyzer/crawler-server`，再 `npx cross-env CUP_ANALYZER_CUP=theWorldCup node crawlers/scheduleCrawler.js`（更新 `theWorldCup/data/c75.js` 并同步 `match_center/c75.js`；Bash 简写与 Windows 见 [crawler-server/README.md](../crawler-server/README.md)）
  13. 手动刷新强队视角晋级路线监控器：
      `cd cup-analyzer/crawler-server && npm run generate:worldcup-routes`
      输出到 `theWorldCup/strategy/team-route-monitor.md`。该报告读取最新 `c75.js`，从强队视角比较小组第一/第二/第三出线后的晋级路线；每天 `c75.js` 更新后都要手动刷新一次。
```

<!-- 可选命令：统计球员未首发时球队的胜平负场数和输盘率。 -->
**可选命令：球员未首发统计**（工作目录：`cup-analyzer/crawler-server`）。先生成 `output/player_center/{teamSerial}-new.json`，并在 `config/squadTarget.js` 中设置与该文件一致的 `teamSerial`、`leagueSerial`、`isNation`；统计范围沿用该文件，结果输出到终端。

```bash
# 可选：统计有首发记录的球员未首发时球队的胜、平、负场数及输盘率。
npx cross-env CUP_ANALYZER_CUP=theWorldCup node processors/playerNonStartingStats.js
```

<!-- 可选命令：统计球队曾落后后追平或逆转抢回的分数排行榜。 -->
**可选命令：落后抢回分数排行榜**（工作目录：`cup-analyzer/crawler-server`）。在 `config/squadTarget.js` 中设置本赛事的 `leagueSlug`、`leagueSerial`，以及与本地 `basicData` 目录一致的 `season`。读取本赛事 `basicData/{season}/round-*/{对阵}/matchEvents.json` 和 `data/` 赛程，统计曾落后后追平（+1 分）、逆转获胜（+3 分）的排名与明细；仅统计已采集且含终场比分的比赛，结果输出到终端。杯赛按相同积分口径统计，不代表晋级结果。

```bash
# 可选：统计各队落后后抢回的分数、追平/逆转次数及比赛明细。
npx cross-env CUP_ANALYZER_CUP=theWorldCup node processors/comebackPointsRanking.js
```

<!-- 可选命令：下半场积分、自定义轮次积分、历史同盘口/同档次和单场分析页统计。 -->
**可选分析命令**（工作目录：`cup-analyzer/crawler-server`）。前三条仅适用于联赛 `R_*` 轮次，在 `config/squadTarget.js` 设置对应的 `leagueSlug`、`leagueSerial`、`season`（与本地赛程一致，可用全写或短名）；杯赛/国家队杯赛不要运行前三条。历史同盘口分析另需 `roundSerial`、`matchSerial`；分档读取 `crawler-server/config/league-team-strength.json`，缺少同赛季分档时只分析同盘口，不套用旧赛季。最后一条只需 `matchSerial`，支持联赛和杯赛。结果均输出到终端。

```bash
# 可选：下半场积分榜：以全场比分减半场比分，统计下半场胜平负、进失球与积分，并与赛程提供的全场榜比较。
npx cross-env CUP_ANALYZER_CUP=theWorldCup node processors/secondHalfStandings.js
# 可选：自定义轮次积分榜：示例统计第 1–6 轮；可改为 --rounds 6 或省略参数统计全部已有轮次。
npx cross-env CUP_ANALYZER_CUP=theWorldCup node processors/customRoundStandings.js --rounds 1-6
# 可选：历史同盘口及同档次分析：比较目标比赛之前的主队主场、客队客场同初盘让球战绩；同档次仅使用同赛事、同赛季分档。
npx cross-env CUP_ANALYZER_CUP=theWorldCup node processors/historicalHandicapAnalysis.js
# 可选：单场分析页统计：联网读取交锋、主客队近期战绩、未来比赛及页面伤病信息，交锋/近况最多各 10 场。
npx cross-env CUP_ANALYZER_CUP=theWorldCup node processors/matchStatisticsProcessor.js
```




### 赛前报告与大名单正文约定

`matchSquadGenerator.js` 输出的双方块（每队含 **预测首发、预测替补、伤疑、伤停**；国家队**无落选**行）应写入该场赛前报告 **`theWorldCup/report/{阶段}/{轮次}/{主队}_vs_{客队}.md`** 的正文，作为大名单与预测部分；可与模板、交锋、盘口等章节合并。**盘口章节须包含**：合理让球（Fair）、初盘/临场（Market）、Δ、三档结论（与下 **「亚盘安全边际」** 一致）；无独立 `prompts/match_analysis_template.md` 时，建议沿用 `epl/prompts/match_analysis_template.md` 中「四、盘口解析」结构。

### 亚盘周期盈亏 HTML（霍华德·马克斯周期视角）

赛前分析报告必须同步生成亚盘周期盈亏 HTML。除非用户明确要求只写文字报告或本地缺少球探单场序号，否则不要跳过这一步。

1. 编辑 `cup-analyzer/crawler-server/config/squadTarget.js`：设置 `matchSerial`（球探单场序号）、`roundSerial`、`season`；`matchLeagueName` 填与球探战绩表「联赛」列一致的文案，供「同赛事」折线图筛选。
2. 在 `cup-analyzer/crawler-server` 执行：`CUP_ANALYZER_CUP=theWorldCup npm run generate:cycle-report`
3. 输出：`cup-analyzer/theWorldCup/report/{阶段}/{轮次}/{主队}_vs_{客队}_cycle.html`（ECharts 远程 CDN；每场模拟投注 1000 元、固定港盘水位 0.9，初盘盘口来自球探分析页；每队含「全部 / 仅主或仅客 / 同赛事」三张累计盈亏图）。
4. 赛前报告交付时必须说明 HTML 路径；如果命令因网络、球探页面缺失或配置缺失失败，必须把失败原因写进回复和报告检查项，不能静默略过。

### 阶段三：策略分析（贯穿全程）

> **强队视角路线监控**：每天更新 `theWorldCup/data/c75.js` 后，手动执行 `npm run generate:worldcup-routes` 刷新 `strategy/team-route-monitor.md`。该报告以强队为视角，比较小组第一、第二、第三三条晋级路线，并重点标记“两轮后 4 分控位”、第三轮挑对手空间、以及 H/J、C/F、E/I、K/L 等联动小组的强队互避关系。

```
小组赛第1轮结束后:
  - 更新各组积分
  - 分析第2轮挑对手策略
  - 评估各组出线形势

小组赛第2轮结束后:
  - 更新积分，确认提前出线/淘汰的球队
  - 分析第3轮默契球风险
  - 评估保留实力的球队
  - 计算最佳第3名的出线组合

小组赛结束后:
  - 确定32强对阵
  - 分析上下半区路径
  - 评估淘汰赛各队赛程疲劳度

每轮淘汰赛前:
  - 更新赛程疲劳度
  - 分析可能的轮换
```

## 关键决策原则

### 世界杯 vs 联赛的核心差异

1. **无盘路榜** → 用冠军赔率 + 身价档次替代广实定位；可与 `.cursor/rules/dh-match-predict-analysis/references/` 中自行维护的国家队/大赛档次笔记交叉核对（与同目录联赛 `*-team-strength.md` 一并管理）
2. **国家队磨合度低** → 分析核心球员是否来自同一俱乐部
3. **战意复杂** → 不仅是赢球，还有挑对手、保留实力、默契球
4. **赛程紧密** → 跨三国旅行 + 短间隔，轮换是关键因素
5. **一场定胜负** → 淘汰赛没有两回合，心理因素和临场发挥权重更大

### 亚盘安全边际（格雷厄姆式）

本节为单场**合理让球与市场盘口**的对比框架。与出线策略、挑对手分析**正交**；若在其它模块使用「亚盘周期盈亏 HTML（霍华德·马克斯周期视角）」类工具，二者视角不同（单场定价 vs 历史序列/模拟），可并存。

**符号约定（主队视角）**

- **Market（市场让球）**：初盘与临场亚盘，与 `l75.js` / `bs75.js`、赛前报告「盘口」一致。
- **Fair（合理让球）**：在当前信息下，主队相对客队「应开」的让球，可写单值或闭区间（如 -0.75～-1.0）。
- **记法**：主队**让球**为**负**（如让半球 **-0.5**），主队**受让**为**正**（如 **+0.5**）。
- **偏差**：**Δ = Fair − Market**（两者均为同一场、同一主队视角）。例：Fair **-1.0**、临场 Market **-0.5**，则 **Δ = -0.5**（你认为市场让得偏浅）。具体选边仍要结合水位与叙事；本节规定的是**记录方式与决策分档**。

**定位 → Fair（可审计的最小推导链）**

1. **实际定位**：**冠军赔率档次**（无盘路榜时的广实锚）+ **小组积分与出线形势** + `teamProfile/` + `description/` 中的背景与战术；广实档位若有成文记录，放在 `.cursor/rules/dh-match-predict-analysis/references/` 便于与联赛档统一查阅。注意挑对手、保留实力、默契球等高方差因素。
2. **广实差**：主客相对强度（档位或文字结论）。
3. **中立场**：世界杯多场在中立场地进行，**勿机械套用联赛主场加成**；按实际场地与球迷分布调整。
4. **伤停与首发可信度**：相对 `squad-final` 与当场预测首发修正。
5. **战意**：除胜负外，还有选对手、留力、打平即出线等特殊目标。
6. 输出 **Fair**（单值或区间）。

**阶段二中的操作（每场）**

在完成步骤 **5**（初临场与档次定位记录；无 `l/bs/td` 填空）之后：**列出 Market（初盘+临场）→ 写 Fair 与一行推导链 → 计算 Δ → 标注三档之一**。

**三档结论（rubric）**

- **值得投**：|Δ| 达到**自设阈值**（常见起点 **0.25～0.5 球**，可按赛事阶段校准），且无重大未决信息；小组赛第 3 轮默契球、已出线后轮换等情境**优先观望**。
- **观望**：|Δ| 低于阈值，或信息不全，或高方差情境（默契球、轮换未知、淘汰赛心理球）。
- **反向投**：Fair 与 Market **方向性或幅度严重背离**，且能说明「市场假设错在哪」；默认**小仓或仅记录**。「反向」指价值在让球方向的另一侧，不是鼓励盲目加注。

以上为**纪律框架**，不保证结果。

### 挑对手的核心逻辑

冠军球队会挑32强和16强的对手：
- 小组第1 vs 小组第2 的淘汰赛路径完全不同
- 有些路径通向"死亡半区"，有些通向"幸运半区"
- 强队可能通过第3轮控制比分来选择更有利的路径
- 详见: strategy/opponent-selection.md 和 rule/16th-finals-rule.md
