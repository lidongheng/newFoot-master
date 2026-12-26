# 西甲联赛分析工作流程

## 赛事概览

- **赛事**：西班牙足球甲级联赛（LaLiga）
- **联赛序号（球探）**：**31** → `s31.js` / `l31.js` / `bs31.js` / `td31.js`
- **当前架构赛季**：`26-27`（目录 `report/26-27/`、`news/26-27/` 等）；新赛季增加平行目录如 `27-28/`
- **赛制**：20 队、双循环 **38 轮**，胜 3 分、平 1 分、负 0 分

### 赛程数据与 `clubMatchAnalyzer`（与 crawler-server 统一）

- **主文件**：`laLiga/data/s31.js`（及同目录 `l31.js`、`bs31.js`、`td31.js`）。
- **更新**：优先在 **`cup-analyzer/crawler-server`** 下执行 **`npm run crawl:schedule:laliga`**（各系统相同）。也可 `npx cross-env CUP_ANALYZER_CUP=laLiga node crawlers/scheduleCrawler.js`；Bash 简写见 [crawler-server/README.md](../crawler-server/README.md)。会写入 `data/`，并把赛程主文件**同步拷贝**到 `crawler-server/match_center/s31.js`，避免两处脱节。
- **分析器路径**：`config.resolveScheduleData('31', false)` 指向 **`laLiga/data/s31.js`**（不再要求手工维护 `match_center` 为唯一来源）。未在 `config/index.js` 的 `cups` 中登记的其它联赛序号仍读 `match_center/s{n}.js` 兜底。

### 从大名单到球队画像（联赛流水线）

与世界杯不同：联赛用 **`playerListCrawler` + `clubMatchAnalyzer` + `leagueSquadProcessor`** 生成 `squad/{队名}.md`；后半段与世界杯一致：**`squadFinalInitializer`** → 人工审核 **`squad-final/`**（在 **`## 伤停` / `## 伤疑`** 中填写当前伤停、伤疑名单，每行 `球衣号-姓名`）→ **`teamProfileGenerator`** → **`teamProfile/{队名}.md`**（画像会带上伤停/伤疑小节；单队操作，逐队改 `squadTarget.js`）。

未来赛程的传递链路：`teamScheduleProcessor` 刷新懂球帝球队赛程，将展示文字与结构化 JSON 一起写入 `squad/{队名}.md` 的 `TEAM_SCHEDULE_START/END` 区块；`squadFinalInitializer` 原样带入最终名单；画像生成时导出至 `teamProfile/{英文球队目录}/{英文球队目录}.json` 的 `futureSchedule`。区块内 `TEAM_SCHEDULE_DATA` 注释保存分析所需原值，人工审核时保留此注释完整。刷新赛程时，已有画像 JSON 也同步更新该字段。

`futureSchedule` 包含球探球队ID、懂球帝球队ID、北京时间基准 `anchorTime`、时区 `Asia/Shanghai`、窗口天数 `windowDays: 30` 和 `matches`。比赛列出懂球帝比赛ID、赛事、轮次、主客队及ID、对手及ID、主客场、北京时间开赛时间和状态。范围仍是以 `squadTarget.matchTime` 为基准、严格晚于该时刻且不超过未来30天的 `fixture/uncertain` 比赛，包含球队的其他赛事，不采用“赛程难度排行榜”的未来N场联赛规则。

旧版名单只有赛程展示文字，不能反推出完整ID和年份；请重新执行 `teamScheduleProcessor.js` 获取结构化数据，再按下方原流程审核、生成画像。缺失结构化数据时会在画像待补数据中提示，不生成假的空赛程；真实已查询但没有符合范围比赛时，`matches` 才为空数组。运行前仍须把 `squadTarget` 的联赛、球队和基准比赛时间设为当前目标，`CUP_ANALYZER_CUP` 不会替你修改它。

当前争冠、欧战资格和保级集团中需要重点跟踪的球队，可优先用本流水线更新 `teamProfile/`；自动化画像落地后，仍建议在对应 `teamProfile/{队名}.md` 中补充**转会窗**、**欧战与国王杯等多线赛程**、**轮换负荷**、**伤病与状态**等与赛前分析相关的段落（与模块内原有画像结构一致）。

