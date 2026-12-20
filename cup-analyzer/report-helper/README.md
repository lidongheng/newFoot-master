# report-helper

四个命令都可追加 `--time-start '2026-12-21 00:30:00' --time-end '2026-12-21 23:59:59'`，按报告 JSON 顶层的 `time` 筛选，包含起止时刻。可只传一端。筛选时缺少报告或时间无效的比赛保留在缺失清单中，不参与统计。

使用 Node.js 20.19 或更高版本。从 `cup-analyzer` 根目录运行：

```powershell
node report-helper/bin/cli.js intenseSchdule --rounds 'epl:16,laLiga:17,serieA:16,bundesliga:14' --time-start '2026-12-20 18:00:00' --time-end '2026-12-21 06:00:00'
node report-helper/bin/cli.js specificPlate --rounds 'epl:16,laLiga:17,serieA:16,bundesliga:14' --time-start '2026-12-20 18:00:00' --time-end '2026-12-21 06:00:00'
node report-helper/bin/cli.js goodTeams --rounds 'epl:16,laLiga:17,serieA:16,bundesliga:14' --time-start '2026-12-20 18:00:00' --time-end '2026-12-21 06:00:00'
node report-helper/bin/cli.js injuries --rounds 'epl:16,laLiga:17,serieA:16,bundesliga:14' --time-start '2026-12-20 18:00:00' --time-end '2026-12-21 06:00:00'
node report-helper/bin/cli.js injuries --rounds 'epl:16,championsLeague:G29090A,uefaConferenceLeague:G29095A'
```

在 `report-helper` 目录通过 `npm link` 安装命令后，也可以直接运行 `report-helper goodTeams --rounds ...` 或 `report-helper injuries --rounds ...`。

## intenseSchdule 密集赛程

只生成 `crawler-server/analyzers/intenseSchdule-YYYY-MM-DD.md`，文件日期按北京时间计算。使用 `teamProfile` 中 `futureSchedule` 的各项赛事，核对球队、懂球帝本场 ID 和时间。档案已切换轮次或资料无效时列入缺失项。

按 UTC+0 日期计算，首尾两天都计入。只考察包含本场的连续比赛，本场可在任意位置。按 6 天内 3 场、10 天内 4 场、7 天内 3 场、11 天内 4 场依次筛选。每队只列在首个命中的组，组内选实际天数最少、同天数开始最早的一段。逐场按 UTC 开球时间升序显示，加粗本场。

## specificPlate 初盘与主客场战绩

只生成 `crawler-server/analyzers/specificPlate-YYYY-MM-DD.md`，日期按北京时间计算。读取赛前报告中 Crown 的 `initial.line` 和球探 `matchStatistics`。按所有赛事的实际比分，从最近的主队主场、客队客场分别往前统计，连续至少 3 场且任意一侧符合即可。平局计入不胜和不败，打断连胜和连败。

| 规则 | 初盘 | 主队主场 | 或客队客场 |
| --- | --- | --- | --- |
| ① | 平手 | 不胜 | 不胜 |
| ② | 主让一球 | 不胜 | 连胜 |
| ③ | 主受让一球 | 不败 | 不胜 |
| ④ | 平手 | 连胜 | 连胜 |
| ⑤ | 主让一球 | 连胜 | 不胜 |
| ⑥ | 主受让一球 | 连败 | 连胜 |

每场合并展示全部命中规则。战绩达到样本边界时标注“至少”。缺初盘或对应场地的连续战绩不足 3 场时单列缺失原因，另一侧已命中仍保留比赛。

## goodTeams 球队指标对比

仅接受联赛数字轮次，每个联赛指定一次。按北京时间在 `crawler-server/analyzers/` 生成 `goodTeams-YYYY-MM-DD.md` 和同名 HTML。同日重跑更新当天报告。HTML 依赖仓库的 `shared-assets`，可在原目录打开。

从对应轮次赛前 JSON 分别读取主客队的 `blackHorseIndex.row.黑马指数` 和 `teamOverview` 中的实际进球与预期进球差值。全场亚盘赢率、大球率使用 `marketRankings` 中对应一方的 `asianHandicap.total.winRate`、`overUnder.total.overRate`。

两份报表均按黑马指数原值降序，显示为百分比。HTML 点击四项指标表头可切换升降序。缺失指标显示为「—」，按该列排序时始终置底。整场缺报告的比赛列在缺失项中。

## injuries 球队伤病排名

命令在 `crawler-server/analyzers/` 同时生成 `injuries-YYYY-MM-DD.md` 和同名 HTML，终端打印两个路径。日期按北京时间计算，同一天再次执行会更新当天的报告。HTML 相对引用仓库的 `shared-assets`，可在原目录直接打开，点击伤停人数或六项合计的表头按数值排序。

两份报告均从当前赛事的 `teamProfile` 按球队 ID 定位档案，按姓名匹配球员，同名时用球衣号区分。出场、首发、进球、助攻、能力值和身价（万）分别累加，重跑历史轮次时使用最新档案。未匹配或缺失的字段按 0 累加，括号表示该项有效人数/伤停人数，明确记录的 0 计为有效。数据完整时省略括号。

每个赛事指定一次。默认赛季由本地赛程提供，数字轮次在赛程文件缺失时使用该赛事配置中的默认赛季。联赛使用数字轮次，例如 `epl:16`，读取 `epl/report/26-27/round-16/`。杯赛使用 `c*.js` 的 `jh` 阶段键，例如 `uefaConferenceLeague:G29095A`，按该键下的比赛 ID 读取 `uefaConferenceLeague/report/26-27/G29095A/`。已有数字轮次目录的杯赛报告也可按该阶段的比赛 ID 匹配。杯赛兼容 `26-27` 和 `2026-2027` 两种赛季目录写法。

- 「报告覆盖」记录每轮应有比赛数及已读取报告数。若赛程没有完整对阵清单，应有场次显示为「未知」，已有报告仍参与排名。
- 「伤停排名」只统计伤停和停赛，排除伤疑。人数相同时沿用输入赛事和赛程的顺序。
- 「缺失项」列出缺少报告、无法核对完整对阵或缺少结构化伤停数据的情况。同一球队有多场可排名的比赛时，列出比赛 ID。已确认的空列表计为 `0`。

人数来自赛前报告 JSON 的 `homeTeam.injuries` 和 `awayTeam.injuries`。两队名单使用懂球帝比赛接口返回的 `sideline`，按球员 ID 去重，`待定` 计为伤疑。球队画像中的原有展示文字继续显示在报告里。

需要重新生成赛前报告时，在 `crawler-server` 中为每场比赛任选主客一支球队，传入球探球队序号和北京时间：

```powershell
npx cross-env CUP_ANALYZER_CUP=epl node processors/preMatchReportGenerator.js --team 384 --time '2026-12-15 04:00:00'
npx cross-env CUP_ANALYZER_CUP=championsLeague node processors/preMatchReportGenerator.js --team 107 --time '2026-12-09 01:45:00'
```

杯赛生成器会从 `c*.js` 定位比赛，使用对应的 `jh` 键作为目录名和 JSON 的 `round` 值。生成器从双方球队画像的结构化赛程核对懂球帝比赛 ID。缺少对应赛程记录或接口数据时，报告会列出缺项。
