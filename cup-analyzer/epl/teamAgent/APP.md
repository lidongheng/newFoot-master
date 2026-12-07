# Team Agent 前端

本目录是独立的 Vite + Vue 3.5 项目，包名为 `@epl/team-agent`。

在本目录执行：

```bash
pnpm dev
pnpm build
pnpm preview
pnpm test
```

也可在仓库根目录执行 `pnpm --filter @epl/team-agent dev`。

沿用现有项目版本：Vue 3.5.46、Vite 7.3.8、@vitejs/plugin-vue 6.1.1。
依赖安装使用仓库根目录的 `pnpm install` 和统一锁文件。

首个页面为“xG告诉我们的故事”。开始轮次和结束轮次可以独立选择，按包含起止轮次的区间统计；开始轮次大于结束轮次时明确提示，不自动修改选项。支持球队搜索、表头排序与有效样本查看。

启动开发服务或构建时，`scripts/xgStoryData.cjs` 读取本地赛程、球队比赛数据和盘口文件，复用 analysis-cli 的校验、聚合、排名、表格与 xgStory 关联逻辑，生成所有可选轮次区间的前端数据，不覆盖已有榜单或静态报告。赛季与轮次来自本地赛程，默认结束轮次为本地最近已完赛轮次。更新本地数据后需重启开发服务或重新构建。

四项总盘字段沿用源文件的总盘统计，不随轮次筛选变化；其余指标按区间重算，缺失样本不补零。没有 Mock 数据、SQLite 依赖、数据库初始化或后端接口。
后续与 Mock 数据交互的逻辑放在 `src/composables/usexxx.js`，Vue 组件引入 composable 并消费响应式数据。

`package.json` 不设置 `type: module`，保留已有球队 `config.js` 的 CommonJS 语义；Vite 配置使用 `.mjs`。
已有球队子目录、数据和研究文档保持原状。