**前置**：在 `cup-analyzer/crawler-server` 中编辑 `config/squadTarget.js`（`teamSerial`、`leagueSerial='31'`、`leagueSlug='laLiga'`、`roundSerial`、`teamChineseName`、`matchLeagueName='西甲'`）；赛程见 `laLiga/data/s31.js`。以下 processors 需 `CUP_ANALYZER_CUP=laLiga`（推荐上文 `npx cross-env`）。

**输出路径**：`laLiga/squad/` → `laLiga/squad-final/` → `laLiga/teamProfile/`。球队序号见 `laLiga/data/球队与序号对照表.md`。

工作目录：`cup-analyzer/crawler-server`。先编辑 `config/squadTarget.js`。

**大名单数据源**：`npm run crawl:player-list:club` 默认抓取懂球帝；也可通过 `-w` 指定来源。选择球探或显式指定懂球帝时使用：

```bash
npm run crawl:player-list:club -- -w qiutan
npm run crawl:player-list:club -- -w dqd
```

也可省略 `-w dqd`，直接运行 `npm run crawl:player-list:club`。球探来源通过球探球员资料补充俱乐部与转会记录；懂球帝来源抓取当前赛季联赛数据、球员资料、能力值和转会记录。两种来源都写入 `output/player_center/{teamSerial}.json`。抓取完成后再运行 `analyze:club-domestic`。

以下两条任意系统相同：

```bash
npm run crawl:player-list:club
npm run analyze:club-domestic
```

下面四条需设置 `CUP_ANALYZER_CUP=laLiga`。**任意系统推荐**：

