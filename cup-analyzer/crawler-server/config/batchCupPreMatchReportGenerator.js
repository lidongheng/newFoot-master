const path = require('path');
const { spawnSync } = require('child_process');
const { cups } = require('./index');
const { targets } = require('./batchTeamProfileUpdater');
const { resolveMatchInCompetition } = require('../utils/reportMatchResolver');

const crawlerRoot = path.resolve(__dirname, '..');
const matchProcessors = [
  ['preMatchReportGenerator.js', '--time'],
  ['asianOddsReportGenerator.js', '--time'],
  ['oneXTwoOddsReportGenerator.js', '--time'],
  ['overUnderReportGenerator.js', '--match-time'],
  ['marketRankingsReportGenerator.js', '--match-time'],
  ['matchStatisticsProcessor.js', '--match-time'],
];
const teamProcessors = [
  ['leaguePointsRanking.js', '--match-time'],
  ['sameTierOpponents.js', '--match-time'],
  ['leagueBroadStrengthRanking.js', '--match-time'],
  ['leagueTeamOverview.js', '--match-time'],
];

function resolveCupMatch(target) {
  const { leagueSlug, leagueSerial, season, teamSerial, matchTime } = target;
  const cup = cups[leagueSlug];
  if (cup?.type !== 'cup' || cup.cupSerial !== leagueSerial) {
    throw new Error('赛事目录与杯赛序号不匹配');
  }

  // 画像任务的数字轮次不参与定位，报告阶段由杯赛赛程的实际 G 键确定。
  const match = resolveMatchInCompetition(leagueSlug, teamSerial, matchTime);
  if (match.scheduleSeason !== season) {
    throw new Error(`配置赛季 ${season} 与本地赛程 ${match.scheduleSeason} 不一致`);
  }
  return match;
}

function runProcessors(match, processors) {
  for (const [scriptName, timeArgument] of processors) {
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
}

function generateBatch(items) {
  if (!Array.isArray(items) || !items.length) throw new Error('没有配置杯赛目标');
  const fixtures = new Map();
  const results = [];

  for (const target of items) {
    const { leagueSlug, teamSerial, matchTime } = target;
    try {
      const match = resolveCupMatch(target);
      const key = `${leagueSlug}:${match.matchId}`;
      if (!fixtures.has(key)) fixtures.set(key, { match, teams: new Set() });
      fixtures.get(key).teams.add(teamSerial);
    } catch (error) {
      results.push({ leagueSlug, teamSerial, matchTime, success: false, error: error.message });
    }
  }

  for (const { match, teams } of fixtures.values()) {
    const { leagueSlug, matchId, roundSerial, homeId, awayId } = match;
    const fixture = { leagueSlug, matchId, roundSerial, homeId, awayId };
    try {
      // 主报告、赔率和比赛统计由双方共用，每场只执行一次。
      runProcessors(match, matchProcessors);
    } catch (error) {
      for (const teamSerial of teams) {
        results.push({ ...fixture, teamSerial, success: false, error: error.message });
      }
      continue;
    }

    for (const teamSerial of teams) {
      try {
        runProcessors({ ...match, teamSerial }, teamProcessors);
        results.push({ ...fixture, teamSerial, success: true });
      } catch (error) {
        results.push({ ...fixture, teamSerial, success: false, error: error.message });
      }
    }
  }

  console.table(results);
  return results;
}

if (require.main === module) {
  try {
    const cupTargets = targets.filter(({ leagueSlug }) => cups[leagueSlug]?.type === 'cup');
    if (generateBatch(cupTargets).some(({ success }) => !success)) process.exitCode = 1;
  } catch (error) {
    console.error(`[批量生成杯赛赛前报告] ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = { generateBatch };
