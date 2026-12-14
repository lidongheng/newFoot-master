const fs = require('fs');
const path = require('path');
const vm = require('vm');

const config = require('../config');
const { resolveMatchInLeague } = require('../utils/reportMatchResolver');
const { renderMarkdown } = require('./preMatchReportGenerator');
const { renderReport } = require('./overUnderReportGenerator');

const ASIAN_TABLES = {
  total: 'TotalPanLu',
  home: 'HomePanLu',
  away: 'GuestPanLu',
};

const OVER_UNDER_TABLES = {
  total: 'TotalBs',
  home: 'HomeBs',
  away: 'GuestBs',
};

function parseArgs(argv) {
  const options = {};
  const allowed = new Set(['team', 'match-time']);

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--help' || argument === '-h') {
      options.help = true;
      continue;
    }
    if (!argument.startsWith('--')) throw new Error(`不支持的参数：${argument}`);

    const name = argument.slice(2);
    if (!allowed.has(name)) throw new Error(`不支持的参数：${argument}`);
    if (options[name] !== undefined) throw new Error(`参数重复：${argument}`);

    const value = argv[index + 1];
    if (!value || value.startsWith('--')) throw new Error(`参数 ${argument} 缺少值`);
    options[name] = value;
    index += 1;
  }

  return options;
}

function loadRankingFile(filePath, leagueSerial) {
  if (!fs.existsSync(filePath)) throw new Error(`联赛排名文件不存在：${filePath}`);

  const sandbox = {};
  const source = fs.readFileSync(filePath, 'utf8');
  vm.runInNewContext(source, sandbox, { filename: filePath, timeout: 1000 });

  if (!Array.isArray(sandbox.arrLeague) || String(sandbox.arrLeague[0]) !== String(leagueSerial)) {
    throw new Error(`排名文件联赛序号与当前赛事不一致：${filePath}`);
  }
  if (!Array.isArray(sandbox.arrTeam)) throw new Error(`排名文件缺少球队列表：${filePath}`);
  if (typeof sandbox.lastUpdateTime !== 'string') throw new Error(`排名文件缺少更新时间：${filePath}`);

  return sandbox;
}

function findRankingRow(source, tableName, teamId, filePath) {
  const rows = source[tableName];
  if (!Array.isArray(rows)) throw new Error(`排名文件缺少 ${tableName} 数据：${filePath}`);

  const matchedRows = rows.filter((row) => Array.isArray(row) && String(row[1]) === String(teamId));
  if (matchedRows.length > 1) throw new Error(`${tableName} 中球队 ${teamId} 出现多条记录：${filePath}`);
  return matchedRows.length === 1 ? matchedRows[0] : null;
}

function createAsianRecord(source, filePath, tableName, teamId) {
  const row = findRankingRow(source, tableName, teamId, filePath);
  if (!row) throw new Error(`${tableName} 中缺少球队 ${teamId} 的记录：${filePath}`);

  const record = { rank: row[0], net: row[9], winRate: row[10] };
  if (!Number.isInteger(record.rank) || !Number.isFinite(record.net) || !Number.isFinite(record.winRate)) {
    throw new Error(`${tableName} 中球队 ${teamId} 的亚盘字段无效：${filePath}`);
  }

  return record;
}

function createOverUnderRecord(source, filePath, tableName, teamId) {
  const row = findRankingRow(source, tableName, teamId, filePath);
  if (!row) throw new Error(`${tableName} 中缺少球队 ${teamId} 的记录：${filePath}`);

  const record = { rank: row[0], overRate: row[6] };
  if (!Number.isInteger(record.rank) || !Number.isFinite(record.overRate)) {
    throw new Error(`${tableName} 中球队 ${teamId} 的大小球字段无效：${filePath}`);
  }

  return record;
}

function buildMarketRows(source, filePath, teamId, tables, createRecord) {
  const output = {};

  for (const [venue, tableName] of Object.entries(tables)) {
    output[venue] = createRecord(source, filePath, tableName, teamId);
  }

  return output;
}

function scheduleTeam(schedule, teamId) {
  const row = schedule.arrTeam.find((team) => String(team[0]) === String(teamId));
  if (!row) throw new Error(`本地赛程缺少球队 ${teamId}`);
  return { id: row[0], name: row[1] };
}

function createTeamRanking(team, asianSource, overUnderSource, asianPath, overUnderPath) {
  const asianSourceTeam = asianSource.arrTeam.find((row) => String(row[0]) === String(team.id));
  const overUnderSourceTeam = overUnderSource.arrTeam.find((row) => String(row[0]) === String(team.id));
  if (!asianSourceTeam) throw new Error(`亚盘排名文件缺少球队 ${team.id}：${asianPath}`);
  if (!overUnderSourceTeam) throw new Error(`大球排名文件缺少球队 ${team.id}：${overUnderPath}`);

  return {
    teamId: team.id,
    name: team.name,
    asianHandicap: buildMarketRows(asianSource, asianPath, team.id, ASIAN_TABLES, createAsianRecord),
    overUnder: buildMarketRows(overUnderSource, overUnderPath, team.id, OVER_UNDER_TABLES, createOverUnderRecord),
  };
}

