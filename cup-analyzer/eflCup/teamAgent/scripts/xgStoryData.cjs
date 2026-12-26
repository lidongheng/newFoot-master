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
const { buildRanking } = require('../../../crawler-server/utils/recentMarketRanking');

function loadXgStorySource() {
  const schedule = { jh: {} };
  vm.runInNewContext(fs.readFileSync(cups.eflCup.paths.cupScheduleData, 'utf8'), schedule, { timeout: 5000 });
  const options = { league: 'eflCup', season: schedule.arrCup[7], metrics: ['standings', 'averageXg', 'averageShots', 'goalsMinusXg'] };
  const context = loadContext(options);
  const { stageSchedule } = require('../../../crawler-server/utils/englishCup');
  const stages = stageSchedule(cups[options.league], schedule);
  for (const match of context.matches.values()) match.round = stages.stageNumbers.get(match.stage);
  const dataset = readMatches(context);
  const normalized = normalize(context, dataset);
  const market = loadMarketInputs(options);
  return { options, context, dataset, normalized, market, schedule: stages };
}

function buildRangeMarkets(schedule, start, end) {
  const jh = Object.fromEntries(Object.entries(schedule.jh).filter(([key]) => {
    const match = /^R_(\d+)$/.exec(key);
    return match !== null && Number(match[1]) >= start && Number(match[1]) <= end;
  }));
  const markets = {};
  for (const market of ['asianHandicap', 'overUnder']) {
    // 先按真实轮次筛选，再取全部样本，不使用近 N 场代替轮次区间。
    // 只使用该盘口有报价的比赛，缺少盘口不计作走盘。
    const field = market === 'asianHandicap' ? 10 : 12;
    const priced = Object.fromEntries(Object.entries(jh).map(([key, games]) => [key, games.filter(row => row[field] != null && row[field] !== '')]));
    const { ranking } = buildRanking({ arrTeam: schedule.arrTeam, selectedIds: schedule.selectedIds, jh: priced }, { market, venue: 'all', round: Number.MAX_SAFE_INTEGER });
    ranking.sort((a, b) => b.wins * a.count - a.wins * b.count);
    const values = new Map(schedule.arrTeam.map((team) => [String(team[0]), { rank: null, rate: null }]));
    let rank = 0;
    ranking.forEach((item, index) => {
      const previous = ranking[index - 1];
      // 比较未舍入的分数，同率并列；展示舍入不影响排名。
      if (index === 0 || item.wins * previous.count !== previous.wins * item.count) rank = index + 1;
      values.set(String(item.teamId), { rank, rate: item.winRate * 100 });
    });
    markets[market] = values;
  }
  return markets;
}

function buildRange(source, start, end, useTotalMarket = false) {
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
  if (!useTotalMarket) {
    const markets = buildRangeMarkets(source.schedule, start, end);
    const teamIds = new Map(context.teams.map((team) => [team.name, team.id]));
    for (const row of rows) {
      const id = teamIds.get(row['球队']);
      const asian = markets.asianHandicap.get(id);
      const total = markets.overUnder.get(id);
      row['总亚盘排名'] = asian.rank;
      row['总亚盘赢盘率（%）'] = asian.rate;
      row['总大小盘排名'] = total.rank;
      row['大球率（%）'] = total.rate;
    }
  }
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
  const defaultStart = rounds[0];
  const defaultEnd = rounds[rounds.length - 1];
  const allReport = buildRange(source, defaultStart, defaultEnd, true);
  return { season: source.options.season, rounds, defaultStart, defaultEnd, columns, ranges, reports, allReport: { ...allReport, rows: allReport.rows.map((row) => Object.values(row)) } };
}

module.exports = { loadXgStorySource, buildRangeMarkets, buildRange, createXgStoryData };
