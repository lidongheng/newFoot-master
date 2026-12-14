# cup-analyzer / crawler-server

球探（titan007）数据抓取与加工：国家队大名单、俱乐部大名单、赛程、赛后数据、赔率，以及大名单 Markdown / 球队画像 / 策略分析等。HTTP 入口为 Koa（`app.js`），多数任务通过 **Node 脚本** 直接运行。

## 环境

使用 **Node.js 20.19+** 和 **pnpm 9.15.9**。依赖由仓库根工作区统一安装：

```bash
cd ../..
pnpm install --frozen-lockfile
pnpm dev:crawler
```

## Windows 与手动设置环境变量

`npm run crawl:schedule:*` 已通过 **cross-env** 设置 `CUP_ANALYZER_CUP`，在 **Windows 11 / macOS / Linux** 下可直接使用。

若需**手动**执行 `node ...` 并带上 `CUP_ANALYZER_CUP`，请勿在 Windows 的 **cmd** 或 **PowerShell** 中照搬 Bash 的 `VAR=value node ...` 写法，可选用下表：

| Shell | 示例 |
|--------|------|
| **PowerShell** | `$env:CUP_ANALYZER_CUP = "epl"; node crawlers/scheduleCrawler.js` |
| **cmd** | `set CUP_ANALYZER_CUP=epl&& node crawlers/scheduleCrawler.js` |
| **Git Bash** / **macOS** | `CUP_ANALYZER_CUP=epl node crawlers/scheduleCrawler.js` |
| **任意系统（与 npm 脚本一致）** | `npx cross-env CUP_ANALYZER_CUP=epl node crawlers/scheduleCrawler.js` |

其它依赖该环境变量的脚本（如 `processors/leagueSquadProcessor.js`、`processors/matchSquadGenerator.js`）将上述命令中的入口文件路径替换即可。