```bash
npx cross-env CUP_ANALYZER_CUP=laLiga node processors/leagueSquadProcessor.js
  # 运行前在 squadTarget.js 设置 teamSerial 和 matchTime（北京时间，YYYY-MM-DD HH:mm:ss）
npx cross-env CUP_ANALYZER_CUP=laLiga node processors/teamScheduleProcessor.js
npx cross-env CUP_ANALYZER_CUP=laLiga node processors/squadFinalInitializer.js --team <序号>
# 人工审核 laLiga/squad-final/{队名}.md
npx cross-env CUP_ANALYZER_CUP=laLiga node processors/teamProfileGenerator.js --team <序号>
# 已有画像时，单独运行下一条即可刷新预测阵容、伤停和伤疑，无需重跑前序步骤。
npx cross-env CUP_ANALYZER_CUP=laLiga node processors/teamProfileGeneratorUpdate.js --team <序号>
npx cross-env CUP_ANALYZER_CUP=laLiga node processors/preMatchReportGenerator.js --team <球队序号> --time "<北京时间 YYYY-MM-DD HH:mm:ss>"
npx cross-env CUP_ANALYZER_CUP=laLiga node processors/asianOddsReportGenerator.js --team <球队序号> --time "<北京时间 YYYY-MM-DD HH:mm:ss>"
npx cross-env CUP_ANALYZER_CUP=laLiga node processors/oneXTwoOddsReportGenerator.js --team <球队序号> --time "<北京时间 YYYY-MM-DD HH:mm:ss>"
npx cross-env CUP_ANALYZER_CUP=laLiga node processors/overUnderReportGenerator.js --team <球队序号> --match-time "<北京时间 YYYY-MM-DD HH:mm:ss>"
npx cross-env CUP_ANALYZER_CUP=laLiga node processors/marketRankingsReportGenerator.js --team <球队序号> --match-time "<北京时间 YYYY-MM-DD HH:mm:ss>"
npx cross-env CUP_ANALYZER_CUP=laLiga node processors/matchStatisticsProcessor.js --team <球队序号> --match-time "<北京时间 YYYY-MM-DD HH:mm:ss>"
npx cross-env CUP_ANALYZER_CUP=laLiga node processors/leaguePointsRanking.js --team <球队序号> --match-time "<北京时间 YYYY-MM-DD HH:mm:ss>" # 联赛积分排名
npx cross-env CUP_ANALYZER_CUP=laLiga node processors/sameTierOpponents.js --team <球队序号> --match-time "<北京时间 YYYY-MM-DD HH:mm:ss>" # 本赛季同档次对手较量
npx cross-env CUP_ANALYZER_CUP=laLiga node processors/leagueBroadStrengthRanking.js --team <球队序号> --match-time "<北京时间 YYYY-MM-DD HH:mm:ss>" # 联赛广实排行榜
npx cross-env CUP_ANALYZER_CUP=laLiga node processors/leagueTeamOverview.js --team <球队序号> --match-time "<北京时间 YYYY-MM-DD HH:mm:ss>" # 主队概览或客队概览
npx cross-env CUP_ANALYZER_CUP=laLiga node processors/leagueBlackHorseIndex.js --team <球队序号> --match-time "<北京时间 YYYY-MM-DD HH:mm:ss>" # 主队黑马指数或客队黑马指数
# 概览与黑马指数命令按球队序号自动识别主客队；分别运行会保留另一队的已有数据，Markdown 固定先主队后客队。
npx cross-env CUP_ANALYZER_CUP=laLiga node processors/leaguePlayerComparison.js --team <球队序号> --match-time "<北京时间 YYYY-MM-DD HH:mm:ss>" # 主队或客队同位置球员对比（必选，写入 JSON 后重刷 Markdown）
npx cross-env CUP_ANALYZER_CUP=laLiga node processors/leagueLineupMatchups.js --team <球队序号> --match-time "<北京时间 YYYY-MM-DD HH:mm:ss>" # 双方预测首发对位（必选，每场一次，写入 JSON 后重刷 Markdown，置于报告末尾）
npx cross-env CUP_ANALYZER_CUP=laLiga node processors/updateForecastLineups.js --team <球队序号> --match-time "<北京时间 YYYY-MM-DD HH:mm:ss>" # 手动修改 Markdown 后，在重刷前先回写指定球队的预测首发和替补，仅更新 JSON
npx cross-env CUP_ANALYZER_CUP=laLiga node processors/updateActualLineups.js --team <球队序号> --match-time "<北京时间 YYYY-MM-DD HH:mm:ss>" # 首发公布后手动执行，每场一次，比对双方实际与预测首发和替补，写入 JSON 后重刷 Markdown
npx cross-env CUP_ANALYZER_CUP=laLiga node processors/teamNewsCrawler.js --round <轮次> --team "<中文队名>" --match-time "<北京时间 YYYY-MM-DD HH:mm:ss>" --side both # 省略 --league 时取 CUP_ANALYZER_CUP；--side 必填，both 同时抓主客队；--start/--end 可省略：--end 默认当前时间（截到分钟），--start 默认 --end 前 48 小时（最近两天）；主客队分别写入 -home-news.md 和 -away-news.md
npx cross-env CUP_ANALYZER_CUP=laLiga node processors/lateGoalRanking.js
# 默认不显示趋势图；需要时在命令末尾追加 --trend。
npx cross-env CUP_ANALYZER_CUP=laLiga node processors/asianHandicapRanking.js --round 6
npx cross-env CUP_ANALYZER_CUP=laLiga node processors/asianHandicapHomeRanking.js --round 6
npx cross-env CUP_ANALYZER_CUP=laLiga node processors/asianHandicapAwayRanking.js --round 6
npx cross-env CUP_ANALYZER_CUP=laLiga node processors/overUnderRanking.js --round 6
npx cross-env CUP_ANALYZER_CUP=laLiga node processors/overUnderHomeRanking.js --round 6
npx cross-env CUP_ANALYZER_CUP=laLiga node processors/overUnderAwayRanking.js --round 6
```

<!-- 可选命令：统计球员未首发时球队的胜平负场数和输盘率。 -->
**可选命令：球员未首发统计**（工作目录：`cup-analyzer/crawler-server`）。先生成 `output/player_center/{teamSerial}-new.json`，并在 `config/squadTarget.js` 中设置与该文件一致的 `teamSerial`、`leagueSerial`、`isNation`；统计范围沿用该文件，结果输出到终端。

```bash
# 可选：统计有首发记录的球员未首发时球队的胜、平、负场数及输盘率。
npx cross-env CUP_ANALYZER_CUP=laLiga node processors/playerNonStartingStats.js
```

