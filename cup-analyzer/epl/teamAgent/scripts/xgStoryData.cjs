const fs = require('node:fs');
const vm = require('node:vm');
const { cups } = require('../../../crawler-server/config');
const { loadContext, readMatches } = require('../../../analysis-cli/src/sources');
const { normalize } = require('../../../analysis-cli/src/normalizers');
const { selectMatches, aggregate } = require('../../../analysis-cli/src/aggregators');
const { buildTeamIndicators } = require('../../../analysis-cli/src/aggregators/teamIndicators');
const { metricsFor } = require('../../../analysis-cli/src/metrics');
const { tableRows } = require('../../../analysis-cli/src/renderers');
const { buildRows, loadMarketInputs } = require('../../../analysis-cli/bin/xgStory');

function loadXgStorySource() {
  const schedule = { jh: {} };
  vm.runInNewContext(fs.readFileSync(cups.epl.paths.cupScheduleData, 'utf8'), schedule, { timeout: 5000 });
  const options = { league: 'epl', season: schedule.arrLeague[4], metrics: ['standings', 'averageXg', 'averageShots', 'goalsMinusXg'] };
  const context = loadContext(options);
  const dataset = readMatches(context);
  const normalized = normalize(context, dataset);
  const market = loadMarketInputs(options);
  return { options, context, dataset, normalized, market };
}

function buildRange(source, start, end) {
  const { context, dataset, normalized, market } = source;
  const options = { ...source.options, roundRange: { start, end } };
  const selected = selectMatches(context, options);
  const matchIds = new Set([...selected.values()].flatMap((ids) => [...ids]));
  const availableMatches = dataset.matches.filter((match) => matchIds.has(match.id)).length;
  if (!matchIds.size) return { rows: [], samples: [], expectedMatches: 0, availableMatches: 0 };
  const teamMatches = normalized.teamMatches.filter((row) => selected.get(row.teamId).has(row.matchId));
  const counts = new Map([...selected].map(([id, matches]) => [id, matches.size]));
  const definitions = metricsFor('teams', options.metrics).filter((metric) => metric.id !== 'standings');
  // 直接复用 CLI 的统计、排名和报告关联逻辑；不覆盖任何已有榜单文件。
  const { rankings } = aggregate('teams', teamMatches, definitions, context.teams, counts);
  Object.assign(rankings, buildTeamIndicators(context, selected, dataset, options).rankings);
  const inputs = { ...market };
  for (const id of options.metrics) inputs[id] = tableRows('teams', rankings[id]);
  const rows = buildRows(inputs);
  const samples = rankings.averageXg.items.map((item) => ({
    team: item.name,
    expected: item.expectedSamples,
    xg: item.validSamples,
    shots: rankings.averageShots.items.find((entry) => entry.id === item.id).validSamples,
  }));
  return { rows, samples, expectedMatches: matchIds.size, availableMatches };
}

function createXgStoryData(source = loadXgStorySource()) {
  const rounds = [...new Set([...source.context.matches.values()].map((match) => match.round))].sort((a, b) => a - b);
  const completedRounds = [...source.context.matches.values()].filter((match) => match.status === -1).map((match) => match.round);
  if (!rounds.length || !completedRounds.length) throw new Error('本地赛程没有可用于 xG 报告的已完赛轮次。');
  const ranges = {};
  const reports = {};
  let columns;
  for (const start of rounds) {
    for (const end of rounds.filter((round) => round >= start)) {
      const completed = completedRounds.filter((round) => round >= start && round <= end);
      let key = 'empty';
      if (completed.length) key = `${Math.min(...completed)}-${Math.max(...completed)}`;
      ranges[`${start}-${end}`] = key;
      // 包含未赛轮次的不同选择可能对应同一组已完赛比赛，只传输一次统计结果。
      if (Object.hasOwn(reports, key)) continue;
      const report = buildRange(source, start, end);
      if (report.rows.length) columns = Object.keys(report.rows[0]);
      // 按列保存数值，避免每个区间重复传输十二列的字段名称。
      reports[key] = { ...report, rows: report.rows.map((row) => Object.values(row)) };
    }
  }
  return { season: source.options.season, rounds, defaultStart: rounds[0], defaultEnd: Math.max(...completedRounds), columns, ranges, reports };
}

module.exports = { loadXgStorySource, buildRange, createXgStoryData };
