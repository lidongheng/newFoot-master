const squadTarget = require('./squadTarget');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

// 相邻脚本之间的缓冲时间（毫秒），跨球队执行时同样生效。
const commandDelayMs = 500;

// 按数组顺序逐队更新，未填写的其他属性沿用 squadTarget.js。
// 中国时区 2026-11-28 至 2026-12-01 西甲第14轮比赛球队。
const targets = [
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '103', // 莱万特（主队）vs 桑坦德竞技
    matchTime: '2026-11-28 04:00:00',
    roundSerial: '14',
    teamChineseName: '莱万特',
  },
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '104', // 桑坦德竞技（客队）vs 莱万特
    matchTime: '2026-11-28 04:00:00',
    roundSerial: '14',
    teamChineseName: '桑坦德竞技',
  },
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '96', // 皇家贝蒂斯（主队）vs 巴列卡诺
    matchTime: '2026-11-28 21:00:00',
    roundSerial: '14',
    teamChineseName: '皇家贝蒂斯',
  },
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '994', // 巴列卡诺（客队）vs 皇家贝蒂斯
    matchTime: '2026-11-28 21:00:00',
    roundSerial: '14',
    teamChineseName: '巴列卡诺',
  },
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '102', // 马拉加（主队）vs 毕尔巴鄂竞技
    matchTime: '2026-11-28 23:15:00',
    roundSerial: '14',
    teamChineseName: '马拉加',
  },
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '92', // 毕尔巴鄂竞技（客队）vs 马拉加
    matchTime: '2026-11-28 23:15:00',
    roundSerial: '14',
    teamChineseName: '毕尔巴鄂竞技',
  },
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '126', // 埃尔切（主队）vs 马德里竞技
    matchTime: '2026-11-29 01:30:00',
    roundSerial: '14',
    teamChineseName: '埃尔切',
  },
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '109', // 马德里竞技（客队）vs 埃尔切
    matchTime: '2026-11-29 01:30:00',
    roundSerial: '14',
    teamChineseName: '马德里竞技',
  },
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '82', // 皇家马德里（主队）vs 阿拉维斯
    matchTime: '2026-11-29 04:00:00',
    roundSerial: '14',
    teamChineseName: '皇家马德里',
  },
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '137', // 阿拉维斯（客队）vs 皇家马德里
    matchTime: '2026-11-29 04:00:00',
    roundSerial: '14',
    teamChineseName: '阿拉维斯',
  },
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '91', // 巴伦西亚（主队）vs 奥萨苏纳
    matchTime: '2026-11-29 21:00:00',
    roundSerial: '14',
    teamChineseName: '巴伦西亚',
  },
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '94', // 奥萨苏纳（客队）vs 巴伦西亚
    matchTime: '2026-11-29 21:00:00',
    roundSerial: '14',
    teamChineseName: '奥萨苏纳',
  },
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '93', // 拉科鲁尼亚（主队）vs 巴塞罗那
    matchTime: '2026-11-29 23:15:00',
    roundSerial: '14',
    teamChineseName: '拉科鲁尼亚',
  },
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '84', // 巴塞罗那（客队）vs 拉科鲁尼亚
    matchTime: '2026-11-29 23:15:00',
    roundSerial: '14',
    teamChineseName: '巴塞罗那',
  },
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '114', // 塞尔塔（主队）vs 比利亚雷亚尔
    matchTime: '2026-11-30 01:30:00',
    roundSerial: '14',
    teamChineseName: '塞尔塔',
  },
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '107', // 比利亚雷亚尔（客队）vs 塞尔塔
    matchTime: '2026-11-30 01:30:00',
    roundSerial: '14',
    teamChineseName: '比利亚雷亚尔',
  },
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '106', // 皇家社会（主队）vs 塞维利亚
    matchTime: '2026-11-30 04:00:00',
    roundSerial: '14',
    teamChineseName: '皇家社会',
  },
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '86', // 塞维利亚（客队）vs 皇家社会
    matchTime: '2026-11-30 04:00:00',
    roundSerial: '14',
    teamChineseName: '塞维利亚',
  },
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '100', // 西班牙人（主队）vs 赫塔菲
    matchTime: '2026-12-01 04:00:00',
    roundSerial: '14',
    teamChineseName: '西班牙人',
  },
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '98', // 赫塔菲（客队）vs 西班牙人
    matchTime: '2026-12-01 04:00:00',
    roundSerial: '14',
    teamChineseName: '赫塔菲',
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
