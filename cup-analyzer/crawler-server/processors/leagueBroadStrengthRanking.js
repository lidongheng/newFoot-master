#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const config = require('../config');
const { resolveMatchInCompetition } = require('../utils/reportMatchResolver');
const { updateCupDomesticSection } = require('../utils/cupDomesticLeagueReport');
const { renderMarkdown } = require('./preMatchReportGenerator');

const TITLE = '联赛广实排行榜';
const TIER_NAMES = ['第一档次', '第二档次', '第三档次', '第四档次', '第五档次'];
const DISPLAY_NAMES = new Map([['曼彻斯特城', '曼城'], ['曼彻斯特联', '曼联']]);
const EPSILON = 1e-9;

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

function buildStrengthTiers(rows) {
  // 与各联赛 teamAgent 页面保持相同的分档规则，确保报告展示一致。
  for (const row of rows) {
    if (typeof row['广实排名分'] !== 'number' || !Number.isFinite(row['广实排名分']) || row['广实排名分'] < 1) {
      throw new Error(`${row['球队']}的广实排名分无效，无法自动分档。`);
    }
    if (typeof row['联赛排名'] !== 'number' || !Number.isInteger(row['联赛排名']) || row['联赛排名'] < 1) {
      throw new Error(`${row['球队']}的联赛排名无效，无法自动分档。`);
    }
  }

  const sorted = [...rows].sort((a, b) => a['广实排名分'] - b['广实排名分'] || a['联赛排名'] - b['联赛排名']);
  const gaps = sorted.slice(1).map((row, index) => row['广实排名分'] - sorted[index]['广实排名分']);
  const positiveGaps = gaps.filter((gap) => gap > 0).sort((a, b) => a - b);
  if (positiveGaps.length === 0) return [];
  const middle = Math.floor(positiveGaps.length / 2);
  let median = positiveGaps[middle];
  if (positiveGaps.length % 2 === 0) median = (positiveGaps[middle - 1] + positiveGaps[middle]) / 2;
  let best = null;

  function consider(count, sizes, cuts) {
    const boundaryScore = cuts.reduce((sum, cut) => sum + gaps[cut - 1], 0) / median;
    const imbalance = sizes.reduce((sum, size) => sum + (size - sorted.length / count) ** 2, 0);
    const candidateScore = boundaryScore - 0.5 * imbalance - 2 * (count - 4);
    const candidate = { count, sizes, cuts, score: candidateScore };
    if (best === null || candidateScore - best.score >= EPSILON) {
      best = candidate;
      return;
    }
    if (Math.abs(candidateScore - best.score) >= EPSILON) return;
    if (count < best.count) {
      best = candidate;
      return;
    }
    if (count !== best.count) return;
    const different = cuts.findIndex((cut, index) => cut !== best.cuts[index]);
    if (different !== -1 && cuts[different] < best.cuts[different]) best = candidate;
  }

  function enumerate(count, start, sizes, cuts) {
    const remainingGroups = count - sizes.length;
    const remainingTeams = sorted.length - start;
    if (remainingTeams < remainingGroups * 3 || remainingTeams > remainingGroups * 7) return;
    if (remainingGroups === 1) {
      consider(count, [...sizes, remainingTeams], cuts);
      return;
    }
    for (let size = 3; size <= 7; size += 1) {
      const cut = start + size;
      if (cut >= sorted.length || gaps[cut - 1] === 0) continue;
      enumerate(count, cut, [...sizes, size], [...cuts, cut]);
    }
  }

  for (const count of [4, 5]) enumerate(count, 0, [], []);
  if (best === null) return [];

  let start = 0;
  return best.sizes.map((size) => {
    const teams = sorted.slice(start, start + size);
    start += size;
    return teams;
  });
}

function displayName(name) {
  if (DISPLAY_NAMES.has(name)) return DISPLAY_NAMES.get(name);
  return name;
}

