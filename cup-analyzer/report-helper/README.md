# report-helper

使用 Node.js 20.19 或更高版本。从 `cup-analyzer` 根目录运行：

```powershell
node report-helper/bin/cli.js injuries --rounds 'epl:16,laLiga:17,serieA:16,bundesliga:14'
node report-helper/bin/cli.js injuries --rounds 'epl:16,championsLeague:G29090A,uefaConferenceLeague:G29095A'
```

在 `report-helper` 目录通过 `npm link` 安装命令后，也可以直接运行 `report-helper injuries --rounds ...`。

每个赛事指定一次。默认赛季由本地赛程提供，数字轮次在赛程文件缺失时使用该赛事配置中的默认赛季。联赛使用数字轮次，例如 `epl:16`，读取 `epl/report/26-27/round-16/`。杯赛使用 `c*.js` 的 `jh` 阶段键，例如 `uefaConferenceLeague:G29095A`，按该键下的比赛 ID 读取 `uefaConferenceLeague/report/26-27/G29095A/`。已有数字轮次目录的杯赛报告也可按该阶段的比赛 ID 匹配。杯赛兼容 `26-27` 和 `2026-2027` 两种赛季目录写法。

- `rounds` 记录每轮应有比赛数及已匹配报告数。若赛程没有该数字轮次的完整对阵清单，`expectedMatches` 为 `null`，仍按该轮已有报告排名。
- `ranking` 按 `injuryCount` 从高到低排列，每队一条，`doubtfulCount` 单列。同分时沿用输入赛事和赛程的顺序。
- `missing` 列出缺少报告、无法核对完整对阵或缺少结构化伤停及伤疑数据的情况。同一球队有多场可排名的比赛时，列出比赛 ID，以免任意选取一场。已确认的空列表计为 `0`，缺少伤疑数据时该列为 `null`。

人数来自赛前报告 JSON 的 `homeTeam.injuries` 和 `awayTeam.injuries`。两队名单使用懂球帝比赛接口返回的 `sideline`，按球员 ID 去重，`待定` 计为伤疑。球队画像中的原有展示文字继续显示在报告里。

需要重新生成赛前报告时，在 `crawler-server` 中为每场比赛任选主客一支球队，传入球探球队序号和北京时间：

```powershell
npx cross-env CUP_ANALYZER_CUP=epl node processors/preMatchReportGenerator.js --team 384 --time '2026-12-15 04:00:00'
npx cross-env CUP_ANALYZER_CUP=championsLeague node processors/preMatchReportGenerator.js --team 107 --time '2026-12-09 01:45:00'
```

杯赛生成器会从 `c*.js` 定位比赛，使用对应的 `jh` 键作为目录名和 JSON 的 `round` 值。生成器从双方球队画像的结构化赛程核对懂球帝比赛 ID。对该轮次缺少对应的赛程记录或接口未提供数据时，CLI 会在 `missing` 中列出缺项。
