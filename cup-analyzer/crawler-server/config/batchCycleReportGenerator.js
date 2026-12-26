/**
 * 按 batchTeamProfileUpdater.js 的 targets 批量生成亚盘周期盈亏 HTML。
 * 在 crawler-server 下运行：node config/batchCycleReportGenerator.js
 *
 * 每场比赛只执行一次：主客队两条 target 会解析成同一个比赛 ID 并去重。
 * 子进程等价于 CUP_ANALYZER_CUP={leagueSlug} npm run generate:cycle-report，
 * squadTarget 由当前比赛动态注入，不读取 squadTarget.js 里的默认场次。
 */

const path = require('node:path');
const { spawn } = require('node:child_process');
const { cups } = require('./index');
const { targets } = require('./batchTeamProfileUpdater');
const { resolveMatchInLeague, resolveMatchInCompetition } = require('../utils/reportMatchResolver');

const crawlerRoot = path.resolve(__dirname, '..');
const preloadPath = path.join(__dirname, 'batchTeamProfileUpdater.js').replace(/\\/g, '/');

/** 用球队序号和开球时间核验 targets 中的配置，并解析出本地赛程里的比赛 ID。 */
function resolveTarget(target, schedules = new Map()) {
  if (!target || typeof target !== 'object') throw new Error('球队配置无效');
  const { leagueSlug, leagueSerial, season, roundSerial, teamSerial, matchTime } = target;
  if (typeof leagueSlug !== 'string' || !Object.hasOwn(cups, leagueSlug)) throw new Error(`未知赛事：${leagueSlug}`);
  if (cups[leagueSlug].cupSerial !== leagueSerial) throw new Error('赛事目录与联赛序号不匹配');

  const match = cups[leagueSlug].type === 'league'
    ? resolveMatchInLeague(leagueSlug, teamSerial, matchTime, schedules)
    : resolveMatchInCompetition(leagueSlug, teamSerial, matchTime);
  if (match.scheduleSeason !== season) throw new Error(`配置赛季 ${season} 与本地赛程 ${match.scheduleSeason} 不一致`);
  if (String(match.roundSerial) !== String(roundSerial)) {
    throw new Error(`配置轮次 ${roundSerial} 与本地赛程 ${match.roundSerial} 不一致`);
  }
  return match;
}

function collectFixtures(items, schedules = new Map()) {
  if (!Array.isArray(items) || items.length === 0) throw new Error('请配置非空的球队配置数组');
  const fixtures = new Map();
  const errors = [];
  for (const target of items) {
    try {
      const match = resolveTarget(target, schedules);
      const key = `${match.leagueSlug}:${match.matchId}`;
      if (!fixtures.has(key)) {
        fixtures.set(key, {
          leagueSlug: match.leagueSlug,
          matchId: match.matchId,
          roundSerial: match.roundSerial,
          season: match.season,
          homeId: match.homeId,
          awayId: match.awayId,
          teams: [],
          // 周期报告也把 season 用作 report/ 下的目录名，沿用 26-27 这种目录格式。
          squadTarget: { ...target, season: match.season, matchSerial: String(match.matchId) }
        });
      }
      const fixture = fixtures.get(key);
      if (!fixture.teams.includes(target.teamSerial)) fixture.teams.push(target.teamSerial);
    } catch (error) {
      errors.push({ leagueSlug: target?.leagueSlug, teamSerial: target?.teamSerial, matchTime: target?.matchTime, success: false, error: error.message });
    }
  }
  return { fixtures: [...fixtures.values()], errors };
}

/** 子进程环境：选择赛事，并让 batchTeamProfileUpdater 预加载器提供当场 squadTarget。 */
function cycleEnvironment(fixture, baseEnv = process.env) {
  const nodeOptions = [baseEnv.NODE_OPTIONS, `--require "${preloadPath}"`].filter(Boolean).join(' ');
  return {
    ...baseEnv,
    CUP_ANALYZER_CUP: fixture.leagueSlug,
    CUP_ANALYZER_BATCH_SQUAD_TARGET: JSON.stringify(fixture.squadTarget),
    NODE_OPTIONS: nodeOptions
  };
}

function runCycleReport(fixture) {
  return new Promise((resolve, reject) => {
    const child = spawn('npm run generate:cycle-report', {
      cwd: crawlerRoot,
      shell: true,
      stdio: 'inherit',
      windowsHide: true,
      env: cycleEnvironment(fixture)
    });
    child.on('error', reject);
    child.on('close', (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(`命令执行失败，退出码：${code}，信号：${signal}`));
    });
  });
}

async function generateBatch(items, run = runCycleReport) {
  const { fixtures, errors } = collectFixtures(items);
  const results = [...errors];
  for (const [index, fixture] of fixtures.entries()) {
    console.log(`\n[${index + 1}/${fixtures.length}] ${fixture.leagueSlug} 第 ${fixture.roundSerial} 轮 比赛 ${fixture.matchId}（${fixture.homeId} vs ${fixture.awayId}）`);
    console.log(`[执行] CUP_ANALYZER_CUP=${fixture.leagueSlug} npm run generate:cycle-report`);
    try {
      await run(fixture);
      results.push({
        leagueSlug: fixture.leagueSlug,
        matchId: fixture.matchId,
        roundSerial: fixture.roundSerial,
        teams: fixture.teams.join('、'),
        success: true
      });
    } catch (error) {
      console.error(`[批量周期报告] 比赛 ${fixture.matchId} 失败：${error.message}`);
      results.push({
        leagueSlug: fixture.leagueSlug,
        matchId: fixture.matchId,
        roundSerial: fixture.roundSerial,
        teams: fixture.teams.join('、'),
        success: false,
        error: error.message
      });
    }
  }
  console.log('\n批量生成周期报告结果：');
  console.table(results);
  return results;
}

if (require.main === module) {
  generateBatch(targets).then((results) => {
    if (results.some((result) => !result.success)) process.exitCode = 1;
  }).catch((error) => {
    console.error(`[批量周期报告] ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { generateBatch, collectFixtures, cycleEnvironment, resolveTarget };
