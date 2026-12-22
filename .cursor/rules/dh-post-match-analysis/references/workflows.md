# 比赛分析工作流程

**SKILL**: dh-post-match-analysis   
**创建时间**: 2026-02-18  
**最后更新时间**: 2026-11-27
**版本**: v1.2

---

# 详细工作流参考

> SKILL.md 的执行层，按当前任务查阅相关章节。若历史示例与当前 JSON 字段冲突，以实际文件为准；执行规则以 SKILL.md 为准。

## 工作流程总览

对于一场比赛赛后分析，每场比赛有不同的情况，需要从基础数据中挖掘有用的信息，以了解比赛的过程。

整个流程分为以下步骤：

1. **查阅和分析本场比赛的大名单、首发及替补阵容、赛后统计数据，挖掘有用的信息**
2. **查阅和分析本场比赛的亚盘指数，确定哪个队赢下了指数**
3. **读取本场赛前 report，分析球队分档和双方历史同盘口战绩**
4. **取近6轮、近12轮主队和客队的联赛比赛结果和积分榜进行分析。涉及到球队换帅等其他因素时，还可以指定任意轮次**
5. **查阅比赛事件，分析比赛走向和事件发生后推测球队可能的安排**

其中第2至第4步依赖对应联赛和赛季的数据配置。欧冠等跨联赛杯赛不能把单一国内联赛积分榜或球队分档当成双方的共同口径；只有数据源覆盖目标赛季、球队和比赛范围时才分析，其他项明确标注不可用。

---

## 前置准备：确认配置和数据完整性

### 目标
在正式分析前，确认目标比赛的所有数据已就绪。

### 需要确认的配置

- **俱乐部赛后数据**：从 `teamAgent/*/config.js` 按赛事、赛季和球队球探 ID 定位目录，输出为 `teamAgent/{球队目录}/basicData/{season-short}/{matchId}/`。使用 `teamPostMatchDataProcessor.js --config`，不读取 squadTarget.js，不依赖 `CUP_ANALYZER_CUP`。
- **国家队赛后数据**：世界杯、欧国联、国际友谊赛沿用赛事级 `basicData/` 和原采集流程，通过 `CUP_ANALYZER_CUP` 选择赛事，不创建 teamAgent。
- **自定义积分榜等（backend-server 脚本）**：仍读取 `backend-server/config/wudaconfig.js`，确认：

| 字段 | 含义 | 示例 |
|------|------|------|
| `leagueSerial` | 联赛序号 | `'36'`（英超） |
| `leagueSlug` | 联赛英文缩写（目录名） | `'epl'` |
| `season` | 与目标比赛一致的赛季；先读实际配置，不沿用历史示例 | `'26-27'` |
| `roundSerial` | 目标比赛轮次 | `{轮次}` |
| `matchSerial` | 目标比赛序号 | `{比赛ID}` |

俱乐部单队采集的赛季来自球队 config.js，并与本地赛程元数据核验（联赛 `arrLeague[4]`、杯赛 `arrCup[7]`）；完整赛季与目录短名分开处理。国家队原赛事级采集流程使用全局赛事配置。同步赛程前，核对 `config.cups[赛事键].season`、请求目标赛季和本地赛程元数据。三者不一致时，不直接运行同步命令；确认正确远端赛季后，可只在单次 Node 进程内覆盖 `config.season`，不为单场报告改写共享配置。同步失败不得覆盖已核验的本地赛程，并明确标注未完成同步。

### 需要确认的数据文件

| 数据来源 | 路径 | 内容 |
|---------|------|------|
| 赛后技术统计 | `cup-analyzer/{leagueSlug}/teamAgent/{球队目录}/basicData/{season-short}/{matchId}/techStats.json` | 俱乐部默认路径；射门、控球率、传球、xG等 |
| 比赛事件 | 同上目录 `/matchEvents.json` | 进球、红黄牌、换人等事件时间线 |
| 首发阵容 | 同上目录 `/lineup.json` | 双方阵型、首发、替补 |
| 球员统计 | 同上目录 `/playerStats.json` | 每位球员的详细技术数据 |
| 比赛信息 | 同上目录 `/matchInfo.json` | 比赛ID、**postMatchSummary（非空时原文保留；缺失时说明）** |
| 进球概率 | 同上目录 `/goalProbability.json` | 各时段进球/失球概率 |
| 大名单 | `cup-analyzer/{leagueSlug}/news/{season}/round-{轮次}/{对阵双方}/{球队名}大名单.md` | 球员出场、身价、位置等 |
| 球队分档与历史同赔 | `cup-analyzer/{leagueSlug}/report/{season-short}/{轮次或阶段目录}/{主队}vs{客队}.json` | 广实分档和同盘口战绩，详见第三步 |
| 联赛赛程 | `cup-analyzer/{leagueSlug}/data/` 下对应赛程 JS（如英超 `s36.js`，见 crawler-server `config/index.js` 的 `cupScheduleData`） | 全赛季各轮次比赛数据 |
| **报告输出** | `cup-analyzer/{leagueSlug}/postMatchSummary/{season-short}/round-{轮次}/{主队slug}_vs_{客队slug}/` | **分析报告保存目录** |