**中文路径与 UTF-8**：项目内存在中文文件名；Node 以 `utf-8` 读写。若终端中文显示异常，可在 PowerShell 中调整输出编码，或在 Windows「区域设置」中按需启用「使用 Unicode UTF-8 提供全球语言支持」。若克隆路径极深遇罕见路径长度限制，可将仓库放在较短路径（如 `C:\dev\`）或启用系统长路径策略。

## 切换赛事（`CUP_ANALYZER_CUP`）

| 环境变量值 | 说明 | 赛程数据文件（示例） |
|------------|------|----------------------|
| `theWorldCup`（默认） | 世界杯（杯赛 `c`） | `theWorldCup/data/c75.js` |
| `championsLeague` | 欧冠（杯赛 `c`） | `championsLeague/data/c103.js` |
| `afcChampionsLeagueTwo` | 亚冠联2（杯赛 `c`） | `afcChampionsLeagueTwo/data/c350.js` |
| `europaLeague` | 欧罗巴（杯赛 `c`） | `europaLeague/data/c113.js` |
| `uefaConferenceLeague` | 欧会杯（杯赛 `c`） | `uefaConferenceLeague/data/c2187.js` |
| `epl` | 英超（联赛 `s`） | `epl/data/s36.js` |
| `eliteSerien` | 挪超（单年联赛 `s`） | `eliteSerien/data/s22.js` |
| `allsvenskan` | 瑞典超（单年联赛 `s`，子联赛 431） | `allsvenskan/data/s26.js`（远程 `s26_431.js`） |
| `ligue1` | 法甲（联赛 `s`） | `ligue1/data/s11.js` |
| `koreanKLeague` | 韩K联（联赛 `s`，子联赛 313） | `koreanKLeague/data/s15.js` |
| `aLeague` | 澳超（联赛 `s`，子联赛 462） | `aLeague/data/s273.js` |
| `mls` | 美职联（联赛 `s`，子联赛 165） | `mls/data/s21_165.js` |
| `serieA` | 意甲（联赛 `s`，子联赛 2948） | `serieA/data/s34.js` |
| `ligaMx` | 墨西联（联赛 `s`，子联赛 44） | `ligaMx/data/s140_44.js` |

推荐（跨平台）：`npm run crawl:schedule:ucl`；亚冠联2 `crawl:schedule:acl2`、欧罗巴 `crawl:schedule:europa`、欧会杯 `crawl:schedule:conference`；英超 `crawl:schedule:epl`、法甲 `crawl:schedule:ligue1`、澳超 `crawl:schedule:aleague`、墨西联 `crawl:schedule:ligamx` 等见下文「npm」行。

手动执行（Bash / macOS / Git Bash）示例：

```bash
CUP_ANALYZER_CUP=championsLeague node crawlers/scheduleCrawler.js
```

Windows 下手动执行见上文「Windows 与手动设置环境变量」。配置见 [`config/index.js`](config/index.js)。

---

## 爬虫（`crawlers/`）

### 1. `squadCrawler.js` — 国家队大名单（世界杯等）

- **作用**：拉取 `tdl{球队序号}.js`，解析 26 人名单，写入 `output/player_center/{球队序号}.json`。
- **可选**：用同一文件里的 `lineupDetail` 对应 `player{球员序号}.js`，写入 `currentClub`、`recentTransfers`（请求量 ≈ 每队人数；不再依赖阵容页 HTML 解析链接）。

```bash
node crawlers/squadCrawler.js                    # 批量：跳过已有 json；默认不抓俱乐部
node crawlers/squadCrawler.js --team 744         # 单队；默认抓俱乐部+转会
node crawlers/squadCrawler.js -t 744 --force     # 单队强制重抓
node crawlers/squadCrawler.js --team 744 --no-club # 单队不抓俱乐部
node crawlers/squadCrawler.js --with-club        # 批量也抓俱乐部（耗时长）
```

npm：`npm run crawl:squad` / `npm run crawl:squad:one -- 744`

### 2. `playerListCrawler.js` — 俱乐部大名单（欧冠 / 跨年联赛 / 单年联赛）

- **作用**：按 [`config/squadTarget.js`](config/squadTarget.js) 中的 `teamSerial` 拉取单俱乐部大名单，写入 `output/player_center/{teamSerial}.json`。默认来源为懂球帝，只抓当前赛季的球队成员与联赛统计，并附个人资料、能力值和转会记录。
- **来源参数**：`-w dqd` 抓懂球帝，`-w qiutan` 抓球探；不传 `-w` 时默认懂球帝。俱乐部命令会启用转会数据抓取。
- **赛季**：`squadTarget.season` 表示分析赛事赛季，支持跨年 `'2026-2027'` 和单年 `'2026'`。懂球帝名单读取接口中 `current: true` 的球队赛季，球队赛程也使用该赛季；当前国内联赛统计按球队统计接口返回的赛季 ID 筛选。名单赛季必须与分析赛季的日期范围相交，因此欧冠 `'2026-2027'` 可以读取维京 `'2026'` 的当前名单。转会筛选仍按分析赛季范围进行：单年为 1 月至 12 月，跨年为 7 月至次年 6 月。

```bash
node crawlers/playerListCrawler.js
node crawlers/playerListCrawler.js --with-club
node crawlers/playerListCrawler.js --with-club -w qiutan
node crawlers/playerListCrawler.js --with-club -w dqd
```

npm：`npm run crawl:player-list` / `npm run crawl:player-list:club`。追加参数时用 `--` 分隔 npm 参数，例如：

```bash
npm run crawl:player-list:club -- -w qiutan
npm run crawl:player-list:club -- -w dqd
```

### 3. `scheduleCrawler.js` — 更新赛程 JS

- **作用**：按 `config.fileId` 从球探拉取赛程（杯赛 `c{序号}.js` 或联赛 `s{序号}.js` / `s{序号}_{子联赛}.js`），覆盖 `config.paths.cupScheduleData`（会先备份）。`version` 参数使用 `YYYYMMDDHH`。
- **赛程路径统一**：`clubMatchAnalyzer` 通过 `config.resolveScheduleData(leagueSerial, isNation)` 解析文件——已在 `cups` 中配置的序号指向对应模块 `data/` 下的赛程 JS；未配置的序号仍读 `match_center/s{n}.js` 或 `c{n}.js`。每次赛程拉取成功后，会将主赛程文件**拷贝**到 `match_center/`，与兜底路径保持一致。
- **同步文件**（写入 `cupScheduleData` 所在 `data/`；序号均为 `config.cupSerial`）：
  - 赛程：仍从 `jsData/matchResult/{season}/{fileId}.js` 拉取。
  - **亚盘 `l{序号}.js`**：从 `jsData/letGoal/{season}/l{序号}.js` 拉取（非 `matchResult` 路径）。
  - **大小球 `bs{序号}.js`**：从 `jsData/bigSmall/{season}/bs{序号}.js` 拉取。
  - **联赛**（`config.type === 'league'`）：另更新 `td{序号}.js`（入球时间，仍为 `jsData/matchResult/{season}/td{序号}.js`）。
  - **杯赛**（`config.type === 'cup'`）：**不**拉取 `td`。
  - 各请求间隔 `config.crawlDelayMs`；若赛程拉取失败则不再请求后续文件；若 l/bs/td 中某项失败会记录错误并继续尝试其余项。
- **可选**：`--standings` 仅打印小组积分榜 JSON。

```bash
node crawlers/scheduleCrawler.js
node crawlers/scheduleCrawler.js --standings
```

  npm：`npm run crawl:schedule:ucl` / `npm run crawl:schedule:acl2` / `npm run crawl:schedule:europa` / `npm run crawl:schedule:conference` / `npm run crawl:schedule:epl` / `npm run crawl:schedule:ligue1` / `npm run crawl:schedule:kleague` / `npm run crawl:schedule:aleague` / `npm run crawl:schedule:mls` / `npm run crawl:schedule:seriea`

### 4. `matchDataCrawler.js` — 单场 / 批量赛后数据（杯赛场景）

- **作用**：移动端赛后页，输出到 **`cup-analyzer/{当前 CUP 模块}/basicData/...`**（`matchInfo.json`、`lineup.json` 等），见 `config/index.js` 的 `paths.basicData`。

```bash
node crawlers/matchDataCrawler.js --match 12345678   # 单场（比赛序号）
node crawlers/matchDataCrawler.js group              # 批量小组赛
node crawlers/matchDataCrawler.js group 1            # 小组赛第 1 轮
```

npm：`npm run crawl:match`

### 4b. `postMatchDataCrawler.js` — 联赛 / 欧冠等通用赛后数据（推荐）

- **作用**：由 `backend-server/crawlerPostMatchData.js` 迁移，按赛程增量爬取已完赛场次，支持 `--round`、`--local`。
- **输出**：`cup-analyzer/{模块名}/basicData/{赛季目录}/round-{N}|{杯赛阶段ID}/{主队}_vs_{客队}/`。

```bash
npx cross-env CUP_ANALYZER_CUP=epl npm run crawl:post-match
npx cross-env CUP_ANALYZER_CUP=epl npm run crawl:post-match -- --round 26
npx cross-env CUP_ANALYZER_CUP=epl node crawlers/postMatchDataCrawler.js --local ./x.htm --match 2789380
```

npm：`npm run crawl:post-match`

### 4c. `matchStatisticsCrawler.js` — 球探分析页（交锋 / 近况 / 未来赛程 / 伤病）

- **作用**：拉取球探单场分析页 `analysis/{matchSerial}cn.htm`，解析并输出 **Markdown**（或 `--json`）。与 **`npm run generate:cycle-report`** 共用同一抓取与解析层（[`analyzers/matchStatisticsAnalyzer.js`](analyzers/matchStatisticsAnalyzer.js)），仅下游展示不同。
- **输入**：在 [`config/squadTarget.js`](config/squadTarget.js) 设置 `matchSerial`，或命令行 `--match <序号>`。
- **参数**：`--limit <n>` 限制各战绩表行数（默认与解析器 `MAX_MATCHES` 一致）；`--out <路径>` 写入文件（否则打印到 stdout）；`--json` 输出结构化 JSON。

```bash
npm run crawl:match-statistics
node crawlers/matchStatisticsCrawler.js --match 2789443 --limit 10
node crawlers/matchStatisticsCrawler.js --match 2789443 --json
node crawlers/matchStatisticsCrawler.js --out ./match-stat.md
```

npm：`npm run crawl:match-statistics`

### 5. `oddsCrawler.js` — 亚盘 / 欧赔

```bash
node crawlers/oddsCrawler.js 12345678
```

输出：`{当前模块}/basicData/odds/{比赛序号}.json`（`paths.basicData` 见 `config/index.js`）

---

## 处理器（`processors/`）

### 6. `squadProcessor.js` — 大名单 JSON → Markdown

- **输入**：`output/player_center/{球队序号}.json`
- **输出**：`{杯赛目录}/squad/group-X/{中文队名}.md`（表头含 **俱乐部**、**转会记录**；无俱乐部数据时显示 `-`）

```bash
node processors/squadProcessor.js
node processors/squadProcessor.js --team 744
```

npm：`npm run process:squad` / `npm run process:squad:one -- 744`

### 6b. `leagueSquadProcessor.js` — 俱乐部 `*-new.json` → 联赛 `squad/{队名}.md`

- **前置**：`npm run crawl:player-list`（若需 **转会记录** 列则 `npm run crawl:player-list:club`）、`npm run analyze:club-domestic`（生成 `output/player_center/{序号}-new.json`，分析器会从 `{序号}.json` 合并 `currentClub` / `recentTransfers`）。
- **输出**：`{联赛模块}/squad/{中文队名}.md`（平铺，无 `group-X/`；表含出场/首发/进球/助攻及 **转会记录** 列）。
- **环境**：`CUP_ANALYZER_CUP=epl|ligue1|aLeague|mls|serieA|championsLeague|afcChampionsLeagueTwo|europaLeague|uefaConferenceLeague|koreanKLeague` 等。Windows 下请先设置环境变量（见上文「Windows 与手动设置环境变量」），或使用：`npx cross-env CUP_ANALYZER_CUP=ligue1 node processors/leagueSquadProcessor.js`。

```bash
CUP_ANALYZER_CUP=epl node processors/leagueSquadProcessor.js
```

npm：`npm run process:league-squad`（运行前需已在本 shell 中导出 `CUP_ANALYZER_CUP`；Windows 请用上一节方式或 `npx cross-env ...`）

### 6c. `teamScheduleProcessor.js` — 刷新近期与未来赛程

在 `squadTarget.js` 设置目标球队及北京时间 `matchTime` 后执行：

```bash
npx cross-env CUP_ANALYZER_CUP=epl node processors/teamScheduleProcessor.js
```

每次执行都会请求懂球帝的球队当前赛季与最新赛程，再生成配置的 `matchTime` 之前最近 30 天内的全部完赛场次，以及之后未来 30 天内的全部比赛；完赛场次展示比分，画像 JSON 保存完赛比分、比赛身份及时间。接口失败会终止本次生成。`output/{球队序号}-schedule.json` 保存本次响应，不作为断网时的替代数据。赛程区块写入 `squad/`，并同步到已存在的 `squad-final/` 和 `teamProfile/`；对阵按实际主客顺序显示。时间间隔以配置的 `matchTime` 为基准。

### 7. `squadFinalInitializer.js` — 初选 `squad/` → 最终名单草稿 `squad-final/`

- **作用**：从 `{杯赛}/squad/` 复制到 `{杯赛}/squad-final/`。**世界杯**：插入待办注释并将标题改为「最终26人大名单（待确认）」；你在 `squad-final/` 中裁剪至恰好 26 人。**联赛 / 无小组积分榜的杯赛（如欧冠）**：平铺路径 `squad/{队名}.md` → `squad-final/{队名}.md`，插入「请审核并确认名单」TODO。**全赛事**：在 `## 统计摘要` 之前自动插入 **`## 伤停` / `## 伤疑`** 占位（若文件中尚无），供赛前填写当前伤停、伤疑名单（每行 `球衣号-姓名`）。
- **输出**：`config.paths.squadFinal`（世界杯为 `theWorldCup/squad-final/`）