function readRanking(match) {
  const rankingPath = path.join(match.league.paths.cupAnalyzer, 'teamAgent', '球队广实排行榜.json');
  if (!fs.existsSync(rankingPath)) throw new Error(`球队广实排行榜 JSON 不存在：${rankingPath}`);
  const source = JSON.parse(fs.readFileSync(rankingPath, 'utf8'));
  if (
    !source ||
    typeof source !== 'object' ||
    source.league !== match.leagueSlug ||
    source.season !== match.scheduleSeason ||
    source.title !== '球队广实排行榜' ||
    !Array.isArray(source.rows)
  ) {
    throw new Error('球队广实排行榜 JSON 的赛事、赛季或数据结构与本场赛程不一致');
  }

  const expectedTeams = new Set(match.schedule.arrTeam.map((team) => team[1]));
  const rowTeams = new Set();
  for (const row of source.rows) {
    if (!row || typeof row['球队'] !== 'string' || !row['球队'].trim() || rowTeams.has(row['球队'])) {
      throw new Error('球队广实排行榜 JSON 的球队名称缺失或重复');
    }
    rowTeams.add(row['球队']);
  }
  if (rowTeams.size !== expectedTeams.size || [...rowTeams].some((team) => !expectedTeams.has(team))) {
    throw new Error('球队广实排行榜球队与本赛季赛程球队不一致');
  }

  const tiers = buildStrengthTiers(source.rows);
  if (tiers.length === 0) throw new Error('球队广实排行榜无法按页面规则自动分档');
  return { source, tiers };
}

function createDomesticTeamRanking(domestic) {
  const { tiers } = readRanking(domestic);
  const teamName = domestic.teamRow[1];
  const tierIndex = tiers.findIndex((teams) => teams.some((row) => row['球队'] === teamName));
  if (tierIndex < 0) throw new Error(`广实排行榜缺少球队 ${teamName}`);
  const row = tiers[tierIndex].find((team) => team['球队'] === teamName);
  const rank = row['广实排名'];
  if (!Number.isInteger(rank) || rank < 1) throw new Error(`球队 ${teamName} 的广实名次缺失或无效`);
  return { rank, score: row['广实排名分'], tier: TIER_NAMES[tierIndex] };
}

function createRanking(match) {
  const { source, tiers } = readRanking(match);
  return {
    title: TITLE,
    league: match.leagueSlug,
    season: source.season,
    source: 'teamAgent/球队广实排行榜.json',
    tiers: tiers.map((teams, index) => ({
      name: TIER_NAMES[index],
      teams: teams.map((row) => ({
        name: displayName(row['球队']),
        score: row['广实排名分'],
      })),
    })),
  };
}

function writeReport(context, ranking) {
  if (!fs.existsSync(context.jsonPath)) throw new Error(`主报告 JSON 不存在：${context.jsonPath}`);

  const lockPath = `${context.jsonPath}.lock`;
  const lockDescriptor = fs.openSync(lockPath, 'wx');
  try {
    const report = JSON.parse(fs.readFileSync(context.jsonPath, 'utf8'));
    validateReport(report, context.expected);
    // 联赛级数据写在报告顶层，主客队及同轮比赛共用。
    report.leagueBroadStrengthRanking = ranking;

    const jsonTempPath = `${context.jsonPath}.${process.pid}.tmp`;
    fs.writeFileSync(jsonTempPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    fs.renameSync(jsonTempPath, context.jsonPath);

    // 先保存排版 JSON，再从落盘 JSON 重建 Markdown。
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
  if (match.league.type === 'cup') return updateCupDomesticSection(match, 'broadStrength', createDomesticTeamRanking);
  const context = getReportContext(match);
  const ranking = createRanking(match);
  writeReport(context, ranking);

  console.log(`${TITLE} · ${match.leagueSlug} · ${match.scheduleSeason}`);
  for (const tier of ranking.tiers) {
    console.log(`${tier.name}：${tier.teams.map((team) => `${team.name}（${team.score.toFixed(2)}）`).join('、')}`);
  }
  console.log(`已更新报告：${context.markdownPath}`);
  console.log(`排版数据：${context.jsonPath}`);
  return ranking;
}

if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { main, parseArgs, buildStrengthTiers, createRanking, getReportContext, writeReport };
