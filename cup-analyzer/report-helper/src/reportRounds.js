'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { readSchedule, seasonFolder } = require('../../crawler-server/utils/teamAgent');
const { scheduleRows } = require('../../analysis-cli/src/scheduleRows');

function validReportTime(time) {
  if (typeof time !== 'string' || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(time)) return false;
  const iso = time.replace(' ', 'T') + '.000Z';
  const date = new Date(iso);
  return Number.isFinite(date.getTime()) && date.toISOString() === iso;
}

function indexRoundReports(directories, timeRange) {
  const files = new Map();
  const matches = new Map();
  const issues = [];
  for (const directory of directories) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
      const file = path.join(directory, entry.name);
      const item = readReport(file);
      files.set(entry.name, item);
      if (item.issue) {
        issues.push({ file, reason: item.issue });
        continue;
      }
      const { matchId, report } = item;
      if (matches.has(matchId)) matches.set(matchId, { issue: '同一场比赛存在多份报告' });
      else matches.set(matchId, { report, file });
    }
  }
  // 先识别重复报告，再按原始时间字符串比较，避免本机时区影响边界。
  if (timeRange) {
    const { start, end } = timeRange;
    for (const entry of matches.values()) {
      if (entry.issue) continue;
      const { time } = entry.report;
      if (!validReportTime(time)) {
        entry.issue = '报告缺少有效的 time，无法筛选时间';
        continue;
      }
      entry.excluded = (start !== undefined && time < start) || (end !== undefined && time > end);
    }
  }
  return { files, matches, issues };
}

function readReport(file) {
  let report;
  try {
    report = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    return { issue: `报告无法读取：${error.message}` };
  }
  if (!/^[1-9]\d*$/.test(report?.matchId)) return { issue: '报告缺少有效的球探比赛 ID' };
  return { matchId: String(report.matchId), report };
}

function roundDirectories(root, round, nested, stage) {
  if (!fs.existsSync(root)) return [];
  const directories = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const directory = path.join(root, entry.name);
    if (stage !== undefined && entry.name === stage) {
      directories.push(directory);
      continue;
    }
    if (stage !== undefined && /^G\d+[A-Z]*$/.test(entry.name)) continue;
    if (entry.name === `round-${round}` || (stage !== undefined && entry.name.startsWith('round-'))) directories.push(directory);
    // 杯赛可能在赛季目录与轮次目录之间按阶段分组。
    else if (nested && !entry.name.startsWith('round-')) directories.push(...roundDirectories(directory, round, true, stage));
  }
  return directories;
}

function addTeamMatch(teams, team, context) {
  const key = team.id === undefined ? team.name : String(team.id);
  if (!teams.has(key)) teams.set(key, []);
  teams.get(key).push({ team, context });
}

function rankUniqueTeams(teams, scope, ranking, missing, recordTeam) {
  for (const entries of teams.values()) {
    const ranked = [];
    for (const { team, context } of entries) recordTeam(team, context, ranked, missing);
    if (ranked.length > 1) {
      const [{ teamId, team }] = ranked;
      missing.push({ ...scope, teamId, team, matchIds: ranked.map((entry) => entry.matchId), reason: '范围内同一球队有多场可排名的比赛' });
    } else {
      ranking.push(...ranked);
    }
  }
}

function collectScheduledRound(scope, rounds, schedule, index, ranking, missing, { recordTeam, recordMatch }) {
  const { leagueSlug, leagueName, season, round, stage } = scope;
  const { files, matches } = index;
  const names = new Map(schedule.arrTeam.map(([id, name]) => [id, name]));
  const teamIds = new Set();
  const teams = new Map();
  const label = stage === undefined ? `第 ${round} 轮` : `阶段 ${stage}`;
  let expectedMatches = rounds.length;
  let availableMatches = 0;

  // 赛程列出本轮应有的比赛，整场缺报告时仍能明确列出双方。
  for (const row of rounds) {
    if (!Array.isArray(row) || !Number.isSafeInteger(row[0]) || !names.has(row[4]) || !names.has(row[5]) || row[4] === row[5]) {
      throw new Error(`${leagueName}${label}赛程记录有误`);
    }
    const [id, , , , homeId, awayId] = row;
    if (stage === undefined && (teamIds.has(homeId) || teamIds.has(awayId))) {
      throw new Error(`${leagueName}${label}有球队重复出现`);
    }
    teamIds.add(homeId);
    teamIds.add(awayId);

    const matchId = String(id);
    const home = names.get(homeId);
    const away = names.get(awayId);
    const context = { ...scope, matchId, home, away };
    const entry = matches.get(matchId);
    if (entry?.excluded) {
      expectedMatches -= 1;
      continue;
    }
    if (!entry?.report || entry.issue) {
      const expected = stage === undefined ? files.get(`${home}vs${away}.json`) : undefined;
      let reason = '缺少比赛报告';
      if (entry?.issue) reason = entry.issue;
      else if (expected?.issue) reason = expected.issue;
      else if (expected) reason = '报告比赛 ID 与赛程不符';
      missing.push({ ...context, reason });
      continue;
    }

    const { report } = entry;
    const homeMatches = report.homeTeam?.id === undefined ? report.homeTeam?.name === home : report.homeTeam.id === homeId;
    const awayMatches = report.awayTeam?.id === undefined ? report.awayTeam?.name === away : report.awayTeam.id === awayId;
    let selectionMatches = report.round === round;
    if (stage !== undefined) {
      const validRound = report.round === stage || (Number.isSafeInteger(report.round) && report.round > 0);
      selectionMatches = validRound && (report.stage === undefined || report.stage === stage);
    }
    if (report.leagueSlug !== leagueSlug || ![season, schedule.season].includes(report.season) || !selectionMatches || !homeMatches || !awayMatches) {
      missing.push({ ...context, reason: '报告的赛事、赛季、轮次或球队与赛程不符' });
      continue;
    }
    availableMatches += 1;
    // 按比赛筛选时，在拆分主客队及按球队去重之前处理一次。
    if (recordMatch) {
      recordMatch(report, context, ranking, missing);
      continue;
    }
    const homeTeam = { id: homeId, name: home, section: report.homeTeam, market: report.marketRankings?.homeTeam };
    const awayTeam = { id: awayId, name: away, section: report.awayTeam, market: report.marketRankings?.awayTeam };
    if (stage === undefined) {
      recordTeam(homeTeam, context, ranking, missing);
      recordTeam(awayTeam, context, ranking, missing);
    } else {
      context.round = report.round;
      addTeamMatch(teams, homeTeam, context);
      addTeamMatch(teams, awayTeam, context);
    }
  }
  rankUniqueTeams(teams, scope, ranking, missing, recordTeam);
  return { ...scope, expectedMatches, availableMatches };
}