```bash
node processors/squadFinalInitializer.js
node processors/squadFinalInitializer.js --team 744
```

npm：`npm run process:squad-final:init` / `npm run process:squad-final:init:one -- 744`

### 8. `teamProfileGenerator.js` — 球队画像

- **输入**：默认优先 `{杯赛}/squad-final/` 下 Markdown；若无或解析为空则回退 `output/player_center/{序号}.json`。`--source raw` 可强制仅用 JSON。
- **squad-final**：当成功从该文件解析名单时，会在写出画像后**回写**同文件中的「## 统计摘要」（与当前表格一致）。若 `squad-final` 中含已填写的 **`## 伤停` / `## 伤疑`**，画像「二、球队阵容」中会生成 **### 伤停 / ### 伤疑**（联赛带出场统计；世界杯/国家队为俱乐部+位置）。
- **输出**：`{赛事}/teamProfile/{球队英文目录}/{中文队名}.md`、`{球队英文目录}.json`，待补数据仅列在 MD 末尾；英文目录的空白使用下划线，世界杯保留 group-X 层级。

```bash
node processors/teamProfileGenerator.js
node processors/teamProfileGenerator.js --source raw
node processors/teamProfileGenerator.js --team 744
```

单独直接重生成画像时，先用同一球队目标刷新赛程，再运行画像命令；英超示例：

