const fs = require('fs');
const path = require('path');
const config = require('../config');
const { readSchedule, seasonFolder } = require('./teamAgent');
const { teamDirectory } = require('./teamProfileData');
const { scheduleRows } = require('../../analysis-cli/src/scheduleRows');

function validateMatchLookup(teamSerial, matchTime) {
  if (typeof teamSerial !== 'string' || !/^[1-9]\d*$/.test(teamSerial) ||
      typeof matchTime !== 'string' || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(matchTime)) {
    throw new Error('teamSerial 须为正整数字符串，matchTime 须为北京时间 YYYY-MM-DD HH:mm:ss');
  }
}

function findMatchRows(rows, teamId, matchTime) {
  const matches = [];
  for (const row of rows) {
    if (!Array.isArray(row)) continue;
    if (!Number.isInteger(row[0]) || !Number.isInteger(row[4]) || !Number.isInteger(row[5])) {
      matches.push(...findMatchRows(row, teamId, matchTime));
      continue;
    }

    // 球探赛程行的第 4 项是开球时间；兼容赛程只记录到分钟的行。
    if ([row[4], row[5]].includes(teamId) && [row[3], `${row[3]}:00`].includes(matchTime)) {
      matches.push(row);
    }
  }
  return matches;
}

function collectScheduleMatches(schedule, teamSerial, matchTime) {
  const matches = new Map();
  for (const [roundKey, games] of Object.entries(schedule.rounds)) {
    if (!roundKey.startsWith('R_') || !Array.isArray(games)) continue;
    const roundSerial = roundKey.slice(2);
    for (const row of findMatchRows(games, Number(teamSerial), matchTime)) {
      const key = JSON.stringify([roundSerial, row[0], row[4], row[5]]);
      matches.set(key, { roundSerial, row });
    }
  }
  return [...matches.values()];
}

function createResolvedMatch(leagueSlug, league, schedule, teamSerial, matchTime, match) {
  return {
    leagueSlug,
    league,
    season: seasonFolder(schedule.season),
    scheduleSeason: schedule.season,
    roundSerial: match.roundSerial,
    round: league.type === 'cup' ? match.roundSerial : Number(match.roundSerial),
    schedule,
    matchId: match.row[0],
    homeId: match.row[4],
    awayId: match.row[5],
    teamSerial,
    matchTime,
  };
}

function reportPaths(leagueRoot, season, round, homeName, awayName, fileMatchId) {
  const stage = /^G\d+[A-Z]*$/.test(round) ? round : `round-${round}`;
  const directory = path.join(leagueRoot, 'report', season, stage);
  let name = `${homeName}vs${awayName}`;
  if (fileMatchId !== undefined) name += `-${fileMatchId}`;
  return {
    directory,
    jsonPath: path.join(directory, `${name}.json`),
    markdownPath: path.join(directory, `${name}.md`),
  };
}

function reportContext(match) {
  const homeTeam = match.schedule.arrTeam.find((team) => team[0] === match.homeId);
  const awayTeam = match.schedule.arrTeam.find((team) => team[0] === match.awayId);
  if (!homeTeam || !awayTeam) throw new Error('本地赛程缺少本场主队或客队');
  const paths = reportPaths(match.league.paths.cupAnalyzer, match.season, match.round,
    homeTeam[1], awayTeam[1], match.reportFileMatchId);
  return {
    ...paths,
    homeTeam,
    awayTeam,
    expected: {
      leagueSlug: match.leagueSlug,
      season: match.season,
      round: match.round,
      matchId: String(match.matchId),
      homeTeam: homeTeam[1],
      awayTeam: awayTeam[1],
    },
  };
}

function resolveMatchInLeague(leagueSlug, teamSerial, matchTime, schedules = new Map()) {
  validateMatchLookup(teamSerial, matchTime);
  if (!Object.hasOwn(config.cups, leagueSlug)) throw new Error(`未知赛事：${leagueSlug}`);

  const league = config.cups[leagueSlug];
  const scheduleFile = league.paths.cupScheduleData;
  if (league.type !== 'league' || !path.basename(scheduleFile).startsWith('s')) {
    throw new Error(`赛事 ${leagueSlug} 没有可用的 s 开头联赛赛程`);
  }
  if (!schedules.has(leagueSlug)) schedules.set(leagueSlug, readSchedule(league));

  const schedule = schedules.get(leagueSlug);
  const matches = collectScheduleMatches(schedule, teamSerial, matchTime);
  if (matches.length !== 1) throw new Error(`赛事 ${leagueSlug} 按球队序号和开球时间匹配到 ${matches.length} 场比赛，要求唯一`);
  return createResolvedMatch(leagueSlug, league, schedule, teamSerial, matchTime, matches[0]);
}