function reportPaths(match, homeTeam, awayTeam) {
  const reportDirectory = path.join(
    match.league.paths.cupAnalyzer,
    'report',
    match.season,
    `round-${match.roundSerial}`
  );
  const baseName = `${homeTeam.name}vs${awayTeam.name}`;

  return {
    jsonPath: path.join(reportDirectory, `${baseName}.json`),
    markdownPath: path.join(reportDirectory, `${baseName}.md`),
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
    throw new Error('已有 JSON 的赛事、轮次、比赛 ID 或球队与本地赛程不一致');
  }
}

function createMarketRankings(match, homeTeam, awayTeam) {
  const dataDirectory = path.join(match.league.paths.cupAnalyzer, 'data');
  const leagueSerial = match.league.cupSerial;
  const asianPath = path.join(dataDirectory, `l${leagueSerial}.js`);
  const overUnderPath = path.join(dataDirectory, `bs${leagueSerial}.js`);
  const asianSource = loadRankingFile(asianPath, leagueSerial);
  const overUnderSource = loadRankingFile(overUnderPath, leagueSerial);

  return {
    match: {
      leagueSlug: match.leagueSlug,
      season: match.season,
      round: Number(match.roundSerial),
      matchId: String(match.matchId),
      kickoffTime: match.matchTime,
    },
    collectedAt: new Date().toISOString(),
    sources: {
      asianHandicap: {
        file: path.relative(match.league.paths.cupAnalyzer, asianPath).split(path.sep).join('/'),
        lastUpdateTime: asianSource.lastUpdateTime,
      },
      overUnder: {
        file: path.relative(match.league.paths.cupAnalyzer, overUnderPath).split(path.sep).join('/'),
        lastUpdateTime: overUnderSource.lastUpdateTime,
      },
    },
    homeTeam: createTeamRanking(homeTeam, asianSource, overUnderSource, asianPath, overUnderPath),
    awayTeam: createTeamRanking(awayTeam, asianSource, overUnderSource, asianPath, overUnderPath),
  };
}

function writeReport(paths, expected, marketRankings) {
  if (!fs.existsSync(paths.jsonPath)) throw new Error(`主报告 JSON 不存在：${paths.jsonPath}`);

  const lockPath = `${paths.jsonPath}.lock`;
  const lockDescriptor = fs.openSync(lockPath, 'wx');
  try {
    const report = JSON.parse(fs.readFileSync(paths.jsonPath, 'utf8'));
    validateReport(report, expected);
    report.marketRankings = marketRankings;

    const jsonTempPath = `${paths.jsonPath}.${process.pid}.tmp`;
    fs.writeFileSync(jsonTempPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    fs.renameSync(jsonTempPath, paths.jsonPath);

    const savedReport = JSON.parse(fs.readFileSync(paths.jsonPath, 'utf8'));
    // 沿用赛前报告渲染器，并保留已有大小球数据段。
    const markdown = savedReport.overUnder ? renderReport(savedReport) : renderMarkdown(savedReport);
    const markdownTempPath = `${paths.markdownPath}.${process.pid}.tmp`;
    fs.writeFileSync(markdownTempPath, markdown, 'utf8');
    fs.renameSync(markdownTempPath, paths.markdownPath);
  } finally {
    fs.closeSync(lockDescriptor);
    fs.unlinkSync(lockPath);
  }
}

function printUsage() {
  console.log(
    '用法：npx cross-env CUP_ANALYZER_CUP=<leagueSlug> node processors/marketRankingsReportGenerator.js --team <球队序号> --match-time "YYYY-MM-DD HH:mm:ss"\n' +
      '按本地联赛赛程定位比赛，更新赛前报告 JSON 并重建 Markdown。'
  );
}

function generateReport(options) {
  if (!/^[1-9]\d*$/.test(options.team)) throw new Error(`球队序号无效：${options.team}`);
  const match = resolveMatchInLeague(config.activeCupKey, options.team, options['match-time']);
  const homeTeam = scheduleTeam(match.schedule, match.homeId);
  const awayTeam = scheduleTeam(match.schedule, match.awayId);
  const paths = reportPaths(match, homeTeam, awayTeam);
  const expected = {
    leagueSlug: match.leagueSlug,
    season: match.season,
    round: Number(match.roundSerial),
    matchId: String(match.matchId),
    homeTeam: homeTeam.name,
    awayTeam: awayTeam.name,
  };
  const marketRankings = createMarketRankings(match, homeTeam, awayTeam);

  writeReport(paths, expected, marketRankings);
  console.log(`已更新球队亚盘与大球排名：${paths.markdownPath}`);
  console.log(`排版数据：${paths.jsonPath}`);
  console.log(JSON.stringify(marketRankings, null, 2));
  return { jsonPath: paths.jsonPath, markdownPath: paths.markdownPath, marketRankings };
}

if (require.main === module) {
  try {
    const options = parseArgs(process.argv.slice(2));
    if (options.help) {
      printUsage();
    } else {
      if (!options.team) throw new Error('缺少必需参数：--team');
      if (!options['match-time']) throw new Error('缺少必需参数：--match-time');
      generateReport(options);
    }
  } catch (error) {
    console.error(`写入球队盘路排名失败：${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = { createMarketRankings, generateReport, loadRankingFile, parseArgs, writeReport };
