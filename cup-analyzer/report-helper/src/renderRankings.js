'use strict';

const { metrics: injuryMetrics } = require('./injuries');
const { sortTeams } = require('./goodTeams');

const reports = {
  injuries: {
    title: '球队伤病排名', heading: '伤停排名',
    note: '六项合计取当前球队档案，缺失按 0 计算。括号内为该项有效人数/伤停人数。',
    metrics: { injuryCount: '伤停人数', ...injuryMetrics },
    format: displayTotal,
  },
  goodTeams: {
    title: '球队指标对比', heading: '球队排名',
    note: '默认按黑马指数降序。— 表示数据缺失，按该列排序时始终置底。',
    metrics: { blackHorse: '黑马指数', winRate: '全场亚盘赢率', overRate: '全场大球率', goalDiff: '实际进球 − xG' },
    format: displayMetric,
  },
};

function displayMetric(team, key) {
  const value = team[key];
  if (value === null) return '—';
  const sign = value > 0 ? '+' : '';
  if (key === 'blackHorse') return sign + (value * 100).toFixed(1) + '%';
  if (key === 'goalDiff') return sign + value.toFixed(2);
  return value + '%';
}

function displayTotal(team, key) {
  if (key === 'injuryCount') return String(team.injuryCount);
  if (team.injuryCount === 0) return '0';
  const count = team.coverage[key];
  if (count === team.injuryCount) return String(team[key]);
  return `${team[key]}（${count}/${team.injuryCount}）`;
}

function tableRow(cells) {
  const escaped = cells.map((cell) => String(cell).replace(/[\\|]/g, '\\$&').replace(/[\r\n]+/g, ' '));
  return `| ${escaped.join(' | ')} |`;
}

function selectionLabel({ stage, round }) {
  return stage === undefined ? `第 ${round} 轮` : stage;
}

function missingMatch({ team, home, away }) {
  if (team !== undefined) return team;
  if (home !== undefined && away !== undefined) return `${home} vs ${away}`;
  return '';
}

function renderMarkdown({ rounds, ranking, missing }, command) {
  const { title, heading, note, metrics, format } = reports[command];
  const lines = [
    '# ' + title, '', '## 报告覆盖', '',
    '| 赛事 | 赛季 | 轮次或阶段 | 应有场次 | 已读取报告 |',
    '| --- | --- | --- | ---: | ---: |',
  ];
  for (const scope of rounds) {
    const expected = scope.expectedMatches === null ? '未知' : scope.expectedMatches;
    lines.push(tableRow([scope.leagueName, scope.season, selectionLabel(scope), expected, scope.availableMatches]));
  }

  lines.push('', '## ' + heading, '');
  if (ranking.length === 0) {
    lines.push('暂无可排名的球队。');
  } else {
    lines.push(note, '', tableRow(['排名', '球队', '赛事', '轮次或阶段', ...Object.values(metrics)]),
      tableRow(['---:', '---', '---', '---', ...Object.keys(metrics).map(() => '---:')]));
    for (const [index, team] of ranking.entries()) {
      const totals = Object.keys(metrics).map((key) => format(team, key));
      lines.push(tableRow([index + 1, team.team, team.leagueName, selectionLabel(team), ...totals]));
    }
  }

  lines.push('', '## 缺失项', '');
  if (missing.length === 0) {
    lines.push('无缺失项。');
  } else {
    lines.push('| 赛事 | 轮次或阶段 | 球队或比赛 | 比赛 ID | 缺失原因 |', '| --- | --- | --- | --- | --- |');
    for (const item of missing) {
      const matchIds = item.matchIds === undefined ? item.matchId : item.matchIds.join('、');
      const reason = item.file === undefined ? item.reason : `${item.reason}（${item.file}）`;
      lines.push(tableRow([item.leagueName, selectionLabel(item), missingMatch(item), matchIds === undefined ? '' : matchIds, reason]));
    }
  }
  return `${lines.join('\n')}\n`;
}

