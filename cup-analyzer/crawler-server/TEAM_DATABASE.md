# 英超球队本地数据库

每队使用 `epl/teamAgent/{球队目录}/database/team.sqlite`。数据库文件初始化与球员同步分别执行。球员同步会创建公共 players 表并采集懂球帝实时数据，不迁移现有 JSON、不增加 HTTP 接口，前端继续保持空壳。

## 初始化

在仓库根目录安装依赖后，进入 `cup-analyzer/crawler-server`：

```powershell
pnpm db:init:epl
```

也可以直接执行：

```powershell
node processors/teamDatabaseInitializer.js --league epl
```

命令逐队处理，重复执行保留已有表和数据；单队失败会继续处理其他球队，打印失败原因并以非零退出码结束。当前只支持英超。

## Node.js 访问

共用模块为 `crawler-server/utils/teamDatabase.js`，驱动固定为 `better-sqlite3` 12.11.1，兼容仓库的 Node 20/22 环境。

在 `crawler-server` 的脚本中使用：

```js
const path = require('node:path');
const { openTeamDatabase } = require('../utils/teamDatabase');

const teamDirectory = path.resolve(__dirname, '../../epl/teamAgent/Arsenal');
const database = openTeamDatabase(teamDirectory);
try {
  const tables = database.prepare('SELECT name FROM sqlite_master WHERE type = ?').all('table');
  console.log(tables);
} finally {
  database.close();
}
```

`analysis-cli/src` 下的模块可以通过 `require('../../crawler-server/utils/teamDatabase')` 复用相同逻辑，球队目录相应使用 `path.resolve(__dirname, '../../epl/teamAgent/Arsenal')`。无需再安装一份 SQLite 驱动。

- `initializeTeamDatabase(teamDirectory)`：显式初始化，返回数据库绝对路径。
- `getTeamDatabasePath(teamDirectory)`：校验英超配置并返回数据库绝对路径。
- `openTeamDatabase(teamDirectory)`：仅打开已存在的数据库，返回连接，由调用者在 `finally` 中关闭；未初始化时明确失败。

调用方必须提供球队目录的绝对路径。每个连接启用外键检查与 WAL；批量写入应使用事务和参数化 SQL。当前 players 表结构统一由公共 SQL 维护，其他业务表以后按需求定义。

## players 公共表结构

实际建表文件是 `C:\www\newFoot-master\cup-analyzer\crawler-server\database\epl\schema.sql`，20 队共用一份。SQL 取自只读源库 `C:\www\dsh-dqd-scroll\data\dqd_scroll.sqlite3` 的 `players` 实表，保持 19 个字段的顺序、类型、主键和可空约束，仅增加 `IF NOT EXISTS`。

| 字段 | 类型 | 来源及含义 |
| --- | --- | --- |
| person_id | INTEGER PRIMARY KEY | 懂球帝人员 ID，来自球队名单 |
| person_name | TEXT | 名单中的姓名 |
| attr | TEXT | 名单中文岗位，如前锋、门将、主教练 |
| shirt_number | TEXT | 原始球衣号码字符串，保留前导零；接口未提供时为 NULL |
| person_en_name | TEXT | 名单中的英文名 |
| caps | INTEGER | 对应赛季英超出场次数 |
| lineups | INTEGER | 对应赛季英超首发次数 |
| goals | INTEGER | 对应赛季英超进球 |
| assists | INTEGER | 对应赛季英超助攻 |
| rescues | INTEGER | 门将对应赛季英超扑救次数；非门将为 NULL |
| stats_season | TEXT | 球队配置赛季转为懂球帝格式，如 2026/2027 |
| stats_league_serial | INTEGER | 球探英超赛事序号 36，不是懂球帝赛事 ID |
| ability | INTEGER | 能力接口中 `_f` 位置项的最高分 |
| position | TEXT | 最高分位置对应的代码，同分取第一项 |
| age | TEXT | 名单原始年龄字符串，如 25岁 |
| social_status | TEXT | 名单 statistic 中的身价(欧)原始字符串，保留单位 |
| nationality | TEXT | 个人资料中的国籍 |
| height | INTEGER | 个人资料中的身高；缺失或无效时为 NULL |
| weight | INTEGER | 个人资料中的体重；缺失或无效时为 NULL |

`person_id` 为主键，其他列不新增非空约束或默认值。运行时不访问源项目；全部采集、解析和入库代码均位于当前仓库。

## 采集与写入 20 队

在 `C:\www\newFoot-master\cup-analyzer\crawler-server` 执行：

```powershell
# 初次使用先初始化数据库文件，重复执行保留已有数据。
pnpm db:init:epl

# 联网采集 20 队并写入各自的 players 表。
pnpm db:players:sync:epl

# 只重跑一个球队，参数使用球队目录名。
node processors/teamPlayersSync.js --league epl --team Arsenal
```

球队身份取各队 `config.js`，通过 `epl/data/config.json` 的球探 ID 精确找到懂球帝 ID，不使用或修改 `squadTarget.js`。只把含有 `config.js` 的子目录识别为球队，根目录的前端源码、依赖和构建目录不会被识别为球队。现有 `playerListCrawler.js` 及 JSON 输出保持不变。

