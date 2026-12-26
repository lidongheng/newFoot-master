const fs = require('node:fs');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { cups } = require('../config');
const { readSchedule, seasonFolder } = require('../utils/teamAgent');
const { findMatchRows, reportContext, resolveMatchInCompetition } = require('../utils/reportMatchResolver');
const { supportsCupPlayerReports } = require('../utils/cupDomesticLeagueReport');
const { fetchTeamNews } = require('../api/dongqiudiTeamNews');
const { writeNews, beijingTime } = require('../processors/teamNewsReport');

function timestamp(value) {
  const seconds = Date.parse(value.replace(' ', 'T') + '+08:00') / 1000;
  if (!Number.isInteger(seconds) || beijingTime(seconds) !== value) throw new Error('北京时间无效：' + value);
  return seconds;
}

function parseOptions(args, now = Date.now()) {
  const required = ['round', 'team', 'match-time', 'side'];
  const options = Object.fromEntries([...required, 'league', 'start', 'end'].map(key => [key, { type: 'string' }]));
  const { values, tokens } = parseArgs({ args, options, tokens: true });
  if (new Set(tokens.map(token => token.name)).size !== tokens.length) throw new Error('参数重复');
  if (values.league === undefined) values.league = process.env.CUP_ANALYZER_CUP;
  if (!values.league?.trim()) throw new Error('缺少参数 --league，或通过 CUP_ANALYZER_CUP 指定赛事');
  values.league = values.league.trim();
  for (const key of required) {
    if (!values[key]?.trim()) throw new Error('缺少参数 --' + key);
  }
  if (supportsCupPlayerReports(values.league)) {
    if (!/^G\d+[A-Z]*$/.test(values.round)) throw new Error('杯赛阶段无效');
  } else if (!/^[1-9]\d*$/.test(values.round) || !Number.isSafeInteger(Number(values.round))) throw new Error('轮次无效');
  if (!['home', 'away', 'both'].includes(values.side)) throw new Error('side 无效');
  timestamp(values['match-time']);
  // 电脑当前时刻用 Unix 时间截到分钟，避免把本地钟面时间误当作北京时间。
  const end = values.end === undefined ? Math.floor(now / 60000) * 60 : timestamp(values.end);
  const start = values.start === undefined ? end - 48 * 3600 : timestamp(values.start);
  if (start > end) throw new Error('开始时间晚于结束时间');
  return { ...values, start, end };
}

function resolveMatch(options, league) {
  const cup = supportsCupPlayerReports(options.league);
  if (league?.type !== (cup ? 'cup' : 'league')) throw new Error('赛事无效：' + options.league);
  const schedule = readSchedule(cup ? { ...league, mainStageOnly: false } : league);
  const teams = schedule.arrTeam.filter(row => row[1] === options.team);
  if (teams.length !== 1) throw new Error('中文队名未唯一匹配：' + options.team);
  if (cup) {
    const match = resolveMatchInCompetition(options.league, String(teams[0][0]), options['match-time']);
    if (match.round !== options.round) throw new Error('杯赛阶段与开球时间不匹配');
    return { ...reportContext({ ...match, league }), scheduleSeason: match.scheduleSeason, matchTime: match.matchTime };
  }
  const games = schedule.rounds['R_' + options.round];
  if (!Array.isArray(games)) throw new Error('找不到轮次：' + options.round);
  const matchTime = options['match-time'];
  const rows = findMatchRows(games, teams[0][0], matchTime);
  if (rows.length !== 1) throw new Error('赛程匹配到 ' + rows.length + ' 场比赛，要求唯一');
  const row = rows[0];
  const info = reportContext({
    league, leagueSlug: options.league, schedule, season: seasonFolder(schedule.season),
    round: Number(options.round), matchId: row[0], homeId: row[4], awayId: row[5],
  });
  return { ...info, scheduleSeason: schedule.season, matchTime };
}

function teamId(mapping, serial) {
  const matches = Object.entries(mapping).filter(([, item]) => String(item.qiutanSerial) === String(serial));
  if (matches.length !== 1 || !/^[1-9]\d*$/.test(matches[0][0])) {
    throw new Error('球探序号 ' + serial + ' 缺少唯一有效的懂球帝映射');
  }
  return matches[0][0];
}

async function run(options, league, fetchNews = fetchTeamNews) {
  const match = resolveMatch(options, league);
  const config = JSON.parse(fs.readFileSync(path.join(league.paths.cupAnalyzer, 'data', 'config.json'), 'utf8'));
  const sides = options.side === 'both' ? ['home', 'away'] : [options.side];
  const failures = [];
  for (const side of sides) {
    const [serial, name] = match[side + 'Team'];
    try {
      const { pages, articles } = await fetchNews(teamId(config.team, serial), options);
      const file = writeNews(match, side, options, articles);
      console.log(name + '：' + pages + ' 页，' + articles.length + ' 条，' + file);
    } catch (error) {
      failures.push(name + '：' + error.message);
    }
  }
  if (failures.length) throw new Error(failures.join('\n'));
}

async function main() {
  const options = parseOptions(process.argv.slice(2));
  await run(options, cups[options.league]);
}

if (require.main === module) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { parseOptions, resolveMatch, run, main };
