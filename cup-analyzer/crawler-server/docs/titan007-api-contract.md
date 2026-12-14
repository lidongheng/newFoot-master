# 球探网 API 契约核验记录

最后核验：2026-12-14。本文按 `crawler-server` 当前代码记录球探网请求、解析入口和响应字段，并记录本次在线核验的边界。球探网这里既有静态 JavaScript 数据文件，也有 HTML 页面和 JSON 接口；下文的“接口”按项目实际 HTTP 请求统一称呼，不表示它们都是正式公开 API。

## 范围与证据口径

主要代码入口：

- `config/targets.js`、`utils/http.js`：URL、请求头和请求策略。
- `crawlers/scheduleCrawler.js`、`crawlers/squadCrawler.js`、`utils/playerDetailEnricher.js`：赛程、球队名单和球员资料。
- `crawlers/matchDataCrawler.js`、`crawlers/postMatchDataCrawler.js`、`crawlers/matchStatisticsCrawler.js`、`analyzers/matchStatisticsAnalyzer.js`：赛后数据和比赛分析页。
- `analyzers/clubMatchAnalyzer.js`：`bf.titan007.com` 比赛详情页。
- `utils/jingcaiKelly.js`：竞彩官方初盘凯利数据和本机认证 Cookie 读取。
- `utils/asianOdds.js`、`processors/asianOddsReportGenerator.js`、`processors/preMatchReportGenerator.js`：VIP 亚盘抓取、筛选、报告 JSON 更新和 Markdown 排版。
- `processors/oneXTwoOddsReportGenerator.js`：按当前联赛赛程定位比赛，合并多家公司胜平负历史。

“代码契约”只说明当前实现实际发送的 URL、请求头和读取的字段，不代表站点完整 schema。“实时核验”须有本次请求实际收到的 HTTP 响应及结构检查；连接被环境阻断时不记为接口错误或站点不可用。未通过代码读取的响应字段不作推断。

## 请求策略

### `zq.titan007.com`

`utils/http.js` 的 `fetchZqBuffer()` 对 `zq.titan007.com` 先请求 HTTPS；只有传输层错误才回退 HTTP，收到 HTTP 响应（包括错误状态）不会触发 HTTP 回退。请求超时 15 秒，axios 配置 4 次重试；明确的 4xx（429 除外）不重试。静态 `/jsData/` 使用脚本子资源请求头，其余页面使用文档导航请求头。`version` 查询参数由 `config/targets.js` 生成为本地时间 `YYYYMMDDHH`。

项目 axios 默认会设置浏览器 User-Agent、Accept、语言和一个统计用途的 `Hm_lvt/Hm_lpvt` Cookie；代码没有把它当作登录凭据。Referer 按当前赛事页、球队页或球员页传入。

### 移动端与比赛详情子域

`m.titan007.com` 的赛后总结请求使用 `Host: m.titan007.com`，Referer 指向对应比赛的移动端分析页。不能把桌面端 `zq.titan007.com` 的 Host 头带到移动端接口，否则可能遇到 TLS SNI/Host 不匹配。`bf.titan007.com` 请求另带该子域的 Referer。

### 竞彩凯利接口

`utils/jingcaiKelly.js` 只请求 HTTPS 的 `1x2.titan007.com` 和 `1x2d.titan007.com`，超时 20 秒且禁止自动重定向。请求使用本机 `%LOCALAPPDATA%\\cup-analyzer\\titan007.cookie` 中的认证 Cookie；不得把 Cookie 值写入文档、日志或提交记录。该链路有登录态要求，和无需该文件的常规赛程、比赛分析请求分开记录。

### VIP 亚盘公司详情页

`utils/asianOdds.js` 用 `axios` 请求 `vip.titan007.com`，超时 20 秒并禁止自动重定向；使用 `utils/jingcaiKelly.js::readCookie()` 读取本机 Cookie，Referer 按当前赛事配置生成。请求头以浏览器文档导航头为准。请求直接使用本地 axios，不经过会改写 Cookie 的公共请求服务。

请求头包含 `Accept`、`Accept-Language`、`Cache-Control`、`Priority`、`Referer`、`Sec-CH-UA*`、`Sec-Fetch-*`、`Upgrade-Insecure-Requests` 和 Chrome `User-Agent`。`Host` 由 `fetch` 按请求 URL 生成。Cookie 只发送到已校验的 VIP HTTPS URL；响应不跟随重定向。

