const test = require('node:test');
const assert = require('node:assert/strict');
const { loadXgStorySource, buildRangeMarkets, buildRange, createXgStoryData } = require('../scripts/xgStoryData.cjs');
const { buildReport } = require('../../../analysis-cli/src/aggregators');
const { tableRows } = require('../../../analysis-cli/src/renderers');
const { buildRows } = require('../../../analysis-cli/bin/xgStory');

const source = loadXgStorySource();
const marketColumns = ['总亚盘排名', '总大小盘排名', '总亚盘赢盘率（%）', '大球率（%）'];

test('起止区间逐列对应原 CLI 统计，包含非第一轮起始与单轮区间', () => {
  for (const [start, end] of [[1, 13], [5, 10], [8, 8]]) {
    const options = { ...source.options, roundRange: { start, end } };
    const report = buildReport(source.context, source.dataset, source.normalized, options);
    const inputs = { ...source.market };
    for (const id of options.metrics) inputs[id] = tableRows('teams', report.teams.rankings[id]);
    const actual = buildRange(source, start, end);
    const originalRows = buildRows(inputs);
    for (const row of actual.rows) {
      const original = originalRows.find((item) => item['球队'] === row['球队']);
      for (const column of Object.keys(row).filter((key) => !marketColumns.includes(key))) assert.equal(row[column], original[column]);
    }
    assert.deepEqual(buildRange(source, start, end, true).rows, originalRows);
    assert.equal(actual.expectedMatches, report.metadata.expectedMatches);
    assert.equal(actual.availableMatches, report.metadata.availableMatches);
    assert.ok(source.context.matches.size > actual.expectedMatches);
  }
  assert.notDeepEqual(buildRange(source, 1, 10).rows, buildRange(source, 5, 10).rows);
});

test('全部轮次与区间报告独立，压缩快照还原一致，总盘报告保留源值', () => {
  const data = createXgStoryData(source);
  assert.equal(data.rounds.length, 34);
  assert.equal(Object.keys(data.ranges).length, 595);
  assert.equal(data.defaultStart, 1);
  assert.equal(data.defaultEnd, 34);
  for (const [start, end] of [[5, 10], [8, 8], [1, 34]]) {
    const report = data.reports[data.ranges[`${start}-${end}`]];
    const rows = report.rows.map((values) => Object.fromEntries(data.columns.map((column, index) => [column, values[index]])));
    assert.deepEqual(rows, buildRange(source, start, end).rows);
  }
  const allRows = data.allReport.rows.map((values) => Object.fromEntries(data.columns.map((column, index) => [column, values[index]])));
  assert.deepEqual(allRows, buildRange(source, 1, 34, true).rows);
  assert.notDeepEqual(allRows, buildRange(source, 1, 34).rows);
  for (const row of allRows) {
    const id = source.context.teams.find((team) => team.name === row['球队']).id;
    const asian = source.market.TotalPanLu.find((item) => String(item[1]) === id);
    const total = source.market.TotalBs.find((item) => String(item[1]) === id);
    assert.deepEqual(marketColumns.map((column) => row[column]), [asian[0], total[0], asian[10], total[6]]);
  }
});

function scheduleFixture(rows) {
  return { arrTeam: [[1, '甲'], [2, '乙'], [3, '丙']], jh: { R_1: rows } };
}

function game(score, handicap, total, status = -1) {
  return [101, 36, status, '2026-09-01 12:00', 1, 2, score, '', '', '', handicap, null, total];
}

test('区间盘口：正负让球、客队反向、半赢半输、整盘走盘和大小拆盘', () => {
  const cases = [
    ['2-0', 1, '2.5', 100, 0],
    ['1-1', -0.5, '2', 100, 0],
    ['1-0', 0.75, '0.5/1', 100, 100],
    ['1-0', 1.25, '1/1.5', 0, 0],
    ['0-1', -1.25, '0.75', 100, 100],
    ['0-1', -0.75, '1.25', 0, 0],
    ['1-0', 1, '1', 0, 0],
  ];
  for (const [score, handicap, total, homeRate, bigRate] of cases) {
    const result = buildRangeMarkets(scheduleFixture([game(score, handicap, total)]), 1, 1);
    assert.equal(result.asianHandicap.get('1').rate, homeRate);
    const awayRate = handicap === 1 && score === '1-0' ? 0 : 100 - homeRate;
    assert.equal(result.asianHandicap.get('2').rate, awayRate);
    assert.equal(result.overUnder.get('1').rate, bigRate);
    assert.equal(result.overUnder.get('2').rate, bigRate);
    assert.deepEqual(result.overUnder.get('3'), { rank: null, rate: null });
  }
});