国家队将表中 teamAgent 路径替换为实际赛事级 `basicData/{season-short}/{轮次或阶段}/{对阵}/`；其余分析资料及报告输出目录不变。

### 俱乐部：teamAgent 读取与自动补采

先从赛程确认赛事、完整赛季、比赛 ID 和双方球队 ID。用户指定研究球队时先检查该队，否则先检查主队，再检查另一方。双方任一目录已有完整本场数据，直接选用这一份；不要求双方各自抓取，不拼接身份或比分冲突的文件。

**动态定位球队配置**：以下命令在 `cup-analyzer/crawler-server` 执行。将参数替换为已核验的赛事键、球队 ID 和完整赛季，不从中文名猜英文文件夹名；需检查另一方时使用其 ID 再执行一次。仅列出路径，不发送采集请求：

```bash
node -e "const fs=require('fs'); const path=require('path'); const {cups}=require('./config'); const {loadTeamTarget}=require('./utils/teamAgent'); const [slug,teamId,season]=process.argv.slice(1); const league=cups[slug]; if(!league) throw new Error('赛事未登记'); const root=path.join(league.paths.cupAnalyzer,'teamAgent'); const found=fs.readdirSync(root,{withFileTypes:true}).filter(item=>item.isDirectory()).map(item=>path.join(root,item.name,'config.js')).filter(file=>fs.existsSync(file)).filter(file=>{const value=require(file); return value.leagueSlug===slug && value.leagueSerial===String(league.cupSerial) && value.teamSerial===teamId && value.season===season;}); if(found.length!==1) throw new Error('球队配置缺失、重复或赛季不符，不能猜目录或改写配置'); const loaded=loadTeamTarget(found[0],cups); console.log('config:',found[0]); console.log('basicData:',loaded.outputDir);" "{赛事键}" "{球队ID}" "{完整赛季}"
```

选择目录后核对本场文件内容。`isCompleteMatch` 仅检查核心三文件的 ID、完赛状态、终场比分和非空全场技术统计；skill 还必须检查 `lineup.json` 的比赛 ID、双方、实际首发/替补及阵型。球员统计、进球概率和赛后总结均为可选，不因其缺失触发重采。

**双方均无可用本场数据时自动补采**：选用上述优先顺序对应的球队，不等用户手动运行：

```bash
node processors/teamPostMatchDataProcessor.js --config "../{赛事键}/teamAgent/{球队目录}/config.js"
```

这会增量补齐该队本赛季、本赛事缺少的所有已完赛比赛，完整核心数据会跳过；不额外运行全赛事、整轮或双方重复采集。联赛 `R_*`、杯赛 `G*` 和两回合结构由现有采集器处理，不需要把欧冠联赛阶段键误当成轮次。执行后重新读取本场目录；即使命令因其他场次失败返回非零码，也应以本场重新核验的结果判断能否复盘。

**核心完整但实际阵容缺失或损坏时，本场定向重采一次**：增量命令不检查阵容，可能跳过本场。仅在双方均没有满足复盘要求的数据、且确认阵容是阻塞项后执行以下命令。它核验该队配置、本场参赛关系和完赛状态，写入选定球队的本场目录，禁用实例自动重试，不改共享配置：

```bash
node -e "const fs=require('fs'); const path=require('path'); const {cups}=require('./config'); const {loadTeamTarget,collectTeamMatches}=require('./utils/teamAgent'); const {isCompleteMatch}=require('./processors/teamPostMatchDataProcessor'); const Crawler=require('./crawlers/postMatchDataCrawler'); const [file,id]=process.argv.slice(1); const loaded=loadTeamTarget(file,cups); const match=collectTeamMatches(loaded.schedule,loaded.league.type,loaded.target.teamSerial).find(row=>String(row[0])===id); if(!match) throw new Error('本场不属于该队本赛季本赛事的已完赛比赛'); const directory=path.join(loaded.outputDir,id); const crawler=new Crawler(); crawler.requestOptions={retry:0}; crawler.crawlSingleMatch(id,directory).then(ok=>{if(!ok || !isCompleteMatch(directory,id)) throw new Error('本场核心数据仍不完整'); const lineup=JSON.parse(fs.readFileSync(path.join(directory,'lineup.json'),'utf8')); if(String(lineup.matchId)!==id || !Array.isArray(lineup.homeStarting) || lineup.homeStarting.length===0 || !Array.isArray(lineup.guestStarting) || lineup.guestStarting.length===0) throw new Error('本场实际阵容仍不可用'); console.log('本场数据已保存，请核验双方、阵型、事件及统计后复盘：'+directory);}).catch(error=>{console.error(error.message); process.exitCode=1;});" "../{赛事键}/teamAgent/{球队目录}/config.js" "{比赛ID}"
```

定向重采后仍不可用则停止，不循环调用命令。若已有单场 HTML，可复用实例的 `parseAndSave(html, directory, matchId)` 写入上述已核验目录，并做同样的文件核验；不要用默认输出到旧赛事级目录的 `--local` 命令替代。

