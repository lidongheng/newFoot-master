# 懂球帝 API 契约核验记录

最后核验：2026-12-14。本文记录 `crawler-server` 当前懂球帝请求的代码约定，以及本次只读在线核验结果。在线响应中的赛季、数量和字段值都是当时快照，不是固定常量。

## 范围与证据口径

当前接入代码位于：

- `crawlers/playerListCrawler.js`
- `crawlers/teamPlayersCrawler.js`
- `utils/teamPlayersParser.js`
- `processors/teamScheduleProcessor.js`
- `processors/teamProfileGenerator.js`

“代码契约”表示代码实际构造的 URL、请求头和解析字段；“在线核验”表示 2026-12-14 使用项目请求头发出 GET 并检查了 HTTP 状态和响应结构。响应字段说明以代码实际读取内容为准，不代表接口全部字段。

以下列出的当前接入接口均使用 GET。项目代码没有为这些请求配置 Cookie 或 Authorization；这只记录当前实现，不表示其他客户端或所有接口都不需要登录态。

## 公共请求头

`sport-data.dongqiudi.com` 请求使用以下基础头，Referer 按接口场景设置：

```text
Accept: application/json
User-Agent: Mozilla/5.0 (Linux; Android 14; 2509FPN0BC Build/UQ1A.240205.08311809; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/146.0.7680.119 Mobile Safari/537.36 Package/com.dongqiudi.news News/444 Android/14 NewsApp/444 SDK/34 VERSION/8.7.4 dongqiudiClientApp HM/false privacy/64
```

`api.dongqiudi.com` 的个人资料请求还使用懂球帝 App WebView 请求头：

```text
Accept: application/json, text/plain, */*
User-Agent: 与上方相同
sec-ch-ua-platform: "Android"
sec-ch-ua: "Chromium";v="146", "Not-A.Brand";v="24", "Android WebView";v="146"
Origin: https://topic.dongqiudi.com
X-Requested-With: com.dongqiudi.news
Sec-Fetch-Site: same-site
Sec-Fetch-Mode: cors
Sec-Fetch-Dest: empty
Accept-Language: zh-CN,zh;q=0.9,en-US;q=0.8,en;q=0.7
```

上面记录的是代码发送的头；本次没有逐个删除头来判断每个头是否为服务端必需项。`teamPlayersCrawler.js` 请求超时为 30 秒，`playerListCrawler.js` 请求超时为 15 秒。

## 当前接入接口

| 用途 | 请求 URL | 代码读取的响应字段 | 在线核验 |
| --- | --- | --- | --- |
| 球队名单 | `GET https://sport-data.dongqiudi.com/soccer/biz/dqd/v1/team/member_v2/{teamId}?app=dqd` | `code`、`message`、`data.list`、球员分组、`seasons` | 已核验，HTTP 200、`code=0` |
| 球队赛季统计 | `GET https://sport-data.dongqiudi.com/soccer/biz/dqd/team/statistic/{teamId}?lang=zh-cn` | `season_list[].current/id/name` | 已核验，HTTP 200 |
| 球队赛程 | `GET https://sport-data.dongqiudi.com/soccer/biz/dqd/team/schedule/{teamId}?app=dqd&version=444&lang=zh-cn&season={season}` | `data[]` 比赛记录 | 已核验，HTTP 200 |
| 球员赛季统计 | `GET https://sport-data.dongqiudi.com/soccer/biz/dqd/person/statistic_new/{personId}?lang=zh-cn` | `league[]`、`cup[]`、`international[]` | 已核验，HTTP 200 |
| 球员能力值 | `GET https://sport-data.dongqiudi.com/soccer/data/sofifa/v1/player_ability/{abilityId}?player_type=` | `errno`、`data.fields[]` 的 `name/lv/val` | 已核验，HTTP 200 |
| 球员资料 | `GET https://api.dongqiudi.com/data/v1/detail/person/{personId}?app=dqd&lang=zh-cn` | `base_info`、`transfer_info`；响应另含 `injury_records` | 已核验，HTTP 200 |
| 比赛阵容、伤停及场地天气 | `GET https://sport-data.dongqiudi.com/soccer/biz/dqd/v1/match/lineup/{matchId}?app=dqd&lang=zh-cn` | `base.field` 为体育场，`base.weather` 为天气。`sideline.team_A[]`、`sideline.team_B[]` 分别为主客队的记录，含 `shirtnumber`、`name`、`person_id`、`reason` 和 `reason_class` | 比赛 `54483728` 返回 HTTP 200，球队为赫尔城和托特纳姆热刺，体育场为 MKM 体育场 |

