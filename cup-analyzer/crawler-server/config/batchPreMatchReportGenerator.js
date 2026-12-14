const path = require('path');
const { spawnSync } = require('child_process');
const { cups } = require('./index');
const { targets } = require('./batchSquadFinalUpdater');
const { profilePath, resolveMatchInLeague } = require('../utils/reportMatchResolver');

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

function generateReport(match) {
  const { leagueSlug, season, roundSerial, schedule, matchId, homeId, awayId } = match;
  const league = cups[leagueSlug];
  const homeProfile = profilePath(league, schedule, homeId);
  const awayProfile = profilePath(league, schedule, awayId);
  const child = spawnSync(process.execPath, [
    'processors/preMatchReportGenerator.js',
    '--season', season,
    '--round', roundSerial,
    '--match-id', String(matchId),
    '--home-profile', homeProfile,
    '--away-profile', awayProfile,
    '--update', 'both',
  ], {
    cwd: crawlerRoot,
    env: { ...process.env, CUP_ANALYZER_CUP: leagueSlug },
    stdio: 'inherit',
    windowsHide: true,
  });
  if (child.error) throw child.error;
  if (child.status !== 0) throw new Error(`报告命令失败，退出码：${child.status}，信号：${child.signal}`);

  const asianOddsChild = spawnSync(process.execPath, [
    'processors/asianOddsReportGenerator.js',
    '--team', match.teamSerial,
    '--time', match.matchTime,
  ], {
    cwd: crawlerRoot,
    env: { ...process.env, CUP_ANALYZER_CUP: leagueSlug },
    stdio: 'inherit',
    windowsHide: true,
  });
  if (asianOddsChild.error) throw asianOddsChild.error;
  if (asianOddsChild.status !== 0) {
    throw new Error(`亚盘报告命令失败，退出码：${asianOddsChild.status}，信号：${asianOddsChild.signal}`);
  }
}

/** 在 crawler-server 下运行 node config/batchPreMatchReportGenerator.js。 */
function generateBatch(items) {
  if (!Array.isArray(items) || items.length === 0) throw new Error('共享 targets 为空');
  const schedules = new Map();
  const matches = new Map();
  const results = [];

  // 先按比赛 ID 汇总主客两条配置，避免同一场报告被重复生成。
  for (const target of items) {
    const { leagueSlug, teamSerial, matchTime } = target;
    try {
      const match = resolveMatch(target, schedules);
      const key = `${leagueSlug}:${match.matchId}`;
      const previous = matches.get(key);
      if (!previous) matches.set(key, { match, rounds: new Set([match.roundSerial]) });
      else previous.rounds.add(match.roundSerial);
    } catch (error) {
      results.push({ leagueSlug, teamSerial, matchTime, success: false, error: error.message });
    }
  }

  for (const { match, rounds } of matches.values()) {
    const { leagueSlug, matchId, roundSerial, homeId, awayId } = match;
    const result = { leagueSlug, matchId, roundSerial, homeId, awayId };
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
