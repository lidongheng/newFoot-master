#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const config = require('../config');
const { resolveMatchInCompetition } = require('../utils/reportMatchResolver');
const { renderMarkdown } = require('./preMatchReportGenerator');

const BLACK_HORSE_COLUMNS = ['黑马指数排名', '球队', '已赛', '实际积分', '全季预期积分', '当前预期积分', '黑马指数'];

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

function resolveReportTeam(context, teamSerial) {
  if (String(context.homeTeam[0]) === String(teamSerial)) return 'homeTeam';
  if (String(context.awayTeam[0]) === String(teamSerial)) return 'awayTeam';
  throw new Error(`球队 ${teamSerial} 不属于本场比赛`);
}

function createBlackHorseIndex(match, teamName) {
  const dataPath = path.join(match.league.paths.cupAnalyzer, 'teamAgent', 'scripts', 'blackHorseData.cjs');
  if (!fs.existsSync(dataPath)) throw new Error(`球队黑马指数数据脚本不存在：${dataPath}`);

  const { createBlackHorseData } = require(dataPath);
  const data = createBlackHorseData();
  if (
    !data ||
    data.available !== true ||
    data.title !== '黑马指数' ||
    data.season !== match.scheduleSeason ||
    !Array.isArray(data.columns) ||
    data.columns.length !== BLACK_HORSE_COLUMNS.length ||
    data.columns.some((column, position) => column !== BLACK_HORSE_COLUMNS[position]) ||
    !Array.isArray(data.rows)
  ) {
    throw new Error(`球队黑马指数数据与本地赛程不一致：${dataPath}`);
  }

  const matchedRows = data.rows.filter((row) => row && row['球队'] === teamName);
  if (matchedRows.length !== 1) {
    throw new Error(`黑马指数中球队 ${teamName} 匹配到 ${matchedRows.length} 行，要求唯一：${dataPath}`);
  }

  const row = matchedRows[0];
  if (
    !Number.isInteger(row['黑马指数排名']) ||
    !Number.isInteger(row['已赛']) ||
    !Number.isInteger(row['实际积分']) ||
    typeof row['全季预期积分'] !== 'number' ||
    !Number.isFinite(row['全季预期积分']) ||
    typeof row['当前预期积分'] !== 'number' ||
    !Number.isFinite(row['当前预期积分']) ||
    (row['黑马指数'] !== null && (typeof row['黑马指数'] !== 'number' || !Number.isFinite(row['黑马指数'])))
  ) {
    throw new Error(`黑马指数中球队 ${teamName} 的数据无效：${dataPath}`);
  }

  return { title: data.title, columns: data.columns, row };
}

function writeReport(context, teamSerial, blackHorseIndex) {
  updateTeamReport(context, teamSerial, (team) => {
    team.blackHorseIndex = blackHorseIndex;
  });
}

function updateTeamReport(context, teamSerial, update) {
  const side = resolveReportTeam(context, teamSerial);
  updateReport(context, (report) => update(report[side]));
}

function updateReport(context, update) {
  if (!fs.existsSync(context.jsonPath)) throw new Error(`主报告 JSON 不存在：${context.jsonPath}`);

  const lockPath = `${context.jsonPath}.lock`;
  const lockDescriptor = fs.openSync(lockPath, 'wx');
  try {
    const report = JSON.parse(fs.readFileSync(context.jsonPath, 'utf8'));
    validateReport(report, context.expected);
    // 比赛级和球队级章节共用同一把锁，避免覆盖先前写入的内容。
    update(report);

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
  if (match.league.knockoutStart) {
    const { updateCupDomesticSection } = require('../utils/cupDomesticLeagueReport');
    return updateCupDomesticSection(match, 'blackHorse', domestic => {
      const { row } = createBlackHorseIndex({ ...match, ...domestic }, domestic.teamRow[1]);
      return Object.entries(row).map(([key, value]) => key + '：' + value).join('，');
    });
  }
  const context = getReportContext(match);
  const teamRow = String(context.homeTeam[0]) === options.team ? context.homeTeam : context.awayTeam;
  const reportTeam = resolveReportTeam(context, options.team);
  const blackHorseIndex = createBlackHorseIndex(match, teamRow[1]);
  writeReport(context, options.team, blackHorseIndex);

  let side;
  if (reportTeam === 'homeTeam') side = '主队黑马指数';
  else side = '客队黑马指数';
  console.log(`${side}：${teamRow[1]}`);
  console.log(JSON.stringify(blackHorseIndex.row, null, 2));
  console.log(`已更新报告：${context.markdownPath}`);
  console.log(`排版数据：${context.jsonPath}`);
  return blackHorseIndex;
}

if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { main, parseArgs, getReportContext, validateReport, resolveReportTeam, createBlackHorseIndex, writeReport, updateTeamReport, updateReport };