function collectReportsRound(scope, fullSeason, index, coverageReason, ranking, missing, { recordTeam, recordMatch }) {
  const { matches, issues } = index;
  missing.push({ ...scope, reason: coverageReason });
  for (const issue of issues) missing.push({ ...scope, ...issue });
  if (matches.size === 0 && issues.length === 0) missing.push({ ...scope, reason: '本轮没有比赛报告' });

  const teams = new Map();
  let availableMatches = 0;
  for (const [matchId, entry] of matches) {
    if (entry.excluded) continue;
    if (entry.issue) {
      missing.push({ ...scope, matchId, reason: entry.issue });
      continue;
    }
    const { report, file } = entry;
    const home = report.homeTeam?.name;
    const away = report.awayTeam?.name;
    if (report.leagueSlug !== scope.leagueSlug || ![scope.season, fullSeason].includes(report.season) ||
        report.round !== scope.round || typeof home !== 'string' || !home.trim() || typeof away !== 'string' || !away.trim() ||
        home === away || (report.homeTeam.id !== undefined && report.homeTeam.id === report.awayTeam.id)) {
      missing.push({ ...scope, matchId, file, reason: '报告的赛事、赛季、轮次或球队无效' });
      continue;
    }
    availableMatches += 1;
    const context = { ...scope, matchId, home, away };
    if (recordMatch) {
      recordMatch(report, context, ranking, missing);
      continue;
    }
    for (const side of ['homeTeam', 'awayTeam']) {
      const section = report[side];
      addTeamMatch(teams, { id: section.id, name: section.name, section, market: report.marketRankings?.[side] }, context);
    }
  }

  rankUniqueTeams(teams, scope, ranking, missing, recordTeam);
  return { ...scope, expectedMatches: null, availableMatches };
}

function collectRound(target, ranking, missing, handlers) {
  const { leagueSlug, league, round, stage } = target;
  const isCup = league.type === 'cup';
  const schedule = fs.existsSync(league.paths.cupScheduleData) ? readSchedule({ ...league, mainStageOnly: false }) : undefined;
  // 有本地赛程时沿用实际赛季；赛程未落盘时使用赛事明确配置的默认赛季。
  const fullSeason = schedule ? schedule.season : league.season;
  const season = seasonFolder(fullSeason);
  const scope = { leagueSlug, leagueName: league.chineseName, season };
  let rounds;
  if (stage === undefined) {
    scope.round = round;
    rounds = schedule?.rounds[`R_${round}`];
  } else {
    scope.stage = stage;
    if (!schedule) throw new Error(`${scope.leagueName}缺少本地杯赛赛程，无法读取 ${stage}`);
    if (!Object.hasOwn(schedule.rounds, stage)) throw new Error(`${scope.leagueName} ${season} 赛程没有阶段 ${stage}`);
    // 只展开指定的 jh 阶段，避免混入同一杯赛其他分组和积分榜。
    rounds = [...scheduleRows({ jh: { [stage]: schedule.rounds[stage] } }, 'cup').values()].map(({ row }) => row);
  }
  if (!isCup && schedule && (!Array.isArray(rounds) || rounds.length === 0)) {
    throw new Error(`${scope.leagueName} ${season} 赛程没有第 ${round} 轮`);
  }

  const seasonDirectories = isCup ? new Set([season, fullSeason]) : [season];
  const directories = [...seasonDirectories].flatMap((folder) => roundDirectories(path.join(league.paths.cupAnalyzer, 'report', folder), round, isCup, stage));
  const index = indexRoundReports(directories, target.timeRange);
  if (Array.isArray(rounds)) return collectScheduledRound(scope, rounds, schedule, index, ranking, missing, handlers);
  const reason = schedule ? '杯赛赛程未提供该数字轮次的完整对阵清单' : '缺少本地赛程，无法核对本轮完整对阵';
  return collectReportsRound(scope, fullSeason, index, reason, ranking, missing, handlers);
}

module.exports = { collectRound, validReportTime };