test('走盘计入分母，同率并列，未赛和其他轮次不纳入', () => {
  const schedule = scheduleFixture([game('1-0', 0, '0.5'), game('0-0', 0, '0')]);
  schedule.jh.R_1[1][0] = 102;
  schedule.jh.R_1.push(game('', null, '', 0));
  schedule.jh.R_2 = [game('0-1', 0, '2.5')];
  const result = buildRangeMarkets(schedule, 1, 1);
  assert.equal(result.asianHandicap.get('1').rate, 50);
  assert.equal(result.overUnder.get('1').rate, 50);
  assert.equal(result.overUnder.get('1').rank, 1);
  assert.equal(result.overUnder.get('2').rank, 1);
  const ties = scheduleFixture([game('1-1', 0, '2.5')]);
  const next = game('1-0', 0, '2.5');
  next[0] = 102;
  next[5] = 3;
  ties.jh.R_1.push(next);
  const ranked = buildRangeMarkets(ties, 1, 1).overUnder;
  assert.deepEqual([...ranked.values()].map((item) => item.rank), [1, 1, 1]);
  const winning = game('0-1', 0, '2.5');
  winning[0] = 103;
  ties.jh.R_1 = [winning];
  const zero = game('0-1', 0, '2.5');
  zero[0] = 104;
  zero[5] = 3;
  ties.jh.R_1.push(zero);
  const ranking = buildRangeMarkets(ties, 1, 1).asianHandicap;
  assert.deepEqual([...ranking.values()].map((item) => item.rank), [3, 1, 1]);
});

test('非法盘口明确指出比赛 ID，不补值；缺失技术数据不影响盘口', () => {
  assert.throws(() => buildRangeMarkets(scheduleFixture([game('1-0', null, '2.5')]), 1, 1), /101.*\[10\]/);
  assert.throws(() => buildRangeMarkets(scheduleFixture([game('1-0', 0, '')]), 1, 1), /101.*\[12\]/);
  const original = buildRange(source, 5, 10);
  const noTech = { ...source, dataset: { ...source.dataset, matches: [] }, normalized: { ...source.normalized, teamMatches: [] } };
  const withoutTech = buildRange(noTech, 5, 10);
  assert.equal(withoutTech.availableMatches, 0);
  for (const row of withoutTech.rows) {
    const expected = original.rows.find((item) => item['球队'] === row['球队']);
    for (const column of marketColumns) assert.equal(row[column], expected[column]);
    assert.equal(row['场均xG'], null);
  }
});

test('无已完赛比赛的区间保持空数据，缺失 xG 保持 null 且报告样本差异', () => {
  const emptySource = { ...source, context: { ...source.context, matches: new Map() } };
  assert.deepEqual(buildRange(emptySource, 1, 1), { rows: [], samples: [], expectedMatches: 0, availableMatches: 0 });
  const normalized = { ...source.normalized, teamMatches: source.normalized.teamMatches.map((row) => {
    if (row.teamId !== '88') return row;
    const metrics = { ...row.metrics };
    delete metrics.xg;
    delete metrics.goalsMinusXg;
    return { ...row, metrics };
  }) };
  const report = buildRange({ ...source, normalized }, 5, 10);
  const row = report.rows.find((item) => item['球队'] === '拜仁慕尼黑');
  assert.equal(row['场均xG'], null);
  assert.equal(row['场均xG排名'], null);
  assert.equal(row['实际进球-xG'], null);
  const sample = report.samples.find((item) => item.team === '拜仁慕尼黑');
  assert.equal(sample.xg, 0);
  assert.ok(sample.expected > 0);
});