### 比赛阵容及伤停

球队画像生成从赛程结构中的 `currentMatch.matchId` 读取比赛 ID，并以 `sourceTeamId` 对照 `homeTeamId`、`awayTeamId`，选择 `sideline.team_A` 或 `sideline.team_B` 作为本队名单。抓包样本 `54483728` 的 `team_A` 是赫尔城，`team_B` 是托特纳姆热刺。

每条名单记录使用 `name`、`shirtnumber`、`person_id`、`reason` 和 `reason_class`。画像将 `reason` 为 `待定` 的记录归入伤疑，其余原因归入伤停。该分类规则是当前项目约定；抓包样本中实际核验到的原因包括 `受伤`。

### 球队名单

Referer：`https://topic.dongqiudi.com/webapp/team_player/team_player.html?id={teamId}&from=wxmp`。

解析入口要求 `code === 0` 且 `data.list` 为数组。名单按 `data.list[]` 的分组读取；项目使用 `group.type`、`group.title` 和 `group.data[]`。球员记录主要读取 `person_id`、`person_name`、`age`、`shirtnumber`、`person_en_name` 和 `statistic[]` 中唯一的 `身价(欧)` 项。俱乐部名单同时从 `seasons[]` 选择 `current === true` 的赛季；国家队流程不依赖俱乐部赛季列表。

曼城队 ID `50000529` 的在线响应为 HTTP 200、`code=0`，顶层含 `code/message/data/seasons`；`data.list` 中能看到教练、经理、前锋、中场、后卫和门将分组。分组数量是本次响应快照，不能写死到解析规则。

### 球队赛季统计

Referer：`https://topic.dongqiudi.com/`。

项目在 `season_list` 中选 `current === true` 的记录，并使用其 `id`、`name` 校验或筛选球员联赛统计。曼城队本次返回 `2026/2027`、赛季 ID `27502`；该值会随赛季变化。

### 球队赛程

Referer：`https://topic.dongqiudi.com/webapp/team_schedule/team_schedule.html?id={teamId}`。俱乐部赛季以 `YYYY-YYYY` 传入 `season`；国家队请求不传 `season`。

当前抓取器校验响应 `data` 为数组后原样写入 `crawler-server/output/{teamSerial}-schedule.json`。后续赛程处理要求每条记录包含：

- 身份与赛事：`match_id`、`competition_id`、`competition_name`、`gameweek`、`match_title`。
- 两队信息：`team_A_id`、`team_B_id`、`team_A_name`、`team_B_name`。
- 时间与状态：`start_play`、`status`、`suretime`、`playing_time`、`minute`、`minute_extra`。
- 比分与页面字段：`fs_A`、`fs_B`、`ps_A`、`ps_B`、`scheme`、`round_name`、`score_color`、`team_A_logo`、`team_B_logo`。

赛程处理器识别 `Played`、`Fixture` 和 `Uncertain` 状态。曼城 2026-2027 赛季的在线响应为 HTTP 200，`data` 有 54 条；记录有 `match_id` 和 `scheme`，例如英超第 15 轮曼城对切尔西的 `match_id` 为 `54483736`。该 ID 是赛程记录字段，不应从球队名或日期推算。

### 球员赛季统计

Referer：`https://topic.dongqiudi.com/webapp/career-stats/career-stats.html?id={personId}`。

响应包含 `league`、`cup` 和 `international` 等数组。俱乐部代码按 `season.name` 与赛事 `competition.short_name` 筛 `league[]`，读取 `base_info.appearances/starts/goals/assists`；门将另读取 `statistic.saves`。国家队流程读取 `international[]`，并按 `competition.id`、`season.id` 匹配。没有匹配记录时统计保留空值，不用其他赛事数据替代。

本次抽取一名曼城名单球员只核验了结构：HTTP 200，响应顶层含 `total/league/cup/international/nationality/tabs_default`，`league` 和 `international` 均为数组。具体数组长度会变化。

### 球员能力值

Referer：通常为个人资料返回的 `base_info.ability_url`；`teamPlayersCrawler.js` 使用 `https://topic.dongqiudi.com/`。代码只处理 `data.fields[]` 中 `lv` 以 `_f` 结尾的位置项，读取其 `name`、`val` 并按配置映射位置。

这里存在两个接入路径：

- `playerListCrawler.js` 从 `base_info.ability_url` 的查询参数 `id` 取 `{abilityId}`。
- `teamPlayersCrawler.js` 直接将 `{personId}` 放入接口路径。