```bash
npx cross-env CUP_ANALYZER_CUP=epl node processors/teamScheduleProcessor.js
npx cross-env CUP_ANALYZER_CUP=epl node processors/teamProfileGenerator.js --team 744
```

npm：`npm run process:profile` / `npm run process:profile:one -- 744`

### 8a. `historyMatchGenerator.js` — 历史比赛画像

- **作用**：复用 `teamProfileGenerator.js` 的球队画像主体，并在「预测首发」下方插入 **### 每场比赛首发**。
- **真实首发来源**：优先读取 `{杯赛}/basicData/**/lineup.json`（由 `postMatchDataCrawler.js` 写入）；缺失时复用 `clubMatchAnalyzer.js` 抓取球探详情页即时解析阵型、首发、替补。可加 `--no-crawl` 只使用本地数据。
- **输出**：`{杯赛}/historyMatch/{队名}.md`；世界杯按小组输出到 `theWorldCup/historyMatch/group-X/{队名}.md`。

```bash
npx cross-env CUP_ANALYZER_CUP=theWorldCup node processors/historyMatchGenerator.js --team 819
```

npm：`npm run process:history-match` / `npm run process:history-match:one -- 819`

### 8b. `matchSquadGenerator.js` — 赛中大名单（单场双方）

- **作用**：读取双方 **`squad-final/{队名}.md`**（联赛平铺；世界杯为 `group-X/{队名}.md`），解析 **推荐首发、伤停、伤疑**，在 stdout 输出预测首发、预测替补、伤疑、伤停；**联赛类**另输出「落选」（替补为除首发/伤停/伤疑外出场数最高的 9 人）；**世界杯**替补为除首发与伤停外的全部球员，**不输出落选**。
- **环境**：需设置正确的 `CUP_ANALYZER_CUP`（`epl`、`ligue1`、`championsLeague`、`koreanKLeague`、`aLeague`、`mls`、`serieA`、`theWorldCup` 等）。

