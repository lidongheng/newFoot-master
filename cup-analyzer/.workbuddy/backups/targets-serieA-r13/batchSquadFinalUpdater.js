const squadTarget = require('./squadTarget');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

// 相邻脚本之间的缓冲时间（毫秒），跨球队执行时同样生效。
const commandDelayMs = 500;

// 按数组顺序逐队更新，未填写的其他属性沿用 squadTarget.js。
// 中国时区 2026-11-28 至 2026-12-01 意甲第13轮比赛球队。
const targets = [
  {
    leagueSerial: '34',
    leagueSlug: 'serieA',
    season: '2026-2027',
    teamSerial: '557', // 威尼斯（主队）vs 博洛尼亚
    matchTime: '2026-11-28 03:45:00',
    roundSerial: '13',
    teamChineseName: '威尼斯',
  },
  {
    leagueSerial: '34',
    leagueSlug: 'serieA',
    season: '2026-2027',
    teamSerial: '185', // 博洛尼亚（客队）vs 威尼斯
    matchTime: '2026-11-28 03:45:00',
    roundSerial: '13',
    teamChineseName: '博洛尼亚',
  },
  {
    leagueSerial: '34',
    leagueSlug: 'serieA',
    season: '2026-2027',
    teamSerial: '1359', // 弗洛西诺尼（主队）vs 帕尔马
    matchTime: '2026-11-28 22:00:00',
    roundSerial: '13',
    teamChineseName: '弗洛西诺尼',
  },
  {
    leagueSerial: '34',
    leagueSlug: 'serieA',
    season: '2026-2027',
    teamSerial: '189', // 帕尔马（客队）vs 弗洛西诺尼
    matchTime: '2026-11-28 22:00:00',
    roundSerial: '13',
    teamChineseName: '帕尔马',
  },
  {
    leagueSerial: '34',
    leagueSlug: 'serieA',
    season: '2026-2027',
    teamSerial: '558', // 都灵（主队）vs 拉齐奥
    matchTime: '2026-11-29 01:00:00',
    roundSerial: '13',
    teamChineseName: '都灵',
  },
  {
    leagueSerial: '34',
    leagueSlug: 'serieA',
    season: '2026-2027',
    teamSerial: '182', // 拉齐奥（客队）vs 都灵
    matchTime: '2026-11-29 01:00:00',
    roundSerial: '13',
    teamChineseName: '拉齐奥',
  },
  {
    leagueSerial: '34',
    leagueSlug: 'serieA',
    season: '2026-2027',
    teamSerial: '152', // 国际米兰（主队）vs 热那亚
    matchTime: '2026-11-29 03:45:00',
    roundSerial: '13',
    teamChineseName: '国际米兰',
  },
  {
    leagueSerial: '34',
    leagueSlug: 'serieA',
    season: '2026-2027',
    teamSerial: '552', // 热那亚（客队）vs 国际米兰
    matchTime: '2026-11-29 03:45:00',
    roundSerial: '13',
    teamChineseName: '热那亚',
  },
  {
    leagueSerial: '34',
    leagueSlug: 'serieA',
    season: '2026-2027',
    teamSerial: '187', // 乌迪内斯（主队）vs 佛罗伦萨
    matchTime: '2026-11-29 19:30:00',
    roundSerial: '13',
    teamChineseName: '乌迪内斯',
  },
  {
    leagueSerial: '34',
    leagueSlug: 'serieA',
    season: '2026-2027',
    teamSerial: '176', // 佛罗伦萨（客队）vs 乌迪内斯
    matchTime: '2026-11-29 19:30:00',
    roundSerial: '13',
    teamChineseName: '佛罗伦萨',
  },
  {
    leagueSerial: '34',
    leagueSlug: 'serieA',
    season: '2026-2027',
    teamSerial: '2960', // 萨索洛（主队）vs 那不勒斯
    matchTime: '2026-11-29 22:00:00',
    roundSerial: '13',
    teamChineseName: '萨索洛',
  },
  {
    leagueSerial: '34',
    leagueSlug: 'serieA',
    season: '2026-2027',
    teamSerial: '1419', // 那不勒斯（客队）vs 萨索洛
    matchTime: '2026-11-29 22:00:00',
    roundSerial: '13',
    teamChineseName: '那不勒斯',
  },
  {
    leagueSerial: '34',
    leagueSlug: 'serieA',
    season: '2026-2027',
    teamSerial: '174', // 罗马（主队）vs 蒙扎
    matchTime: '2026-11-30 01:00:00',
    roundSerial: '13',
    teamChineseName: '罗马',
  },
  {
    leagueSerial: '34',
    leagueSlug: 'serieA',
    season: '2026-2027',
    teamSerial: '2667', // 蒙扎（客队）vs 罗马
    matchTime: '2026-11-30 01:00:00',
    roundSerial: '13',
    teamChineseName: '蒙扎',
  },
  {
    leagueSerial: '34',
    leagueSlug: 'serieA',
    season: '2026-2027',
    teamSerial: '1397', // 科莫（主队）vs 尤文图斯
    matchTime: '2026-11-30 03:45:00',
    roundSerial: '13',
    teamChineseName: '科莫',
  },
  {
    leagueSerial: '34',
    leagueSlug: 'serieA',
    season: '2026-2027',
    teamSerial: '166', // 尤文图斯（客队）vs 科莫
    matchTime: '2026-11-30 03:45:00',
    roundSerial: '13',
    teamChineseName: '尤文图斯',
  },
  {
    leagueSerial: '34',
    leagueSlug: 'serieA',
    season: '2026-2027',
    teamSerial: '158', // 莱切（主队）vs 亚特兰大
    matchTime: '2026-12-01 01:30:00',
    roundSerial: '13',
    teamChineseName: '莱切',
  },
  {
    leagueSerial: '34',
    leagueSlug: 'serieA',
    season: '2026-2027',
    teamSerial: '154', // 亚特兰大（客队）vs 莱切
    matchTime: '2026-12-01 01:30:00',
    roundSerial: '13',
    teamChineseName: '亚特兰大',
  },
  {
    leagueSerial: '34',
    leagueSlug: 'serieA',
    season: '2026-2027',
    teamSerial: '183', // 卡利亚里（主队）vs AC米兰
    matchTime: '2026-12-01 03:45:00',
    roundSerial: '13',
    teamChineseName: '卡利亚里',
  },
  {
    leagueSerial: '34',
    leagueSlug: 'serieA',
    season: '2026-2027',
    teamSerial: '150', // AC米兰（客队）vs 卡利亚里
    matchTime: '2026-12-01 03:45:00',
    roundSerial: '13',
    teamChineseName: 'AC米兰',
  },
];