function renderHtml({ rounds, ranking, missing }, command) {
  const { title, note, metrics, format } = reports[command];
  const custom = command === 'goodTeams';
  const tableSort = custom ? `:default-sort="{ prop: 'blackHorse', order: 'descending' }" @sort-change="onSort"` : '';
  const columnSort = custom ? `sortable="custom" :sort-orders="['descending', 'ascending']"` : 'sortable';
  const sorting = custom ? `
  ${sortTeams.toString()}
  const original = report.rows;
  function onSort({ prop, order }) {
    state.rows = sortTeams(original, prop, order);
  }` : '';
  // prop 保留数字供 Element Plus 排序，插槽单独展示带覆盖人数的文本。
  const rows = ranking.map((team) => ({
    ...team, selection: selectionLabel(team),
    display: Object.fromEntries(Object.keys(metrics).map((key) => [key, format(team, key)])),
  }));
  const coverage = rounds.map((scope) => {
    const expected = scope.expectedMatches === null ? '未知' : scope.expectedMatches;
    return `${scope.leagueName} ${scope.season} ${selectionLabel(scope)} · 已读取 ${scope.availableMatches}/${expected} 场`;
  });
  const issues = missing.map((item) => [
    item.leagueName, selectionLabel(item), missingMatch(item),
    item.matchIds?.join('、') ?? item.matchId, item.reason, item.file,
  ].filter(Boolean).join(' · '));
  const data = JSON.stringify({ rows, metrics, coverage, issues }).replaceAll('<', '\\u003c');
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <link rel="stylesheet" href="../../../shared-assets/element-plus/index.css">
  <style>
    body { margin: 0; color: #203449; background: #f4f7fa; font: 14px/1.7 system-ui, sans-serif; }
    main { max-width: 1600px; margin: auto; padding: 2vw; }
    h1 { margin: 0 0 12px; font-size: 24px; }
    p { color: #506479; }
    .el-tag { margin: 0 8px 4px 0; }
    .el-table { --el-table-header-bg-color: #e3edf6; --el-table-header-text-color: #203449; font-variant-numeric: tabular-nums; }
    details { margin-top: 16px; } summary { cursor: pointer; }
    [v-cloak] { display: none; }
  </style>
</head>
<body>
<main id="app" v-cloak>
  <h1>${title}</h1>
  <el-tag v-for="label in coverage" :key="label" size="large">{{ label }}</el-tag>
  <p>${note} 点击数值列表头可切换排序。</p>
  <el-table :data="rows" ${tableSort} stripe max-height="72vh" empty-text="暂无可排名的球队">
    <el-table-column type="index" label="排名" width="64" fixed></el-table-column>
    <el-table-column prop="team" label="球队" min-width="150" fixed></el-table-column>
    <el-table-column prop="leagueName" label="赛事" min-width="100"></el-table-column>
    <el-table-column prop="selection" label="轮次或阶段" min-width="110"></el-table-column>
    <el-table-column v-for="(label, key) in metrics" :key="key" :prop="key" :label="label"
      ${columnSort} align="right" :min-width="key === 'marketValue' || key === 'goalDiff' ? 170 : 150">
      <template #default="{ row }">{{ row.display[key] }}</template>
    </el-table-column>
  </el-table>
  <details v-if="issues.length"><summary>缺失项（{{ issues.length }}）</summary>
    <ul><li v-for="issue in issues">{{ issue }}</li></ul>
  </details>
  <p v-else>无缺失项。</p>
</main>
<script src="../../../shared-assets/vue/vue.global.prod.js"></script>
<script src="../../../shared-assets/element-plus/index.full.min.js"></script>
<script src="../../../shared-assets/element-plus/zh-cn.min.js"></script>
<script>
  const report = ${data};
  const state = Vue.reactive(report);${sorting}
  Vue.createApp({ setup: () => ({ ...Vue.toRefs(state)${custom ? ', onSort' : ''} }) })
    .use(ElementPlus, { locale: ElementPlusLocaleZhCn }).mount('#app');
</script>
</body>
</html>
`;
}

module.exports = { renderMarkdown, renderHtml };
