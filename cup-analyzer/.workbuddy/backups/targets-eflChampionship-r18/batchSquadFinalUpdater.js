const squadTarget = require('./squadTarget');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

// 相邻脚本之间的缓冲时间（毫秒），跨球队执行时同样生效。
const commandDelayMs = 500;

// 按数组顺序逐队更新，未填写的其他属性沿用 squadTarget.js。
// 中国时区 2026-11-28 至 2026-11-29 英冠第18轮比赛球队。
const targets = [
  {
    leagueSerial: '37',
    leagueSlug: 'eflChampionship',
    season: '2026-2027',
    teamSerial: '30', // 南安普敦（主队）vs 米德尔斯堡
    matchTime: '2026-11-28 04:00:00',
    roundSerial: '18',
    teamChineseName: '南安普敦',
  },
  {
    leagueSerial: '37',
    leagueSlug: 'eflChampionship',
    season: '2026-2027',
    teamSerial: '17', // 米德尔斯堡（客队）vs 南安普敦
    matchTime: '2026-11-28 04:00:00',
    roundSerial: '18',
    teamChineseName: '米德尔斯堡',
  },
  {
    leagueSerial: '37',
    leagueSlug: 'eflChampionship',
    season: '2026-2027',
    teamSerial: '21', // 布莱克本（主队）vs 查尔顿
    matchTime: '2026-11-28 20:30:00',
    roundSerial: '18',
    teamChineseName: '布莱克本',
  },
  {
    leagueSerial: '37',
    leagueSlug: 'eflChampionship',
    season: '2026-2027',
    teamSerial: '23', // 查尔顿（客队）vs 布莱克本
    matchTime: '2026-11-28 20:30:00',
    roundSerial: '18',
    teamChineseName: '查尔顿',
  },
  {
    leagueSerial: '37',
    leagueSlug: 'eflChampionship',
    season: '2026-2027',
    teamSerial: '1188', // 林肯城（主队）vs 狼队
    matchTime: '2026-11-28 20:30:00',
    roundSerial: '18',
    teamChineseName: '林肯城',
  },
  {
    leagueSerial: '37',
    leagueSlug: 'eflChampionship',
    season: '2026-2027',
    teamSerial: '52', // 狼队（客队）vs 林肯城
    matchTime: '2026-11-28 20:30:00',
    roundSerial: '18',
    teamChineseName: '狼队',
  },
  {
    leagueSerial: '37',
    leagueSlug: 'eflChampionship',
    season: '2026-2027',
    teamSerial: '55', // 普雷斯顿（主队）vs 诺维奇
    matchTime: '2026-11-28 20:30:00',
    roundSerial: '18',
    teamChineseName: '普雷斯顿',
  },
  {
    leagueSerial: '37',
    leagueSlug: 'eflChampionship',
    season: '2026-2027',
    teamSerial: '34', // 诺维奇（客队）vs 普雷斯顿
    matchTime: '2026-11-28 20:30:00',
    roundSerial: '18',
    teamChineseName: '诺维奇',
  },
  {
    leagueSerial: '37',
    leagueSlug: 'eflChampionship',
    season: '2026-2027',
    teamSerial: '32', // 伯明翰（主队）vs 博尔顿
    matchTime: '2026-11-28 23:00:00',
    roundSerial: '18',
    teamChineseName: '伯明翰',
  },
  {
    leagueSerial: '37',
    leagueSlug: 'eflChampionship',
    season: '2026-2027',
    teamSerial: '22', // 博尔顿（客队）vs 伯明翰
    matchTime: '2026-11-28 23:00:00',
    roundSerial: '18',
    teamChineseName: '博尔顿',
  },
  {
    leagueSerial: '37',
    leagueSlug: 'eflChampionship',
    season: '2026-2027',
    teamSerial: '47', // 德比郡（主队）vs 沃特福德
    matchTime: '2026-11-28 23:00:00',
    roundSerial: '18',
    teamChineseName: '德比郡',
  },
  {
    leagueSerial: '37',
    leagueSlug: 'eflChampionship',
    season: '2026-2027',
    teamSerial: '53', // 沃特福德（客队）vs 德比郡
    matchTime: '2026-11-28 23:00:00',
    roundSerial: '18',
    teamChineseName: '沃特福德',
  },
  {
    leagueSerial: '37',
    leagueSlug: 'eflChampionship',
    season: '2026-2027',
    teamSerial: '69', // 米尔沃尔（主队）vs 伯恩利
    matchTime: '2026-11-28 23:00:00',
    roundSerial: '18',
    teamChineseName: '米尔沃尔',
  },
  {
    leagueSerial: '37',
    leagueSlug: 'eflChampionship',
    season: '2026-2027',
    teamSerial: '46', // 伯恩利（客队）vs 米尔沃尔
    matchTime: '2026-11-28 23:00:00',
    roundSerial: '18',
    teamChineseName: '伯恩利',
  },
  {
    leagueSerial: '37',
    leagueSlug: 'eflChampionship',
    season: '2026-2027',
    teamSerial: '50', // 女王公园巡游者（主队）vs 谢菲尔德联
    matchTime: '2026-11-28 23:00:00',
    roundSerial: '18',
    teamChineseName: '女王公园巡游者',
  },
  {
    leagueSerial: '37',
    leagueSlug: 'eflChampionship',
    season: '2026-2027',
    teamSerial: '51', // 谢菲尔德联（客队）vs 女王公园巡游者
    matchTime: '2026-11-28 23:00:00',
    roundSerial: '18',
    teamChineseName: '谢菲尔德联',
  },
  {
    leagueSerial: '37',
    leagueSlug: 'eflChampionship',
    season: '2026-2027',
    teamSerial: '18', // 西布罗姆维奇（主队）vs 布里斯托城
    matchTime: '2026-11-28 23:00:00',
    roundSerial: '18',
    teamChineseName: '西布罗姆维奇',
  },
  {
    leagueSerial: '37',
    leagueSlug: 'eflChampionship',
    season: '2026-2027',
    teamSerial: '379', // 布里斯托城（客队）vs 西布罗姆维奇
    matchTime: '2026-11-28 23:00:00',
    roundSerial: '18',
    teamChineseName: '布里斯托城',
  },
  {
    leagueSerial: '37',
    leagueSlug: 'eflChampionship',
    season: '2026-2027',
    teamSerial: '62', // 西汉姆联（主队）vs 斯托克城
    matchTime: '2026-11-28 23:00:00',
    roundSerial: '18',
    teamChineseName: '西汉姆联',
  },
  {
    leagueSerial: '37',
    leagueSlug: 'eflChampionship',
    season: '2026-2027',
    teamSerial: '58', // 斯托克城（客队）vs 西汉姆联
    matchTime: '2026-11-28 23:00:00',
    roundSerial: '18',
    teamChineseName: '斯托克城',
  },
  {
    leagueSerial: '37',
    leagueSlug: 'eflChampionship',
    season: '2026-2027',
    teamSerial: '358', // 雷克瑟姆（主队）vs 朴茨茅斯
    matchTime: '2026-11-28 23:00:00',
    roundSerial: '18',
    teamChineseName: '雷克瑟姆',
  },
  {
    leagueSerial: '37',
    leagueSlug: 'eflChampionship',
    season: '2026-2027',
    teamSerial: '36', // 朴茨茅斯（客队）vs 雷克瑟姆
    matchTime: '2026-11-28 23:00:00',
    roundSerial: '18',
    teamChineseName: '朴茨茅斯',
  },
  {
    leagueSerial: '37',
    leagueSlug: 'eflChampionship',
    season: '2026-2027',
    teamSerial: '1194', // 斯旺西（主队）vs 卡迪夫城
    matchTime: '2026-11-29 20:00:00',
    roundSerial: '18',
    teamChineseName: '斯旺西',
  },
  {
    leagueSerial: '37',
    leagueSlug: 'eflChampionship',
    season: '2026-2027',
    teamSerial: '64', // 卡迪夫城（客队）vs 斯旺西
    matchTime: '2026-11-29 20:00:00',
    roundSerial: '18',
    teamChineseName: '卡迪夫城',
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