### 国家队：保留赛事级流程

世界杯、欧国联、国际友谊赛读取原赛事级 `basicData/{season-short}/{轮次或阶段}/{对阵}/`。缺失时先查看现有 `postMatchDataCrawler.js` 和实际 `jh` 阶段键，使用 `CUP_ANALYZER_CUP` 选择国家队赛事；可执行 `npm run crawl:post-match -- --round {实际阶段键}`，或按已核验比赛 ID 调用 `crawlSingleMatch` 写入本场赛事级目录，不默认运行全赛事。已有 HTML 时保留原 `--local {路径} --match {比赛ID}` 解析流程。新建实例设置 `requestOptions = { retry: 0 }`；使用 CLI 时先核验其重试行为，不循环执行失败命令。

### 补采后的处理

核心统计、实际阵容或事件仍未取得时，列明文件缺项和抓取错误，停止完整复盘。网络权限问题按运行环境支持的审批机制处理，不关闭 TLS 校验、不循环重试。赛后总结接口失败或仅缺球员评分等可选信息时，用其余可靠数据复盘并注明缺口。不得用新闻、搜索摘要或比分页冒充必需的本地统计。报告注明实际读取的数据目录及可核验的抓取时间，不把文件修改时间当作上游数据发布时间。

---

## 第一步：查阅和分析本场比赛的大名单、首发及替补阵容、赛后统计数据，挖掘有用的信息

### 目标
获取主队和客队的完整大名单信息，包括每个球员的出场次数、位置、进球助攻数据等。
根据大名单和首发阵型排出首发阵容，加入到赛后分析报告中
对赛后统计数据进行对比，找到赢球球队赢球或输球球队输球或平局的原因

用户提供的大名单可在 `cup-analyzer/{leagueSlug}/news/{season}/round-{轮次}/{对阵双方}/` 查找，是否存在以实际文件为准。
俱乐部的首发及替补阵容、比赛事件、赛后统计数据读取前置步骤选定的 `cup-analyzer/{leagueSlug}/teamAgent/{球队目录}/basicData/{season-short}/{matchId}/`；国家队使用已确认的赛事级目录。不要假定大名单已存在，缺失时不据此编造伤停、落选或球员赛季数据。

### 执行步骤

#### 1.1 读取大名单

从 `cup-analyzer/{leagueSlug}/news/{season}/round-{轮次}/{对阵双方}/` 中读取主队和客队的大名单文件。

大名单格式示例（每行一位球员）：
```
号码-姓名 出场数场首发数首发 进球数球助攻数助 {位置JSON} 国籍 年龄 身高 身价
```

关注以下信息：
- **主力球员**：首发率高（>70%）的球员是否全部出场
- **伤停球员**：缺阵球员对球队实力的影响
- **轮换情况**：本场首发与常规首发的差异，推断教练的战术意图
- **年轻球员**：是否有年轻球员获得机会，可能影响比赛稳定性

#### 1.2 读取首发阵容

从 `lineup.json` 中获取双方阵型和首发名单。

关键字段：
- `homeFormation` / `guestFormation` — 阵型（如 `"4-2-3-1"`）
- `homeStarting` / `guestStarting` — 首发球员列表
- `homeSubs` / `guestSubs` — 替补球员列表

将首发阵容按以下格式整理输出（结合大名单中的球员详细信息）：

#### 首发阵容格式规范 ⭐⭐⭐

**格式说明**:
- 位置排列：从右向左（门将/后卫线/中场线/前场线/前锋）
- 分隔符：用 `/` 分隔不同位置线，用 `,` 分隔同一位置线的球员
- 替补说明：在括号内标注位置
- 使用实际首发（正常为11人）及实际替补人数；伤停与未进入名单仅在有来源支持时列出。不得把预测首发写成实际首发。

**格式示例**（用本场实际球员和位置替换占位符）:
```
实际首发（{阵型}）：{门将}/{后卫线}/{中场线}/{前锋线}

替补：{号码}-{姓名}（{位置}），{号码}-{姓名}（{位置}）

伤停：只列有来源支持的缺阵球员和原因；没有可靠记录时标注「未找到可核验信息」

未进入比赛名单：仅在完整大名单和本场名单都可核对时列出
```

#### 1.3 分析赛后技术统计

从 `techStats.json` 中读取 `fullMatch` 字段，对比双方关键指标。先检查实际键名与 kind（新版可能为 EXPECTED_GOALS、SHOOT_INSIDE 等英文标识）。检查百分比范围、球员射门合计与球队射门、进球与事件是否一致；球员数据出现成功率超过100%或全员射门为0等异常时，保留原始文件，排除受影响字段并说明，不据此评选最佳/最差。

**核心指标分析优先级**：

