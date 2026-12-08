const squadTarget = require('./squadTarget');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

// 相邻脚本之间的缓冲时间（毫秒），跨球队执行时同样生效。
const commandDelayMs = 500;

// 按数组顺序逐队更新，未填写的其他属性沿用 squadTarget.js。
// 中国时区 2026-12-09 至 2026-12-10 欧冠联赛阶段第6轮比赛球队（杯赛格式 c/G*）。
const targets = [
  {
    leagueSerial: '103',
    leagueSlug: 'championsLeague',
    season: '2026-2027',
    teamSerial: '107', // 比利亚雷亚尔（主队）vs 萨巴赫
    matchTime: '2026-12-09 01:45:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '比利亚雷亚尔',
  },
  {
    leagueSerial: '103',
    leagueSlug: 'championsLeague',
    season: '2026-2027',
    teamSerial: '35445', // 萨巴赫（客队）vs 比利亚雷亚尔
    matchTime: '2026-12-09 01:45:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '萨巴赫',
  },
  {
    leagueSerial: '103',
    leagueSlug: 'championsLeague',
    season: '2026-2027',
    teamSerial: '495', // 维京（主队）vs 费耶诺德
    matchTime: '2026-12-09 01:45:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '维京',
  },
  {
    leagueSerial: '103',
    leagueSlug: 'championsLeague',
    season: '2026-2027',
    teamSerial: '252', // 费耶诺德（客队）vs 维京
    matchTime: '2026-12-09 01:45:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '费耶诺德',
  },
  {
    leagueSerial: '103',
    leagueSlug: 'championsLeague',
    season: '2026-2027',
    teamSerial: '616', // AEK雅典（主队）vs 加拉塔萨雷
    matchTime: '2026-12-09 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: 'AEK雅典',
  },
  {
    leagueSerial: '103',
    leagueSlug: 'championsLeague',
    season: '2026-2027',
    teamSerial: '516', // 加拉塔萨雷（客队）vs AEK雅典
    matchTime: '2026-12-09 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '加拉塔萨雷',
  },
  {
    leagueSerial: '103',
    leagueSlug: 'championsLeague',
    season: '2026-2027',
    teamSerial: '27', // 曼彻斯特联（主队）vs RB莱比锡
    matchTime: '2026-12-09 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '曼彻斯特联',
  },
  {
    leagueSerial: '103',
    leagueSlug: 'championsLeague',
    season: '2026-2027',
    teamSerial: '13201', // RB莱比锡（客队）vs 曼彻斯特联
    matchTime: '2026-12-09 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: 'RB莱比锡',
  },
  {
    leagueSerial: '103',
    leagueSlug: 'championsLeague',
    season: '2026-2027',
    teamSerial: '1419', // 那不勒斯（主队）vs 布鲁日
    matchTime: '2026-12-09 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '那不勒斯',
  },
  {
    leagueSerial: '103',
    leagueSlug: 'championsLeague',
    season: '2026-2027',
    teamSerial: '148', // 布鲁日（客队）vs 那不勒斯
    matchTime: '2026-12-09 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '布鲁日',
  },
  {
    leagueSerial: '103',
    leagueSlug: 'championsLeague',
    season: '2026-2027',
    teamSerial: '88', // 拜仁慕尼黑（主队）vs 布拉格斯拉维亚
    matchTime: '2026-12-09 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '拜仁慕尼黑',
  },
  {
    leagueSerial: '103',
    leagueSlug: 'championsLeague',
    season: '2026-2027',
    teamSerial: '651', // 布拉格斯拉维亚（客队）vs 拜仁慕尼黑
    matchTime: '2026-12-09 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '布拉格斯拉维亚',
  },
  {
    leagueSerial: '103',
    leagueSlug: 'championsLeague',
    season: '2026-2027',
    teamSerial: '174', // 罗马（主队）vs 葡萄牙体育
    matchTime: '2026-12-09 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '罗马',
  },
  {
    leagueSerial: '103',
    leagueSlug: 'championsLeague',
    season: '2026-2027',
    teamSerial: '466', // 葡萄牙体育（客队）vs 罗马
    matchTime: '2026-12-09 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '葡萄牙体育',
  },
  {
    leagueSerial: '103',
    leagueSlug: 'championsLeague',
    season: '2026-2027',
    teamSerial: '20', // 阿斯顿维拉（主队）vs 巴黎圣日耳曼
    matchTime: '2026-12-09 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '阿斯顿维拉',
  },
  {
    leagueSerial: '103',
    leagueSlug: 'championsLeague',
    season: '2026-2027',
    teamSerial: '271', // 巴黎圣日耳曼（客队）vs 阿斯顿维拉
    matchTime: '2026-12-09 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '巴黎圣日耳曼',
  },
  {
    leagueSerial: '103',
    leagueSlug: 'championsLeague',
    season: '2026-2027',
    teamSerial: '84', // 巴塞罗那（主队）vs 曼彻斯特城
    matchTime: '2026-12-09 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '巴塞罗那',
  },
  {
    leagueSerial: '103',
    leagueSlug: 'championsLeague',
    season: '2026-2027',
    teamSerial: '26', // 曼彻斯特城（客队）vs 巴塞罗那
    matchTime: '2026-12-09 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '曼彻斯特城',
  },
  {
    leagueSerial: '103',
    leagueSlug: 'championsLeague',
    season: '2026-2027',
    teamSerial: '96', // 皇家贝蒂斯（主队）vs 科莫
    matchTime: '2026-12-10 01:45:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '皇家贝蒂斯',
  },
  {
    leagueSerial: '103',
    leagueSlug: 'championsLeague',
    season: '2026-2027',
    teamSerial: '1397', // 科莫（客队）vs 皇家贝蒂斯
    matchTime: '2026-12-10 01:45:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '科莫',
  },
  {
    leagueSerial: '103',
    leagueSlug: 'championsLeague',
    season: '2026-2027',
    teamSerial: '1352', // 布拉迪斯拉发（主队）vs 顿涅茨克矿工
    matchTime: '2026-12-10 01:45:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '布拉迪斯拉发',
  },
  {
    leagueSerial: '103',
    leagueSlug: 'championsLeague',
    season: '2026-2027',
    teamSerial: '716', // 顿涅茨克矿工（客队）vs 布拉迪斯拉发
    matchTime: '2026-12-10 01:45:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '顿涅茨克矿工',
  },
  {
    leagueSerial: '103',
    leagueSlug: 'championsLeague',
    season: '2026-2027',
    teamSerial: '202', // 朗斯（主队）vs 博德闪耀
    matchTime: '2026-12-10 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '朗斯',
  },
  {
    leagueSerial: '103',
    leagueSlug: 'championsLeague',
    season: '2026-2027',
    teamSerial: '472', // 博德闪耀（客队）vs 朗斯
    matchTime: '2026-12-10 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '博德闪耀',
  },
  {
    leagueSerial: '103',
    leagueSlug: 'championsLeague',
    season: '2026-2027',
    teamSerial: '1069', // LASK林茨（主队）vs 费内巴切
    matchTime: '2026-12-10 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: 'LASK林茨',
  },
  {
    leagueSerial: '103',
    leagueSlug: 'championsLeague',
    season: '2026-2027',
    teamSerial: '537', // 费内巴切（客队）vs LASK林茨
    matchTime: '2026-12-10 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '费内巴切',
  },
  {
    leagueSerial: '103',
    leagueSlug: 'championsLeague',
    season: '2026-2027',
    teamSerial: '155', // 斯图加特（主队）vs 里尔
    matchTime: '2026-12-10 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '斯图加特',
  },
  {
    leagueSerial: '103',
    leagueSlug: 'championsLeague',
    season: '2026-2027',
    teamSerial: '266', // 里尔（客队）vs 斯图加特
    matchTime: '2026-12-10 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '里尔',
  },
  {
    leagueSerial: '103',
    leagueSlug: 'championsLeague',
    season: '2026-2027',
    teamSerial: '19', // 阿森纳（主队）vs 皇家马德里
    matchTime: '2026-12-10 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '阿森纳',
  },
  {
    leagueSerial: '103',
    leagueSlug: 'championsLeague',
    season: '2026-2027',
    teamSerial: '82', // 皇家马德里（客队）vs 阿森纳
    matchTime: '2026-12-10 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '皇家马德里',
  },
  {
    leagueSerial: '103',
    leagueSlug: 'championsLeague',
    season: '2026-2027',
    teamSerial: '99', // 多特蒙德（主队）vs 国际米兰
    matchTime: '2026-12-10 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '多特蒙德',
  },
  {
    leagueSerial: '103',
    leagueSlug: 'championsLeague',
    season: '2026-2027',
    teamSerial: '152', // 国际米兰（客队）vs 多特蒙德
    matchTime: '2026-12-10 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '国际米兰',
  },
  {
    leagueSerial: '103',
    leagueSlug: 'championsLeague',
    season: '2026-2027',
    teamSerial: '254', // 埃因霍温（主队）vs 马德里竞技
    matchTime: '2026-12-10 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '埃因霍温',
  },
  {
    leagueSerial: '103',
    leagueSlug: 'championsLeague',
    season: '2026-2027',
    teamSerial: '109', // 马德里竞技（客队）vs 埃因霍温
    matchTime: '2026-12-10 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '马德里竞技',
  },
  {
    leagueSerial: '103',
    leagueSlug: 'championsLeague',
    season: '2026-2027',
    teamSerial: '25', // 利物浦（主队）vs 波尔图
    matchTime: '2026-12-10 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '利物浦',
  },
  {
    leagueSerial: '103',
    leagueSlug: 'championsLeague',
    season: '2026-2027',
    teamSerial: '468', // 波尔图（客队）vs 利物浦
    matchTime: '2026-12-10 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '波尔图',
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
