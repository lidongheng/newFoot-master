const fs = require('fs');
const path = require('path');
const config = require('../config');
const { resolveMatchInLeague } = require('../utils/reportMatchResolver');
const { renderMarkdown } = require('./preMatchReportGenerator');

const RANKINGS = [
  { label: '全场', directory: 'standings', file: 'standings.json' },
  { label: '主', directory: 'homeStandings', file: 'homeStandings.json' },
  { label: '客', directory: 'awayStandings', file: 'awayStandings.json' },
];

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

  return options;
}

function readRankingRows(filePath) {
  if (!fs.existsSync(filePath)) throw new Error(`积分榜文件不存在：${filePath}`);

  const rows = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  if (!Array.isArray(rows)) throw new Error(`积分榜文件不是数组：${filePath}`);
  return rows;
}

function createTeamRecord(rows, teamName, ranking, filePath) {
  const matchedRows = rows.filter((row) => row && row.球队 === teamName);
  if (matchedRows.length !== 1) {
    throw new Error(`${ranking.label}积分榜中球队 ${teamName} 匹配到 ${matchedRows.length} 行，要求唯一：${filePath}`);
  }

  const row = matchedRows[0];
  const fields = ['名次', '赛', '胜', '平', '负', '进', '失', '积分'];
  for (const field of fields) {
    if (!Number.isInteger(row[field]) || row[field] < 0) {
      throw new Error(`${ranking.label}积分榜中球队 ${teamName} 的 ${field} 无效：${filePath}`);
    }
  }
  if (row.名次 === 0) throw new Error(`${ranking.label}积分榜中球队 ${teamName} 的名次无效：${filePath}`);
  if (row.赛 === 0) throw new Error(`${ranking.label}积分榜中球队 ${teamName} 没有已统计比赛，无法计算胜率：${filePath}`);

  // TeamAgent 积分榜没有胜率字段，按榜单原始胜场和赛数计算并四舍五入为整数百分比。
  const winRate = Math.round((row.胜 / row.赛) * 100);
  return {
    label: ranking.label,
    played: row.赛,
    won: row.胜,
    drawn: row.平,
    lost: row.负,
    goalsFor: row.进,
    goalsAgainst: row.失,
    points: row.积分,
    rank: row.名次,
    winRate: `${winRate}%`,
  };
}

function formatRankingTable(teamName, records) {
  const headers = ['类型', '赛', '胜', '平', '负', '得', '失', '积分', '排名', '胜率'];
  const rows = records.map((record) => [
    record.label,
    record.played,
    record.won,
    record.drawn,
    record.lost,
    record.goalsFor,
    record.goalsAgainst,
    record.points,
    record.rank,
    record.winRate,
  ]);

  return [
    teamName,
    `| ${headers.join(' | ')} |`,
    `| ${headers.map(() => '---').join(' | ')} |`,
    ...rows.map((row) => `| ${row.join(' | ')} |`),
  ].join('\n');
}

function getLeagueTeamName(match) {
  const team = match.schedule.arrTeam.find((item) => String(item[0]) === String(match.teamSerial));
  if (!team) throw new Error(`本地赛程缺少球队 ${match.teamSerial}`);
  return team[1];
}

function createReportContext(match) {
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
    throw new Error('已有 JSON 的赛事、轮次、比赛 ID 或球队与本地赛程不一致');
  }
}

function resolveReportTeam(context, teamSerial) {
  if (String(context.homeTeam[0]) === String(teamSerial)) return 'homeTeam';
  if (String(context.awayTeam[0]) === String(teamSerial)) return 'awayTeam';
  throw new Error(`球队 ${teamSerial} 不属于本场比赛`);
}

function writeReport(context, teamSerial, records) {
  if (!fs.existsSync(context.jsonPath)) throw new Error(`主报告 JSON 不存在：${context.jsonPath}`);

  const lockPath = `${context.jsonPath}.lock`;
  const lockDescriptor = fs.openSync(lockPath, 'wx');
  try {
    const report = JSON.parse(fs.readFileSync(context.jsonPath, 'utf8'));
    validateReport(report, context.expected);
    const reportTeam = resolveReportTeam(context, teamSerial);
    // 仅替换当前命令指定球队的排名，保留报告中已有的另一侧排名。
    report[reportTeam].leaguePointsRanking = records;

    const jsonTempPath = `${context.jsonPath}.${process.pid}.tmp`;
    fs.writeFileSync(jsonTempPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    fs.renameSync(jsonTempPath, context.jsonPath);

    const savedReport = JSON.parse(fs.readFileSync(context.jsonPath, 'utf8'));
    const markdown = renderMarkdown(savedReport);
    const markdownTempPath = `${context.markdownPath}.${process.pid}.tmp`;
    fs.writeFileSync(markdownTempPath, markdown, 'utf8');
    fs.renameSync(markdownTempPath, context.markdownPath);
  } finally {
    fs.closeSync(lockDescriptor);
    fs.unlinkSync(lockPath);
  }
}

function getLeagueRankingRows(match, teamName) {
  return RANKINGS.map((ranking) => {
    const filePath = path.join(
      match.league.paths.cupAnalyzer,
      'leagueRanking',
      match.season,
      'teams',
      ranking.directory,
      ranking.file
    );
    return createTeamRecord(readRankingRows(filePath), teamName, ranking, filePath);
  });
}

function main(args) {
  const options = parseArgs(args);
  const match = resolveMatchInLeague(config.activeCupKey, options.team, options['match-time']);
  const teamName = getLeagueTeamName(match);
  const records = getLeagueRankingRows(match, teamName);
  const context = createReportContext(match);
  writeReport(context, options.team, records);
  const output = formatRankingTable(teamName, records);
  console.log(output);
  console.log(`已更新联赛积分排名：${context.markdownPath}`);
  console.log(`排版数据：${context.jsonPath}`);
  return output;
}

if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { main, parseArgs, createTeamRecord, formatRankingTable, writeReport };