| 优先级 | 指标 | 键名 | kind | 分析要点 |
|--------|------|------|------|----------|
| ⭐⭐⭐ | 控球率 | `控球率` | `CONTROL_PERCENT` | 哪一方主导比赛节奏 |
| ⭐⭐⭐ | 射门/射正 | `射门`/`射正` | `SHOOT`/`TARGET` | 进攻效率，射正率=射正/射门 |
| ⭐⭐⭐ | 预期进球(xG) | `预期进球(xG)` 或 `预期进球` | `52` | 射门质量，xG与实际进球的差异 |
| ⭐⭐⭐ | 得分机会（绝佳机会） | `得分机会` | `57` | 创造了多少绝佳得分机会 |
| ⭐⭐⭐ | 错失得分机会 | `错失得分机会` | `58` | 浪费了多少绝佳机会，结合得分机会看把握能力 |
| ⭐⭐⭐ | 救球（扑救） | `救球` | `SAVE` | 门将扑救次数，反映门将发挥和对手射门威胁 |
| ⭐⭐ | 危险进攻 | `危险进攻` | `DANGEROUS_ATTACK` | 深入对方腹地的进攻次数 |
| ⭐⭐ | 禁区内射球 | `禁区内射球` | `50` | 高质量射门占比，禁区内比禁区外威胁大得多 |
| ⭐⭐ | 对方禁区触球 | `对方禁区触球` | `59` | 在对方禁区的活跃程度 |
| ⭐⭐ | 传球/传球成功率 | `传球`/`传球成功率` | `PASSBALL`/`PASSBALL_SUCCESS_PERCENT` | 传控能力 |
| ⭐⭐ | 成功传中 | `成功传中` | `SUCCESS_CROSS` | 边路进攻效果 |
| ⭐⭐ | 角球 | `角球` | `CORNER` | 进攻压迫力和定位球机会 |
| ⭐⭐ | 犯规/黄牌 | `犯规`/`黄牌` | `FOULS`/`YELLOW` | 比赛烈度和纪律性 |
| ⭐⭐ | 成功抢断 | `成功抢断` | `STEAL_SUCCESS` | 防守积极性和中场争夺能力 |
| ⭐⭐ | 阻截 | `阻截` | `HOLDUP` | 防守站位和拦截意识 |
| ⭐⭐ | 解围 | `解围` | `60` | 被动防守次数，多=承受压力大 |
| ⭐ | 运动战xG/定位球xG | `运动战预期进球`/`定位球预期进球` | `53`/`54` | xG来源拆分：运动战还是定位球威胁大 |
| ⭐ | 射正预期进球 | `射正预期进球` | `56` | 射正的含金量（PSxG） |
| ⭐ | 过人 | `过人` | `DRIBBLES` | 个人突破能力 |
| ⭐ | 1对1成功 | `1对1成功` | `64` | 对抗成功率 |
| ⭐ | 争顶成功 | `争顶成功` | `63` | 制空权 |
| ⭐ | 长传 | `长传` | `LONG_PASS` | 长传转移球风格 |
| ⭐ | 铲球 | `铲球` | `TACKLE` | 防守凶悍程度 |

**分析逻辑**：
- **控球率差距 >15%**：控球方通常掌握比赛节奏，但需结合射门数判断是否有效控球
- **射门多但射正少**：进攻缺乏精度，远射多或进攻组织差
- **xG 与实际进球的差异**：描述本场兑现效率；原因需结合机会与射门证据，不能仅凭差值认定运气或门将发挥
- **得分机会多但错失也多**：把握能力差，临门一脚有问题
- **救球多**：门将高光表现，可能掩盖了防守端的问题；也可能对手射门多但被门将化解
- **禁区内射球占比高**：进攻质量好，射门都在禁区内完成
- **角球数多**：持续围攻对方半场，定位球威胁大
- **定位球xG > 运动战xG**：球队依赖定位球得分，运动战创造力不足
- **犯规多+黄牌多**：比赛节奏被打断多，可能是弱队的防守策略
- **解围多**：防守端压力大，长期被对手围攻

#### 1.4 分析球员统计

从 `playerStats.json` 中提取关键球员的表现数据。

关键字段（`stats` 对象中）：
- `Shots` / `ShotOnTarget` — 射门/射正
- `KeyPass` — 关键传球
- `PassSucceeRatio` — 传球成功率
- `BodyContact` — 身体对抗
- `Steal` / `Intercept` — 抢断/拦截
- `Ranking` — 球员评分
- `ControlPass` — 控球
- `Clearances` — 解围

重点关注：
- **评分最高/最低的球员** — 谁是本场最佳，谁拖了后腿
- **射门王** — 哪些球员创造了最多威胁
- **关键传球王** — 哪些球员是进攻组织核心
- **抢断/拦截最多** — 哪些球员防守贡献大

---

## 第二步：查阅和分析本场比赛的亚盘指数，确定哪个队赢下了指数

### 目标
分析初盘让球数，判断博彩公司对比赛走向的预期，以及实际结果是否符合预期。

### 执行步骤

#### 2.1 获取本场比赛的盘口数据

