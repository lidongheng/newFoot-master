'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { cups } = require('../../../crawler-server/config');
const { readReport } = require('../../../analysis-cli/src/teamOverview');

function createTeamPowerData(leagueKey) {
  const league = cups[leagueKey];
  if (!league || league.type !== 'league') throw new Error(`未配置的联赛：${leagueKey}`);
  const schedule = { jh: {} };
  vm.runInNewContext(fs.readFileSync(league.paths.cupScheduleData, 'utf8'), schedule, { timeout: 5000 });
  const season = schedule.arrLeague[4];
  if (typeof season !== 'string') throw new Error('赛程缺少赛季');
  // 只读取既有报告中的结构化数据，不重新统计，也不修改原报告。
  const file = path.join(league.paths.cupAnalyzer, 'teamAgent', '球队战力.html');
  const report = readReport(file, '球队战力', leagueKey, season);
  return { title: report.title, league: leagueKey, season, columns: report.columns, rows: report.rows, description: report.source.description };
}

module.exports = { createTeamPowerData };

