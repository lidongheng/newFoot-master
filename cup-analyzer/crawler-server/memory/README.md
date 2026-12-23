# 足球记忆工作流

## 换了一支球队，有新猜想写在哪？

**直接在项目对话里说出球队和猜想，或者在该队的 TeamAgent 手动新增。** 两种方式选一种即可。换队不用新建文件，也不用自己查球队编号或编辑数据库。

### 方式一：在项目对话里说（推荐）

例如，你可以这样说：

> 请把这条猜想记到利物浦的球队记忆里。我怀疑利物浦在一周双赛时会减少上半场的高位逼抢。接下来几场想重点看前场夺回球权的次数和首次换人时间。

助手会核对球队，保留你的原话，写入成功后告知已记录。若想在某场赛前收到提醒，再补充对手和比赛日期。确认唯一场次后才会绑定。之后分析这支球队时，系统会结合新增的赛后资料复核猜想。

### 方式二：在 TeamAgent 手动记录

1. 打开对应球队的应用，确认页首球队名称，进入 **球队记忆 → 新增记录**。
2. 一般猜想的「判断阶段」选「观察」，在「本人原话」中写下猜想。
3. 有依据时填写「判断依据」，把未来要看什么写入「待验证条件」。只针对某场比赛时选择「指定提醒」。跨多场的猜想可以留空。
4. 点击「保存记录」，在「待验证」或「时间线」查看。希望每场赛前都提醒，就点「置顶」。

**新球队的新猜想用「新增记录」。** 如果是对原猜想改了看法，请在原记录上点「修正或补充」并写明原因，这样能保留前后变化。

