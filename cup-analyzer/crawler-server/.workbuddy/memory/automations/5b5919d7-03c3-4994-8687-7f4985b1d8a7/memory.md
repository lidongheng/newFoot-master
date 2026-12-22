# 自动化记忆 - 抓取英超 team 27 实际首发

## 2026-12-20 23:25 (计划时间 2026-12-21 00:30 比赛)
- 执行命令：`npx cross-env CUP_ANALYZER_CUP=epl node processors/updateActualLineups.js --team 27 --match-time "2026-12-21 00:30:00"`
- 结果：失败（Exit Code 1），stderr：`主队阵型未公布或无法识别：阿森纳 (主教练: 阿尔特塔)`
- 原因：赛前约 1 小时，主队首发阵型尚未公布。下次可在开赛前 30-45 分钟左右重试。

## 2026-12-20 23:29 (重试)
- 结果：成功（Exit Code 0），更新报告 `C:\www\newFoot-master\cup-analyzer\epl\report\26-27\round-16\阿森纳vs曼彻斯特联.md`
- 输出：警告 曼联预测替补标题 9 人/实际 10 人，按正文比对；双方实际首发与预测对比已写入报告（阿森纳 4-2-3-1，曼联 4-2-3-1）。