<!-- 可选命令：统计球队曾落后后追平或逆转抢回的分数排行榜。 -->
**可选命令：落后抢回分数排行榜**（工作目录：`cup-analyzer/crawler-server`）。在 `config/squadTarget.js` 中设置本赛事的 `leagueSlug`、`leagueSerial`，以及与本地 `basicData` 目录一致的 `season`。读取本赛事 `basicData/{season}/round-*/{对阵}/matchEvents.json` 和 `data/` 赛程，统计曾落后后追平（+1 分）、逆转获胜（+3 分）的排名与明细；仅统计已采集且含终场比分的比赛，结果输出到终端。杯赛按相同积分口径统计，不代表晋级结果。

```bash
# 可选：统计各队落后后抢回的分数、追平/逆转次数及比赛明细。
npx cross-env CUP_ANALYZER_CUP=laLiga node processors/comebackPointsRanking.js
```

<!-- 可选命令：下半场积分、自定义轮次积分、历史同盘口/同档次和单场分析页统计。 -->
**可选分析命令**（工作目录：`cup-analyzer/crawler-server`）。前三条仅适用于联赛 `R_*` 轮次，在 `config/squadTarget.js` 设置对应的 `leagueSlug`、`leagueSerial`、`season`（与本地赛程一致，可用全写或短名）；杯赛/国家队杯赛不要运行前三条。历史同盘口分析另需 `roundSerial`、`matchSerial`；分档读取 `crawler-server/config/league-team-strength.json`，缺少同赛季分档时只分析同盘口，不套用旧赛季。最后一条只需 `matchSerial`，支持联赛和杯赛。结果均输出到终端。

```bash
# 可选：下半场积分榜：以全场比分减半场比分，统计下半场胜平负、进失球与积分，并与赛程提供的全场榜比较。
npx cross-env CUP_ANALYZER_CUP=laLiga node processors/secondHalfStandings.js
# 可选：自定义轮次积分榜：示例统计第 1–6 轮；可改为 --rounds 6 或省略参数统计全部已有轮次。
npx cross-env CUP_ANALYZER_CUP=laLiga node processors/customRoundStandings.js --rounds 1-6
# 可选：历史同盘口及同档次分析：比较目标比赛之前的主队主场、客队客场同初盘让球战绩；同档次仅使用同赛事、同赛季分档。
npx cross-env CUP_ANALYZER_CUP=laLiga node processors/historicalHandicapAnalysis.js
# 可选：单场分析页统计：联网读取交锋、主客队近期战绩、未来比赛及页面伤病信息，交锋/近况最多各 10 场。
npx cross-env CUP_ANALYZER_CUP=laLiga node processors/matchStatisticsProcessor.js
```




`teamProfileGenerator` 会在球队画像的预测首发后生成预测替补：门将 1 人（候选门将按球衣号升序，无号码者排在有号码者后），后卫 3 人、中场 3 人、前锋 2 人。后卫、中场、前锋先选与同组首发标准位置代码相同的球员，再从该组其他候选补足；非门将候选按赛季首发数降序，并列沿用名单顺序，缺少首发数据者排后。只排除 `## 伤停` 球员，`## 伤疑` 球员仍可入选。位置组名额不足时，从其他已识别位置组按赛季首发数补足 9 人；全队可用球员不足 9 人时只输出实际人数，不生成占位球员。缺少阵型或无法选出首发球员时不生成预测替补栏。

这套选择规则只用于球队画像。下方 `matchSquadGenerator.js` 的单场文案仍按其自身的出场数规则生成 Top 9 替补，两者不要混用。

若在 macOS / Linux 终端习惯 Bash，也可将上述三条写成 `CUP_ANALYZER_CUP=laLiga node processors/...`。手写 PowerShell/cmd 见 [crawler-server/README.md](../crawler-server/README.md)「Windows 与手动设置环境变量」。

可选：在 `teamProfile/{队名}.md` 中补充转会窗、赛程密度、多线作战、伤病等；按当季争冠、欧战资格和保级形势确定重点球队。

## 三大阶段工作流

### 阶段一：赛前准备（赛季初或数据更新时）