两种入口都按球队编号写入同一个 [SQLite 数据库](../database/footballMemory.sqlite)。保存后可立即在 TeamAgent 查看。要在其他电脑上看到最新内容，请按[跨设备同步](#跨设备同步)生成快照并提交、推送。也可以直接阅读 [snapshots 目录](snapshots)里已生成的球队 Markdown。

## 运行环境

从 cup-analyzer 根目录运行。球员库和球员只读接口保持独立。Node 需要项目现有的 better-sqlite3、Koa 和已登录的 Codex CLI。模型默认指定本机验证过的 gpt-6-sol，可设置 FOOTBALL_MODEL。只读推理会把输入发给所选模型，首次回看按 8 场一批计费。普通分析输入包括本队球探赛后资料、复盘和 AI 观察。个人验证与筛选单独提供个人原话、条件和变更依据，不传独立盘口快照、金额字段和其他对话。请只在允许这些输入的环境运行。个人原话本身可能包含敏感信息。

## 跨设备同步

[从阿森纳猜想开始](../../阿森纳个人猜想验证示例.md) · [阿森纳](snapshots/Arsenal.md) · [曼联](snapshots/Manchester_United.md) · [切尔西](snapshots/Chelsea.md)

正式库 crawler-server/database/footballMemory.sqlite 直接随 Git 分发。新克隆可直接查看 snapshots 中的 Markdown 和 JSON，安装依赖后可运行 list 19。local 下的采集缓存、历史导出和验收副本不代替正式库。仓库读者也能看到个人版、原话、AI 分析和库内后续记录。分享单场普通报告时仍要避免混入个人版。

每次换设备，先在干净工作区运行 git pull --ff-only，再开始记录。完成记录后暂停写入，在 cup-analyzer 根目录执行以下命令，并按本次实际变更加上对应的 personal 目录和补采材料。

```powershell
node crawler-server/memory/cli.js snapshot
git add -- crawler-server/database/footballMemory.sqlite crawler-server/memory/snapshots
git diff --cached --stat
git commit -m '同步球队观点、修订与证据'
git push
```

snapshot 会检查完整性并将 WAL 写回主库。数据库及快照必须同一提交。不要提交运行中的 -wal、-shm 文件或凭据。Git 无法按行合并 SQLite，两台电脑都已修改时，先各自备份数据库和导出变更，保留两边提交，逐条核对并恢复缺失记录后再同步。不要强推或用一边的库覆盖另一边。

## 初始化和维护

```powershell
node crawler-server/memory/cli.js init
node crawler-server/memory/cli.js backup
node crawler-server/memory/cli.js list 27
node crawler-server/memory/cli.js export 27
node crawler-server/memory/cli.js review 27 scan
node crawler-server/memory/cli.js review 27
node crawler-server/memory/backfill.js
```

init 显式创建或升级 crawler-server/database/footballMemory.sqlite，已有旧版本升级前在原目录备份。重复执行同步赛程。备份、导出、采集缓存和验收日志在 crawler-server/memory/local 下。导出 JSON、Markdown 只供查阅。恢复前停止服务及写入脚本，将当前库连同同名 -wal、-shm 一起移到单独保留目录，再运行 `node crawler-server/memory/cli.js restore 数字时间戳.bak`。恢复校验完整性与外键，拒绝覆盖已有库。恢复后运行 list 核对。

review 27 scan 只列曼联已完赛 ID。review 27 执行赛后更新，切尔西用 24。只按同源团队编号合并联赛与杯赛，未收录的赛事、没有核实的跨源编号不纳入。先查双方目录和独立补采缓存，回看复盘只读取按比赛 ID 匹配的分析报告.md。backfill.js 仅补已确认完赛的缺项，按项目间隔串行执行，保留原始文件。失败后重复原命令，成功批次按内容复用。更新个人观点和证据前会再次核对版本。

## 本人记录

在 TeamAgent 选择「球队记忆」，可新增、修正、补充和置顶。与其他页面一样，通过球队应用的 Vite 代理访问本机 5001 服务。启动服务用 `node crawler-server/app.js`，在球队目录执行 `pnpm dev`。接口 GET / POST /api/football-memory/{联赛目录}/{球队目录} 仅允许本机，必须带 X-Football-Memory 请求头且值为 1，写入使用同源 JSON。球员接口无新增写入权限。

对话按根目录 AGENTS.md 只记录当前可见的本人陈述。用标准输入提交 UTF-8 JSON，PowerShell 示例中的占位内容应换成真实原话，禁止把示例写入个人库。

```powershell
'{"text":"本人原话","stage":"观察","condition":"三中卫、8号首发","pattern":"本人同类经历标签"}' | node crawler-server/memory/cli.js add 27
```

- stage 可选观察、初判、临场、改判、比赛中、复盘、回忆。match 为关联比赛数字 ID，target 为未来指定比赛 ID。明确的目标应先核实再填入。未提供时仅按明确未来措辞和已登记名称或别名匹配，不能唯一确认的标记待核对。修订传 id、最新 version 和 reason，保留完整原话。basis 保存判断依据。
- market 仅亚盘或大小，side 为主、客或大、小。明确盘口用 quote 对象，source 为本人明确，line 表示主让为正或总进球数，water 是方向对应水位。未提供时实时查询皇冠公司 3，只记录当次所见。报价缺年份或无法核实则不计成绩。实际下注 bet 独立填写 market、side、line、water、stake，不从观点推断。
- 相似经历按 pattern 标签跨球队合并。同比赛同阶段同玩法取最后一次方向，各次修订保留。初判、临场、改判分别统计。1 次记录、2 次提醒、3 至 4 次跟踪、5 次起赛前展示统计。样本不证明偏差。回忆与 AI 观察不计成绩。

## 报告

照常运行 preMatchReportGenerator.js 或以下批处理。脚本读取本地赛程，首次全季回看，之后检查内容变化和缺项。失败场次在 stderr 汇总，指定提醒仍由本地快照提供。重跑原命令可重试。已开球比赛只能读取当时保存的赛前快照。

```powershell
node crawler-server/config/batchPreMatchReportGenerator.js
node crawler-server/config/batchCupPreMatchReportGenerator.js
```

普通版保留原路径，个人完整版在同轮 personal 子目录。实际首发沿用 updateActualLineups.js，阵型及「8号首发」等结构明确的条件可以核验，临场退守仍需赛后证据。只在普通 Markdown 修改预测首发和替补，updateForecastLineups.js 仅写回普通 JSON，下一次重建同步两版。不得向普通报告或复盘源文件粘贴私人材料。

## 复验

- `node --test crawler-server/memory/*.test.js` 使用隔离数据库验证。森林、维拉验收使用 2026-2027 赛季对应本地赛程。
- `node crawler-server/memory/audit.js` 用真实本地文件和内存模拟结果逐队验证去重与增量，不发起模型请求。见 local/audit.json。
- `node crawler-server/memory/pilot.js` 仅对曼联与切尔西做非个人真实调用，检测到个人记录时停止该队。replay.js 在库副本离线验证两队已有缓存，不推理其他球队，只输出记忆模块验收报告。
- `node crawler-server/memory/verify.js` 逐队执行 Vite 生产构建，write 为 false，不覆盖 dist。设置 CHROME_PATH 为 Chrome 可执行文件路径并加 --browser，抽查新增、置顶、修正。--pilot 仅验证曼联、切尔西。逐队结果保存在 local/verify.json。
