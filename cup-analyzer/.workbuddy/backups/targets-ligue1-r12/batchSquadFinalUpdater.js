const squadTarget = require('./squadTarget');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

// 相邻脚本之间的缓冲时间（毫秒），跨球队执行时同样生效。
const commandDelayMs = 500;

// 按数组顺序逐队更新，未填写的其他属性沿用 squadTarget.js。
// 中国时区 2026-11-28 至 2026-11-30 法甲第12轮比赛球队。
const targets = [
  {
    leagueSerial: '11',
    leagueSlug: 'ligue1',
    season: '2026-2027',
    teamSerial: '306', // 布雷斯特（主队）vs 巴黎FC
    matchTime: '2026-11-28 03:45:00',
    roundSerial: '12',
    teamChineseName: '布雷斯特',
  },
  {
    leagueSerial: '11',
    leagueSlug: 'ligue1',
    season: '2026-2027',
    teamSerial: '1796', // 巴黎FC（客队）vs 布雷斯特
    matchTime: '2026-11-28 03:45:00',
    roundSerial: '12',
    teamChineseName: '巴黎FC',
  },
  {
    leagueSerial: '11',
    leagueSlug: 'ligue1',
    season: '2026-2027',
    teamSerial: '304', // 昂热（主队）vs 朗斯
    matchTime: '2026-11-29 00:15:00',
    roundSerial: '12',
    teamChineseName: '昂热',
  },
  {
    leagueSerial: '11',
    leagueSlug: 'ligue1',
    season: '2026-2027',
    teamSerial: '202', // 朗斯（客队）vs 昂热
    matchTime: '2026-11-29 00:15:00',
    roundSerial: '12',
    teamChineseName: '朗斯',
  },
  {
    leagueSerial: '11',
    leagueSlug: 'ligue1',
    season: '2026-2027',
    teamSerial: '335', // 勒阿弗尔（主队）vs 斯特拉斯堡
    matchTime: '2026-11-29 03:45:00',
    roundSerial: '12',
    teamChineseName: '勒阿弗尔',
  },
  {
    leagueSerial: '11',
    leagueSlug: 'ligue1',
    season: '2026-2027',
    teamSerial: '260', // 斯特拉斯堡（客队）vs 勒阿弗尔
    matchTime: '2026-11-29 03:45:00',
    roundSerial: '12',
    teamChineseName: '斯特拉斯堡',
  },
  {
    leagueSerial: '11',
    leagueSlug: 'ligue1',
    season: '2026-2027',
    teamSerial: '328', // 勒芒（主队）vs 里尔
    matchTime: '2026-11-29 03:45:00',
    roundSerial: '12',
    teamChineseName: '勒芒',
  },
  {
    leagueSerial: '11',
    leagueSlug: 'ligue1',
    season: '2026-2027',
    teamSerial: '266', // 里尔（客队）vs 勒芒
    matchTime: '2026-11-29 03:45:00',
    roundSerial: '12',
    teamChineseName: '里尔',
  },
  {
    leagueSerial: '11',
    leagueSlug: 'ligue1',
    season: '2026-2027',
    teamSerial: '259', // 尼斯（主队）vs 特鲁瓦
    matchTime: '2026-11-29 03:45:00',
    roundSerial: '12',
    teamChineseName: '尼斯',
  },
  {
    leagueSerial: '11',
    leagueSlug: 'ligue1',
    season: '2026-2027',
    teamSerial: '366', // 特鲁瓦（客队）vs 尼斯
    matchTime: '2026-11-29 03:45:00',
    roundSerial: '12',
    teamChineseName: '特鲁瓦',
  },
  {
    leagueSerial: '11',
    leagueSlug: 'ligue1',
    season: '2026-2027',
    teamSerial: '271', // 巴黎圣日耳曼（主队）vs 洛里昂
    matchTime: '2026-11-29 03:45:00',
    roundSerial: '12',
    teamChineseName: '巴黎圣日耳曼',
  },
  {
    leagueSerial: '11',
    leagueSlug: 'ligue1',
    season: '2026-2027',
    teamSerial: '333', // 洛里昂（客队）vs 巴黎圣日耳曼
    matchTime: '2026-11-29 03:45:00',
    roundSerial: '12',
    teamChineseName: '洛里昂',
  },
  {
    leagueSerial: '11',
    leagueSlug: 'ligue1',
    season: '2026-2027',
    teamSerial: '215', // 欧塞尔（主队）vs 马赛
    matchTime: '2026-11-29 22:00:00',
    roundSerial: '12',
    teamChineseName: '欧塞尔',
  },
  {
    leagueSerial: '11',
    leagueSlug: 'ligue1',
    season: '2026-2027',
    teamSerial: '211', // 马赛（客队）vs 欧塞尔
    matchTime: '2026-11-29 22:00:00',
    roundSerial: '12',
    teamChineseName: '马赛',
  },
  {
    leagueSerial: '11',
    leagueSlug: 'ligue1',
    season: '2026-2027',
    teamSerial: '216', // 图卢兹（主队）vs 雷恩
    matchTime: '2026-11-30 00:15:00',
    roundSerial: '12',
    teamChineseName: '图卢兹',
  },
  {
    leagueSerial: '11',
    leagueSlug: 'ligue1',
    season: '2026-2027',
    teamSerial: '251', // 雷恩（客队）vs 图卢兹
    matchTime: '2026-11-30 00:15:00',
    roundSerial: '12',
    teamChineseName: '雷恩',
  },
  {
    leagueSerial: '11',
    leagueSlug: 'ligue1',
    season: '2026-2027',
    teamSerial: '205', // 里昂（主队）vs 摩纳哥
    matchTime: '2026-11-30 03:45:00',
    roundSerial: '12',
    teamChineseName: '里昂',
  },
  {
    leagueSerial: '11',
    leagueSlug: 'ligue1',
    season: '2026-2027',
    teamSerial: '197', // 摩纳哥（客队）vs 里昂
    matchTime: '2026-11-30 03:45:00',
    roundSerial: '12',
    teamChineseName: '摩纳哥',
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
