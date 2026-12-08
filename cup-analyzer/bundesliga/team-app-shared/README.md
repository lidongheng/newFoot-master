# 德甲球队前端

`bundesliga/teamAgent` 下的 18 个球队目录分别是 Vite + Vue 项目。本目录统一维护构建配置和启动逻辑，已有球队数据、报告、CommonJS 配置继续由原来的工具使用。结构与英超 `epl/team-app-shared` 保持一致，仅球队身份与接口前缀按本联赛替换。

## 安装与使用

在仓库根目录执行 `pnpm install --frozen-lockfile`。先在一个终端启动现有后端服务：

```powershell
cd C:\www\newFoot-master\cup-analyzer\crawler-server
pnpm start
```

再在另一个终端进入任意球队目录：

```powershell
cd C:\www\newFoot-master\cup-analyzer\bundesliga\teamAgent\AC_Milan
pnpm dev
pnpm build
pnpm preview
```

开发和预览地址以终端输出为准。多个球队同时启动时，Vite 会选择可用端口。每队独立输出到自己的 `dist`；原有文件不会被复制进去。

从仓库根目录构建所有球队：

```powershell
pnpm --filter '@bundesliga/*' --if-present --workspace-concurrency=1 run build
```

## 共享资源

- Vue 3.5.46、Vite 7.3.8、`@vitejs/plugin-vue` 6.1.1 使用精确版本，通过 pnpm 复用依赖。
- Element Plus 2.14.8、中文语言包和样式，以及 ECharts 6.0.0，读取仓库根目录的 `shared-assets`；不通过 npm 安装到球队项目，也不重复打包。
- 启动逻辑先把模块 Vue 提供给 Element Plus，再加载共享库、注册中文语言包并挂载 Vue；不加载 `shared-assets/vue`，保证同一应用使用同一份 Vue。
- 开发和预览服务器均提供 `/shared-assets/` 所需文件。`dist` 不能通过 `file://` 独立打开；若后续部署，需要由站点提供同样的公共资源路径。
- 缺少资源时加载失败并报告错误，不使用 CDN、Mock 或兜底数据。

后续图表代码可在组件挂载后通过公共入口取得已加载的 ECharts：

```js
import { getECharts } from '@bundesliga/team-app-shared/echarts';

const echarts = getECharts();
```

图表和交互逻辑放入 `usexxx.js` composable，Vue 文件负责引入 composable 并消费响应式数据。

## 球队页面

每个球队项目顶部提供“球员概览”“球队未来一个月赛程”“球队最近赛程”和“单场球员表现”四个页面，各队 `App.vue` 通过 `useTeamWorkspace.js` 管理当前页面。

### 球员概览

- 使用 Element Plus 表格展示本队 `players` 表的全部 19 个字段，包含主教练。
- 右上角齿轮打开列选择面板，可勾选显示列、全选或清空；选择仅保留在当前页面，不写入数据库。
- NULL 明确显示为“缺失”，真实数字 0 和原始字符串保持原值；不填充 Mock 或兜底数据。
- 刷新按钮重新读取数据库；请求失败时展示错误，后端恢复后可再次刷新。空表显示“暂无球员数据”。
- 球队身份由 Vite 读取各自 `config.js` 后注入，不从 URL 猜测，也不直接向浏览器提供配置文件。

开发和构建预览均通过 `/api` 代理访问现有 `crawler-server`，目标端口读取 `crawler-server/config/index.js` 的 `port`（当前 5001）。页面运行时需要后端服务；后端停止不会影响纯前端构建。若以后部署到其他站点，需要配置同源 `/api` 反向代理。

### 球队未来一个月赛程

共用 `FutureSchedule.vue` 展示对应球队现有 HTML 报告中的说明和 `ranking-data` 表格，保留搜索和排序。危险显示红色、警告显示黄色、良好显示黑色、一周一赛显示绿色。页面只读取报告，不重新计算或修改原报告；缺少报告时显示接口错误，不以空列表代替。

### 球队最近赛程

共用 `RecentSchedule.vue` 读取球队画像 JSON 的完整 `futureSchedule`，展示近期已完赛、`currentMatch` 和全部 `matches`；近期已完赛行取自 `recentMatches`。赛程元数据和每场比赛对象的全部字段动态展示，支持搜索、排序和刷新，不重算或补齐 JSON 字段。

### 单场球员表现

先从本队已完赛比赛中手动选择一场，页面不会自动选中。选择后按本场 `playerStats.json` 的 `statTitles` 展示全部数值指标，并分别统计事件数组中的进球、助攻、处罚、换人等事件。每个指标生成一张表，顶部指标表可搜索、全选和清空。

- “全部（双方）”“本队”“对手”切换排行范围；各表只显示当前范围的前五名，同时显示全场名次和所属队名次。
- 关注球员面板展示其已选指标的本场数值和前五内名次；不在前五时显示“未进入前五”。
- 并列名次采用 1、1、3；默认按数值从高到低。0 分钟球员不参与名次，缺失指标不按 0 处理。
- 比赛列表仅含本队配置赛季的已完赛比赛；比赛文件缺失或身份校验失败时显示原因，不产生排行榜。

## 数据边界

Vite 仅构建当前球队的入口依赖，`publicDir` 已关闭，不监听 `basicData`、`database` 和 Markdown 文件。开发服务器拒绝读取 `basicData`、`database`、球队 `config.js`、工作流及敏感文件。

现有 `crawler-server` 提供只读接口 `GET /api/bundesliga/teams/{球队目录名}/players`、`GET /api/bundesliga/teams/{球队目录名}/future-schedule`、`GET /api/bundesliga/teams/{球队目录名}/recent-schedule`、`GET /api/bundesliga/teams/{球队目录名}/matches` 和 `GET /api/bundesliga/teams/{球队目录名}/matches/{matchId}/player-rankings`。最近赛程接口返回画像 JSON 的完整 `futureSchedule`；未来一个月赛程接口继续读取现有 HTML 报告。接口契约见 `crawler-server/api/team-players.openapi.json`。

每队的本地 SQLite 位于 `database/team.sqlite`，已装载的球员数据直接供页面查询。初始化、同步命令和 Node.js 访问方式见 [球队数据库说明](../../crawler-server/TEAM_DATABASE.md)。
