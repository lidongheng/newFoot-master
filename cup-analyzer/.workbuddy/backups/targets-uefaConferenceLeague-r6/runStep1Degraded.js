/**
 * 降级第一阶段 runner：球探 titan007 不可达时，跳过 qiutan 抓取，
 * 其余命令序列与 config/batchTeamProfileUpdater.js 第一阶段完全一致。
 * 用法（在 crawler-server 下）：node ../.workbuddy/backups/targets-uefaConferenceLeague-r6/runStep1Degraded.js [--only <teamSerial>]
 */
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');

const cwd = path.resolve(__dirname, '../../../crawler-server');
const batchPath = path.join(cwd, 'config/batchTeamProfileUpdater.js');
const { targets } = require(batchPath);
const squadTarget = require(path.join(cwd, 'config/squadTarget.js'));

const onlyIdx = process.argv.indexOf('--only');
const only = onlyIdx >= 0 ? process.argv[onlyIdx + 1] : null;
const items = (only ? targets.filter((t) => t.teamSerial === only) : targets).map((item) => ({ ...squadTarget, ...item }));

const preloadPath = batchPath.replace(/\\/g, '/');
const nodeOptions = [process.env.NODE_OPTIONS, `--require "${preloadPath}"`].filter(Boolean).join(' ');
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

function run(command, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, { cwd, shell: true, stdio: 'inherit', windowsHide: true, env });
    child.on('error', reject);
    child.on('close', (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(`命令执行失败，退出码：${code}，信号：${signal}`));
    });
  });
}

(async () => {
  const results = [];
  const outFile = path.join(__dirname, only ? `result-step1-${only}.json` : 'result-step1.json');
  for (const [index, target] of items.entries()) {
    const { leagueSlug, teamSerial } = target;
    const env = {
      ...process.env,
      CUP_ANALYZER_CUP: leagueSlug,
      CUP_ANALYZER_BATCH_SQUAD_TARGET: JSON.stringify(target),
      NODE_OPTIONS: nodeOptions,
    };
    const commands = [
      'npm run crawl:player-list:club -- -w dqd',
      'npm run analyze:club-domestic',
      `npx cross-env CUP_ANALYZER_CUP=${leagueSlug} node processors/leagueSquadProcessor.js`,
      `npx cross-env CUP_ANALYZER_CUP=${leagueSlug} node processors/teamScheduleProcessor.js`,
      `npx cross-env CUP_ANALYZER_CUP=${leagueSlug} node processors/squadFinalInitializer.js --team ${teamSerial}`,
    ];
    console.log(`\n[降级 ${index + 1}/${items.length}] 更新 ${leagueSlug} 球队 ${teamSerial}（${target.teamChineseName}）`);
    let currentCommand;
    try {
      for (const command of commands) {
        currentCommand = command;
        console.log(`[执行] ${command}`);
        await run(command, env);
        await delay(500);
      }
      results.push({ leagueSlug, teamSerial, success: true });
      console.log(`[完成] 球队 ${teamSerial}`);
    } catch (error) {
      console.error(`[降级失败] 球队 ${teamSerial}：${error.message}`);
      results.push({ leagueSlug, teamSerial, success: false, command: currentCommand, error: error.message });
    }
    fs.writeFileSync(outFile, JSON.stringify(results, null, 2));
  }
  console.log('\n降级第一阶段结果：');
  console.table(results);
  if (results.some((r) => !r.success)) process.exitCode = 1;
})();