从 `cup-analyzer/{leagueSlug}/data/` 中对应赛程 JS（与 `CUP_ANALYZER_CUP` 及 `config/index.js` 的 `cupScheduleData` 一致；英超为 `s36.js` 等），或 `cup-analyzer/crawler-server/match_center/s{leagueSerial}.js` 镜像文件中找到目标比赛，读取数组中的关键字段：

| 索引 | 含义 | 示例 |
|------|------|------|
| 6 | 全场比分 | `'1-1'` |
| 7 | 半场比分 | `'0-0'` |
| 10 | 初盘全场让球 | `-0.75`（负数=主队受让） |
| 11 | 初盘半场让球 | `-0.25` |
| 12 | 初盘大小球 | `'2.5/3'` |

#### 2.2 解读让球盘

**让球含义**：
- 正数（如 `1.25`）：主队让球（主队实力强）
- 负数（如 `-0.75`）：主队受让（客队实力强，即客队让球）
- `0`：平手盘（双方实力接近）

**判断标准**：
- 计算 `主队进球 - 客队进球 - 让球数`：
  - 结果 > 0.25 → 主队赢盘
  - 结果 = 0.25 → 主队赢半
  - 结果 = 0 → 走水（退款）
  - 结果 = -0.25 → 主队输半
  - 结果 < -0.25 → 主队输盘

---

## 第三步：从本场赛前 report 读取球队分档与历史同赔

在目标赛事和赛季的 report 下按轮次（如 `round-16`）或杯赛阶段目录定位对阵 JSON。核对 `leagueSlug`、`season`、`matchId` 和双方身份及主客顺序，区分赛季全称与短名。记录文件路径，不能仅凭文件名认定本场。

### 球队分档

- 联赛核对「联赛广实排行榜」的 league、season，在 `leagueBroadStrengthRanking.tiers` 各档的 teams 中按已核验名称匹配双方，列出档名 name 和球队 score（保留两位小数）。
- 杯赛分别读取 `homeTeam`、`awayTeam` 下的 `domesticLeague.broadStrength.data`（tier、score）。各栏目按自身 source 标明国内联赛和赛季，跨联赛不共用分档。
- 无明确理论盘口依据时只写实际初盘和分档，不从档差推算理论盘口。

### 历史同赔（同盘口）

联赛分别读取 `homeTeam.sameTierOpponents`、`awayTeam.sameTierOpponents`，杯赛读取各队 `domesticLeague.sameTierOpponents.data`。直接引用「本赛季同档次对手较量」，不按广实档次另筛。

1. 注明本场澳彩亚盘初盘（bookmaker、initialHandicap.label 和 line）、历史盘口来源 historicalLineSource。样本为本赛季对应联赛与该初盘让球数相同、同主客场（venue）、本场开球前已完赛的比赛，不要求水位相同。
2. 按 matches 逐场列出轮次 round、对手 opponent、比分 score（主队在前）和盘路 outcome。主队主场看比分左侧，客队客场看右侧，分别汇总样本数、胜平负以及赢盘、赢半、走盘、输半、输盘次数。盘路直接采用该队视角，不再反转。小样本注明局限。
3. 有效的 `matches: []` 写「无符合条件的已完赛比赛」。报告缺失、身份不符或无法唯一确认时不引用该报告。单方或单项缺失、无效时只注明对应缺口，杯赛有 missing 时引用其原因。分档与同赔独立处理，不查旧分档文件、不运行历史同赔脚本，不影响其余复盘。

---

## 第四步：取近6轮、近12轮主队和客队的联赛比赛结果和积分榜进行分析

### 目标
通过近期战绩判断双方当前状态，是上升期、平稳期还是下滑期。

### 执行步骤

#### 4.1 运行自定义积分榜脚本

使用 `crawlerCustomRank.js` 输出近N轮积分榜：

```bash
cd backend-server

# 近6轮积分榜（当前比赛轮次为N）
node crawlerCustomRank.js --rounds {当前轮次减5}-{当前轮次}

# 近12轮积分榜
node crawlerCustomRank.js --rounds {当前轮次减11}-{当前轮次}

# 全赛季积分榜（参照）
node crawlerCustomRank.js --rounds 1-{当前轮次}
```

脚本输出包含：排名、球队、场次、胜平负、进失球、净胜球、积分、主客场战绩。

#### 4.2 分析近期趋势

从积分榜中提取分析要素：

| 指标 | 分析方向 |
|------|----------|
| 近6轮积分 vs 近12轮积分 | 近期是否加速/减速 |
| 近6轮排名 vs 全赛季排名 | 排名数值下降=状态改善，数值上升=状态变差 |
| 近6轮主场/客场分拆 | 是否主场龙客场虫，或反之 |
| 近6轮进球/失球 | 攻击力和防守稳定性的趋势 |
| 近6轮净胜球 | 正向大=碾压局多，负向大=被动局多 |

#### 4.3 特殊情况处理

涉及到球队换帅等其他因素时，可以指定任意轮次范围来单独观察：

```bash
# 某队在第M轮换帅，按实际轮次查看换帅后表现
node crawlerCustomRank.js --rounds {M}-{当前轮次}

# 查看赛季初磨合期
node crawlerCustomRank.js --rounds 1-6
```