采集流程为：当前球队名单 → 每名球员的联赛统计 → 能力位置 → 个人资料。保留名单中的主教练，不采集老板等管理人员；主教练只保留名单资料，其他字段为 NULL。每名球员的请求连续串行执行，相邻球员间隔 1 秒，单次请求超时 30 秒。

联赛统计只读取配置赛季、赛事名为“英超”的记录；同赛季同联赛转会产生的不同记录累计，重复统计 ID 报错。不会改用其他赛季、其他联赛或杯赛补齐数据。

缺失处理规则如下，其中身高、体重和球衣号码按用户补充要求放宽：

- 能力请求或解析不可用时，ability、position 保留 NULL，并在汇总中记录人员 ID 和原因。
- 没有对应赛季英超记录时，caps、lineups、goals、assists、rescues 保留 NULL，stats_season 和 stats_league_serial 仍记录本次查询范围。
- 非门将的 rescues 为 NULL；主教练没有球衣号码、英文名、身价及球员细节资料。
- 用户补充确认：体重或身高缺失、无效时，weight、height 保存为 NULL，仍允许提交整队；国籍保持严格校验。
- 用户补充确认：接口未提供球衣号码时，shirt_number 保存为 NULL，仍允许提交整队。
- 其他缺失、响应结构变化、名单冲突或资料校验失败时，该队不更新，不填零或占位值。

每队全部采集与校验通过后，`utils/teamPlayersRepository.js` 在一个事务中执行公共 SQL、核对表结构、替换 players 并检查数量和完整性。失败回滚，保留旧名单；其他表保持不变。已有表结构不一致时明确报错，不自动迁移。重复同步只保留当前名单，离队人员会从该队 players 移除。

实际接口中，利物浦 `type=no_regis`、标题“永不独行”的纪念分组不纳入当前参赛名单；其他未识别的分组仍明确报错，不静默忽略。

单队失败会继续其他球队，存在失败时退出码非零。汇总保存于 `crawler-server/output/team-players-sync-epl.json`，包含球队两套 ID、赛季、成功失败、球员和教练数量、缺失统计、身高、体重及球衣号码的人员 ID、能力缺失原因；单队重跑会将该汇总替换为本次单队结果。

## 如何在 Node.js 中插入数据

同步流程已经负责批量写入，正常更新名单直接执行同步命令。其他业务脚本需要插入已验证的真实人员资料时，在 `crawler-server/processors` 下可以这样调用；其中 `player` 必须由调用方提供，不使用示例 ID 或默认数据：

```js
const { openTeamDatabase } = require('../utils/teamDatabase');

function insertPlayer(teamDirectory, player) {
  const database = openTeamDatabase(teamDirectory);
  try {
    // person_id 使用真实懂球帝 ID，数据通过占位符传入。
    const insert = database.prepare(
      'INSERT INTO players (person_id, person_name, attr) VALUES (?, ?, ?)'
    );
    insert.run(player.person_id, player.person_name, player.attr);
  } finally {
    database.close();
  }
}
```

该示例只展示参数化 SQL，并非完整球员同步流程；未指定的可空列由 SQLite 保存为 NULL，已有 person_id 会报主键冲突。完整 19 字段名单应由同步入口校验后，在事务中通过 `replacePlayers(teamDirectory, records)` 写入；不手工拼接 SQL。后续表结构变化使用显式迁移，不删除数据库重建。

## 本地文件

数据库及 SQLite 日志文件不进入 Git，也不进入前端构建产物。Vite 不监听 `database` 目录，并拒绝通过开发服务器下载数据库。

前端日后通过 Koa 业务接口访问数据，不直接读取数据库文件，也不接收或发送任意 SQL。

## 验证

```powershell
node --test tests/teamDatabase.test.js tests/teamPlayers.test.js
```

测试使用临时数据库检查空库、19 列表结构、名单替换、球队隔离、事务回滚、其他表保留和错误路径，并通过接口样本检查解析规则。测试不修改真实球队数据；真实联网同步结果以批次汇总和数据库实查为准。

## 2026-12-07 实际装载结果

20/20 队联网采集并写入成功，共 550 名球员、20 名主教练。逐库检查 19 列结构与源库一致、人员 ID 唯一、人数与名单一致、统计范围为 2026/2027 英超，`integrity_check` 全部为 `ok`。相关测试共 23 项通过。

以下缺失数量只统计球员，不含主教练；同一人可能同时缺少多个字段：

| 缺失项 | 球员数 | 处理 |
| --- | ---: | --- |
| 能力及位置 | 5 | NULL，记录人员 ID 和接口原因 |
| 对应赛季英超统计 | 92 | 统计字段保留 NULL，不改用其他赛季或赛事 |
| 身高 | 1 | 按用户确认保存 NULL |
| 体重 | 4 | 按用户确认保存 NULL |
| 球衣号码 | 3 | 按用户确认保存 NULL |

逐队采集结果见 `crawler-server/output/team-players-sync-epl.json`，逐库实查结果见 `crawler-server/output/team-players-validation-epl.json`。两份文件及数据库均为本地生成结果，不进入 Git。首次失败记录与重跑结果保留在采集汇总中；后续运行同步命令会覆盖采集汇总，实查结果则是本次独立验证的快照。