报告入口为 `processors/asianOddsReportGenerator.js --team <球队序号> --time <北京时间>`。脚本从本地已登记联赛 `s*.js` 赛程中唯一定位比赛；缺少主报告 JSON 时先调用 `preMatchReportGenerator.js` 生成底稿，再更新 JSON 并完整重建 Markdown。

## 当前接入接口

| 用途 | 请求 URL | 项目读取/校验内容 | 认证与核验状态 |
| --- | --- | --- | --- |
| 球队名单及详情 | `GET https://zq.titan007.com/jsData/teamInfo/teamDetail/tdl{teamSerial}.js?version={YYYYMMDDHH}` | JS 全局变量 `goalkeeper`、`rearguard`、`midfielder`、`vanguard`、`lineupDetail`。球员组行读取号码 `item[1]`、姓名 `item[2]`；详情行读取球员序号 `row[0]`、姓名 `row[2]`、位置 `row[8]`，并在名单解析中读取出生日期、身高、体重、国籍、身价等列。 | 代码未加认证 Cookie；本次实时请求未完成，见“本次核验结果”。 |
| 杯赛/联赛赛程 | `GET https://zq.titan007.com/jsData/matchResult/{season}/{fileId}.js?version={YYYYMMDDHH}`，如 `c103.js`、`s36.js`、`s15_313.js` | JS 数据文件中的 `arrCup` 或 `arrLeague`、`arrTeam`、`jh`。抓取器核对赛事序号、赛季和非空球队表后才覆盖本地文件。下游比赛记录按项目现有赛程数组约定读取比赛序号、状态、主客队 ID 和比分。 | 代码未加认证 Cookie；本次实时请求未完成。 |
| 亚盘盘路 | `GET https://zq.titan007.com/jsData/letGoal/{season}/l{serial}.js?version={YYYYMMDDHH}` | 下载并按原始 JS 文件保存为 `l{serial}.js`，供项目后续数据处理使用。 | 代码未加认证 Cookie；本次实时请求未完成。 |
| 大小球盘路 | `GET https://zq.titan007.com/jsData/bigSmall/{season}/bs{serial}.js?version={YYYYMMDDHH}` | 下载并按原始 JS 文件保存为 `bs{serial}.js`，供项目后续数据处理使用。 | 代码未加认证 Cookie；本次实时请求未完成。 |
| 联赛入球时间分布 | `GET https://zq.titan007.com/jsData/matchResult/{season}/td{serial}.js?version={YYYYMMDDHH}`；部分配置使用 `https://zq.titan007.com/jsData/timeDistri/{season}/td{serial}.js` | 下载并按原始 JS 文件保存为 `td{serial}.js`。仅联赛流程请求；杯赛流程不请求。 | 代码未加认证 Cookie；本次实时请求未完成。 |
| 球队阵容页 | `GET https://zq.titan007.com/cn/team/lineup/{teamSerial}.html` | 解析指向 `/cn/team/player/{teamSerial}/{playerSerial}.html` 的球员链接，得到球员姓名与球探球员序号的映射。 | 代码未加认证 Cookie；本次实时请求未完成。 |
| 球员资料 JS | `GET https://zq.titan007.com/jsData/playerInfo/player{playerSerial}.js?version={YYYYMMDDHH}` | 在 JS sandbox 中读取 `nowTeamInfo`、`transferInfo`；提取当前俱乐部和转会列表。转会行至少读取赛季、转会日期、来源、去向、费用和类型码。 | 代码未加认证 Cookie；本次实时请求未完成。 |
| 球员资料 HTML（仅 JS 404 时） | `GET http://zq.titan007.com/cn/team/player/{teamSerial}/{playerSerial}.html` | 读取 `#nowTeamDiv` 当前俱乐部和 `#TransferDiv` 转会表。只有球员 JS 返回 404 且有球队序号时进入该分支。 | 条件回退；本次实时请求未完成。 |
| 移动端比赛分析及赛后数据 | `GET https://m.titan007.com/Analy/ShiJian/{matchSerial}.htm` | 从 HTML 嵌入的 `var jsonData` 解析 `info.id/homeName/awayName/stateCode`、`events.eventList`、`conerEvent`、`techStat.itemList/firstHalfList/secondHalfList`、`lastTechStat/last5TechStat/last3TechStat`、`lineup`、`playerTech`、`jsq.jsqList`。生成比赛信息、事件、技术统计、阵容、球员统计和进球概率文件。 | 页面请求使用移动端 Referer/Host；本次实时请求未完成。 |
| 移动端赛后总结 | `GET https://m.titan007.com/Common/CommonInterface.ashx?type=18&scheid={matchSerial}&lang=` | 读取 JSON 响应的 `content`，将其中 HTML 段落 `<p>` 文本合并为总结。赛后分析页面已有总结时优先使用页面内容，此接口作为补充。 | 使用移动端 Referer/Host；本次实时请求未完成。 |
| 比赛分析、交锋、伤病页 | `GET https://zq.titan007.com/analysis/{matchSerial}cn.htm` | 从 HTML 读取页面标题、`v_data`、`h_data`、`a_data` 和初盘赔率表；从 `#porlet_21` 的表格读取历史伤病球员及原因。输出球队身份、交锋、双方近期赛果、未来赛程和页面列出的伤病信息。 | 页面抓取代码带对应 Host/Referer；本次实时请求未完成。 |
| VIP 亚盘公司详情页 | `GET https://vip.titan007.com/changeDetail/handicap.aspx?id={matchId}&companyID={companyId}&l=0`；公司 ID `1` 澳彩、`3` Crown、`8` bet365、`48`香港马会 | 校验 HTTPS VIP 地址、比赛 ID、公司 ID 和 `l=0`。历史表头读取 `盘`、`变化时间`、`状态`；盘口两侧单元格分别为主队水位和客队水位。按详情页倒序记录读取状态为 `即` 或 `早` 的赛前记录，排除状态 `滚`；首条有效赛前记录作为即时盘，末条有效赛前记录作为初盘。展示盘口保留原文字，数值线按主队视角解析，`受让`记负值供 Crown 升退盘比较。只有初盘和即时盘完整的公司进入报告。 | 使用本机球探认证 Cookie。相同详情页路径的其他比赛页面已读到这些表头和状态；目标比赛 `3003994` 的四个链接尚未从当前网络环境验证。 |
| 比赛阵容/技术详情 | `GET http://bf.titan007.com/detail/{matchSerial}cn.htm` | 读取 `.home a`、`.guest a` 的两队名称和球队 ID；从 `#matchBox2` 和比赛内容区解析阵型、首发球员、球衣号及事件。 | 本次实时请求未完成。 |
| 竞彩官方胜平负列表 | `GET https://1x2.titan007.com/oddslist/{matchId}.htm` | 从页面脚本标签中要求恰好一个来源为 `1x2d.titan007.com/{matchId}.js` 的数据脚本。 | 需要本机认证 Cookie；本次未发起带凭据请求。 |
| 竞彩比赛数据脚本 | `GET https://1x2d.titan007.com/{matchId}.js` | 校验 `ScheduleID`、`hometeamID`、`guestteamID`、开球时间，并解析唯一 `game` 数组中的官方公司记录（company ID `1129`），取得记录 ID。 | 需要本机认证 Cookie；本次未发起带凭据请求。 |
| 竞彩官方凯利历史详情 | `GET https://1x2.titan007.com/OddsHistory.aspx?id={recordId}&sid={matchId}&cid=1129&l=0` | 校验主客队和凯利表；要求唯一 `(初盘)` 行，读取主胜、平局、客胜凯利值和初盘时间。 | 需要本机认证 Cookie；本次未发起带凭据请求。 |
| 多家公司胜平负记录映射 | `GET https://1x2d.titan007.com/{matchId}.js` | 新脚本解析 `game` 数组中以 `|` 分隔的公司行，按 `row[0]` 匹配 `1129`、`281`、`80`、`432`、`115`、`82`、`81`、`545`，取 `row[1]` 作为历史记录 ID、`row[2]` 作为公司名；要求每家恰好一行且 27 列。此映射依据当前代码读取约定，尚未用多家公司实时响应核验。 | 需要本机认证 Cookie；本次未发起带凭据请求。 |
| 多家公司胜平负历史 | `GET https://1x2.titan007.com/OddsHistory.aspx?id={recordId}&sid={matchId}&cid={companyId}&l=0` | 新脚本要求 `#odds` 标题、主队/和局/客队表头和 11 列历史记录；读取赔率列 `0–2`、凯利列 `7–9`、变化时间列 `10`，按最早和最晚记录生成初盘、即时盘。时间戳相同时按页面顺序处理：最后一行作初盘、第一行作即时盘。时间只有月日时，按开球时间处理跨年排序。字段布局沿用现有 `parseInitial()` 的 1129 历史表读取方式，其他公司尚未实时核验。 | 需要本机认证 Cookie；本次未发起带凭据请求。 |

