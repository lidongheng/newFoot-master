'use strict';

const fs = require('node:fs');
const path = require('node:path');
const config = require('../config');
const { scheduleRows } = require('../../analysis-cli/src/scheduleRows');
const { teamDirectory } = require('../utils/teamProfileData');
const { resolveMatchInLeague, resolveMatchInCompetition, reportContext, profilePath } = require('../utils/reportMatchResolver');
const { seasonFolder } = require('../utils/teamAgent');
const { extractTeamSections } = require('./preMatchReportGenerator');
const { findDomesticLeague, supportsCupPlayerReports } = require('../utils/cupDomesticLeagueReport');
const { parseArgs, getReportContext, resolveReportTeam, updateTeamReport, updateReport } = require('./leagueBlackHorseIndex');

const groups = [
  [['RB', 'LB', 'RWB', 'LWB'], ['助攻', '犯规', '抢断']],
  [['CB', 'RCB', 'LCB'], ['解围次数', '传球次数', '犯规', '封堵', '抢断']],
  [['CDM', 'LDM', 'RDM', 'CM'], ['助攻', '抢断', '拦截', '传球次数']],
  [['CAM', 'RAM', 'LAM'], ['助攻', '进球', '抢断']],
  [['LW', 'LM', 'RW', 'RM'], ['进球', '助攻', '带球过人']],
  [['ST', 'CF'], ['进球', '助攻']],
];
const fields = {
  犯规: 'Fouls', 抢断: 'Steal', 解围次数: 'Clearances', 传球次数: 'PassBall',
  封堵: 'ShotsBlocked', 拦截: 'Intercept', 带球过人: 'ControlPass',
};

function readAppearances(match, teamRow) {
  const [id, , , englishName] = teamRow;
  const root = match.league.paths.cupAnalyzer;
  const directory = teamDirectory(root, { id, englishName });
  const games = scheduleRows({ jh: match.schedule.rounds }, 'league');
  const appearances = new Map();
  for (const [gameId, { row }] of games) {
    if (row[2] !== -1 || ![row[4], row[5]].includes(id)) continue;
    const kickoff = row[3].length === 16 ? row[3] + ':00' : row[3];
    if (kickoff >= match.matchTime) continue;

    const file = path.join(root, 'teamAgent', directory, 'basicData', match.season, gameId, 'playerStats.json');
    // 缺整场数据时无法确定哪些球员出场，不能把已采集的部分当作赛季累计。
    if (!fs.existsSync(file)) {
      console.warn('缺少整场球员统计：' + file);
      return new Map();
    }
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    const team = row[4] === id ? data.home : data.away;
    if (String(data.matchId) !== gameId || Number(team.teamId) !== id || !team.players.length) {
      throw new Error('球员统计与赛程不符：' + file);
    }
    // 联赛仅按本队球衣号关联。不同来源的译名不参与匹配。
    const seen = new Set();
    for (const player of team.players) {
      if ([0, '0'].includes(player.stats?.PlayingTime) && !player.events?.some((event) => event.kind === 'ChangeUp')) continue;
      const number = Number(player.playerNum);
      if (!Number.isInteger(number) || number <= 0) continue;
      if (seen.has(number)) throw new Error('单场球衣号重复：' + gameId + '/' + number);
      seen.add(number);
      if (!appearances.has(number)) appearances.set(number, []);
      appearances.get(number).push(player);
    }
  }
  return appearances;
}

function valueOfMetric(player, metric) {
  if (metric === '助攻' || metric === '进球') {
    if (!Array.isArray(player.events)) return null;
    const kinds = metric === '进球' ? ['Goal', 'Penalty'] : ['Assist'];
    return player.events.filter((event) => kinds.includes(event.kind)).length;
  }
  const value = player.stats?.[fields[metric]];
  return /^\d+$/.test(value) ? Number(value) : null;
}

function summarize(detail, records, metric) {
  const missing = { detail, total: null };
  if (!records?.length) return missing;
  // 跨场同号记录全部累计，场均分母取该号码的实际出场场次。
  let total = 0;
  for (const record of records) {
    const value = valueOfMetric(record, metric);
    if (value === null) return missing;
    total += value;
  }
  return { detail, total, appearances: records.length };
}

