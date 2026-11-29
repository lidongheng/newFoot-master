const squadTarget = require('./squadTarget');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

// 相邻脚本之间的缓冲时间（毫秒），跨球队执行时同样生效。
const commandDelayMs = 500;

// 按数组顺序逐队更新，未填写的其他属性沿用 squadTarget.js。
// 中国时区 2026-11-28 至 2026-11-30 德甲第11轮比赛球队。
const targets = [
  {
    leagueSerial: '8',
    leagueSlug: 'bundesliga',
    season: '2026-2027',
    teamSerial: '132', // 云达不莱梅（主队）vs 门兴格拉德巴赫
    matchTime: '2026-11-28 03:30:00',
    roundSerial: '11',
    teamChineseName: '云达不莱梅',
  },
  {
    leagueSerial: '8',
    leagueSlug: 'bundesliga',
    season: '2026-2027',
    teamSerial: '128', // 门兴格拉德巴赫（客队）vs 云达不莱梅
    matchTime: '2026-11-28 03:30:00',
    roundSerial: '11',
    teamChineseName: '门兴格拉德巴赫',
  },
  {
    leagueSerial: '8',
    leagueSlug: 'bundesliga',
    season: '2026-2027',
    teamSerial: '490', // 科隆（主队）vs 埃尔沃斯贝格
    matchTime: '2026-11-28 22:30:00',
    roundSerial: '11',
    teamChineseName: '科隆',
  },
  {
    leagueSerial: '8',
    leagueSlug: 'bundesliga',
    season: '2026-2027',
    teamSerial: '1076', // 埃尔沃斯贝格（客队）vs 科隆
    matchTime: '2026-11-28 22:30:00',
    roundSerial: '11',
    teamChineseName: '埃尔沃斯贝格',
  },
  {
    leagueSerial: '8',
    leagueSlug: 'bundesliga',
    season: '2026-2027',
    teamSerial: '160', // 汉堡（主队）vs 拜仁慕尼黑
    matchTime: '2026-11-28 22:30:00',
    roundSerial: '11',
    teamChineseName: '汉堡',
  },
  {
    leagueSerial: '8',
    leagueSlug: 'bundesliga',
    season: '2026-2027',
    teamSerial: '88', // 拜仁慕尼黑（客队）vs 汉堡
    matchTime: '2026-11-28 22:30:00',
    roundSerial: '11',
    teamChineseName: '拜仁慕尼黑',
  },
  {
    leagueSerial: '8',
    leagueSlug: 'bundesliga',
    season: '2026-2027',
    teamSerial: '162', // 美因茨（主队）vs 柏林联合
    matchTime: '2026-11-28 22:30:00',
    roundSerial: '11',
    teamChineseName: '美因茨',
  },
  {
    leagueSerial: '8',
    leagueSlug: 'bundesliga',
    season: '2026-2027',
    teamSerial: '1087', // 柏林联合（客队）vs 美因茨
    matchTime: '2026-11-28 22:30:00',
    roundSerial: '11',
    teamChineseName: '柏林联合',
  },
  {
    leagueSerial: '8',
    leagueSlug: 'bundesliga',
    season: '2026-2027',
    teamSerial: '1720', // 帕德博恩（主队）vs 沙尔克04
    matchTime: '2026-11-28 22:30:00',
    roundSerial: '11',
    teamChineseName: '帕德博恩',
  },
  {
    leagueSerial: '8',
    leagueSlug: 'bundesliga',
    season: '2026-2027',
    teamSerial: '151', // 沙尔克04（客队）vs 帕德博恩
    matchTime: '2026-11-28 22:30:00',
    roundSerial: '11',
    teamChineseName: '沙尔克04',
  },
  {
    leagueSerial: '8',
    leagueSlug: 'bundesliga',
    season: '2026-2027',
    teamSerial: '155', // 斯图加特（主队）vs 法兰克福
    matchTime: '2026-11-29 01:30:00',
    roundSerial: '11',
    teamChineseName: '斯图加特',
  },
  {
    leagueSerial: '8',
    leagueSlug: 'bundesliga',
    season: '2026-2027',
    teamSerial: '423', // 法兰克福（客队）vs 斯图加特
    matchTime: '2026-11-29 01:30:00',
    roundSerial: '11',
    teamChineseName: '法兰克福',
  },
  {
    leagueSerial: '8',
    leagueSlug: 'bundesliga',
    season: '2026-2027',
    teamSerial: '172', // 弗赖堡（主队）vs RB莱比锡
    matchTime: '2026-11-29 22:30:00',
    roundSerial: '11',
    teamChineseName: '弗赖堡',
  },
  {
    leagueSerial: '8',
    leagueSlug: 'bundesliga',
    season: '2026-2027',
    teamSerial: '13201', // RB莱比锡（客队）vs 弗赖堡
    matchTime: '2026-11-29 22:30:00',
    roundSerial: '11',
    teamChineseName: 'RB莱比锡',
  },
  {
    leagueSerial: '8',
    leagueSlug: 'bundesliga',
    season: '2026-2027',
    teamSerial: '1078', // 霍芬海姆（主队）vs 奥格斯堡
    matchTime: '2026-11-30 00:30:00',
    roundSerial: '11',
    teamChineseName: '霍芬海姆',
  },
  {
    leagueSerial: '8',
    leagueSlug: 'bundesliga',
    season: '2026-2027',
    teamSerial: '1135', // 奥格斯堡（客队）vs 霍芬海姆
    matchTime: '2026-11-30 00:30:00',
    roundSerial: '11',
    teamChineseName: '奥格斯堡',
  },
  {
    leagueSerial: '8',
    leagueSlug: 'bundesliga',
    season: '2026-2027',
    teamSerial: '99', // 多特蒙德（主队）vs 勒沃库森
    matchTime: '2026-11-30 02:30:00',
    roundSerial: '11',
    teamChineseName: '多特蒙德',
  },
  {
    leagueSerial: '8',
    leagueSlug: 'bundesliga',
    season: '2026-2027',
    teamSerial: '165', // 勒沃库森（客队）vs 多特蒙德
    matchTime: '2026-11-30 02:30:00',
    roundSerial: '11',
    teamChineseName: '勒沃库森',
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
