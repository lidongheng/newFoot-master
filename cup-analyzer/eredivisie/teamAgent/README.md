# 荷甲球队研究（teamAgent）

## 最终目的

研究球队未来比赛的赢盘表现更可能上升还是下降，识别值得持续跟踪的潜力球队。当前只建立数据基础，不把近期赢盘率直接当成未来概率或已验证的预测结论。

## 当前状态

本地赛程赛季：2026-2027；名单包含 18 支球队（含杯赛资格赛球队）。这是本地数据快照，不表示已联网核实当前赛季。

初始化不发起联网采集。新建球队的初始状态为未采集、未分析；实际采集完成情况以数据完整性检查和命令统计为准。

## 数据与配置

- 球队名单、比赛 ID、主客队和赛季取自本赛事本地赛程：`data/s16.js`，不回退读取其他赛季。
- 赛后数据源为球探移动端 `https://m.titan007.com/Analy/ShiJian/{matchId}.htm`，复用已迁移的 PostMatchDataCrawler。
- 球队目录使用赛程英文名，Windows 禁止字符替换为下划线并去除末尾空格和句点；同名附加球队 ID。来源站译名差异通过球队配置中的 `teamAliases` 明确登记。
- 每队 `config.js` 为 CommonJS：`leagueSlug` 为本赛事目录名（eredivisie）；`leagueSerial` 为球探赛事序号（16）；`season` 为赛程完整赛季；`teamSerial` 为球队 ID；`teamChineseName`、`teamEnglishName` 为赛程中英文名。来源站译名差异使用 `teamAliases` 按球队登记。序号使用字符串。
- 每个球队只收集本目录对应赛事的已完赛比赛，包含杯赛资格赛；不混入该队其他联赛或杯赛。
- 数据目录为 `{球队}/basicData/{短赛季}/{matchId}/`；如 2026-2027 对应 26-27，单年 2026 保持不变。
- 核心文件为 `matchInfo.json`、`matchEvents.json`、`techStats.json`；上游提供时另保存 `lineup.json`、`playerStats.json`、`goalProbability.json`。
- 核心文件 ID 必须一致、基础状态为完赛、事件包含终场比分、全场技术统计非空，才视为已完成；不完整的数据再次采集。单场失败后继续，最终统计成功、跳过、失败，有失败返回非零退出码。

## 操作入口

工作目录为 `cup-analyzer/crawler-server`：

```bash
# 仅创建缺少的文件；保留已有配置、文档和数据，冲突明确报告。
node processors/teamAgentInitializer.js --all
```

单队更新命令见各队 workflow.md。采集入口通过必填 --config 读取该队配置，不读取 squadTarget.js，不要求设置 CUP_ANALYZER_CUP。

## 研究工作流与已知缺项

1. 核对球队配置与本地赛程的赛事、赛季、球队 ID。
2. 更新所属赛事赛程；注意现有全局 season 与本地赛程可能不一致，更新前人工核对，防止覆盖成其他赛季。
3. 采集本赛季已完赛比赛，检查缺场、重复 ID、事件与技术统计完整性。
4. 后续分析表现变化，并匹配盘口、对手强弱、主客场、阵容及赛程负荷。
5. 后续再定义趋势指标、记录判断时间，并用判断之后的比赛验证结果，避免用未来信息解释历史。

当前尚无赢盘趋势模型、跨赛事球队汇总或预测结论。赛后数据不包含完整盘口变动历史；本地赛程也可能过期或尚未包含全部比赛。高球队 ID 不作为占位符排除依据。

## TeamAgent 页面与球队子项目

根页面包含黑马指数、xG、市场赔率、球队广实榜、大师理论、球队战力、赛程难度和球队概览。每个球队目录内也有独立 Vue 项目，展示球员概览、球队未来一个月赛程、球队最近赛程和单场球员表现；球队原始配置、报告与 `basicData` 仍保存在各自目录。

在仓库根目录运行：

```bash
# 初始化 18 支球队的 SQLite 数据库
pnpm run db:init:eredivisie

# 从既有球员资料源同步球员及教练
pnpm run db:players:sync:eredivisie

# 启动或构建荷甲 TeamAgent 总页面
pnpm --filter @eredivisie/team-agent dev
pnpm --filter @eredivisie/team-agent build

# 启动单队页面；将包名替换为其他球队 package.json 中的 name
pnpm --filter @eredivisie/ado-den-haag dev
```

页面只读本地赛程、报告、球队画像和 SQLite 数据。缺少赔率、预期积分、画像赛程或统计值时会显示“暂无数据”或对应缺项，不填造数值。

