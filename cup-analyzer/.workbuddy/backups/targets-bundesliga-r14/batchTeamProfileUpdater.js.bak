const squadTarget = require('./squadTarget');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

// 相邻脚本之间的缓冲时间（毫秒），跨球队执行时同样生效。
const commandDelayMs = 500;

// 按数组顺序逐队更新，未填写的其他属性沿用 squadTarget.js。
// 指定复跑：欧协联联赛阶段第6轮（36 队，18 场 × 主客，赛程 2026-12-18；杯赛格式 isNation:true + matchByName:false）。
const targets = [
  {
    leagueSerial: '2187',
    leagueSlug: 'uefaConferenceLeague',
    season: '2026-2027',
    teamSerial: '11672', // 伊斯卡尔德斯（主队）vs 奥胡斯｜欧协联联赛阶段第6轮
    matchTime: '2026-12-18 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '伊斯卡尔德斯',
  },
  {
    leagueSerial: '2187',
    leagueSlug: 'uefaConferenceLeague',
    season: '2026-2027',
    teamSerial: '247', // 奥胡斯（客队）vs 伊斯卡尔德斯｜欧协联联赛阶段第6轮
    matchTime: '2026-12-18 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '奥胡斯',
  },
  {
    leagueSerial: '2187',
    leagueSlug: 'uefaConferenceLeague',
    season: '2026-2027',
    teamSerial: '627', // 索非亚中央陆军（主队）vs 图恩｜欧协联联赛阶段第6轮
    matchTime: '2026-12-18 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '索非亚中央陆军',
  },
  {
    leagueSerial: '2187',
    leagueSlug: 'uefaConferenceLeague',
    season: '2026-2027',
    teamSerial: '430', // 图恩（客队）vs 索非亚中央陆军｜欧协联联赛阶段第6轮
    matchTime: '2026-12-18 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '图恩',
  },
  {
    leagueSerial: '2187',
    leagueSlug: 'uefaConferenceLeague',
    season: '2026-2027',
    teamSerial: '566', // 帕纳辛纳科斯（主队）vs 布莱顿｜欧协联联赛阶段第6轮
    matchTime: '2026-12-18 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '帕纳辛纳科斯',
  },
  {
    leagueSerial: '2187',
    leagueSlug: 'uefaConferenceLeague',
    season: '2026-2027',
    teamSerial: '60', // 布莱顿（客队）vs 帕纳辛纳科斯｜欧协联联赛阶段第6轮
    matchTime: '2026-12-18 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '布莱顿',
  },
  {
    leagueSerial: '2187',
    leagueSlug: 'uefaConferenceLeague',
    season: '2026-2027',
    teamSerial: '253', // 阿贾克斯（主队）vs 赫塔菲｜欧协联联赛阶段第6轮
    matchTime: '2026-12-18 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '阿贾克斯',
  },
  {
    leagueSerial: '2187',
    leagueSlug: 'uefaConferenceLeague',
    season: '2026-2027',
    teamSerial: '98', // 赫塔菲（客队）vs 阿贾克斯｜欧协联联赛阶段第6轮
    matchTime: '2026-12-18 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '赫塔菲',
  },
  {
    leagueSerial: '2187',
    leagueSlug: 'uefaConferenceLeague',
    season: '2026-2027',
    teamSerial: '154', // 亚特兰大（主队）vs 米亚尔比｜欧协联联赛阶段第6轮
    matchTime: '2026-12-18 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '亚特兰大',
  },
  {
    leagueSerial: '2187',
    leagueSlug: 'uefaConferenceLeague',
    season: '2026-2027',
    teamSerial: '2091', // 米亚尔比（客队）vs 亚特兰大｜欧协联联赛阶段第6轮
    matchTime: '2026-12-18 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '米亚尔比',
  },
  {
    leagueSerial: '2187',
    leagueSlug: 'uefaConferenceLeague',
    season: '2026-2027',
    teamSerial: '459', // 布拉加（主队）vs 埃格纳蒂亚｜欧协联联赛阶段第6轮
    matchTime: '2026-12-18 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '布拉加',
  },
  {
    leagueSerial: '2187',
    leagueSlug: 'uefaConferenceLeague',
    season: '2026-2027',
    teamSerial: '4038', // 埃格纳蒂亚（客队）vs 布拉加｜欧协联联赛阶段第6轮
    matchTime: '2026-12-18 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '埃格纳蒂亚',
  },
  {
    leagueSerial: '2187',
    leagueSlug: 'uefaConferenceLeague',
    season: '2026-2027',
    teamSerial: '197', // 摩纳哥（主队）vs 林肯红魔｜欧协联联赛阶段第6轮
    matchTime: '2026-12-18 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '摩纳哥',
  },
  {
    leagueSerial: '2187',
    leagueSlug: 'uefaConferenceLeague',
    season: '2026-2027',
    teamSerial: '23131', // 林肯红魔（客队）vs 摩纳哥｜欧协联联赛阶段第6轮
    matchTime: '2026-12-18 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '林肯红魔',
  },
  {
    leagueSerial: '2187',
    leagueSlug: 'uefaConferenceLeague',
    season: '2026-2027',
    teamSerial: '20675', // 考诺萨基列斯（主队）vs 弗赖堡｜欧协联联赛阶段第6轮
    matchTime: '2026-12-18 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '考诺萨基列斯',
  },
  {
    leagueSerial: '2187',
    leagueSlug: 'uefaConferenceLeague',
    season: '2026-2027',
    teamSerial: '172', // 弗赖堡（客队）vs 考诺萨基列斯｜欧协联联赛阶段第6轮
    matchTime: '2026-12-18 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '弗赖堡',
  },
  {
    leagueSerial: '2187',
    leagueSlug: 'uefaConferenceLeague',
    season: '2026-2027',
    teamSerial: '14945', // 克拉约瓦大学（主队）vs 哥本哈根｜欧协联联赛阶段第6轮
    matchTime: '2026-12-18 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '克拉约瓦大学',
  },
  {
    leagueSerial: '2187',
    leagueSlug: 'uefaConferenceLeague',
    season: '2026-2027',
    teamSerial: '227', // 哥本哈根（客队）vs 克拉约瓦大学｜欧协联联赛阶段第6轮
    matchTime: '2026-12-18 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '哥本哈根',
  },
  {
    leagueSerial: '2187',
    leagueSlug: 'uefaConferenceLeague',
    season: '2026-2027',
    teamSerial: '238', // 中日德兰（主队）vs 斯普利特海杜克｜欧协联联赛阶段第6轮
    matchTime: '2026-12-18 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '中日德兰',
  },
  {
    leagueSerial: '2187',
    leagueSlug: 'uefaConferenceLeague',
    season: '2026-2027',
    teamSerial: '657', // 斯普利特海杜克（客队）vs 中日德兰｜欧协联联赛阶段第6轮
    matchTime: '2026-12-18 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '斯普利特海杜克',
  },
  {
    leagueSerial: '2187',
    leagueSlug: 'uefaConferenceLeague',
    season: '2026-2027',
    teamSerial: '612', // 贝尔格莱德红星（主队）vs 特拉布宗体育｜欧协联联赛阶段第6轮
    matchTime: '2026-12-18 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '贝尔格莱德红星',
  },
  {
    leagueSerial: '2187',
    leagueSlug: 'uefaConferenceLeague',
    season: '2026-2027',
    teamSerial: '530', // 特拉布宗体育（客队）vs 贝尔格莱德红星｜欧协联联赛阶段第6轮
    matchTime: '2026-12-18 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '特拉布宗体育',
  },
  {
    leagueSerial: '2187',
    leagueSlug: 'uefaConferenceLeague',
    season: '2026-2027',
    teamSerial: '140', // 根特（主队）vs 布兰｜欧协联联赛阶段第6轮
    matchTime: '2026-12-18 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '根特',
  },
  {
    leagueSerial: '2187',
    leagueSlug: 'uefaConferenceLeague',
    season: '2026-2027',
    teamSerial: '498', // 布兰（客队）vs 根特｜欧协联联赛阶段第6轮
    matchTime: '2026-12-18 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '布兰',
  },
  {
    leagueSerial: '2187',
    leagueSlug: 'uefaConferenceLeague',
    season: '2026-2027',
    teamSerial: '1603', // 帕福斯（主队）vs 哈茨｜欧协联联赛阶段第6轮
    matchTime: '2026-12-18 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '帕福斯',
  },
  {
    leagueSerial: '2187',
    leagueSlug: 'uefaConferenceLeague',
    season: '2026-2027',
    teamSerial: '76', // 哈茨（客队）vs 帕福斯｜欧协联联赛阶段第6轮
    matchTime: '2026-12-18 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '哈茨',
  },
  {
    leagueSerial: '2187',
    leagueSlug: 'uefaConferenceLeague',
    season: '2026-2027',
    teamSerial: '4614', // 巴尼亚卢卡战士（主队）vs 里加FC｜欧协联联赛阶段第6轮
    matchTime: '2026-12-18 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '巴尼亚卢卡战士',
  },
  {
    leagueSerial: '2187',
    leagueSlug: 'uefaConferenceLeague',
    season: '2026-2027',
    teamSerial: '23055', // 里加FC（客队）vs 巴尼亚卢卡战士｜欧协联联赛阶段第6轮
    matchTime: '2026-12-18 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '里加FC',
  },
  {
    leagueSerial: '2187',
    leagueSlug: 'uefaConferenceLeague',
    season: '2026-2027',
    teamSerial: '231', // 北西兰（主队）vs 古比斯｜欧协联联赛阶段第6轮
    matchTime: '2026-12-18 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '北西兰',
  },
  {
    leagueSerial: '2187',
    leagueSlug: 'uefaConferenceLeague',
    season: '2026-2027',
    teamSerial: '1986', // 古比斯（客队）vs 北西兰｜欧协联联赛阶段第6轮
    matchTime: '2026-12-18 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '古比斯',
  },
  {
    leagueSerial: '2187',
    leagueSlug: 'uefaConferenceLeague',
    season: '2026-2027',
    teamSerial: '250', // 特温特（主队）vs 阿拉木图凯拉特｜欧协联联赛阶段第6轮
    matchTime: '2026-12-18 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '特温特',
  },
  {
    leagueSerial: '2187',
    leagueSlug: 'uefaConferenceLeague',
    season: '2026-2027',
    teamSerial: '2556', // 阿拉木图凯拉特（客队）vs 特温特｜欧协联联赛阶段第6轮
    matchTime: '2026-12-18 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '阿拉木图凯拉特',
  },
  {
    leagueSerial: '2187',
    leagueSlug: 'uefaConferenceLeague',
    season: '2026-2027',
    teamSerial: '1229', // 卢加诺（主队）vs 圣图尔登｜欧协联联赛阶段第6轮
    matchTime: '2026-12-18 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '卢加诺',
  },
  {
    leagueSerial: '2187',
    leagueSlug: 'uefaConferenceLeague',
    season: '2026-2027',
    teamSerial: '156', // 圣图尔登（客队）vs 卢加诺｜欧协联联赛阶段第6轮
    matchTime: '2026-12-18 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '圣图尔登',
  },
  {
    leagueSerial: '2187',
    leagueSlug: 'uefaConferenceLeague',
    season: '2026-2027',
    teamSerial: '1052', // 亚布洛内茨（主队）vs 伊比利亚1999｜欧协联联赛阶段第6轮
    matchTime: '2026-12-18 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '亚布洛内茨',
  },
  {
    leagueSerial: '2187',
    leagueSlug: 'uefaConferenceLeague',
    season: '2026-2027',
    teamSerial: '22112', // 伊比利亚1999（客队）vs 亚布洛内茨｜欧协联联赛阶段第6轮
    matchTime: '2026-12-18 04:00:00',
    roundSerial: '6',
    isNation: true,
    matchByName: false,
    teamChineseName: '伊比利亚1999',
  },
];

