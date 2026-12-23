# 欧会杯杯赛工作流

当前赛季2026-2027，联赛阶段36支球队、每队6场，从联赛阶段正赛开始，包含后续淘汰赛。资格赛及其附加赛已从teamAgent采集和分析范围排除。

完整可执行流程见[teamAgent数据与赛后复盘工作流](teamAgent/workflow.md)。请依次执行数据准备、build、球队报告及本场复盘。

赛程数据为data/c2187.js；联赛/分组阶段及后续阶段键来自本地arrCupKind与G数组，不能套用R轮次。名单、赛季和ID以核验后的配置为准。球队画像及赛前阵容链路入口也见上述工作流的第五节。

## 六、从大名单到球队画像的完整命令链（可选）

本节生成赛前阵容和画像，与teamAgent单队config独立。先核对crawler-server/config/squadTarget.js：teamSerial为本队球探ID；leagueSlug用于读取对应模块data/config.json的映射；clubMatchAnalyzer的leagueSerial应为该队国内联赛序号，不能直接照抄本杯赛ID。CUP_ANALYZER_CUP负责把输出写到本杯赛模块。matchTime使用目标比赛北京时间，完整赛季保持一致。国内联赛ID与懂球帝ID必须从现有映射核实，缺少映射时停止此链路，不影响已有basicData复盘。

在crawler-server目录按顺序执行；下方球队ID取本地正赛arrTeam，运行前把squadTarget同步为该球队：

```bash
# 本地正赛示例：布莱顿，球探球队ID 60
npm run crawl:player-list
npm run analyze:club-domestic
npx cross-env CUP_ANALYZER_CUP=uefaConferenceLeague node processors/leagueSquadProcessor.js
npx cross-env CUP_ANALYZER_CUP=uefaConferenceLeague node processors/teamScheduleProcessor.js
npx cross-env CUP_ANALYZER_CUP=uefaConferenceLeague node processors/squadFinalInitializer.js --team 60
# 人工核对squad-final中的阵容，并维护伤停、伤疑；再生成画像
npx cross-env CUP_ANALYZER_CUP=uefaConferenceLeague node processors/teamProfileGenerator.js --team 60
```

不要自动覆盖用户维护的伤停备注，也不要用国内联赛统计代替本杯赛basicData。画像中的未来赛程以生成时matchTime为基准；更新后再运行球队赛程报告。

## 七、按比赛生成赛前报告

在 `crawler-server` 目录执行。各命令使用本场任意一方的球探球队序号和赛程中的北京时间。先生成主报告，再按顺序追加各节。生成球队侧的报告节时，分别传入主队和客队的序号。

```bash
npx cross-env CUP_ANALYZER_CUP=uefaConferenceLeague node processors/preMatchReportGenerator.js --team <球队序号> --time "<北京时间 YYYY-MM-DD HH:mm:ss>"
npx cross-env CUP_ANALYZER_CUP=uefaConferenceLeague node processors/asianOddsReportGenerator.js --team <球队序号> --time "<北京时间 YYYY-MM-DD HH:mm:ss>"
npx cross-env CUP_ANALYZER_CUP=uefaConferenceLeague node processors/oneXTwoOddsReportGenerator.js --team <球队序号> --time "<北京时间 YYYY-MM-DD HH:mm:ss>"
npx cross-env CUP_ANALYZER_CUP=uefaConferenceLeague node processors/overUnderReportGenerator.js --team <球队序号> --match-time "<北京时间 YYYY-MM-DD HH:mm:ss>"
npx cross-env CUP_ANALYZER_CUP=uefaConferenceLeague node processors/marketRankingsReportGenerator.js --team <球队序号> --match-time "<北京时间 YYYY-MM-DD HH:mm:ss>"
npx cross-env CUP_ANALYZER_CUP=uefaConferenceLeague node processors/matchStatisticsProcessor.js --team <球队序号> --match-time "<北京时间 YYYY-MM-DD HH:mm:ss>"
npx cross-env CUP_ANALYZER_CUP=uefaConferenceLeague node processors/leaguePointsRanking.js --team <球队序号> --match-time "<北京时间 YYYY-MM-DD HH:mm:ss>" # 杯赛积分比较榜（联赛阶段）
npx cross-env CUP_ANALYZER_CUP=uefaConferenceLeague node processors/sameTierOpponents.js --team <球队序号> --match-time "<北京时间 YYYY-MM-DD HH:mm:ss>" # 本队国内联赛同档次对手
npx cross-env CUP_ANALYZER_CUP=uefaConferenceLeague node processors/leagueBroadStrengthRanking.js --team <球队序号> --match-time "<北京时间 YYYY-MM-DD HH:mm:ss>" # 本队国内联赛广实
npx cross-env CUP_ANALYZER_CUP=uefaConferenceLeague node processors/leagueTeamOverview.js --team <球队序号> --match-time "<北京时间 YYYY-MM-DD HH:mm:ss>" # 本队国内联赛球队概览
npx cross-env CUP_ANALYZER_CUP=uefaConferenceLeague node processors/leaguePlayerComparison.js --team <球队序号> --match-time "<北京时间 YYYY-MM-DD HH:mm:ss>" # 主客队分别执行
npx cross-env CUP_ANALYZER_CUP=uefaConferenceLeague node processors/leagueLineupMatchups.js --team <球队序号> --match-time "<北京时间 YYYY-MM-DD HH:mm:ss>" # 双方对位，每场一次
npm run crawl:team-news -- --league uefaConferenceLeague --round G29095A --team "<中文队名>" --match-time "<北京时间 YYYY-MM-DD HH:mm:ss>" --side both
```