```
1. 确认 data/ 下赛程与盘路数据为最新
   └─ `cd cup-analyzer/crawler-server`，再执行 **`npm run crawl:schedule:laliga`**（推荐）
      （同步更新 `laLiga/data/` 下 s31、l31、bs31、td31，并把赛程主文件拷至 `match_center/s31.js`，见上文；亦可 `npx cross-env CUP_ANALYZER_CUP=laLiga node crawlers/scheduleCrawler.js`；手写 Shell 见 [crawler-server/README.md](../crawler-server/README.md)）

2. 维护 data/冠军赔率.md、data/降级赔率.md、data/球队与序号对照表.md

3. 阅读 strategy/ 下框架文档，按轮次更新争冠、欧冠资格、欧战资格、保级与赛程拥堵
```

**大名单（每场）**：与欧冠俱乐部流程一致，使用 **`cup-analyzer/crawler-server`**：

```
  a. 确保西甲赛程 JS 已更新（优先 `laLiga/data/s31.js`；`leagueSerial=31` 时由 resolveScheduleData 指向该文件）
  b. 编辑 config/squadTarget.js：teamSerial、leagueSerial='31'、leagueSlug='laLiga'、roundSerial、isNation=false 等
  c. npm run crawl:player-list → output/player_center/{teamSerial}.json
  d. npm run analyze:club-domestic → {teamSerial}-new.json
  e. 将双方大名单、伤停等整理进 news/{赛季}/round-N/{对阵}/
```

### 阶段二：赛中分析（每场）

```
赛前 2–3 天:
  0. 大名单与预测块（基于球队画像流水线，优先不再每场重复爬取）
     - 双方大名单与「推荐首发」以 **`laLiga/squad-final/{队名}.md`** 为准（与 `teamProfile` 同源）；赛前在对应 `squad-final` 中更新 **伤停 / 伤疑** 后，可重跑 `teamProfileGenerator` 同步画像。
     - 一键生成单场用文案（预测首发、预测替补 Top9 按出场、伤疑、伤停、落选；此规则仅用于单场文案，与球队画像替补规则分开）：
       `cd cup-analyzer/crawler-server && CUP_ANALYZER_CUP=laLiga node processors/matchSquadGenerator.js --home <主队序号> --away <客队序号>`
       （或 `npm run generate:match-squad -- --home … --away …`）
  1. 预测首发与报告结构（格式见 prompts/match_analysis_template.md）
  2. 交锋、近况、未来赛程（含欧冠/欧联/国内杯赛）、球探伤病摘要：`cd cup-analyzer/crawler-server`，在 `config/squadTarget.js` 填写本场 **`matchSerial`**，执行 **`npm run crawl:match-statistics`**（亦可 `npm run crawl:match-statistics -- --match <序号>` 临时指定场次），将输出并入赛前报告或 `laLiga/news/...`。（与 **`npm run generate:cycle-report`** 同源页面与解析；**伤停/伤疑**仍以 `squad-final` 与 `matchSquadGenerator` 为准。）详见 [crawler-server/README.md](../crawler-server/README.md)「matchStatisticsCrawler」。
     - **未来赛程分析（必做，使用 `dh-team-schedule`）**：按 [.cursor/rules/dh-team-schedule/SKILL.md](../../.cursor/rules/dh-team-schedule/SKILL.md) 分别查询双方从本场计划开球时间起未来 14 天内的全部赛事，按技能规定输出开球时间、赛事、对手和距上一场开球的间隔；对本场前及未来赛程的相邻场次按休息间隔标注预警：**低于 67 小时为红色，67–92 小时（含边界）为黄色，超过 92 小时为绿色**。将预警、未来赛程密度及紧邻的欧战/杯赛纳入报告「未来赛程/赛程分析」，评估体能与轮换风险，并参考 `strategy/fixture-congestion.md`。配置或赛程文件缺失时，按技能说明指出实际缺项，不推测赛程、比分或间隔。
     - **新闻发布会与伤停新闻搜集（必做）**：上网搜集双方最新的新闻发布会/主帅采访和球队伤停新闻，分别总结发布会中的阵容、伤停、轮换与战意信息，以及各队已确认伤停和存疑球员；记录来源与发布时间，区分已确认信息和未确认消息，并将摘要并入本场赛前报告或 `laLiga/news/...`。
  3. 盘口（初盘与临场 + 盘路三块固定句式；勿用空泛盘口闲聊替代数据块）：
     - 初盘全场/半场让球、大小球盘口等仍以 `laLiga/data/s31.js` 为准，报告章节层级见 `prompts/match_analysis_template.md`「四、盘口解析」。
     - **亚盘「盘口分析」内须有「盘路数据」**（数据来自 `laLiga/data/l31.js`）：连续三行，依次为 **总盘**、**主场**、**客场**；每行写清双方 **净胜盘** 与 **联赛排名**，句式示例：`总盘：主队净+x，排第a，客队净+y，排第b`。
     - **「### 3、大小」下须有「大小球盘路数据」**（来自 `bs31.js`）：同样三行总盘/主场/客场；每行双方 **大球率%** 与 **排名**。
     - **「75分钟后进球数分析」**（来自 `td31.js`）：含小标题 **本场比赛球队数据**；每队一行，格式为 `队名：共N球（75分钟后总进球），排第k（该项联赛排名）(76-80分钟: …, 81-85分钟: …, 86-90分钟含补时: …)`，其中 **76–90 为比赛分钟区间**，非文档行号。
  3b. 格雷厄姆式亚盘安全边际：记录 Market（初盘/临场）→ 写 Fair（合理让球）与一行推导链 → 算 Δ → 标注三档结论（值得投 / 观望 / 反向投），定义见下 **「亚盘安全边际（格雷厄姆式）」**
  4. 西甲专项：积分榜位置、战意（争冠/争欧冠资格/保级）、德比属性；赛前查阅 `data/冠军赔率.md` 与 `data/降级赔率.md`，分别辅助判断争冠定位与保级压力
  5. 赛前报告 → `laLiga/report/{赛季}/round-N/{主队}_vs_{客队}.md`（大名单与预测段落见下文 **「赛前报告正文中的大名单块」**）

赛前 1–2 小时:
  6. 确认首发与临场盘
  7. 填写报告「结果」与星级

赛后:
  8. 可选：爬取赛后数据（matchDataCrawler 等）
  9. 赛后复盘 → postMatchSummary/{赛季}/round-N/...
```

