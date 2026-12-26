/**
 * 按 batchTeamProfileUpdater.js 的 targets 批量抓取懂球帝球队新闻。
 * 在 crawler-server 下运行：node config/batchTeamNewsCrawler.js
 *
 * 每场比赛只执行一次：主客队两条 target 会解析成同一个比赛 ID 并去重。
 * 等价于 CUP_ANALYZER_CUP={leagueSlug} node processors/teamNewsCrawler.js
 *   --round <轮次> --team "<中文队名>" --match-time "<开球时间>" --side both
 * 不传 --start/--end，按运行时刻向前 48 小时（最近两天）抓取。
 */

const path = require('node:path');
const { spawn } = require('node:child_process');
const { targets } = require('./batchTeamProfileUpdater');
const { collectFixtures } = require('./batchCycleReportGenerator');

const crawlerRoot = path.resolve(__dirname, '..');
const newsScript = 'processors/teamNewsCrawler.js';

function newsArgs(fixture) {
  const target = fixture.squadTarget;
  if (typeof target.teamChineseName !== 'string' || !target.teamChineseName.trim()) throw new Error('缺少中文队名');
  return [
    newsScript,
    '--round', String(fixture.roundSerial),
    '--team', target.teamChineseName,
    '--match-time', target.matchTime,
    '--side', 'both'
  ];
}

function newsEnvironment(fixture, baseEnv = process.env) {
  return { ...baseEnv, CUP_ANALYZER_CUP: fixture.leagueSlug };
}

function runTeamNews(fixture) {
  const args = newsArgs(fixture);
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, {
      cwd: crawlerRoot,
      stdio: 'inherit',
      windowsHide: true,
      env: newsEnvironment(fixture)
    });
    child.on('error', reject);
    child.on('close', (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(`命令执行失败，退出码：${code}，信号：${signal}`));
    });
  });
}

async function generateBatch(items, run = runTeamNews) {
  const { fixtures, errors } = collectFixtures(items);
  const results = [...errors];
  for (const [index, fixture] of fixtures.entries()) {
    const target = fixture.squadTarget;
    console.log(`\n[${index + 1}/${fixtures.length}] ${fixture.leagueSlug} 第 ${fixture.roundSerial} 轮 比赛 ${fixture.matchId}（${fixture.homeId} vs ${fixture.awayId}）`);
    console.log(`[执行] CUP_ANALYZER_CUP=${fixture.leagueSlug} node ${newsScript} --round ${fixture.roundSerial} --team "${target.teamChineseName}" --match-time "${target.matchTime}" --side both`);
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
      console.error(`[批量球队新闻] 比赛 ${fixture.matchId} 失败：${error.message}`);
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
  console.log('\n批量抓取球队新闻结果：');
  console.table(results);
  return results;
}

if (require.main === module) {
  generateBatch(targets).then((results) => {
    if (results.some((result) => !result.success)) process.exitCode = 1;
  }).catch((error) => {
    console.error(`[批量球队新闻] ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { generateBatch, newsArgs, newsEnvironment };
