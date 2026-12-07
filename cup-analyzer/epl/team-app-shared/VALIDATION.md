# 空壳项目验收记录

验收日期：2026-12-07。环境：Windows、Node.js 22.23.5、pnpm 9.15.9。

## 逐队构建

20 队顺序构建全部成功，累计 46.161 秒。进程耗时包含 Node/Vite 启动，Vite 构建耗时取终端输出；构建期间同时启动了两个开发服务器，结果仅代表本机本次测量。

| 球队目录 | 进程耗时（秒） | Vite 构建耗时 |
| --- | ---: | ---: |
| AFC_Bournemouth | 1.271 | 660ms |
| Arsenal | 1.492 | 756ms |
| Aston_Villa | 1.363 | 734ms |
| Brentford | 1.423 | 812ms |
| Brighton_Hove_Albion | 1.570 | 923ms |
| Chelsea | 2.846 | 1.83s |
| Coventry_City | 3.410 | 2.25s |
| Crystal_Palace | 2.753 | 1.70s |
| Everton | 2.432 | 1.53s |
| Fulham | 2.776 | 1.89s |
| Hull_City | 3.107 | 1.68s |
| Ipswich_Town | 2.672 | 1.69s |
| Leeds_United | 2.679 | 1.77s |
| Liverpool | 2.595 | 1.43s |
| Manchester_City | 2.634 | 1.52s |
| Manchester_United | 2.206 | 1.28s |
| Newcastle_United | 2.190 | 1.36s |
| Nottingham_Forest | 2.323 | 1.42s |
| Sunderland_A.F.C | 2.187 | 1.21s |
| Tottenham_Hotspur | 2.228 | 1.37s |

## 浏览器与文件检查

- 使用本机 Chrome 无头浏览器，检查 Arsenal、Liverpool 各自的开发与构建预览，共四个场景。
- 四个场景均成功挂载空白 App，加载四个公共资源，确认 Vue 3.5.46、Element Plus 2.14.8、ECharts 6.0.0。
- 临时挂载 Element Plus 按钮并验证点击后响应式更新；临时绘制 ECharts SVG 柱状图并检查实际图形。测试结束后销毁测试组件与图表。
- 两个开发场景均临时修改 App.vue，在不刷新页面的情况下通过 HMR 显示 Element Plus 按钮；恢复源文件后再次通过 HMR 回到空白。
- ECharts 公共模块返回已加载的同一个 ECharts 实例；页面未请求 shared-assets/vue 浏览器脚本。
- 未捕获到浏览器运行异常；不存在的公共资源返回 404，开发服务器读取球队 config.js 返回 403。
- 20 队 CommonJS config.js 仍可读取；App.vue 均恢复为空白，dist 仅包含 index.html 和业务脚本。公共库与 basicData 未复制进产物。
- 逐项比较原锁文件的 importer、package、snapshot，旧项目锁定内容保持一致；全 workspace 的冻结锁文件检查通过。
- 首次前端空壳验收时，crawler-server、analysis-cli、shared-assets 和原有数据、报告未修改；验收用开发与预览进程已停止。

## SQLite 空库补充验收

- 20 个球队目录均已创建 `database/team.sqlite`，每个文件 4096 字节，`integrity_check` 均为 `ok`，数据库 schema 为空。
- 重复执行初始化命令，20 个数据库的 SHA-256 均保持一致；连接关闭后无残留日志文件。
- 新增 3 项数据库测试通过：有效空库、重复初始化与隔离及事务回滚、未初始化与非法配置报错；原有 13 项 teamAgent 测试全部通过。
- 通过真实 Vite 开发服务器验证，普通 URL 与 `/@fs/` 路径访问数据库均返回 403，数据库目录已排除文件监听。
- 阿森纳项目重新构建成功，仍仅转换 12 个模块，数据库未进入前端产物。
- SQLite 驱动原生模块已安装成功，全仓冻结锁文件检查通过；本轮之前的依赖锁定内容逐项保持一致。

## 球员概览页面验收

2026-12-07：20 队最终构建全部成功，顺序构建进程总耗时 31.539 秒；每队仅转换 17 个模块，Element Plus 和 ECharts 继续使用共享成品。

- 只读接口及现有数据库、采集流程回归共 24 项测试通过，覆盖 19 列、NULL/0 保留、球队隔离、404/503/500、POST 拒绝以及不创建或修改数据库。
- 实际启动 crawler-server，逐一请求 20 队接口，返回 570 条真实人员记录。
- Chrome 验证 Arsenal、Tottenham_Hotspur 的开发与构建预览，共四个场景，分别展示 25 和 32 条记录。
- 四个场景均验证齿轮打开、取消体重列、清空展示列和全选恢复，NULL 显示为“缺失”、真实进球 0 显示为 0。
- 实际停止并恢复本次启动的后端进程，验证页面错误提示和刷新恢复。
- 请求前后逐个比较 20 个 SQLite 文件 SHA-256，全部一致；测试启动的后台、开发及预览进程均已停止。

| 球队目录 | 构建进程耗时（秒） |
| --- | ---: |
| AFC_Bournemouth | 1.522 |
| Arsenal | 1.598 |
| Aston_Villa | 1.649 |
| Brentford | 1.892 |
| Brighton_Hove_Albion | 1.486 |
| Chelsea | 1.560 |
| Coventry_City | 1.662 |
| Crystal_Palace | 1.614 |
| Everton | 1.518 |
| Fulham | 1.441 |
| Hull_City | 1.436 |
| Ipswich_Town | 1.580 |
| Leeds_United | 1.476 |
| Liverpool | 1.579 |
| Manchester_City | 1.446 |
| Manchester_United | 1.556 |
| Newcastle_United | 1.747 |
| Nottingham_Forest | 1.520 |
| Sunderland_A.F.C | 1.668 |
| Tottenham_Hotspur | 1.582 |
