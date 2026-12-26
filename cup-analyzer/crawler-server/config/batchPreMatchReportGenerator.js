const path = require('path');
const { spawnSync } = require('child_process');
const { cups } = require('./index');
const { targets } = require('./batchTeamProfileUpdater');
const { resolveMatchInLeague, resolveMatchInCompetition } = require('../utils/reportMatchResolver');

const memoryErrors = new Set();
const crawlerRoot = path.resolve(__dirname, '..');

function resolveMatch(target, schedules) {
  const { leagueSlug, leagueSerial, season, roundSerial, teamSerial, matchTime } = target;
  if (!Object.hasOwn(cups, leagueSlug) || cups[leagueSlug].cupSerial !== leagueSerial) {
    throw new Error('赛事目录与联赛序号不匹配');
  }
  const knockout = cups[leagueSlug].knockoutStart;
  const pattern = knockout ? /^G\d+$/ : /^[1-9]\d*$/;
  if (typeof roundSerial !== 'string' || !pattern.test(roundSerial)) {
    throw new Error(knockout ? '杯赛需要 G 阶段键' : 'roundSerial 须为正整数字符串');
  }

  const resolve = knockout ? resolveMatchInCompetition : resolveMatchInLeague;
  const match = resolve(leagueSlug, teamSerial, matchTime, schedules);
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
    if (child.stderr.trim()) throw new Error(child.stderr.trim());
    throw new Error(`退出码：${child.status}，信号：${child.signal}`);
  }
}

const mainReport = [['preMatchReportGenerator.js', '--time']];
const matchProcessors = [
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
  ['leagueBlackHorseIndex.js', '--match-time'],
  ['leaguePlayerComparison.js', '--match-time'],
];

const finalProcessors = [['leagueLineupMatchups.js', '--match-time']];

function runSteps(match, processors, run) {
  const errors = [];
  for (const [scriptName, timeArgument] of processors) {
    try {
      run(match, scriptName, timeArgument);
    } catch (error) {
      errors.push(`${scriptName}：${error.message}`);
    }
  }
  return errors;
}

/** 在 crawler-server 下运行 node config/batchPreMatchReportGenerator.js。 */
function generateBatch(items, run = runProcessor) {
  if (!Array.isArray(items) || items.length === 0) throw new Error('共享 targets 为空');
  const schedules = new Map();
  const matches = new Map();
  const results = [];

  // 比赛级步骤只跑一次，球队级步骤保留各自的球队序号。
  for (const target of items) {
    const { leagueSlug, teamSerial, matchTime } = target;
    try {
      const match = resolveMatch(target, schedules);
      const key = `${leagueSlug}:${match.matchId}`;
      if (!matches.has(key)) matches.set(key, { match, teams: new Map(), rounds: new Set() });
      const fixture = matches.get(key);
      fixture.teams.set(teamSerial, match);
      fixture.rounds.add(match.roundSerial);
    } catch (error) {
      results.push({ leagueSlug, teamSerial, matchTime, success: false, error: error.message });
    }
  }

  for (const { match, teams, rounds } of matches.values()) {
    const { leagueSlug, matchId, roundSerial, homeId, awayId } = match;
    const shared = [];
    if (rounds.size !== 1) shared.push(`同场比赛的 roundSerial 不一致：${[...rounds].join('、')}`);
    else shared.push(...runSteps(match, mainReport, run));
    // 只有主报告成功后才能追加章节，避免误写上次运行留下的 JSON。
    const ready = shared.length === 0;
    if (ready) shared.push(...runSteps(match, matchProcessors, run));
    const teamErrors = new Map();
    if (ready) {
      for (const [serial, team] of teams) {
        teamErrors.set(serial, runSteps(team, teamProcessors, run));
      }
      // 双方对位属于整场比赛，所有球队步骤结束后只生成一次。
      shared.push(...runSteps(match, finalProcessors, run));
    }
    for (const teamSerial of teams.keys()) {
      const errors = [...shared];
      if (ready) errors.push(...teamErrors.get(teamSerial));
      const result = { leagueSlug, matchId, roundSerial, teamSerial, homeId, awayId, success: !errors.length };
      if (errors.length) result.error = errors.join('；');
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
    if (generateBatch(targets).some((result) => !result.success)) process.exitCode = 1;
  } catch (error) {
    console.error(`[批量生成赛前报告] ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = { generateBatch };