#### 4.4 分析输出

结合三个维度（近6轮、近12轮、全赛季）做出判断：
- **上升期**：近6轮积分排名 < 近12轮 < 全赛季
- **平稳期**：三者排名接近
- **下滑期**：近6轮积分排名 > 近12轮 > 全赛季
- **波动期**：排名忽高忽低，不稳定

---

## 第五步：查阅比赛事件，分析比赛走向和事件发生后推测球队可能的安排

### 目标
通过比赛事件时间线还原比赛过程，分析关键事件（进球、红牌、换人等）对比赛走向的影响。

### 执行步骤

#### 5.1 读取比赛事件

从 `matchEvents.json` 中读取 `events` 数组。

事件类型（`type` 字段）：

| type | 含义 | 分析重要性 |
|------|------|-----------|
| `goal` | 进球 | ⭐⭐⭐ 改变比分 |
| `penaltyGoal` | 点球进球 | ⭐⭐⭐ 争议性/关键性 |
| `ownGoal` | 乌龙球 | ⭐⭐⭐ 意外事件 |
| `redCard` | 红牌 | ⭐⭐⭐ 少一人巨大影响 |
| `yellowCard` | 黄牌 | ⭐⭐ 纪律问题 |
| `substitution` | 换人 | ⭐⭐ 战术调整信号 |
| `secondYellow` | 两黄变红 | ⭐⭐⭐ 同红牌 |

每个事件的关键字段：
- `time` — 发生时间（如 `"30'"`、`"45+2'"`）
- `kind` — 主客队（`"HOME"` / `"AWAY"`）
- `player` — 涉及球员
- `assist` — 助攻球员（进球事件）
- `playerOn` / `playerOff` — 换上/换下球员；以当前 JSON 字段为准

#### 5.2 构建比赛时间线

按时间排序所有事件，划分为以下阶段：

| 阶段 | 时间段 | 关注点 |
|------|--------|--------|
| 开局阶段 | 0-15分钟 | 谁先取得控制权，有无早期黄牌/犯规 |
| 上半场中段 | 15-30分钟 | 阵型是否如预期运转 |
| 上半场尾段 | 30-45+分钟 | 半场前的关键事件 |
| 下半场开局 | 46-60分钟 | 中场休息后的战术调整，换人时间 |
| 下半场中段 | 60-75分钟 | 主要换人窗口，体能变化 |
| 下半场尾段 | 75-90+分钟 | 最后的进攻/防守调整 |

#### 5.3 分析关键转折点

对每个关键事件（进球、红牌、关键换人）分析：

1. **事件发生前的比赛状态**：比分、控球趋势、进攻压力
2. **事件本身**：谁进球/被罚下，进球方式（射门/头球/定位球）
3. **事件发生后的影响**：
   - 领先方是否收缩防守？
   - 落后方是否加大进攻？
   - 换人是进攻型还是防守型？
   - 是否改变了阵型？

#### 5.4 换人分析

换人是可观测的战术调整信号之一，需要结合场上位置变化分析：

- **换人时机**：结合比分、赛程负荷、位置与可靠赛后消息判断；提前换人不能直接证明战术失败或伤病
- **换人类型**：
  - 同位置换人 → 体能管理
  - 增加前锋/攻击型中场 → 追分
  - 增加后卫/防守型中场 → 守住比分
- **三个换人窗口**：教练通常分3次使用5个换人名额，每次换人的时机和意图

#### 5.5 结合 matchInfo.json 的比赛摘要

`matchInfo.json` 中的 `postMatchSummary` 提供了AI生成的比赛摘要，可以与自己的分析进行交叉验证，但**不能直接复制作为分析结论**，需要用数据支撑或推翻其观点。

---

## 分析报告输出规范

### 报告保存路径

报告输出保存在：
```
cup-analyzer/{leagueSlug}/postMatchSummary/{season}/round-{轮次}/{主队slug}_vs_{客队slug}/
```

路径示例（赛季短名和轮次应按目标比赛替换）：
```
cup-analyzer/{leagueSlug}/postMatchSummary/{season-short}/round-{轮次}/{home_slug}_vs_{away_slug}/分析报告.md
```

### 报告结构

**`postMatchSummary` 非空时原文保留**：作为「赛后总结」独立章节并标明是数据源摘要，不等同于本报告结论。字段为空时说明获取失败；核心统计、事件与阵容完整时继续复盘，不伪造摘要。

