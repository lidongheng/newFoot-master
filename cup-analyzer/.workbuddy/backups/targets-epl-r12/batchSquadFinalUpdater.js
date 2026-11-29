const squadTarget = require('./squadTarget');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

// 相邻脚本之间的缓冲时间（毫秒），跨球队执行时同样生效。
const commandDelayMs = 500;

// 按数组顺序逐队更新，未填写的其他属性沿用 squadTarget.js。
// 中国时区 2026-11-28 至 2026-11-30 英超第12轮比赛球队。
const targets = [
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '49', // 诺丁汉森林（主队）vs 切尔西
    matchTime: '2026-11-28 04:00:00',
    roundSerial: '12',
    teamChineseName: '诺丁汉森林',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '24', // 切尔西（客队）vs 诺丁汉森林
    matchTime: '2026-11-28 04:00:00',
    roundSerial: '12',
    teamChineseName: '切尔西',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '56', // 利兹联（主队）vs 考文垂
    matchTime: '2026-11-28 23:00:00',
    roundSerial: '12',
    teamChineseName: '利兹联',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '57', // 考文垂（客队）vs 利兹联
    matchTime: '2026-11-28 23:00:00',
    roundSerial: '12',
    teamChineseName: '考文垂',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '27', // 曼彻斯特联（主队）vs 布伦特福德
    matchTime: '2026-11-28 23:00:00',
    roundSerial: '12',
    teamChineseName: '曼彻斯特联',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '365', // 布伦特福德（客队）vs 曼彻斯特联
    matchTime: '2026-11-28 23:00:00',
    roundSerial: '12',
    teamChineseName: '布伦特福德',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '68', // 伊普斯维奇（主队）vs 阿斯顿维拉
    matchTime: '2026-11-29 01:30:00',
    roundSerial: '12',
    teamChineseName: '伊普斯维奇',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '20', // 阿斯顿维拉（客队）vs 伊普斯维奇
    matchTime: '2026-11-29 01:30:00',
    roundSerial: '12',
    teamChineseName: '阿斯顿维拉',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '31', // 埃弗顿（主队）vs 利物浦
    matchTime: '2026-11-29 20:00:00',
    roundSerial: '12',
    teamChineseName: '埃弗顿',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '25', // 利物浦（客队）vs 埃弗顿
    matchTime: '2026-11-29 20:00:00',
    roundSerial: '12',
    teamChineseName: '利物浦',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '60', // 布莱顿（主队）vs 纽卡斯尔联
    matchTime: '2026-11-29 22:05:00',
    roundSerial: '12',
    teamChineseName: '布莱顿',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '28', // 纽卡斯尔联（客队）vs 布莱顿
    matchTime: '2026-11-29 22:05:00',
    roundSerial: '12',
    teamChineseName: '纽卡斯尔联',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '35', // 水晶宫（主队）vs 赫尔城
    matchTime: '2026-11-29 22:05:00',
    roundSerial: '12',
    teamChineseName: '水晶宫',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '384', // 赫尔城（客队）vs 水晶宫
    matchTime: '2026-11-29 22:05:00',
    roundSerial: '12',
    teamChineseName: '赫尔城',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '29', // 富勒姆（主队）vs 伯恩茅斯
    matchTime: '2026-11-29 22:05:00',
    roundSerial: '12',
    teamChineseName: '富勒姆',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '348', // 伯恩茅斯（客队）vs 富勒姆
    matchTime: '2026-11-29 22:05:00',
    roundSerial: '12',
    teamChineseName: '伯恩茅斯',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '65', // 桑德兰（主队）vs 托特纳姆热刺
    matchTime: '2026-11-29 22:05:00',
    roundSerial: '12',
    teamChineseName: '桑德兰',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '33', // 托特纳姆热刺（客队）vs 桑德兰
    matchTime: '2026-11-29 22:05:00',
    roundSerial: '12',
    teamChineseName: '托特纳姆热刺',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '19', // 阿森纳（主队）vs 曼彻斯特城
    matchTime: '2026-11-30 00:30:00',
    roundSerial: '12',
    teamChineseName: '阿森纳',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '26', // 曼彻斯特城（客队）vs 阿森纳
    matchTime: '2026-11-30 00:30:00',
    roundSerial: '12',
    teamChineseName: '曼彻斯特城',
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