```bash
CUP_ANALYZER_CUP=epl node processors/matchSquadGenerator.js --home 19 --away 25
CUP_ANALYZER_CUP=theWorldCup node processors/matchSquadGenerator.js --home 744 --away 640
```

（Windows 下请用「Windows 与手动设置环境变量」中的写法，或对整行使用 `npx cross-env ...`。）

npm：`npm run generate:match-squad -- --home <主队序号> --away <客队序号>`（同样需要已设置 `CUP_ANALYZER_CUP`；Windows 建议先 `$env:CUP_ANALYZER_CUP=...` 再执行，或使用 `npx cross-env CUP_ANALYZER_CUP=epl npm run generate:match-squad -- --home 19 --away 25`）

### 9. `strategyAnalyzer.js` — 世界杯策略分析（出线 / 挑对手 / 默契球 / 疲劳）

```bash
node processors/strategyAnalyzer.js
```

---

## 分析器（`analyzers/`）

### 10. `clubMatchAnalyzer.js` — 俱乐部国内联赛出场分析

- **前置**：`match_center/s{联赛序号}.js`（见 [`match_center/README.md`](match_center/README.md)）、先跑 `playerListCrawler`、编辑 `config/squadTarget.js`。
- **输出**：`output/player_center/{teamSerial}-new.json`

```bash
node analyzers/clubMatchAnalyzer.js
```

npm：`npm run analyze:club-domestic`