```markdown
# {赛季}{联赛}第{轮次}轮 {主队} vs {客队} 比赛分析报告

> 比赛时间：{datetime}
> 比赛ID：{matchSerial}
> 场地：{主队主场}
> 比分：{全场比分}（半场 {半场比分}）

---

## 赛后总结

{非空时原文引用 postMatchSummary；为空时说明数据源摘要未获取}

---

## 一、球员信息
### 1、主队大名单
（表格）
### 2、客队大名单
（表格）
### 3、首发阵容
（按首发阵容格式规范输出）

## 二、赛前形势
### 1、盘口分析
（实际初盘让球，有明确理论盘口依据时才比较）
### 2、历史同赔（同盘口）
（注明澳彩初盘、同盘口、同主客场、开球前已完赛，分别列出双方逐场结果、胜平负和盘路汇总）
### 3、近期状态
（近6轮/近12轮积分排名、趋势判断）
### 4、球队分档
（双方所属联赛、赛季、广实档次及评分）

## 三、比赛过程
### 1、技术统计对比
（核心指标对比分析）
### 2、比赛时间线与关键事件
（按时间线排列，分析每个转折点）
### 3、换人与战术调整
（换人时机和意图分析）

## 四、总结
### 赢球/输球/平局原因
（结论先行，数据支撑）
### 关键球员表现
（最佳球员和最差球员）
### 值得关注的趋势
（对后续比赛的参考价值）
```

### 语言规则

遵循 SKILL.md 中定义的语言规则：
- 报告内容默认中文
- 保留英文的情况：缩写术语（VAR、xG）、公司/产品名（BBC、TA）、人名、通用英文词（coach、manager）
- 使用「」引号
- 结论先行，数据说话，具体可执行，不说废话

---

## 工具速查

| 脚本 | 命令 | 用途 |
|------|------|------|
| 俱乐部球队增量补采 | `cd cup-analyzer/crawler-server` 后 `node processors/teamPostMatchDataProcessor.js --config "../{赛事键}/teamAgent/{球队目录}/config.js"` | 本场缺失时自动补齐该队本赛季缺少的已完赛数据，已有完整核心数据跳过 |
| 俱乐部本场阵容补采 | 见「俱乐部：teamAgent 读取与自动补采」的定向命令 | 核心完整但实际阵容不可用时，复用 crawlSingleMatch 只重采本场，禁用自动重试 |
| 俱乐部本地 HTML 解析 | 实例 `parseAndSave(html, directory, matchId)`，directory 为已确认的球队本场目录 | 解析已有 HTML，随后核验完整性 |
| 国家队赛事级采集 / 本地解析 | 见「国家队：保留赛事级流程」及现有爬虫 CLI | 仅用于尚无 teamAgent 的国家队赛事 |
| 球队分档与历史同赔 | 直接读取本场赛前 report JSON，见第三步 | 广实档次、评分及双方同盘口战绩 |
| 自定义积分榜 | `node crawlerCustomRank.js --rounds {X}-{Y}` | 输出指定轮次范围的积分榜 |
| xG排行榜 | `node crawlerXG.js --rounds {X}-{Y}` | 输出指定轮次的xG、进球、差值、控球率排行 |

俱乐部单队采集使用球队 **`config.js`**，不依赖 `CUP_ANALYZER_CUP`；国家队原赛事级流程使用 **`CUP_ANALYZER_CUP`**。`crawlerCustomRank.js`、`crawlerXG.js` 等仍使用 **`backend-server/config/wudaconfig.js`**。

---

## 数据字段速查

### 赛程 JS 中比赛行数组索引（与原 match_center 格式一致）

| 索引 | 含义 | 类型 |
|------|------|------|
| 0 | 比赛ID | number |
| 1 | 联赛序号 | number |
| 2 | 状态码（-1=已完赛） | number |
| 3 | 比赛时间 | string |
| 4 | 主队ID | number |
| 5 | 客队ID | number |
| 6 | 全场比分 | string |
| 7 | 半场比分 | string |
| 8 | 主队排名 | string |
| 9 | 客队排名 | string |
| 10 | 初盘全场让球 | number |
| 11 | 初盘半场让球 | number |
| 12 | 初盘大小球 | string |

杯赛对阵可能嵌套在淘汰赛对阵或 `G{阶段ID}` 分组中。先递归定位具体比赛行，再按以上索引读取；外层阶段/对阵数组的索引不能当作比赛行字段。欧冠联赛阶段的 `G{阶段ID}` 也不等同于轮次，报告的 `round-{N}` 路径需依据已确认的轮次信息，不能只凭日期推测；俱乐部原始赛后数据始终按 teamAgent 的比赛 ID 目录读取。

### techStats.json 完整字段参考

数据包含 `fullMatch`（全场）、`firstHalf`（上半场）、`secondHalf`（下半场）三个维度，字段相同。另有 `recentAvg`（近N场均值）。

**基础统计**：

