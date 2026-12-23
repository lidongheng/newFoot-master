#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const config = require('../config');
const { resolveMatchInCompetition } = require('../utils/reportMatchResolver');
const { updateCupDomesticSection } = require('../utils/cupDomesticLeagueReport');
const { renderMarkdown } = require('./preMatchReportGenerator');

const OUTCOMES = new Map([[1, '赢盘'], [0.5, '赢半'], [0, '走盘'], [-0.5, '输半'], [-1, '输盘']]);

function parseArgs(args) {
  const options = {};
  const allowed = new Set(['team', 'match-time']);

  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (!argument.startsWith('--')) throw new Error(`不支持的参数：${argument}`);

    const name = argument.slice(2);
    if (!allowed.has(name)) throw new Error(`不支持的参数：${argument}`);
    if (options[name] !== undefined) throw new Error(`参数重复：${argument}`);

    const value = args[index + 1];
    if (!value || value.startsWith('--')) throw new Error(`参数 ${argument} 缺少值`);
    options[name] = value;
    index += 1;
  }

  if (!options.team) throw new Error('缺少必需参数：--team');
  if (!/^[1-9]\d*$/.test(options.team)) throw new Error(`球队序号无效：${options.team}`);
  if (!options['match-time']) throw new Error('缺少必需参数：--match-time');
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(options['match-time'])) {
    throw new Error('match-time 须为北京时间 YYYY-MM-DD HH:mm:ss');
  }

  return options;
}

function getReportContext(match) {
  const homeTeam = match.schedule.arrTeam.find((team) => String(team[0]) === String(match.homeId));
  const awayTeam = match.schedule.arrTeam.find((team) => String(team[0]) === String(match.awayId));
  if (!homeTeam || !awayTeam) throw new Error('本地赛程缺少本场主队或客队');

  const reportDirectory = path.join(
    match.league.paths.cupAnalyzer,
    'report',
    match.season,
    `round-${match.roundSerial}`
  );
  const baseName = `${homeTeam[1]}vs${awayTeam[1]}`;

  return {
    homeTeam,
    awayTeam,
    jsonPath: path.join(reportDirectory, `${baseName}.json`),
    markdownPath: path.join(reportDirectory, `${baseName}.md`),
    expected: {
      leagueSlug: match.leagueSlug,
      season: match.season,
      round: Number(match.roundSerial),
      matchId: String(match.matchId),
      homeTeam: homeTeam[1],
      awayTeam: awayTeam[1],
    },
  };
}

function validateReport(report, expected) {
  if (!report || typeof report !== 'object' || !report.homeTeam || !report.awayTeam) {
    throw new Error('已有 JSON 不是有效的赛前报告');
  }
  if (
    report.leagueSlug !== expected.leagueSlug ||
    report.season !== expected.season ||
    report.round !== expected.round ||
    String(report.matchId) !== expected.matchId ||
    report.homeTeam.name !== expected.homeTeam ||
    report.awayTeam.name !== expected.awayTeam
  ) {
    throw new Error('已有 JSON 的赛事、赛季、轮次、比赛 ID 或球队与本地赛程不一致');
  }
}

function getMacauInitialHandicap(report) {
  if (!report.asianOdds || !Array.isArray(report.asianOdds.companies)) {
    throw new Error('赛前报告缺少有效的亚盘公司数据');
  }
  if (String(report.asianOdds.matchId) !== String(report.matchId)) {
    throw new Error('赛前报告亚盘数据与本场比赛 ID 不一致');
  }
  const companies = report.asianOdds.companies.filter((company) => company && company.name === '澳彩');
  if (companies.length !== 1) throw new Error(`赛前报告中的澳彩记录匹配到 ${companies.length} 条，要求唯一`);

  const initial = companies[0].initial;
  if (
    !initial ||
    typeof initial.handicap !== 'string' ||
    typeof initial.line !== 'number' ||
    !Number.isFinite(initial.line) ||
    !Number.isSafeInteger(initial.line * 4)
  ) {
    throw new Error('赛前报告中的澳彩亚盘初盘缺少有效盘口');
  }
  return { label: initial.handicap, line: initial.line };
}