### 阶段三：策略分析（贯穿赛季）

```
争冠 / 争欧冠资格 / 欧战 / 保级:
  - 更新 strategy/title-race.md、ucl-qualification.md、european-qualification.md、relegation-battle.md

赛程拥堵（尤其欧战参赛球队多线作战）:
  - 更新 strategy/fixture-congestion.md
  - 关注：欧战或国王杯与西甲的间隔，以及短时间内连续客场和多线作战安排

德比:
  - 赛前查阅 strategy/derby-dynamics.md
```

## 关键决策原则

### 西甲联赛分析原则

1. **盘路**：联赛轮次多，`l31`/`bs31` 样本优于杯赛短期数据。
2. **广实**：联赛积分榜 + `data/冠军赔率.md` + `data/降级赔率.md` + `teamProfile/`（见上文「从大名单到球队画像」）；冠军赔率辅助判断争冠定位，降级赔率辅助判断保级压力。球队强度档位如有西甲专项依据，应注明出处；没有专项依据时，结合可核实的积分、阵容和比赛资料说明判断，不套用其他联赛的分档。
3. **无两回合**：单场决胜，战意与轮换更多来自积分榜与赛程密度。
4. **重点球队**：根据当季争冠、欧战资格、保级形势和近期表现动态确定，优先保证相关球队画像与赛前复盘深度（画像维护方式见上文「从大名单到球队画像」）。

### 亚盘安全边际（格雷厄姆式）

与下文 **「亚盘周期盈亏 HTML（霍华德·马克斯周期视角）」** 的关系：**马克斯章节**是历史盘口序列上的周期与模拟回测视角；**本章**是单场把广实换算为合理让球、与市场盘口对比的定价与安全边际视角。二者互补，不要混为一谈。

**符号约定（主队视角）**

- **Market（市场让球）**：初盘与临场亚盘，与 `l31.js` / `bs31.js`、赛前报告「盘口」一致。
- **Fair（合理让球）**：在当前信息下，主队相对客队「应开」的让球，可写单值或闭区间（如 -0.75～-1.0）。
- **记法**：主队**让球**为**负**（如让半球 **-0.5**），主队**受让**为**正**（如 **+0.5**）。
- **偏差**：**Δ = Fair − Market**（两者均为同一场、同一主队视角）。例：Fair **-1.0**、临场 Market **-0.5**，则 **Δ = -0.5**（你认为市场让得偏浅）。具体选边仍要结合水位与叙事；本节规定的是**记录方式与决策分档**。