function resolveMatchInCompetition(leagueSlug, teamSerial, matchTime) {
  if (!Object.hasOwn(config.cups, leagueSlug)) throw new Error(`未知赛事：${leagueSlug}`);
  const league = config.cups[leagueSlug];
  if (league.type === 'league') return resolveMatchInLeague(leagueSlug, teamSerial, matchTime);

  validateMatchLookup(teamSerial, matchTime);
  if (league.type !== 'cup' || !path.basename(league.paths.cupScheduleData).startsWith('c')) {
    throw new Error(`赛事 ${leagueSlug} 没有可用的 c 开头杯赛赛程`);
  }
  const schedule = readSchedule({ ...league, mainStageOnly: false });
  const matches = [];
  for (const [stage, games] of Object.entries(schedule.rounds)) {
    if (!/^G\d+[A-Z]*$/.test(stage)) continue;
    // 两回合容器按阶段展开，保留每场比赛原有的 jh 键。
    const rows = [...scheduleRows({ jh: { [stage]: games } }, 'cup').values()].map(({ row }) => row);
    for (const row of findMatchRows(rows, Number(teamSerial), matchTime)) {
      const match = createResolvedMatch(leagueSlug, league, schedule, teamSerial, matchTime, { roundSerial: stage, row });
      if (rows.filter((fixture) => fixture[4] === match.homeId && fixture[5] === match.awayId).length > 1) {
        match.reportFileMatchId = String(match.matchId);
      }
      matches.push(match);
    }
  }
  if (matches.length !== 1) throw new Error(`赛事 ${leagueSlug} 按球队序号和开球时间匹配到 ${matches.length} 场杯赛，要求唯一`);
  return matches[0];
}

function resolveMatchByTeamAndTime(teamSerial, matchTime) {
  validateMatchLookup(teamSerial, matchTime);
  const schedules = new Map();
  const matches = [];

  for (const [leagueSlug, league] of Object.entries(config.cups)) {
    const scheduleFile = league.paths.cupScheduleData;
    if (league.type !== 'league' || !path.basename(scheduleFile).startsWith('s')) continue;
    // 只扫描工作区中存在的本地赛程文件，不从其他来源推导比赛 ID。
    if (!fs.existsSync(scheduleFile)) continue;
    if (!schedules.has(leagueSlug)) schedules.set(leagueSlug, readSchedule(league));
    const schedule = schedules.get(leagueSlug);
    for (const match of collectScheduleMatches(schedule, teamSerial, matchTime)) {
      matches.push(createResolvedMatch(leagueSlug, league, schedule, teamSerial, matchTime, match));
    }
  }

  if (matches.length !== 1) throw new Error(`按球队序号和开球时间在 s 开头赛程中匹配到 ${matches.length} 场比赛，要求唯一`);
  return matches[0];
}

function profilePath(league, schedule, teamId) {
  const row = schedule.arrTeam.find((team) => team[0] === teamId);
  if (!row) throw new Error(`本地赛程缺少球队 ${teamId}`);
  const [, chineseName, , englishName] = row;
  const leagueRoot = league.paths.cupAnalyzer;
  const root = path.join(leagueRoot, 'teamProfile');
  const teamFile = path.join(teamDirectory(leagueRoot, { id: teamId, englishName }), `${chineseName}.md`);
  const candidates = [teamFile];
  if (league.isNation) {
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
      if (entry.isDirectory() && entry.name.startsWith('group-')) {
        candidates.push(path.join(entry.name, teamFile));
      }
    }
  }
  const files = candidates.filter((file) => fs.statSync(path.join(root, file), { throwIfNoEntry: false })?.isFile());
  if (files.length !== 1) throw new Error(`球队 ${teamId} ${chineseName} 找到 ${files.length} 份画像，要求唯一`);
  return files[0];
}

module.exports = { findMatchRows, profilePath, reportContext, reportPaths, resolveMatchByTeamAndTime, resolveMatchInCompetition, resolveMatchInLeague };