/** 运行：在 crawler-server 下执行 node config/batchTeamProfileUpdater.js。 */
async function updateSquadBatch(items) {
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

async function updateProfileBatch(items, scheduleRefreshedTargets) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('请配置非空的球队配置数组');
  }
  for (const { leagueSlug, teamSerial, matchTime } of items) {
    // 配置会进入 shell 命令，只允许赛事标识符和数字球队序号。
    if (typeof leagueSlug !== 'string' || !/^[a-zA-Z][a-zA-Z0-9]*$/.test(leagueSlug) ||
        typeof teamSerial !== 'string' || !/^[1-9]\d*$/.test(teamSerial) ||
        typeof matchTime !== 'string' || matchTime.trim() === '') {
      throw new Error('leagueSlug 必须为字母开头的字母数字标识符，teamSerial 必须为正整数字符串，matchTime 必须为非空字符串');
    }
  }

  const results = [];
  const preloadPath = __filename.replace(/\\/g, '/');
  const nodeOptions = [process.env.NODE_OPTIONS, `--require "${preloadPath}"`].filter(Boolean).join(' ');
  for (const [index, target] of items.entries()) {
    const { leagueSlug, teamSerial } = target;
    const commands = [];
    // 单独执行画像批次时先刷新本队赛程；完整批次已在前序流程刷新成功的球队会跳过重复请求。
    if (!scheduleRefreshedTargets || !scheduleRefreshedTargets.has(`${leagueSlug}:${teamSerial}`)) {
      commands.push(`npx cross-env CUP_ANALYZER_CUP=${leagueSlug} node processors/teamScheduleProcessor.js`);
    }
    commands.push(`npx cross-env CUP_ANALYZER_CUP=${leagueSlug} node processors/teamProfileGenerator.js --team ${teamSerial}`);
    console.log(`\n[${index + 1}/${items.length}] 更新 ${leagueSlug} 球队 ${teamSerial} 画像`);
    let currentCommand;
    try {
      for (const command of commands) {
        currentCommand = command;
        console.log(`[执行] ${command}`);
        await new Promise((resolve, reject) => {
          const child = spawn(command, {
            cwd: path.resolve(__dirname, '..'),
            shell: true,
            stdio: 'inherit',
            windowsHide: true,
            env: {
              ...process.env,
              CUP_ANALYZER_CUP: leagueSlug,
              // 赛程处理器使用当前球队及比赛时间，不能沿用 squadTarget.js 中的其他目标。
              CUP_ANALYZER_BATCH_SQUAD_TARGET: JSON.stringify(target),
              NODE_OPTIONS: nodeOptions,
            },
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
      console.error(`[批量更新画像] 球队 ${teamSerial} 失败：${error.message}`);
      results.push({ leagueSlug, teamSerial, success: false, command: currentCommand, error: error.message });
    }
  }

  console.log('\n批量更新画像结果：');
  console.table(results);
  return results;
}

if (process.env.CUP_ANALYZER_BATCH_SQUAD_TARGET !== undefined) {
  // npm、npx 及其 Node 子进程均会预加载此文件，只替换内存中的配置导出。
  require.cache[require.resolve('./squadTarget')].exports = JSON.parse(process.env.CUP_ANALYZER_BATCH_SQUAD_TARGET);
} else if (require.main === module) {
  // 球队画像依赖前序生成的名单、赛程和大名单数据，等待第一阶段完成后再批量生成。
  updateSquadBatch(targets).then(async (squadResults) => {
    const scheduleRefreshedTargets = new Set(
      squadResults.filter((result) => result.success).map((result) => `${result.leagueSlug}:${result.teamSerial}`)
    );
    const profileResults = await updateProfileBatch(targets, scheduleRefreshedTargets);
    if (squadResults.some((result) => !result.success) || profileResults.some((result) => !result.success)) {
      process.exitCode = 1;
    }
  }).catch((error) => {
    console.error('[批量更新]', error.message);
    process.exitCode = 1;
  });
}

module.exports = { targets, updateSquadBatch, updateProfileBatch };