## 胜平负报告脚本

`processors/oneXTwoOddsReportGenerator.js` 接受 `--team <球队序号>` 和 `--time <北京时间>`，在当前联赛的 `s` 赛程中查找唯一比赛，并从命中的 `R_N` 键确定报告轮次。输出合并到同名 JSON，再由 `preMatchReportGenerator.js::renderMarkdown()` 从完整 JSON 重建 Markdown；单家公司失败会写入 `oneXTwoOdds.issues`，该公司不生成赔率行。

示例（在 `crawler-server` 目录运行）：

```powershell
$env:CUP_ANALYZER_CUP = 'epl'
node processors/oneXTwoOddsReportGenerator.js --team 384 --time '2026-12-15 04:00:00'
```

本次只核对了现有代码和本地测试样例，没有使用登录态请求这 8 家公司的实时历史页；表格字段与记录 ID 映射仍需在具备站点访问能力的环境核实。

## 伤病字段的使用边界

球探分析页 `analysis/{matchSerial}cn.htm` 上的伤病信息由项目从页面 DOM 的 `#porlet_21` 解析，记录球员文本和原因。球探移动端赛后分析 `Analy/ShiJian` 中的 `lineup` 是比赛阵容数据；不应据此推断尚未开赛球队的当前伤停。球队画像新接入的懂球帝本场阵容/伤停接口另见 [懂球帝 API 契约核验记录](api-contract.md)。

