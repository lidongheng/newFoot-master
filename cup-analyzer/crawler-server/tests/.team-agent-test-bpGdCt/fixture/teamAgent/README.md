# 测试联赛球队研究（teamAgent）

## 最终目的

研究球队未来比赛的赢盘表现更可能上升还是下降，识别值得持续跟踪的潜力球队。当前只建立数据基础，不把近期赢盘率直接当成未来概率或已验证的预测结论。

## 当前状态

阻塞：缺少赛程：C:\www\newFoot-master\cup-analyzer\crawler-server\tests\.team-agent-test-bpGdCt\fixture\data\s31.js

尚未生成球队配置，需先准备有效赛程，再重新初始化。

初始化不发起联网采集。新建球队的初始状态为未采集、未分析；实际采集完成情况以数据完整性检查和命令统计为准。

## 数据与配置

- 球队名单、比赛 ID、主客队和赛季取自本赛事本地赛程：`data/s31.js`，不回退读取其他赛季。
- 赛后数据源为球探移动端 `https://m.titan007.com/Analy/ShiJian/{matchId}.htm`，复用已迁移的 PostMatchDataCrawler。
- 球队目录使用赛程英文名，Windows 禁止字符和空白替换为下划线，并去除末尾空格和句点；同名附加球队 ID。已有 Barcelona 对应球探 ID 84，保留原目录名。
- 每队 `config.js` 为 CommonJS：`leagueSlug` 为本赛事目录名（fixture）；`leagueSerial` 为球探赛事序号（31）；`season` 为赛程完整赛季；`teamSerial` 为球队 ID；`teamChineseName`、`teamEnglishName` 为赛程中英文名。序号使用字符串。
- 每个球队只收集本目录对应赛事的已完赛比赛；启用mainStageOnly的杯赛从联赛/分组阶段起统计，不包含资格赛及资格赛附加赛。不混入该队其他联赛或杯赛。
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
