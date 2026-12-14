/**
 * 球探分析页统计（原 backend-server/crawlerStatistics.js）：交锋、主客队近况、未来赛程。
 * 默认 config/squadTarget.js 所需字段：matchSerial（球探比赛 ID）；--config 模式另核验球队和轮次。
 * 复用已迁移的 matchStatisticsAnalyzer，交锋/近况各输出最多 10 场、未来赛程各最多 5 场。
 * 需要联网；输出不包含球探分析页解析到的伤病信息。
 * 工作目录：cup-analyzer/crawler-server；命令：node processors/matchStatisticsProcessor.js。
 * 可用 --matchSerial <ID> 或 --match <ID> 显式指定比赛；结果输出到终端。
 * 可用 --team <球队序号> --match-time <北京时间> 更新对应赛前报告 JSON 并重建 Markdown。
 * --config ../{赛事}/teamAgent/{球队}/config.js：读取球队 matchSerial、roundSerial，
 * 核验本轮本队比赛且状态未开打；球队配置的身份字段用于核验赛事、赛季、球队。
 */
const fs = require('fs');
const path = require('path');
const config = require('../config');
const squadTarget = require('../config/squadTarget');
const { fetchMatchStatistics } = require('../analyzers/matchStatisticsAnalyzer');
const { resolveProcessorTarget, validateUpcomingMatch } = require('../utils/processorTarget');
const { resolveMatchInLeague } = require('../utils/reportMatchResolver');
const { formatMatchStatistics, renderMarkdown } = require('./preMatchReportGenerator');
const { renderReport } = require('./overUnderReportGenerator');

function formatStatistics(data) {
  return formatMatchStatistics(data);
}

function parseReportArgs(args) {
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

  return options;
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

function validateStatisticsMatch(data, match) {
  if (
    String(data.pageHomeTeamId) !== String(match.homeId) ||
    String(data.pageAwayTeamId) !== String(match.awayId)
  ) {
    throw new Error('球探分析页主客队序号与本地赛程不一致');
  }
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

function writeReport(context, matchStatistics) {
  if (!fs.existsSync(context.jsonPath)) throw new Error(`主报告 JSON 不存在：${context.jsonPath}`);

  const lockPath = `${context.jsonPath}.lock`;
  const lockDescriptor = fs.openSync(lockPath, 'wx');
  try {
    const report = JSON.parse(fs.readFileSync(context.jsonPath, 'utf8'));
    validateReport(report, context.expected);
    report.matchStatistics = matchStatistics;

    const jsonTempPath = `${context.jsonPath}.${process.pid}.tmp`;
    fs.writeFileSync(jsonTempPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    fs.renameSync(jsonTempPath, context.jsonPath);

    const savedReport = JSON.parse(fs.readFileSync(context.jsonPath, 'utf8'));
    const markdown = savedReport.overUnder ? renderReport(savedReport) : renderMarkdown(savedReport);
    const markdownTempPath = `${context.markdownPath}.${process.pid}.tmp`;
    fs.writeFileSync(markdownTempPath, markdown, 'utf8');
    fs.renameSync(markdownTempPath, context.markdownPath);
  } finally {
    fs.closeSync(lockDescriptor);
    fs.unlinkSync(lockPath);
  }
}

async function updatePreMatchReport(args, fetcher) {
  const options = parseReportArgs(args);
  if (!options.team) throw new Error('缺少必需参数：--team');
  if (!options['match-time']) throw new Error('缺少必需参数：--match-time');
  if (!/^[1-9]\d*$/.test(options.team)) throw new Error(`球队序号无效：${options.team}`);

  const match = resolveMatchInLeague(config.activeCupKey, options.team, options['match-time']);
  const context = createReportContext(match);
  const data = await fetcher(String(match.matchId));
  validateStatisticsMatch(data, match);

  const matchStatistics = { ...data };
  // 球探分析页会同时解析伤病列表，赛前统计报告不收录该字段。
  delete matchStatistics.injuries;
  matchStatistics.matchSerial = String(match.matchId);
  writeReport(context, matchStatistics);
  console.log(formatStatistics(matchStatistics));
  console.log(`已更新比赛统计报告：${context.markdownPath}`);
  console.log(`排版数据：${context.jsonPath}`);
  return { jsonPath: context.jsonPath, markdownPath: context.markdownPath, matchStatistics };
}

async function main(args, target = squadTarget, fetcher = fetchMatchStatistics) {
  if (args.includes('--team') || args.includes('--match-time')) {
    return updatePreMatchReport(args, fetcher);
  }
  const resolved = resolveProcessorTarget(args, target);
  target = resolved.target;
  args = resolved.args;
  let matchSerial = target.matchSerial;
  if (args.length > 0) {
    if (args.length !== 2 || !['--match', '--matchSerial'].includes(args[0])) {
      throw new Error('参数格式：--matchSerial <比赛ID> 或 --match <比赛ID>');
    }
    matchSerial = args[1];
  }
  if (!/^\d+$/.test(String(matchSerial))) {
    throw new Error('请在 squadTarget.js 设置 matchSerial，或通过命令行明确指定比赛 ID。');
  }
  if (resolved.schedule) {
    validateUpcomingMatch(resolved.schedule, target, matchSerial);
  }
  const data = await fetcher(String(matchSerial));
  console.log(formatStatistics(data));
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { main, formatStatistics, parseReportArgs, updatePreMatchReport, writeReport };