function beijingTimestamp(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(?::\d{2})?$/.test(value)) {
    throw new Error(`无效的赛程时间：${value}`);
  }
  const normalized = value.length === 16 ? `${value}:00` : value;
  const timestamp = Date.parse(`${normalized.replace(' ', 'T')}+08:00`);
  if (!Number.isFinite(timestamp)) throw new Error(`无效的赛程时间：${value}`);
  return timestamp;
}

function flattenMatches(rows) {
  const matches = [];
  for (const row of rows) {
    if (!Array.isArray(row)) continue;
    if (Number.isInteger(row[0]) && Number.isInteger(row[4]) && Number.isInteger(row[5])) {
      matches.push(row);
      continue;
    }
    matches.push(...flattenMatches(row.filter(Array.isArray)));
  }
  return matches;
}

function settle(row, teamSerial) {
  const line = row[10];
  if (typeof line !== 'number' || !Number.isFinite(line) || !Number.isSafeInteger(line * 4)) {
    throw new Error(`比赛 ${row[0]} 的全场亚盘初赔[10]缺失或无效`);
  }
  if (typeof row[6] !== 'string' || !/^\d+-\d+$/.test(row[6])) {
    throw new Error(`比赛 ${row[0]} 的全场比分[6]缺失或无效`);
  }
  const [homeScore, awayScore] = row[6].split('-').map(Number);
  if (![homeScore, awayScore].every(Number.isSafeInteger)) throw new Error(`比赛 ${row[0]} 的全场比分[6]超出安全整数范围`);

  let lines = [line];
  // 四分之一盘口拆成相邻半球盘结算，保留半赢和半输结果。
  if (!Number.isInteger(line * 2)) lines = [Math.floor(line * 2) / 2, Math.ceil(line * 2) / 2];
  let result = lines.reduce((sum, value) => sum + Math.sign(homeScore - awayScore - value), 0) / lines.length;
  if (String(row[5]) === String(teamSerial)) result = -result;
  if (!OUTCOMES.has(result)) throw new Error(`比赛 ${row[0]} 的盘口结算结果无效`);
  return OUTCOMES.get(result);
}

function collectSameTierMatches(match, teamSerial, targetVenue, initialHandicap) {
  const targetTimestamp = beijingTimestamp(match.matchTime);
  const teams = new Map(match.schedule.arrTeam.map((team) => [String(team[0]), team[1]]));
  const selected = [];

  for (const [roundKey, rows] of Object.entries(match.schedule.rounds)) {
    const roundMatch = /^R_(\d+)$/.exec(roundKey);
    if (!roundMatch || !Array.isArray(rows)) continue;

    for (const row of flattenMatches(rows)) {
      if (row[2] !== -1) continue;
      const isHome = String(row[4]) === String(teamSerial);
      const isAway = String(row[5]) === String(teamSerial);
      if (!isHome && !isAway) continue;
      if ((isHome ? '主场' : '客场') !== targetVenue) continue;
      if (beijingTimestamp(row[3]) >= targetTimestamp) continue;

      const line = row[10];
      if (typeof line !== 'number' || !Number.isFinite(line) || !Number.isSafeInteger(line * 4)) {
        throw new Error(`比赛 ${row[0]} 的全场亚盘初赔[10]缺失或无效`);
      }
      if (line !== initialHandicap.line) continue;

      const opponentId = isHome ? String(row[5]) : String(row[4]);
      const opponent = teams.get(opponentId);
      if (!opponent) throw new Error(`比赛 ${row[0]} 的赛程缺少对手 ${opponentId}`);
      selected.push({
        round: Number(roundMatch[1]),
        opponent,
        score: row[6],
        outcome: settle(row, teamSerial),
        matchId: String(row[0]),
        timestamp: beijingTimestamp(row[3]),
      });
    }
  }

  return selected
    .sort((a, b) => a.timestamp - b.timestamp || a.round - b.round || a.matchId.localeCompare(b.matchId, 'en', { numeric: true }))
    .map(({ timestamp, ...item }) => item);
}