| 键名 | kind | 含义 | 值类型 | 分析价值 |
|------|------|------|--------|---------|
| `控球率` | `CONTROL_PERCENT` | 控球率 | 百分比 | ⭐⭐⭐ |
| `半场控球率` | `HALF_CONTROL_PERCENT` | 半场控球率 | 百分比 | ⭐ |
| `射门` | `SHOOT` | 射门次数 | 整数 | ⭐⭐⭐ |
| `射正` | `TARGET` | 射正次数 | 整数 | ⭐⭐⭐ |
| `射门不中` | `OFFTARGET` | 射偏次数 | 整数 | ⭐ |
| `射门被挡` | `BLOCKED` | 被封堵次数 | 整数 | ⭐ |
| `禁区内射球` | `50` | 禁区内射门 | 整数 | ⭐⭐ |
| `禁区外射球` | `51` | 禁区外射门 | 整数 | ⭐ |
| `角球` | `CORNER` | 角球次数 | 整数 | ⭐⭐ |
| `半场角球` | `HALF_CORNER` | 半场角球 | 整数 | ⭐ |
| `犯规` | `FOULS` | 犯规次数 | 整数 | ⭐⭐ |
| `黄牌` | `YELLOW` | 黄牌次数 | 整数 | ⭐⭐ |
| `任意球` | `FREEKICT` | 任意球次数 | 整数 | ⭐ |
| `救球` | `SAVE` | 门将扑救 | 整数 | ⭐⭐⭐ |
| `头球` | `HEADER` | 头球次数 | 整数 | ⭐ |
| `头球成功` | `HEADER_SUCEESS` | 头球成功次数 | 整数 | ⭐ |
| `换人` | `SUBST` | 换人次数 | 整数 | ⭐ |
| `界外球` | `THROWINS` | 界外球次数 | 整数 | ⭐ |

**传控与进攻**：

| 键名 | kind | 含义 | 值类型 | 分析价值 |
|------|------|------|--------|---------|
| `传球` | `PASSBALL` | 传球总次数 | 整数 | ⭐⭐ |
| `传球成功率` | `PASSBALL_SUCCESS_PERCENT` | 传球成功率 | 百分比 | ⭐⭐ |
| `成功传中` | `SUCCESS_CROSS` | 成功传中次数 | 整数 | ⭐⭐ |
| `长传` | `LONG_PASS` | 长传次数 | 整数 | ⭐ |
| `横传` | `62` | 横传次数 | 整数 | ⭐ |
| `过人` | `DRIBBLES` | 过人次数 | 整数 | ⭐ |
| `助攻` | `ASSISTS` | 助攻次数 | 整数 | ⭐ |
| `进攻` | `ATTACK` | 进攻次数 | 整数 | ⭐ |
| `危险进攻` | `DANGEROUS_ATTACK` | 危险进攻次数 | 整数 | ⭐⭐ |
| `对方禁区触球` | `59` | 对方禁区触球次数 | 整数 | ⭐⭐ |

**防守**：

| 键名 | kind | 含义 | 值类型 | 分析价值 |
|------|------|------|--------|---------|
| `铲球` | `TACKLE` | 铲球次数 | 整数 | ⭐ |
| `成功抢断` | `STEAL_SUCCESS` | 成功抢断次数 | 整数 | ⭐⭐ |
| `阻截` | `HOLDUP` | 阻截次数 | 整数 | ⭐⭐ |
| `解围` | `60` | 解围次数 | 整数 | ⭐⭐ |

**对抗**：

| 键名 | kind | 含义 | 值类型 | 分析价值 |
|------|------|------|--------|---------|
| `地面对抗成功` | `61` | 地面对抗成功次数 | 整数 | ⭐ |
| `争顶成功` | `63` | 争顶成功次数 | 整数 | ⭐ |
| `1对1成功` | `64` | 1对1成功次数 | 整数 | ⭐ |

**xG 相关**（⭐⭐⭐ 高价值）：

| 键名 | kind | 含义 | 备注 |
|------|------|------|------|
| `预期进球(xG)` | `EXPECTED_GOALS` 或旧版 `52` | 总xG | 按实际键名与 kind 识别，不按固定轮次猜字段 |
| `预期进球` | 以实际文件为准 | 总xG | 旧数据可能使用此键名 |
| `运动战预期进球` | `53` | 运动战xG | 拆分xG来源 |
| `定位球预期进球` | `54` | 定位球xG | 拆分xG来源 |
| `非点球预期进球` | `55` | 非点球xG (npxG) | 排除点球影响 |
| `射正预期进球` | `56` | 射正后xG (PSxG) | 门将面对的射门质量 |

**得分机会**（⭐⭐⭐ 高价值）：

| 键名 | kind | 含义 | 分析要点 |
|------|------|------|----------|
| `得分机会` | `57` | 绝佳机会总数 | 创造绝佳机会的能力 |
| `错失得分机会` | `58` | 错失绝佳机会数 | 把握机会能力=（得分机会-错失）/得分机会 |

**事件标记**（辅助信息）：

| 键名 | kind | 含义 |
|------|------|------|
| `先开球` | `KICK_OFF_FIRST` | 哪一方先开球 |
| `第一张黄牌` | `FIRST_YELLOW` | 哪一方先吃牌 |
| `最后一张黄牌` | `LAST_YELLOW` | 哪一方最后吃牌 |
| `第一个换人` | `FIRST_SUBST` | 哪一方先换人 |
| `最后一个换人` | `LAST_SUBST` | 哪一方最后换人 |

**近N场均值**（`recentAvg` 字段）：

包含 `last3`、`last5`、`last10` 三个维度，每个维度含：进球、失球、被射门、角球、黄牌、犯规、控球率。用于判断近期趋势。

---

> **东恒出品** | AI Native Coder · 独立开发者