---

## 共享说明

- **球员俱乐部扩展**：[`utils/playerDetailEnricher.js`](utils/playerDetailEnricher.js)（阵容页解析链接 → `player{serial}.js` → `nowTeamInfo` / `transferInfo`）。
- **URL 模板**：[`config/targets.js`](config/targets.js)（`teamLineupUrl`、`playerDataUrl`、`teamDetailUrl` 等）。
- **俱乐部分析目标**：[`config/squadTarget.js`](config/squadTarget.js)（`teamSerial`、`leagueSerial`、`roundSerial`、`isNation`、`matchByName` 等）。`isNation` 控制联赛(s/R\_\*)与杯赛(c/G\*)赛程格式；`matchByName` 控制球员按全名还是球衣号匹配（俱乐部杯赛本赛事渠道须 `isNation: true` 且 `matchByName: false`，详见 `squadTarget.js` 注释与各杯赛 `workflow.md`）。

---

## 工作流速查

**世界杯大名单 + Markdown**

1. `node crawlers/squadCrawler.js --with-club`（或单队 `node crawlers/squadCrawler.js --team 744`）
2. `node processors/squadProcessor.js` → `squad/`（初选）
3. `node processors/squadFinalInitializer.js` → 编辑 `squad-final/` 为最终 26 人
4. `node processors/teamProfileGenerator.js`（优先 `squad-final`）

**欧冠 / 英超单场赛前**

1. 编辑 `config/squadTarget.js`
2. `node crawlers/playerListCrawler.js --with-club`
3. `node analyzers/clubMatchAnalyzer.js`

**联赛：大名单 → 球队画像（英超 / 法甲 / 澳超 / 欧冠 / 韩K联等）**

1. 编辑 `config/squadTarget.js`（默认 `leagueSerial` 填**国内联赛**序号；若要用**本赛事**出场统计则设杯赛序号如 103，并 `isNation: true`、`matchByName: false`，见欧冠等 `workflow.md`）
2. `npm run crawl:player-list` → `npm run analyze:club-domestic`
3. `npm run process:league-squad`（需先在本终端设置 `CUP_ANALYZER_CUP`；Windows 见上文「Windows 与手动设置环境变量」）
4. `npm run process:squad-final:init:one -- <序号>`
5. 人工审核 `squad-final/{队名}.md`（维护 `## 伤停` / `## 伤疑`）
6. 设置 `CUP_ANALYZER_CUP` 后，先运行 `node processors/teamScheduleProcessor.js` 刷新当前球队赛程，再运行 `npm run process:profile:one -- <序号>`（Windows：英超两步都使用 `npx cross-env CUP_ANALYZER_CUP=epl`，法甲两步都使用 `npx cross-env CUP_ANALYZER_CUP=ligue1`）

**单场赛前大名单块（可选）**：设置 `CUP_ANALYZER_CUP` 后执行 `npm run generate:match-squad -- --home <序号> --away <序号>`（Windows 可用 `npx cross-env CUP_ANALYZER_CUP=epl npm run generate:match-squad -- --home <序号> --away <序号>`）

各模块步骤与路径见对应目录下 `workflow.md`。


### 存量画像与球队目录全量迁移

```bash
# 在 crawler-server 中执行，不联网
node processors/migrateTeamProfiles.js
```

逐赛事清点已有画像，迁移所有联赛存量文件，也兼容俱乐部杯赛和国家队小组目录。teamAgent 的英文目录空白同步改为下划线，保留配置内的原始英文队名。目录重名时报告冲突，不覆盖已有内容。

画像同时导出球员 JSON，保留 squad-final 表格全部原始列（sourceColumns）和统一字段，以及 appearances、starts、goals、assists。旧赛季名单按名单中的赛季标记，不强行写成当前赛季。无法取得资料时保留 MD，JSON 明确记录 missing 状态，不能补成0。

[output/profile-migration/README.md](output/profile-migration/README.md) 汇总逐队处理与缺失情况；原画像完整原文保存在 originals，非标准人工章节保留在新 MD。每队 MD 末尾列出具体球员、字段和源文件，不生成 missingData.json，也不向 JSON 写入待补提醒，补充后重新生成即可消除对应提醒。
