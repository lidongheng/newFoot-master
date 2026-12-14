const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { cups } = require('./index');
const { targets } = require('./batchSquadFinalUpdater');
const { readSchedule, seasonFolder } = require('../utils/teamAgent');
const { teamDirectory } = require('../utils/teamProfileData');

const crawlerRoot = path.resolve(__dirname, '..');

function findMatchRows(rows, teamId, matchTime) {
  const matches = [];
  for (const row of rows) {
    if (!Array.isArray(row)) continue;
    if (!Number.isInteger(row[0]) || !Number.isInteger(row[4]) || !Number.isInteger(row[5])) {
      matches.push(...findMatchRows(row, teamId, matchTime));
      continue;
    }

    // 球探本地赛程以北京时间记录，部分开球时间只保留到分钟。
    if ([row[4], row[5]].includes(teamId) && [row[3], `${row[3]}:00`].includes(matchTime)) {
      matches.push(row);
    }
  }
  return matches;
}

function resolveMatch(target, schedules) {
  const { leagueSlug, leagueSerial, season, roundSerial, teamSerial, matchTime } = target;
  if (!Object.hasOwn(cups, leagueSlug) || cups[leagueSlug].cupSerial !== leagueSerial) {
    throw new Error('赛事目录与联赛序号不匹配');
  }
  if (typeof teamSerial !== 'string' || !/^[1-9]\d*$/.test(teamSerial) ||
      typeof roundSerial !== 'string' || !/^[1-9]\d*$/.test(roundSerial) ||
      typeof matchTime !== 'string' || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(matchTime)) {
    throw new Error('teamSerial、roundSerial 须为正整数字符串，matchTime 须为北京时间 YYYY-MM-DD HH:mm:ss');
  }

  const league = cups[leagueSlug];
  if (!schedules.has(leagueSlug)) schedules.set(leagueSlug, readSchedule(league));
  const schedule = schedules.get(leagueSlug);
  if (schedule.season !== season) throw new Error(`配置赛季 ${season} 与本地赛程 ${schedule.season} 不一致`);

  const roundPrefix = league.type === 'league' ? 'R_' : 'G';
  const rows = Object.entries(schedule.rounds)
    .filter(([key, games]) => key.startsWith(roundPrefix) && Array.isArray(games))
    .flatMap(([, games]) => findMatchRows(games, Number(teamSerial), matchTime));
  const matches = new Map(rows.map((row) => [JSON.stringify([row[0], row[4], row[5]]), row]));
  if (matches.size !== 1) throw new Error(`按球队序号和开球时间匹配到 ${matches.size} 场比赛，要求唯一`);
  const [row] = matches.values();
  return { leagueSlug, season: seasonFolder(season), roundSerial, schedule, matchId: row[0], homeId: row[4], awayId: row[5] };
}

function profilePath(league, schedule, teamId) {
  const row = schedule.arrTeam.find((team) => team[0] === teamId);
  if (!row) throw new Error(`本地赛程缺少球队 ${teamId}`);
  const [, chineseName, , englishName] = row;
  const leagueRoot = league.paths.cupAnalyzer;
  const root = path.join(leagueRoot, 'teamProfile');
  const teamFile = path.join(teamDirectory(leagueRoot, { id: teamId, englishName }), `${chineseName}.md`);
  const candidates = [teamFile];
  if (league.isNation) {
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
      if (entry.isDirectory() && entry.name.startsWith('group-')) {
        candidates.push(path.join(entry.name, teamFile));
      }
    }
  }
  const files = candidates.filter((file) => fs.statSync(path.join(root, file), { throwIfNoEntry: false })?.isFile());
  if (files.length !== 1) throw new Error(`球队 ${teamId} ${chineseName} 找到 ${files.length} 份画像，要求唯一`);
  return files[0];
}

function generateReport(match) {
  const { leagueSlug, season, roundSerial, schedule, homeId, awayId } = match;
  const league = cups[leagueSlug];
  const homeProfile = profilePath(league, schedule, homeId);
  const awayProfile = profilePath(league, schedule, awayId);
  const child = spawnSync(process.execPath, [
    'processors/preMatchReportGenerator.js',
    '--season', season,
    '--round', roundSerial,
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