**定位 → Fair（可审计的最小推导链）**

1. **实际定位**：结合联赛积分榜、`data/冠军赔率.md`、`data/降级赔率.md`、`teamProfile/`、战意（争冠/争欧冠资格/保级/欧战）与德比属性定位；引用球队强度档位时注明适用的西甲来源，可与 `strategy/` 文档对照。
2. **广实差**：主客相对强度（档位或文字结论）。
3. **主场加成**：结合西甲主场表现和本地历史复盘校准主场因素。
4. **伤停与首发可信度**：相对 `squad-final` 与当场预测首发修正。
5. **战意与赛程密度**：轮换、一周双赛、欧战夹联赛等。
6. 输出 **Fair**（单值或区间）。

**阶段二中的操作（每场）**

在完成阶段二步骤 **3**（`l31`/`bs31`/`td31` 固定句式与初临场记录）之后：**列出 Market（初盘+临场）→ 写 Fair 与一行推导链 → 计算 Δ → 标注三档之一**；赛前报告与 `prompts/match_analysis_template.md`「四、盘口解析」下的亚盘子项对齐。

**三档结论（rubric）**

- **值得投**：|Δ| 达到**自设阈值**（常见起点 **0.25～0.5 球**，可按联赛波动率校准），且无重大未决信息（核心伤停疑云、高方差默契球等）；仍须满足模板中「完整项目、少买」等纪律。
- **观望**：|Δ| 低于阈值，或信息不全，或高方差情境（德比、轮换未知、极端战意）。
- **反向投**：Fair 与 Market **方向性或幅度严重背离**，且能说明「市场假设错在哪」；默认**小仓或仅记录**。「反向」指价值在让球方向的另一侧，不是鼓励盲目加注。

以上为**纪律框架**，不保证结果。

### 报告与素材路径约定

| 类型 | 路径 |
|------|------|
| 赛前报告 | `cup-analyzer/laLiga/report/{赛季}/round-{N}/...` |
| 素材 | `cup-analyzer/laLiga/news/{赛季}/round-{N}/...` |
| 赛后 | `cup-analyzer/laLiga/postMatchSummary/{赛季}/round-{N}/...` |

### 亚盘周期盈亏 HTML（霍华德·马克斯周期视角）

1. 编辑 `cup-analyzer/crawler-server/config/squadTarget.js`：设置 `matchSerial`（球探单场序号）、`roundSerial`、`season`；`matchLeagueName` 填与球探战绩表「联赛」列一致的文案（如 `西甲`），供「同赛事」折线图筛选。
2. 在 `cup-analyzer/crawler-server` 执行：`CUP_ANALYZER_CUP=laLiga npm run generate:cycle-report`
3. 输出：`cup-analyzer/laLiga/report/{赛季}/round-{N}/{主队}_vs_{客队}_cycle.html`（ECharts 远程 CDN；每场模拟投注 1000 元、固定港盘水位 0.9，初盘盘口来自球探分析页；每队含「全部 / 仅主或仅客 / 同赛事」三张累计盈亏图）

**赛前报告正文中的大名单块**：`matchSquadGenerator.js` 针对单场双方输出的内容（每队含 **预测首发、预测替补、伤疑、伤停、落选**），即该场赛前报告文件 **`laLiga/report/{赛季}/round-{N}/{主队}_vs_{客队}.md`** 里「大名单与预测」部分应写入的正文来源；可与 `prompts/match_analysis_template.md` 其余章节（交锋、盘口、战意等）合并为完整报告。

详细目录规划见 [PLAN.md](./PLAN.md)。



## 球队记忆与双版本报告

按[足球记忆工作流](../crawler-server/memory/README.md)初始化全局 SQLite。生成赛前报告会检查本赛季跨赛事完赛资料，并分别输出普通版和同轮 personal/ 下的个人版。仅在普通 Markdown 手工调整预测阵容，回写后下次重建同步两版。赛后运行记忆 review 命令，或在下次赛前自动补查。资料不足与推理失败按报告标记处理。