function comparePlayers(a, b) {
  if (a.total === null || b.total === null) return Number(a.total === null) - Number(b.total === null);
  // 稳定排序保留完全并列者的阵型行顺序，场均只在渲染时舍入。
  return b.total - a.total || b.total / b.appearances - a.total / a.appearances;
}

function buildComparison(roster, appearances) {
  const result = [];
  const formation = roster.split(/^### 阵型.*$/m)[1];
  if (!formation) throw new Error('大名单缺少阵型');
  for (const line of formation.split(/^#/m)[0].split(/\r?\n/)) {
    if (!line.trim() || line.startsWith('> 请在 `squad-final`')) continue;
    const row = line.trim().match(/^([^（(：]+)(?:\(([^)]+)\))?：(.*)$/);
    if (!row) throw new Error('无法解析阵型行：' + line);
    if (!row[3] || row[2] === 'GK') continue;
    const details = row[3].split('、');
    if (!row[2]) {
      result.push({ title: row[1] + '（未标注位置）', players: details.map((detail) => ({ detail, total: null })) });
      continue;
    }
    const positions = row[2].split('、');
    const metrics = new Set();
    for (const position of positions) {
      const group = groups.find(([codes]) => codes.includes(position));
      if (!group) throw new Error('未定义比较指标的位置：' + position);
      for (const metric of group[1]) metrics.add(metric);
    }
    for (const metric of metrics) {
      const players = details.map((detail) => {
        const number = detail.match(/^(\d+)-/);
        if (!number) return { detail, total: null };
        return summarize(detail, appearances.get(Number(number[1])), metric);
      });
      const label = row[2] === 'CB、LCB、RCB' ? 'CB、RCB、LCB' : row[2];
      result.push({ title: label + metric, players: players.sort(comparePlayers) });
    }
  }
  return result;
}

function domesticComparison(match) {
  let domestic;
  let file;
  try {
    domestic = findDomesticLeague(match);
    const { league, schedule, teamRow } = domestic;
    file = path.join(league.paths.cupAnalyzer, 'teamProfile', profilePath(league, schedule, teamRow[0]));
  } catch (error) {
    console.warn(error.message);
    return null;
  }
  // 只借用杯赛开球时间。赛程、赛季目录、球队画像和逐场统计均来自国内联赛。
  const season = seasonFolder(domestic.scheduleSeason);
  const appearances = readAppearances({ ...domestic, season, matchTime: match.matchTime }, domestic.teamRow);
  if (!appearances.size) return null;
  const { teamName, sections } = extractTeamSections(fs.readFileSync(file, 'utf8'), file);
  if (teamName !== domestic.teamRow[1]) throw new Error('国内联赛画像与球队不匹配：' + file);
  const rows = buildComparison(sections.roster, appearances);
  if (!rows.some((group) => group.players.some((player) => player.total !== null))) return null;
  return { rows, source: { league: domestic.leagueSlug, season: domestic.scheduleSeason } };
}

function updateCupComparison(match) {
  const context = reportContext(match);
  const side = resolveReportTeam(context, match.teamSerial);
  const result = domesticComparison(match);
  updateReport(context, (report) => {
    const team = report[side];
    if (result) {
      team.playerComparison = result.rows;
      team.playerComparisonSource = result.source;
    } else {
      delete team.playerComparison;
      delete team.playerComparisonSource;
      delete report.lineupMatchups;
    }
  });
  console.log(context[side][1] + (result ? '：已更新国内联赛球员对比' : '：缺少国内联赛数据，跳过球员对比'));
}

function main(args) {
  const options = parseArgs(args);
  if (supportsCupPlayerReports(config.activeCupKey)) {
    return updateCupComparison(resolveMatchInCompetition(config.activeCupKey, options.team, options['match-time']));
  }
  const match = resolveMatchInLeague(config.activeCupKey, options.team, options['match-time']);
  const context = getReportContext(match);
  const side = resolveReportTeam(context, options.team);
  const appearances = readAppearances(match, context[side]);
  updateTeamReport(context, options.team, (team) => {
    team.playerComparison = buildComparison(team.sections.roster, appearances);
  });
  console.log('已更新' + context[side][1] + '同位置球员对比：' + context.markdownPath);
}

if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { main, readAppearances, buildComparison, domesticComparison, updateCupComparison };