## 本次实时核验结果

本次尝试对球探静态数据文件发出只读 GET：

| 接口 | 请求结果 | 结论 |
| --- | --- | --- |
| `jsData/matchResult/2026-2027/s36.js` | 连接 `198.18.17.112:80` 返回 `EACCES`；HTTPS 重试耗尽后触发 HTTP 回退 | 当前执行环境的网络策略阻断连接；没有收到球探 HTTP 响应，不能据此判断接口状态或响应结构。 |
| `jsData/letGoal/2026-2027/l36.js` | 同上 | 未完成实时核验。 |
| `jsData/bigSmall/2026-2027/bs36.js` | 同上 | 未完成实时核验。 |
| `vip/changeDetail/handicap.aspx?id=3003994&companyID={1,3,8,48}&l=0` | 生成脚本对四家公司发起请求，Crown 请求返回 `EACCES`，未收到 HTTP 响应；`id=2998200&companyID=3` 的同路径页面可读 | 该[同路径样例](https://vip.titan007.com/changeDetail/handicap.aspx?companyid=3&id=2998200&l=0)显示表头 `时间、比分、主队、盘、客队、变化时间、状态`，状态含 `即`、`早`、`滚`，页面记录按时间倒序排列；这只能证明相同页面结构，不代表 3003994 的实时响应已核验。 |
| `vip/AsianOdds_n.aspx?id=3003994`（旧来源） | Chrome 登录态页面已载入并读到 DOM；项目 Node 请求未完成 | 旧对比页样例可见四家目标公司的初盘/即时盘字段；Crown 初盘为 `1.06 / 受让半球/一球 / 0.82`，即时盘为 `1.01 / 受让半球 / 0.88`。该页面保留为既有结果参考，不再作为亚盘抓取源。 |

本次没有请求需要认证的竞彩凯利接口，也没有读取或输出本机 Cookie。其余条目基于项目 URL 构造器、请求实现和解析代码完成静态核对，不能标为本次在线通过。

## 维护说明

- 球探静态 JS 地址中的 `version` 按小时变化，联赛目录格式由赛事配置决定；不要将示例赛季或序号当作固定值。
- `c{serial}`、`s{serial}` 等赛事文件、球队序号、球员序号和比赛序号都从项目配置或上游数据取得，不从名称推算。
- HTML/JS 页面结构可能随站点调整；响应状态为 200 本身不能证明预期数据存在。赛程抓取器会校验赛事、赛季和球队元数据。
- 当前环境无法完成实时请求时，应记录为网络阻断，并在具备站点访问能力的环境重新核验；不能将 `EACCES` 归因于球探接口故障。
