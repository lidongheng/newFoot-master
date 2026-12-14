const squadTarget = require('./squadTarget');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

// 相邻脚本之间的缓冲时间（毫秒），跨球队执行时同样生效。
const commandDelayMs = 500;

// 按数组顺序逐队更新，未填写的其他属性沿用 squadTarget.js。
// 中国时区 2026-12-12 至 2026-12-14 荷甲第16轮比赛球队（联赛格式 s/R_*）；特温特-鹿特丹斯巴达官方延期至 2027-02-07。
const targets = [
  {
    leagueSerial: '16',
    leagueSlug: 'eredivisie',
    season: '2026-2027',
    teamSerial: '237', // 乌德勒支（主队）vs 福图纳锡塔德
    matchTime: '2026-12-12 23:30:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '乌德勒支',
  },
  {
    leagueSerial: '16',
    leagueSlug: 'eredivisie',
    season: '2026-2027',
    teamSerial: '274', // 福图纳锡塔德（客队）vs 乌德勒支
    matchTime: '2026-12-12 23:30:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '福图纳锡塔德',
  },
  {
    leagueSerial: '16',
    leagueSlug: 'eredivisie',
    season: '2026-2027',
    teamSerial: '235', // 海伦芬（主队）vs 前进之鹰
    matchTime: '2026-12-13 01:45:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '海伦芬',
  },
  {
    leagueSerial: '16',
    leagueSlug: 'eredivisie',
    season: '2026-2027',
    teamSerial: '280', // 前进之鹰（客队）vs 海伦芬
    matchTime: '2026-12-13 01:45:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '前进之鹰',
  },
  {
    leagueSerial: '16',
    leagueSlug: 'eredivisie',
    season: '2026-2027',
    teamSerial: '414', // 兹沃勒（主队）vs SBV精英
    matchTime: '2026-12-13 04:00:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '兹沃勒',
  },
  {
    leagueSerial: '16',
    leagueSlug: 'eredivisie',
    season: '2026-2027',
    teamSerial: '270', // SBV精英（客队）vs 兹沃勒
    matchTime: '2026-12-13 04:00:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: 'SBV精英',
  },
  {
    leagueSerial: '16',
    leagueSlug: 'eredivisie',
    season: '2026-2027',
    teamSerial: '254', // 埃因霍温（主队）vs 特尔斯达
    matchTime: '2026-12-13 19:15:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '埃因霍温',
  },
  {
    leagueSerial: '16',
    leagueSlug: 'eredivisie',
    season: '2026-2027',
    teamSerial: '279', // 特尔斯达（客队）vs 埃因霍温
    matchTime: '2026-12-13 19:15:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '特尔斯达',
  },
  {
    leagueSerial: '16',
    leagueSlug: 'eredivisie',
    season: '2026-2027',
    teamSerial: '225', // 威廉二世（主队）vs 海牙
    matchTime: '2026-12-13 21:30:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '威廉二世',
  },
  {
    leagueSerial: '16',
    leagueSlug: 'eredivisie',
    season: '2026-2027',
    teamSerial: '256', // 海牙（客队）vs 威廉二世
    matchTime: '2026-12-13 21:30:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '海牙',
  },
  {
    leagueSerial: '16',
    leagueSlug: 'eredivisie',
    season: '2026-2027',
    teamSerial: '236', // 格罗宁根（主队）vs 费耶诺德
    matchTime: '2026-12-13 21:30:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '格罗宁根',
  },
  {
    leagueSerial: '16',
    leagueSlug: 'eredivisie',
    season: '2026-2027',
    teamSerial: '252', // 费耶诺德（客队）vs 格罗宁根
    matchTime: '2026-12-13 21:30:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '费耶诺德',
  },
  {
    leagueSerial: '16',
    leagueSlug: 'eredivisie',
    season: '2026-2027',
    teamSerial: '234', // 阿尔克马尔（主队）vs 奈梅亨
    matchTime: '2026-12-13 23:45:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '阿尔克马尔',
  },
  {
    leagueSerial: '16',
    leagueSlug: 'eredivisie',
    season: '2026-2027',
    teamSerial: '239', // 奈梅亨（客队）vs 阿尔克马尔
    matchTime: '2026-12-13 23:45:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '奈梅亨',
  },
  {
    leagueSerial: '16',
    leagueSlug: 'eredivisie',
    season: '2026-2027',
    teamSerial: '253', // 阿贾克斯（主队）vs 坎布尔
    matchTime: '2026-12-14 03:00:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '阿贾克斯',
  },
  {
    leagueSerial: '16',
    leagueSlug: 'eredivisie',
    season: '2026-2027',
    teamSerial: '288', // 坎布尔（客队）vs 阿贾克斯
    matchTime: '2026-12-14 03:00:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '坎布尔',
  },
  {
    leagueSerial: '16',
    leagueSlug: 'eredivisie',
    season: '2026-2027',
    teamSerial: '250', // 特温特（主队）vs 鹿特丹斯巴达（第16轮延期至 2027-02-07），锚点取真实下一场：第17轮 费耶诺德vs特温特
    matchTime: '2026-12-20 21:30:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '特温特',
  },
  {
    leagueSerial: '16',
    leagueSlug: 'eredivisie',
    season: '2026-2027',
    teamSerial: '273', // 鹿特丹斯巴达（客队）vs 特温特（第16轮延期至 2027-02-07），锚点取真实下一场：第17轮 福图纳锡塔德vs鹿特丹斯巴达
    matchTime: '2026-12-20 01:45:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '鹿特丹斯巴达',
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
