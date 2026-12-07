const test = require('node:test');
const assert = require('node:assert/strict');
const { loadXgStorySource, buildRange, createXgStoryData } = require('../scripts/xgStoryData.cjs');
const { buildReport } = require('../../../analysis-cli/src/aggregators');
const { tableRows } = require('../../../analysis-cli/src/renderers');
const { buildRows } = require('../../../analysis-cli/bin/xgStory');

const source = loadXgStorySource();

test('起止区间逐列对应原 CLI 统计，包含非第一轮起始与单轮区间', () => {
  for (const [start, end] of [[1, 13], [5, 10], [8, 8]]) {
    const options = { ...source.options, roundRange: { start, end } };
    const report = buildReport(source.context, source.dataset, source.normalized, options);
    const inputs = { ...source.market };
    for (const id of options.metrics) inputs[id] = tableRows('teams', report.teams.rankings[id]);
    const actual = buildRange(source, start, end);
    assert.deepEqual(actual.rows, buildRows(inputs));
    assert.equal(actual.expectedMatches, report.metadata.expectedMatches);
    assert.equal(actual.availableMatches, report.metadata.availableMatches);
    assert.ok(source.context.matches.size > actual.expectedMatches);
  }
  assert.notDeepEqual(buildRange(source, 1, 10).rows, buildRange(source, 5, 10).rows);
});

test('全部轮次可选择，压缩快照还原一致，总盘字段不随区间变化', () => {
  const data = createXgStoryData(source);
  assert.equal(data.rounds.length, 38);
  assert.equal(Object.keys(data.ranges).length, 741);
  for (const [start, end] of [[5, 10], [8, 8], [1, 38]]) {
    const report = data.reports[data.ranges[`${start}-${end}`]];
    const rows = report.rows.map((values) => Object.fromEntries(data.columns.map((column, index) => [column, values[index]])));
    assert.deepEqual(rows, buildRange(source, start, end).rows);
  }
  const full = buildRange(source, 1, 13);
  const part = buildRange(source, 5, 10);
  for (const row of part.rows) {
    const original = full.rows.find((item) => item['球队'] === row['球队']);
    for (const column of ['总亚盘排名', '总大小盘排名', '总亚盘赢盘率（%）', '大球率（%）']) assert.equal(row[column], original[column]);
  }
});

test('无已完赛比赛的区间保持空数据，缺失 xG 保持 null 且报告样本差异', () => {
  const emptySource = { ...source, context: { ...source.context, matches: new Map() } };
  assert.deepEqual(buildRange(emptySource, 1, 1), { rows: [], samples: [], expectedMatches: 0, availableMatches: 0 });
  const normalized = { ...source.normalized, teamMatches: source.normalized.teamMatches.map((row) => {
    if (row.teamId !== '19') return row;
    const metrics = { ...row.metrics };
    delete metrics.xg;
    delete metrics.goalsMinusXg;
    return { ...row, metrics };
  }) };
  const report = buildRange({ ...source, normalized }, 5, 10);
  const row = report.rows.find((item) => item['球队'] === '阿森纳');
  assert.equal(row['场均xG'], null);
  assert.equal(row['场均xG排名'], null);
  assert.equal(row['实际进球-xG'], null);
  const sample = report.samples.find((item) => item.team === '阿森纳');
  assert.equal(sample.xg, 0);
  assert.ok(sample.expected > 0);
});
