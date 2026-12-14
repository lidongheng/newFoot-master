const path = require('path');
const { spawnSync } = require('child_process');
const { cups } = require('./index');
const { targets } = require('./batchTeamProfileUpdater');
const { resolveMatchInLeague } = require('../utils/reportMatchResolver');

const crawlerRoot = path.resolve(__dirname, '..');

function resolveMatch(target, schedules) {
  const { leagueSlug, leagueSerial, season, roundSerial, teamSerial, matchTime } = target;
  if (!Object.hasOwn(cups, leagueSlug) || cups[leagueSlug].cupSerial !== leagueSerial) {
    throw new Error('赛事目录与联赛序号不匹配');
  }
  if (typeof roundSerial !== 'string' || !/^[1-9]\d*$/.test(roundSerial)) {
    throw new Error('roundSerial 须为正整数字符串');
  }

  const match = resolveMatchInLeague(leagueSlug, teamSerial, matchTime, schedules);
  if (match.scheduleSeason !== season) throw new Error(`配置赛季 ${season} 与本地赛程 ${match.scheduleSeason} 不一致`);
  if (match.roundSerial !== roundSerial) throw new Error(`配置轮次 ${roundSerial} 与本地赛程 ${match.roundSerial} 不一致`);
  return match;
}

function runProcessor(match, scriptName, timeArgument) {
  const child = spawnSync(process.execPath, [
    `processors/${scriptName}`,
    '--team', match.teamSerial,
    timeArgument, match.matchTime,
  ], {
    cwd: crawlerRoot,
    env: { ...process.env, CUP_ANALYZER_CUP: match.leagueSlug },
    stdio: 'inherit',
    windowsHide: true,
  });
  if (child.error) throw child.error;
  if (child.status !== 0) {
    throw new Error(`${scriptName} 执行失败，退出码：${child.status}，信号：${child.signal}`);
  }
}

function generateReport(match) {
  const processors = [
    ['preMatchReportGenerator.js', '--time'],
    ['asianOddsReportGenerator.js', '--time'],
    ['oneXTwoOddsReportGenerator.js', '--time'],
    ['overUnderReportGenerator.js', '--match-time'],
    ['marketRankingsReportGenerator.js', '--match-time'],
    ['matchStatisticsProcessor.js', '--match-time'],
    ['leaguePointsRanking.js', '--match-time'],
    ['sameTierOpponents.js', '--match-time'],
    ['leagueBroadStrengthRanking.js', '--match-time'],
    ['leagueTeamOverview.js', '--match-time'],
    ['leagueBlackHorseIndex.js', '--match-time'],
  ];

  // 每个球队目标按清单顺序串行执行，任一步失败就停止该目标的后续命令。
  for (const [scriptName, timeArgument] of processors) {
    runProcessor(match, scriptName, timeArgument);
  }
}

/** 在 crawler-server 下运行 node config/batchPreMatchReportGenerator.js。 */
function generateBatch(items) {
  if (!Array.isArray(items) || items.length === 0) throw new Error('共享 targets 为空');
  const schedules = new Map();
  const matches = new Map();
  const results = [];

  // 合并完全重复的球队目标，但保留同一场比赛的主客队目标。
  for (const target of items) {
    const { leagueSlug, teamSerial, matchTime } = target;
    try {
      const match = resolveMatch(target, schedules);
      const key = `${leagueSlug}:${match.matchId}:${teamSerial}`;
      const previous = matches.get(key);
      if (!previous) matches.set(key, { match, rounds: new Set([match.roundSerial]) });
      else previous.rounds.add(match.roundSerial);
    } catch (error) {
      results.push({ leagueSlug, teamSerial, matchTime, success: false, error: error.message });
    }
  }

  for (const { match, rounds } of matches.values()) {
    const { leagueSlug, matchId, roundSerial, homeId, awayId } = match;
    const result = { leagueSlug, matchId, roundSerial, teamSerial: match.teamSerial, homeId, awayId };
    try {
      if (rounds.size !== 1) throw new Error(`同场比赛的 roundSerial 不一致：${[...rounds].join('、')}`);
      generateReport(match);
      results.push({ ...result, success: true });
    } catch (error) {
      results.push({ ...result, success: false, error: error.message });
    }
  }

  console.table(results);
  return results;
}

if (require.main === module) {
  try {
    if (generateBatch(targets).some((result) => !result.success)) process.exitCode = 1;
  } catch (error) {
    console.error(`[批量生成赛前报告] ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = { generateBatch };
