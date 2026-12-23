# 欧冠杯赛工作流

当前赛季2026-2027，从联赛/分组阶段正赛开始，包含后续淘汰赛。资格赛及其附加赛已从teamAgent采集和分析范围排除。

完整可执行流程见[teamAgent数据与赛后复盘工作流](teamAgent/workflow.md)。请依次执行数据准备、build、球队报告及本场复盘。

赛程数据为data/c103.js；联赛/分组阶段及后续阶段键来自本地arrCupKind与G数组，不能套用R轮次。名单、赛季和ID以核验后的配置为准。球队画像及赛前阵容链路入口也见上述工作流的第五节。

## 六、从大名单到球队画像的完整命令链（可选）

本节生成赛前阵容和画像，与teamAgent单队config独立。先核对crawler-server/config/squadTarget.js：teamSerial为本队球探ID；leagueSlug用于读取对应模块data/config.json的映射；clubMatchAnalyzer的leagueSerial应为该队国内联赛序号，不能直接照抄本杯赛ID。CUP_ANALYZER_CUP负责把输出写到本杯赛模块。matchTime使用目标比赛北京时间，完整赛季保持一致。国内联赛ID与懂球帝ID必须从现有映射核实，缺少映射时停止此链路，不影响已有basicData复盘。

在crawler-server目录按顺序执行；下方球队ID取本地正赛arrTeam，运行前把squadTarget同步为该球队：

```bash
# 本地正赛示例：阿森纳，球探球队ID 19
npm run crawl:player-list
npm run analyze:club-domestic
npx cross-env CUP_ANALYZER_CUP=championsLeague node processors/leagueSquadProcessor.js
npx cross-env CUP_ANALYZER_CUP=championsLeague node processors/teamScheduleProcessor.js
npx cross-env CUP_ANALYZER_CUP=championsLeague node processors/squadFinalInitializer.js --team 19
# 人工核对squad-final中的阵容，并维护伤停、伤疑；再生成画像
npx cross-env CUP_ANALYZER_CUP=championsLeague node processors/teamProfileGenerator.js --team 19
npx cross-env CUP_ANALYZER_CUP=championsLeague node processors/preMatchReportGenerator.js --season <赛季目录> --round <轮次> --home-profile <主队画像相对路径> --away-profile <客队画像相对路径> --update <home|away|both>
```

不要自动覆盖用户维护的伤停备注，也不要用国内联赛统计代替本杯赛basicData。画像中的未来赛程以生成时matchTime为基准；更新后再运行球队赛程报告。

## 七、按比赛生成赛前报告

在 `crawler-server` 目录执行。各命令使用本场任意一方的球探球队序号和赛程中的北京时间。先生成主报告，再按顺序追加各节。生成球队侧的报告节时，分别传入主队和客队的序号。

```bash
npx cross-env CUP_ANALYZER_CUP=championsLeague node processors/preMatchReportGenerator.js --team <球队序号> --time "<北京时间 YYYY-MM-DD HH:mm:ss>"
npx cross-env CUP_ANALYZER_CUP=championsLeague node processors/asianOddsReportGenerator.js --team <球队序号> --time "<北京时间 YYYY-MM-DD HH:mm:ss>"
npx cross-env CUP_ANALYZER_CUP=championsLeague node processors/oneXTwoOddsReportGenerator.js --team <球队序号> --time "<北京时间 YYYY-MM-DD HH:mm:ss>"
npx cross-env CUP_ANALYZER_CUP=championsLeague node processors/overUnderReportGenerator.js --team <球队序号> --match-time "<北京时间 YYYY-MM-DD HH:mm:ss>"
npx cross-env CUP_ANALYZER_CUP=championsLeague node processors/marketRankingsReportGenerator.js --team <球队序号> --match-time "<北京时间 YYYY-MM-DD HH:mm:ss>"
npx cross-env CUP_ANALYZER_CUP=championsLeague node processors/matchStatisticsProcessor.js --team <球队序号> --match-time "<北京时间 YYYY-MM-DD HH:mm:ss>"
npx cross-env CUP_ANALYZER_CUP=championsLeague node processors/leaguePointsRanking.js --team <球队序号> --match-time "<北京时间 YYYY-MM-DD HH:mm:ss>" # 杯赛积分比较榜（联赛阶段）
npx cross-env CUP_ANALYZER_CUP=championsLeague node processors/sameTierOpponents.js --team <球队序号> --match-time "<北京时间 YYYY-MM-DD HH:mm:ss>" # 本队国内联赛同档次对手
npx cross-env CUP_ANALYZER_CUP=championsLeague node processors/leagueBroadStrengthRanking.js --team <球队序号> --match-time "<北京时间 YYYY-MM-DD HH:mm:ss>" # 本队国内联赛广实
npx cross-env CUP_ANALYZER_CUP=championsLeague node processors/leagueTeamOverview.js --team <球队序号> --match-time "<北京时间 YYYY-MM-DD HH:mm:ss>" # 本队国内联赛球队概览
npx cross-env CUP_ANALYZER_CUP=championsLeague node processors/leaguePlayerComparison.js --team <球队序号> --match-time "<北京时间 YYYY-MM-DD HH:mm:ss>" # 主客队分别执行
npx cross-env CUP_ANALYZER_CUP=championsLeague node processors/leagueLineupMatchups.js --team <球队序号> --match-time "<北京时间 YYYY-MM-DD HH:mm:ss>" # 双方对位，每场一次
npm run crawl:team-news -- --league championsLeague --round G29090A --team "<中文队名>" --match-time "<北京时间 YYYY-MM-DD HH:mm:ss>" --side both
```

以上三项为必选步骤。新闻命令中的 `G29090A` 是本赛季联赛阶段示例，其他阶段用本场实际 G 键。新闻按运行时刻前 48 小时抓取，可用 `--start` 和 `--end` 指定北京时间，格式为 `YYYY-MM-DD HH:mm:ss`。主客队新闻独立写入报告目录的 `-home-news.md` 和 `-away-news.md`。

球员对比按球探球队 ID 和赛季定位各自国内联赛，按本队球衣号汇总杯赛开球前已完赛的联赛数据。杯赛预测首发仅提供号码、位置和顺序，完整球员资料取自国内联赛大名单。缺少一方联赛数据时只展示另一方对比，双方均缺时跳过两节。双方对比生成后再运行对位命令。先更新比赛 JSON，再重建 Markdown，末尾依次展示同位置球员对比和双方对位。

批处理 `node config/batchCupPreMatchReportGenerator.js` 按场去重，双方新闻独立执行。即使只配置一侧目标，也会检查两队国内联赛数据。


## 球队记忆与双版本报告

按[足球记忆工作流](../crawler-server/memory/README.md)初始化全局 SQLite。生成赛前报告会检查本赛季跨赛事完赛资料，并分别输出普通版和同轮 personal/ 下的个人版。仅在普通 Markdown 手工调整预测阵容，回写后下次重建同步两版。赛后运行记忆 review 命令，或在下次赛前自动补查。资料不足与推理失败按报告标记处理。
