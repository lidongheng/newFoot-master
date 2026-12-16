# 欧会杯 TeamAgent 前端

本目录是独立的 Vite + Vue 3.5 项目，包名为 `@uefaconferenceleague/team-agent`。

在本目录执行：

```bash
pnpm --ignore-workspace install --frozen-lockfile
pnpm dev
pnpm build
pnpm preview
```

应用从本地欧会杯赛程、榜单 Markdown 与赔率 Markdown 读取数据，不提供后端 API。开发和构建时由 `scripts/uefaConferenceLeagueData.cjs` 生成虚拟数据模块；Vue 页面只消费 composable 暴露的数据与事件。Vite 开发服务器禁止直接访问 Markdown、球队 `basicData`、数据库及配置文件。

赛事范围按赛程的实际杯赛阶段键排列，并复用仓库的正赛阶段过滤；资格赛与资格赛附加赛不进入球队列表或阶段筛选。赛程阶段积分是用于跨队比较的结果，不代表官方积分榜或晋级榜。

当前展示 `xG告诉我们的故事.md` 和 `球队战力.md`。冠军赔率页读取 `../data/冠军赔率.md`，当前没有来源文件。缺少数据的页面保留导航入口并显示缺项。重跑报告后重启开发服务或重建预览。
