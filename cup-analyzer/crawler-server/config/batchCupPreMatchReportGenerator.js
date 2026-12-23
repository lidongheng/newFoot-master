const path = require('path');
const { spawnSync } = require('child_process');
const { cups } = require('./index');
const { targets } = require('./batchTeamProfileUpdater');
const { resolveMatchInCompetition } = require('../utils/reportMatchResolver');
const { supportsCupPlayerReports } = require('../utils/cupDomesticLeagueReport');

const memoryErrors = new Set();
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
    const args = processorArgs(match, scriptName, timeArgument);
    const child = spawnSync(process.execPath, args, {
      cwd: crawlerRoot,
      env: { ...process.env, CUP_ANALYZER_CUP: match.leagueSlug },
      stdio: ['ignore', 'inherit', 'pipe'],
      encoding: 'utf8',
      windowsHide: true,
    });
    if (child.stderr) process.stderr.write(child.stderr);
    if (child.error) throw child.error;
    for (const line of child.stderr.split(/\r?\n/)) {
      if (line.startsWith('[记忆失败]')) memoryErrors.add(line);
    }
    if (child.status !== 0) {
      throw new Error(`${scriptName} 执行失败，退出码：${child.status}，信号：${child.signal}`);
    }
  }
}

function processorArgs(match, script, flag) {
  if (script === 'teamNewsCrawler.js') {
    const home = match.schedule.arrTeam.find(([id]) => id === match.homeId);
    return ['crawlers/teamNewsCrawler.js', '--league', match.leagueSlug, '--round', match.round,
      '--team', home[1], '--match-time', match.matchTime, '--side', 'both'];
  }
  return ['processors/' + script, '--team', match.teamSerial, flag, match.matchTime];
}

function generateBatch(items, run = runProcessors) {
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
    const extended = supportsCupPlayerReports(leagueSlug);
    const shared = [];
    // 新闻只依赖赛程和球队映射，即使没有联赛资料也要独立执行。
    if (extended) {
      try {
        run(match, [['teamNewsCrawler.js']]);
      } catch (error) {
        shared.push(error.message);
      }
    }
    try {
      // 主报告、赔率和比赛统计由双方共用，每场只执行一次。
      run(match, matchProcessors);
    } catch (error) {
      for (const teamSerial of teams) {
        results.push({ ...fixture, teamSerial, success: false, error: [...shared, error.message].join('；') });
      }
      continue;
    }

    const errors = new Map();
    for (const teamSerial of teams) {
      try {
        run({ ...match, teamSerial }, teamProcessors);
      } catch (error) {
        errors.set(teamSerial, error.message);
      }
    }
    if (extended) {
      // 即使 targets 只列一方，也按同一场比赛的双方重新确认国内联赛来源。
      const failures = [];
      for (const id of [homeId, awayId]) {
        try {
          run({ ...match, teamSerial: String(id) }, [['leaguePlayerComparison.js', '--match-time']]);
        } catch (error) {
          failures.push(error.message);
        }
      }
      if (!failures.length) {
        try {
          run(match, [['leagueLineupMatchups.js', '--match-time']]);
        } catch (error) {
          failures.push(error.message);
        }
      }
      shared.push(...failures);
    }
    for (const teamSerial of teams) {
      const messages = [...shared];
      if (errors.has(teamSerial)) messages.push(errors.get(teamSerial));
      const result = { ...fixture, teamSerial, success: !messages.length };
      if (messages.length) result.error = messages.join('；');
      results.push(result);
    }
  }

  console.table(results);
  if (memoryErrors.size) console.warn('记忆更新失败汇总\n' + [...memoryErrors].join('\n'));
  memoryErrors.clear();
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

module.exports = { generateBatch, processorArgs };