以上三项为必选步骤。新闻命令中的 `G29095A` 是本赛季联赛阶段示例，其他阶段用本场实际 G 键。新闻按运行时刻前 48 小时抓取，可用 `--start` 和 `--end` 指定北京时间，格式为 `YYYY-MM-DD HH:mm:ss`。主客队新闻独立写入报告目录的 `-home-news.md` 和 `-away-news.md`。

球员对比按球探球队 ID 和赛季定位各自国内联赛，按本队球衣号汇总杯赛开球前已完赛的联赛数据。杯赛预测首发仅提供号码、位置和顺序，完整球员资料取自国内联赛大名单。缺少一方联赛数据时只展示另一方对比，双方均缺时跳过两节。双方对比生成后再运行对位命令。先更新比赛 JSON，再重建 Markdown，末尾依次展示同位置球员对比和双方对位。

批处理 `node config/batchCupPreMatchReportGenerator.js` 按场去重，双方新闻独立执行。即使只配置一侧目标，也会检查两队国内联赛数据。

命令从 `data/c2187.js` 确定比赛及阶段。主客队写入 `report/<短赛季>/<G阶段键>/<主队>vs<客队>.json`，并从 JSON 重建同名 Markdown。同阶段出现同一主客队组合时，文件名加球探比赛 ID。

- 主报告读取本场两队的画像。亚盘、胜平负、大小球和比赛统计需要访问球探。盘路榜读取本地 `data/l2187.js` 和 `data/bs2187.js`。
- 积分比较榜只用本地赛程标记为联赛阶段的已完赛比赛，生成总榜、主场榜和客场榜。欧会杯当前统计阶段为 `G29095A`。资格赛、附加赛和淘汰赛均不计入。对淘汰赛场次生成报告时也沿用联赛阶段数据。旧赛前报告的积分节需分别为主客队重跑一次。
- 同档次、广实和球队概览按本场主客队各自的球探球队 ID 查找国内联赛来源。每条命令只更新 `--team` 对应的一侧，主客队都要生成时分别执行。各节注明来源联赛及赛季。找不到唯一联赛、赛季无法核实或缺少该项资料时，报告标为「缺失」并写明原因。
- 跨年国内联赛要求与杯赛赛季一致。按自然年举办的联赛按本场杯赛开球年份定位来源赛季。
- 同档次用本场杯赛澳彩初盘和主客场条件，筛选本队在杯赛开球前已完赛的国内联赛比赛。广实只引用本队在所属联赛的广实分、排名和档次。球队概览原文引用本队国内联赛概览。

### 批量生成杯赛赛前报告

在 `crawler-server` 目录先更新球队画像，再生成报告。主客队伤病栏直接展示画像中合并后的伤停和伤疑明细，每人一行。

```bash
node config/batchTeamProfileUpdater.js
node config/batchCupPreMatchReportGenerator.js
```

脚本从 `config/batchTeamProfileUpdater.js` 的 `targets` 读取杯赛球队。它用赛事、赛季、球队序号和开球时间核对本地赛程，并自动取得实际的 `G` 阶段键。每场比赛的主报告、赔率和比赛统计只执行一次，积分和国内联赛资料按已配置的主客队分别更新。失败会列在汇总中，其他比赛和可独立执行的球队继续处理。


## 球队记忆与双版本报告

按[足球记忆工作流](../crawler-server/memory/README.md)初始化全局 SQLite。生成赛前报告会检查本赛季跨赛事完赛资料，并分别输出普通版和同轮 personal/ 下的个人版。仅在普通 Markdown 手工调整预测阵容，回写后下次重建同步两版。赛后运行记忆 review 命令，或在下次赛前自动补查。资料不足与推理失败按报告标记处理。