/** 运行：在 crawler-server 下执行 node config/batchSquadFinalUpdater.js。 */
async function updateBatch(items) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('请配置非空的球队配置数组');
  }
  const mergedTargets = items.map((item) => ({ ...squadTarget, ...item }));
  for (const target of mergedTargets) {
    for (const key of ['leagueSerial', 'leagueSlug', 'season', 'teamSerial', 'matchTime', 'roundSerial']) {
      if (typeof target[key] !== 'string' || target[key].trim() === '') {
        throw new Error(`球队配置 ${key} 必须为非空字符串`);
      }
    }
    // 这两个字段会进入 shell 命令，仅允许赛事标识符和数字球队序号。
    if (!/^[a-zA-Z][a-zA-Z0-9]*$/.test(target.leagueSlug) || !/^[1-9]\d*$/.test(target.teamSerial)) {
      throw new Error('leagueSlug 必须为字母开头的字母数字标识符，teamSerial 必须为正整数');
    }
  }

  const cwd = path.resolve(__dirname, '..');
  const preloadPath = __filename.replace(/\\/g, '/');
  const nodeOptions = [process.env.NODE_OPTIONS, `--require "${preloadPath}"`].filter(Boolean).join(' ');
  const results = [];
  let hasExecutedCommand = false;
  for (const [index, target] of mergedTargets.entries()) {
    const { leagueSlug, teamSerial } = target;
    const env = {
      ...process.env,
      CUP_ANALYZER_CUP: leagueSlug,
      CUP_ANALYZER_BATCH_SQUAD_TARGET: JSON.stringify(target),
      NODE_OPTIONS: nodeOptions,
    };
    const commands = [];
    const playerPath = path.join(cwd, 'output/player_center', `${teamSerial}.json`);
    console.log(`\n[${index + 1}/${mergedTargets.length}] 更新 ${leagueSlug} 球队 ${teamSerial}`);
    if (fs.existsSync(playerPath)) {
      console.log(`[球探] 已存在 ${playerPath}，跳过抓取`);
    } else {
      commands.push('npm run crawl:player-list:club -- -w qiutan');
    }
    commands.push(
      'npm run crawl:player-list:club -- -w dqd',
      'npm run analyze:club-domestic',
      `npx cross-env CUP_ANALYZER_CUP=${leagueSlug} node processors/leagueSquadProcessor.js`,
      `npx cross-env CUP_ANALYZER_CUP=${leagueSlug} node processors/teamScheduleProcessor.js`,
      `npx cross-env CUP_ANALYZER_CUP=${leagueSlug} node processors/squadFinalInitializer.js --team ${teamSerial}`
    );

    let currentCommand;
    try {
      for (const command of commands) {
        currentCommand = command;
        if (hasExecutedCommand) {
          console.log(`[缓冲] 等待 ${commandDelayMs / 1000} 秒后执行下一条命令`);
          await new Promise((resolve) => setTimeout(resolve, commandDelayMs));
        }
        hasExecutedCommand = true;
        console.log(`[执行] ${command}`);
        await new Promise((resolve, reject) => {
          const child = spawn(command, {
            cwd,
            shell: true,
            stdio: 'inherit',
            windowsHide: true,
            env,
          });
          child.on('error', reject);
          child.on('close', (code, signal) => {
            if (code === 0) {
              resolve();
            } else {
              reject(new Error(`命令执行失败，退出码：${code}，信号：${signal}`));
            }
          });
        });
      }
      results.push({ leagueSlug, teamSerial, success: true });
    } catch (error) {
      console.error(`[批量更新] 球队 ${teamSerial} 失败：${error.message}`);
      results.push({ leagueSlug, teamSerial, success: false, command: currentCommand, error: error.message });
    }
  }

  console.log('\n批量更新结果：');
  console.table(results);
  return results;
}

if (process.env.CUP_ANALYZER_BATCH_SQUAD_TARGET !== undefined) {
  // npm、npx 及其 Node 子进程均会预加载此文件，只替换内存中的配置导出。
  require.cache[require.resolve('./squadTarget')].exports = JSON.parse(process.env.CUP_ANALYZER_BATCH_SQUAD_TARGET);
} else if (require.main === module) {
  updateBatch(targets).then((results) => {
    if (results.some((result) => !result.success)) {
      process.exitCode = 1;
    }
  }).catch((error) => {
    console.error('[批量更新]', error.message);
    process.exitCode = 1;
  });
}

module.exports = { targets, updateBatch };
