# 英超球队前端空壳

`epl/teamAgent` 下的 20 个球队目录分别是 Vite + Vue 项目。本目录统一维护构建配置和启动逻辑，已有球队数据、报告、CommonJS 配置继续由原来的工具使用。

## 安装与使用

在仓库根目录执行 `pnpm install --frozen-lockfile`。然后进入任意球队目录：

```powershell
cd C:\www\newFoot-master\cup-analyzer\epl\teamAgent\Arsenal
pnpm dev
pnpm build
pnpm preview
```

开发和预览地址以终端输出为准。多个球队同时启动时，Vite 会选择可用端口。每队独立输出到自己的 `dist`；原有文件不会被复制进去。

从仓库根目录构建所有球队：

```powershell
pnpm --filter '@epl/*' --if-present --workspace-concurrency=1 run build
```

## 共享资源

- Vue 3.5.46、Vite 7.3.8、`@vitejs/plugin-vue` 6.1.1 使用精确版本，通过 pnpm 复用依赖。
- Element Plus 2.14.8、中文语言包和样式，以及 ECharts 6.0.0，读取仓库根目录的 `shared-assets`；不通过 npm 安装到球队项目，也不重复打包。
- 启动逻辑先把模块 Vue 提供给 Element Plus，再加载共享库、注册中文语言包并挂载 Vue；不加载 `shared-assets/vue`，保证同一应用使用同一份 Vue。
- 开发和预览服务器均提供 `/shared-assets/` 所需文件。`dist` 不能通过 `file://` 独立打开；若后续部署，需要由站点提供同样的公共资源路径。
- 缺少资源时加载失败并报告错误，不使用 CDN、Mock 或兜底数据。

后续图表代码可在组件挂载后通过公共入口取得已加载的 ECharts：

```js
import { getECharts } from '@epl/team-app-shared/echarts';

const echarts = getECharts();
```

图表和交互逻辑应放入 `usexxx.js` composable，Vue 文件负责引入 composable 并消费响应式数据。当前 `App.vue` 保持空白，不接后端接口。

## 数据边界

Vite 仅构建当前球队的入口依赖，`publicDir` 已关闭，不监听 `basicData`、`database` 和 Markdown 文件。开发服务器拒绝读取 `basicData`、`database`、球队 `config.js`、工作流及敏感文件。

现有 `crawler-server`、`analysis-cli` 仍然是后续采集和分析的依赖；本次没有新增或修改它们的接口。

每队的本地 SQLite 位于 `database/team.sqlite`，当前为空库。初始化命令和 Node.js 访问方式见 [球队数据库说明](../../crawler-server/TEAM_DATABASE.md)。