function resolveReportTeam(context, teamSerial) {
  if (String(context.homeTeam[0]) === String(teamSerial)) return 'homeTeam';
  if (String(context.awayTeam[0]) === String(teamSerial)) return 'awayTeam';
  throw new Error(`球队 ${teamSerial} 不属于本场比赛`);
}

function writeReport(context, teamSerial, comparison) {
  if (!fs.existsSync(context.jsonPath)) throw new Error(`主报告 JSON 不存在：${context.jsonPath}`);

  const lockPath = `${context.jsonPath}.lock`;
  const lockDescriptor = fs.openSync(lockPath, 'wx');
  try {
    const report = JSON.parse(fs.readFileSync(context.jsonPath, 'utf8'));
    validateReport(report, context.expected);
    const reportTeam = resolveReportTeam(context, teamSerial);
    // 只更新本次指定的球队，保留同一 JSON 中另一侧已有的结果。
    report[reportTeam].sameTierOpponents = comparison;

    const markdown = renderMarkdown(report);
    const jsonTempPath = `${context.jsonPath}.${process.pid}.tmp`;
    const markdownTempPath = `${context.markdownPath}.${process.pid}.tmp`;
    fs.writeFileSync(jsonTempPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    fs.writeFileSync(markdownTempPath, markdown, 'utf8');
    fs.renameSync(jsonTempPath, context.jsonPath);
    fs.renameSync(markdownTempPath, context.markdownPath);
    require('../memory/report').personalFiles(context, report, renderMarkdown);
  } finally {
    fs.closeSync(lockDescriptor);
    fs.unlinkSync(lockPath);
  }
}

function createComparison(source, report, teamSerial, matchTime, venue) {
  const initialHandicap = getMacauInitialHandicap(report);
  return {
    bookmaker: '澳彩',
    initialHandicap,
    historicalLineSource: `data/${path.basename(source.league.paths.cupScheduleData)}[10]`,
    venue,
    matches: collectSameTierMatches({ schedule: source.schedule, matchTime }, teamSerial, venue, initialHandicap),
  };
}

function main(args) {
  const options = parseArgs(args);
  const match = resolveMatchInCompetition(config.activeCupKey, options.team, options['match-time']);
  const teamIsHome = String(match.homeId) === options.team;
  const venue = teamIsHome ? '主场' : '客场';
  if (match.league.type === 'cup') {
    return updateCupDomesticSection(match, 'sameTierOpponents', (domestic, report) =>
      createComparison(domestic, report, options.team, match.matchTime, venue));
  }
  const context = getReportContext(match);
  if (!fs.existsSync(context.jsonPath)) throw new Error(`主报告 JSON 不存在：${context.jsonPath}`);
  const report = JSON.parse(fs.readFileSync(context.jsonPath, 'utf8'));
  validateReport(report, context.expected);
  const comparison = createComparison(match, report, options.team, match.matchTime, venue);
  writeReport(context, options.team, comparison);

  const { initialHandicap } = comparison;
  console.log(`${report[teamIsHome ? 'homeTeam' : 'awayTeam'].name} · 澳彩初盘 ${initialHandicap.label}（${initialHandicap.line}）· ${venue}`);
  for (const item of comparison.matches) {
    console.log(`第${item.round}轮 ${item.opponent} ${item.score}（主队在前） ${item.outcome}。`);
  }
  if (comparison.matches.length === 0) console.log('无符合条件的已完赛比赛。');
  console.log(`已更新本赛季同档次对手较量：${context.markdownPath}`);
  console.log(`排版数据：${context.jsonPath}`);
  return comparison;
}

if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { main, parseArgs, getMacauInitialHandicap, collectSameTierMatches, settle, writeReport };
