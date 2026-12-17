# 竞彩开售比对

需要 Node.js 18.17 或更高版本。从 `cup-analyzer` 目录运行：

```powershell
node crawler-server/processors/jingcai.js
node crawler-server/processors/jingcai.js --date 20261206
node crawler-server/processors/jingcai.js --date 20261206 --leagues epl,serieA
node crawler-server/processors/jingcai.js --date 20261208 --leagues championsLeague
node crawler-server/processors/jingcai.js --leagues uefaConferenceLeague
```

默认四大联赛、欧冠和欧协联：`epl,bundesliga,laLiga,serieA,championsLeague,uefaConferenceLeague`。日期参数为 `YYYYMMDD`，窗口为北京时间指定日11:00至次日11:00，左闭右开。不指定日期时，11点前属于前一天窗口。

报告生成于 `analyzers/YYYY-MM-DD-jingcai.md`。同日期再次运行会在成功生成后替换报告，文件名不区分所选联赛。结果反映抓取时的销售状态；官方当前销售列表未覆盖指定日期时直接报错，不还原历史销售。

`config/jingcaiMap.js` 对应竞彩网 `leagueId` 与本地文件夹。球队配置使用各联赛 `data/config.json` 的 `team.*.jingcaiName`，对应官方完整队名，经 `qiutanSerial` 对接本地赛程。缺失名称不会自动使用其他名称匹配。

欧冠使用 `championsLeague/data/c103.js`，中国竞彩网编号69、澳客编号7。依照 `mainStageOnly` 配置，使用现有 `mainStageSchedule` 筛选正赛球队及阶段，再校验36支球队名称映射。排除资格赛，包含正赛联赛阶段及后续淘汰赛；两回合比赛递归读取并按比赛ID去重，不读取积分统计数组。欧冠参与全部开售、单关和异常让球检查。

欧协联使用 `uefaConferenceLeague/data/c2187.js`，中国竞彩网编号1033103、澳客编号2598。与欧冠使用同一套正赛阶段筛选逻辑，包含联赛阶段和后续淘汰赛。已配置2026-2027赛季36支正赛球队的官方队名。

胜平负使用 `HAD`，让球胜平负使用 `HHAD`。结合赛事 `sellStatus` 和玩法 `cbtValue`、`cbtSingle`、`cbtAllUp` 分别判断未开售、暂停销售、待开售、单关和仅过关开售。比赛未出现在官方列表、玩法未开放分开标明。

映射不完整、时间不一致、官方记录在本地未匹配时，报告标注待核对和结果不完整。本地非零比赛状态单独列示，不直接判断为未开售；已经开球而未出现在当前销售列表的比赛也只列待核对。报告赛季读取赛程文件元数据，不刷新原赛程。

## 澳客让球数检查

新增“异常让球胜平负”章节，数据仅取自 <https://www.okooo.com/jingcai/>，原有开售与单关检查仍使用中国竞彩网。

只检查澳客竞彩让球数绝对值大于1的比赛，与本地赛程记录下标10比较。本地正数表示主让，竞彩负数表示主让，差值为 `-澳客竞彩让球数 - 本地亚盘让球数`；差值不为0即列出。例如本地1.75、澳客-2，差值0.25；本地2、澳客-2不列出。竞彩±1球不参与检查。

澳客页面使用GB18030解码，取 `data-rq` 的让球数、`data-ordercn` 的竞彩编号和 `.shijian` 的完整开球时间，通过赛事、编号和开球时间对接已匹配的本地比赛，不使用球队简称模糊匹配。

本地盘口缺失、记录缺失或重复、对应关系冲突均列入待核对。澳客抓取或解析失败时，保留原有检查结果，新增检查标注“未完成”，整份报告标注不完整，不显示“无异常”。

## 官方来源及名称核验

- 页面：<https://www.sporttery.cn/jc/zqszsc/>
- 当前销售列表：<https://webapi.sporttery.cn/gateway/uniform/football/getMatchListV1.qry?clientCode=3001>
- 页面玩法判断：<https://static.sporttery.cn/res_1_0/jcw/default/jc/szsc/jc_szsc_gz.js>
- 联赛资料：<https://www.sporttery.cn/zqlszl/>

2026-12-06 已通过官方 `league/getLeagueListV1.qry` 获取2026/2027赛季，通过 `league/getTablesV2.qry?seasonId=...&uniformLeagueId=...` 获取球队列表，再以 `team/getTeamInfoV1.qry?uniformTeamId=...` 的 `allCnName` 核验全部78条 `jingcaiName`：英超20、德甲18、西甲20、意甲20，名称集合完全一致。这些接口均位于 `https://webapi.sporttery.cn/gateway/uniform/football/`。

2026-12-08 使用相同官方资料接口核验欧冠2026/2027赛季（`uniformLeagueId=30`、`seasonId=15574`）正赛36支球队的 `allCnName`，补充欧冠配置的36条 `jingcaiName`，保留原有球队字段。

## 验证

```powershell
node --test crawler-server/tests/jingcai.test.js crawler-server/tests/jingcaiHandicap.test.js
```

测试涵盖日期边界、参数、78支球队映射完整性、杯赛嵌套结构、去重、玩法分类、匹配异常以及请求/数据失败时保留旧报告。接口抓取与本地逻辑测试分开验证。