本次对同一名球员的这两个路径都收到 HTTP 200、`errno=0`，但首条能力字段的值不同。因此，HTTP 200 不能证明两种 ID 语义等价；代码中两种取 ID 方式不一致，接口身份映射仍需进一步核对。能力接口在 `teamPlayersCrawler.js` 中为可选数据，失败会记日志并保留空值；在 `playerListCrawler.js` 中缺少 `ability_url` 时跳过该请求。

### 球员资料

Referer：`https://topic.dongqiudi.com/`。除公共 App 请求头外，使用 `Origin`、`X-Requested-With` 和 `Sec-Fetch-*` 头。

`base_info` 为必需对象。项目使用球员姓名、国籍、年龄、身高、体重、身价、球队信息和 `ability_url`；转会处理读取 `transfer_info`。本次响应还包含顶层 `injury_records`，但当前解析器没有消费该字段。尚未核验 `injury_records` 的状态语义、时间范围和“是否缺席某场比赛”的含义，不能直接将其当作赛前伤停名单。

## 其他比赛详情接口探索记录

以下接口从懂球帝比赛页脚本识别并只读请求；这些记录与上面的阵容及伤停接口分开。

### 阵容与比赛详情

```text
GET https://api.dongqiudi.com/mobile/match/lineup/{matchId}
```

比赛页脚本使用 `/mobile/match/lineup/` 路径；本次用赛程 `match_id=54483736` 请求得到 HTTP 200。响应顶层有 `match`、`info`、`per_posithion`、`matchid` 等字段，已完赛响应的 `info` 含 `lineup`、`sub`。响应的 `match.id/matchid` 为 `4483736`，不同于赛程 `match_id=54483736`；两种 ID 都应保留原字段，不能假设它们可互换。另一场未开赛样本 `54483579` 也返回了赛事基本资料，但其详情 ID 为 `4483579`。

已完赛样本中命中 `h1_injury_time`、`h2_injury_time` 字段，它们是上下半场伤停补时分钟，不是球员伤病记录。该接口响应没有给出双方赛前伤停球员名单。

### 赛前分析

```text
GET https://sport-data.dongqiudi.com/soccer/biz/dqd/match/pre_analyze_data_contrast/{matchId}?app=dqd
```

该路径由比赛页脚本引用，本次请求返回 HTTP 200、`errno=0`。`data` 包含 `attack_defend`、`comprehensive`、`control`、`corner`、`half_all`、`statistics`，本次样本没有伤停名单字段。此接口也尚未接入 `crawler-server`。

## 伤停数据结论

- 球队画像生成使用比赛阵容接口中的 `sideline.team_A/team_B` 获取本场伤停名单。
- 球员资料响应中可见 `injury_records`，但代码没有读取，字段含义和当前可用性语义尚未核验。
- 旧版 `api.dongqiudi.com/mobile/match/lineup/{matchId}` 样本和赛前分析接口没有返回可确认的双方赛前缺阵名单；新版 `sport-data.dongqiudi.com/.../match/lineup/{matchId}` 响应包含 `sideline`。
- `h1_injury_time/h2_injury_time` 是比赛补时字段，不能当作球员伤停。
- `reason` 为 `待定` 时按伤疑处理，其余原因按伤停处理；此规则由画像生成逻辑应用。

## 本次在线核验摘要

测试球队为曼城 DQD ID `50000529`，请求均为只读 GET，使用项目中的对应请求头：

| 接口 | HTTP / 业务状态 | 核验到的结构 |
| --- | --- | --- |
| `member_v2/50000529` | 200 / `code=0` | `data.list` 分组数组、`seasons` |
| `team/statistic/50000529` | 200 | `season_list`，包含当前赛季记录 |
| `team/schedule/50000529?...season=2026-2027` | 200 | `data` 数组，54 条；含 `match_id` |
| `person/statistic_new/{personId}` | 200 | `league/cup/international` 数组 |
| `player_ability/{abilityId}` | 200 / `errno=0` | `data.fields` 数组 |
| `detail/person/{personId}` | 200 | `base_info`、`transfer_info`、`injury_records` 等 |
| `mobile/match/lineup/54483736`（探索） | 200 | 比赛详情和阵容字段；无已确认的球员伤停名单 |
| `match/lineup/54483728` | 200 | `sideline.team_A/team_B`，含球员伤停原因 |
| `pre_analyze_data_contrast/54483736`（探索） | 200 / `errno=0` | 六类赛前统计；无伤停名单 |

以上状态是 2026-12-14 的在线快照。球队、球员、赛季和字段数量均应按每次响应重新核对。
