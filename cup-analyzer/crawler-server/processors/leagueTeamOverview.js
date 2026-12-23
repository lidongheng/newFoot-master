#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const config = require('../config');
const { resolveMatchInCompetition } = require('../utils/reportMatchResolver');
const { updateCupDomesticSection } = require('../utils/cupDomesticLeagueReport');
const { teamDirectory } = require('../utils/teamProfileData');
const { renderMarkdown } = require('./preMatchReportGenerator');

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

  if (!options.team || !/^[1-9]\d*$/.test(options.team)) throw new Error('缺少或无效的必需参数：--team');
  if (!options['match-time'] || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(options['match-time'])) {
    throw new Error('缺少或无效的必需参数：--match-time，须为北京时间 YYYY-MM-DD HH:mm:ss');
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
    homeTeam,
    awayTeam,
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

function createOverview(match, teamRow, includeMonthlySchedule = false) {
  const [teamId, teamName, , englishName] = teamRow;
  const root = match.league.paths.cupAnalyzer;
  const directoryName = teamDirectory(root, { id: teamId, englishName });
  const directory = path.join(root, 'teamAgent', directoryName);
  const configPath = path.join(directory, 'config.js');
  const teamConfig = require(configPath);
  if (
    teamConfig.leagueSlug !== match.leagueSlug ||
    String(teamConfig.leagueSerial) !== String(match.league.cupSerial) ||
    teamConfig.season !== match.scheduleSeason ||
    String(teamConfig.teamSerial) !== String(teamId) ||
    teamConfig.teamChineseName !== teamName ||
    teamConfig.teamEnglishName !== englishName
  ) {
    throw new Error(`球队概览配置与本地赛程不一致：${configPath}`);
  }

  const overviewPath = path.join(directory, '球队概览.md');
  if (!fs.existsSync(overviewPath)) throw new Error(`球队概览文件不存在：${overviewPath}`);
  const content = fs.readFileSync(overviewPath, 'utf8');
  const paragraphs = content.trim().split(/\r?\n\r?\n/);
  if (paragraphs.length !== 6 || !paragraphs[0].startsWith(`${teamName}，联赛排名第`) || !/^球队未来一个月赛程：\r?\n/.test(paragraphs[5])) {
    throw new Error(`球队概览正文结构或球队身份无效：${overviewPath}`);
  }

  if (includeMonthlySchedule) return content.trimEnd();
  // 赛前报告采用球队表现、战力、赔率、未来5轮和关键球员五段，不包含月度赛程。
  return paragraphs.slice(0, 5).join('\n\n');
}

function writeReport(context, teamSerial, overview) {
  if (!fs.existsSync(context.jsonPath)) throw new Error(`主报告 JSON 不存在：${context.jsonPath}`);

  const lockPath = `${context.jsonPath}.lock`;
  const lockDescriptor = fs.openSync(lockPath, 'wx');
  try {
    const report = JSON.parse(fs.readFileSync(context.jsonPath, 'utf8'));
    validateReport(report, context.expected);
    let reportTeam;
    if (String(context.homeTeam[0]) === String(teamSerial)) reportTeam = report.homeTeam;
    else if (String(context.awayTeam[0]) === String(teamSerial)) reportTeam = report.awayTeam;
    else throw new Error(`球队 ${teamSerial} 不属于本场比赛`);

    // 每次只更新当前球队，保留另一侧已写入的概览。
    reportTeam.teamOverview = overview;

    const jsonTempPath = `${context.jsonPath}.${process.pid}.tmp`;
    fs.writeFileSync(jsonTempPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    fs.renameSync(jsonTempPath, context.jsonPath);

    const savedReport = JSON.parse(fs.readFileSync(context.jsonPath, 'utf8'));
    const markdown = renderMarkdown(savedReport);
    const markdownTempPath = `${context.markdownPath}.${process.pid}.tmp`;
    fs.writeFileSync(markdownTempPath, markdown, 'utf8');
    fs.renameSync(markdownTempPath, context.markdownPath);
    require('../memory/report').personalFiles(context, savedReport, renderMarkdown);
  } finally {
    fs.closeSync(lockDescriptor);
    fs.unlinkSync(lockPath);
  }
}

function main(args) {
  const options = parseArgs(args);
  const match = resolveMatchInCompetition(config.activeCupKey, options.team, options['match-time']);
  if (match.league.type === 'cup') {
    return updateCupDomesticSection(match, 'teamOverview', (domestic) =>
      createOverview(domestic, domestic.teamRow, true));
  }
  const context = getReportContext(match);
  const teamRow = String(context.homeTeam[0]) === options.team ? context.homeTeam : context.awayTeam;
  const overview = createOverview(match, teamRow);
  writeReport(context, options.team, overview);

  const side = teamRow === context.homeTeam ? '主队概览' : '客队概览';
  console.log(`${side}：${teamRow[1]}`);
  console.log(overview);
  console.log(`已更新报告：${context.markdownPath}`);
  console.log(`排版数据：${context.jsonPath}`);
  return overview;
}

if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { main, parseArgs, getReportContext, validateReport, createOverview, writeReport };
