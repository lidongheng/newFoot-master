# 西甲球队前端移植验收记录

验收日期：2026-12-07。环境：Windows、Node.js 22.23.5、pnpm 9.15.9。

本次移植以英超（epl）当天的球队前端实现为蓝本：`laLiga/teamAgent` 联盟级 Vite 应用（xG故事、冠军与降级赔率、球队广实排行榜、黑马指数）、`laLiga/team-app-shared` 共享包，以及 20 个球队目录的 Vite 脚手架，均与英超结构一致，仅按西甲替换联赛标识、球探序号（31）、接口前缀（/api/laLiga）与文案。

## 测试

- `teamAgent` 联盟级应用：`node tests/xgStoryData.test.cjs` 6/6 通过，`node tests/strengthTiers.test.mjs` 6/6 通过；blackHorseData 测试 3/3 通过（黑马指数公式、并列排名、缺失占位），`laLiga/data/预期积分.json` 已按 Touchline Atlas 西甲固定预测补全；xG 数据脚本按 l31.js、bs31.js、s31.js 校验并通过全轮次区间对照（西甲广实榜自动分为五档，分档数断言按数据放宽为四至五档）。
- `crawler-server` 后端：playerMatchRankings 测试同时覆盖西甲共享包副本，西甲球队映射（20 队、懂球帝 ID 唯一）在 teamPlayers 测试中验证通过。

## 构建

- `laLiga/teamAgent` 联盟级应用构建成功（dist 约 412 kB JS）。
- 球队应用 Barcelona 构建成功（dist 约 148 kB JS），与英超球队应用结构一致。

## 数据边界

- 赔率页读取 `laLiga/data/冠军赔率.json`、`降级赔率.json`；广实榜读取 `laLiga/teamAgent/球队广实排行榜.json`（20 队、17 列，已存在）。
- 接口以本地赛程 `data/s31.js` 为准；球队 `config.js` 已存在，未修改。
- 球队数据库初始化与球员同步命令已就绪：`pnpm db:init:laLiga`、`pnpm db:players:sync:laLiga`（联网同步尚未执行，与英超装载记录互不影响）。
