const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { cups } = require('../../../crawler-server/config');

const leagueKey = 'eredivisie';
const league = cups[leagueKey];
const expectedPointsFile = path.join(league.paths.cupAnalyzer, 'data/预期积分.json');
const scheduleFile = league.paths.cupScheduleData;

function loadExpectedPoints(file) {
  // 预期积分由人工维护；文件缺失表示该联赛尚未提供数据，前端显示“暂无数据”。
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function loadSchedule(file) {
  const data = { jh: {} };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), data, { filename: file, timeout: 5000 });
  if (!Array.isArray(data.arrTeam) || !data.jh || typeof data.jh !== 'object') {
    throw new Error(`本地赛程结构无效：${file}`);
  }
  return data;
}

function totalRounds(schedule) {
  const rounds = Object.keys(schedule.jh)
    .map((key) => /^R_(\d+)$/.exec(key))
    .filter((match) => match !== null)
    .map((match) => Number(match[1]));
  if (!rounds.length) throw new Error('本地赛程没有任何轮次');
  return Math.max(...rounds);
}

function completedMatches(schedule) {
  const matches = [];
  for (const [key, rows] of Object.entries(schedule.jh)) {
    const stage = /^R_(\d+)$/.exec(key);
    if (stage === null || !Array.isArray(rows)) continue;
    const round = Number(stage[1]);
    for (const row of rows) {
      if (!Array.isArray(row) || row[2] !== -1) continue;
      // 已完赛但比分无效时整份数据不可信，明确报错而不是跳过。
      if (typeof row[6] !== 'string' || !/^\d+-\d+$/.test(row[6])) {
        throw new Error(`比赛 ${row[0]} 的完场比分无效`);
      }
      const [homeGoals, awayGoals] = row[6].split('-').map(Number);
      matches.push({ id: String(row[0]), round, homeId: String(row[4]), awayId: String(row[5]), homeGoals, awayGoals });
    }
  }
  return matches;
}

function createBlackHorseData(options = {}) {
  const expectedFile = options.expectedPointsFile ?? expectedPointsFile;
  const schedulePath = options.scheduleFile ?? scheduleFile;
  const expected = loadExpectedPoints(expectedFile);
  if (expected === null) {
    return { available: false, title: '黑马指数', season: null, message: '暂无数据：预期积分数据尚未提供。' };
  }
  if (expected.league !== leagueKey) {
    throw new Error(`预期积分文件的联赛与当前赛事不一致：${expected.league}`);
  }
  if (!expected.teams || typeof expected.teams !== 'object' || Array.isArray(expected.teams)) {
    throw new Error('预期积分文件缺少球队数据');
  }
  const schedule = loadSchedule(schedulePath);
  const season = Array.isArray(schedule.arrLeague) ? schedule.arrLeague[4] : undefined;
  if (typeof season !== 'string') throw new Error('本地赛程缺少赛季信息');
  if (expected.season !== season) {
    throw new Error(`预期积分赛季与本地赛程不一致：${expected.season} ≠ ${season}`);
  }
  const rounds = totalRounds(schedule);
  const teams = schedule.arrTeam.map((row) => ({ id: String(row[0]), name: row[1] }));
  const unknown = Object.keys(expected.teams).filter((name) => !teams.some((team) => team.name === name));
  if (unknown.length) throw new Error(`预期积分包含赛程中不存在的球队：${unknown.join('、')}`);
  const missing = teams.filter((team) => typeof expected.teams[team.name] !== 'number' || !Number.isFinite(expected.teams[team.name])).map((team) => team.name);
  if (missing.length) throw new Error(`预期积分缺少球队或数值无效：${missing.join('、')}`);

  const matches = completedMatches(schedule);
  const standings = new Map(teams.map((team) => [team.id, { team, played: 0, points: 0 }]));
  let decisive = 0;
  let drawn = 0;
  for (const match of matches) {
    const home = standings.get(match.homeId);
    const away = standings.get(match.awayId);
    if (!home || !away || home === away) throw new Error(`比赛 ${match.id} 的主客队无法与赛程关联`);
    home.played += 1;
    away.played += 1;
    if (match.homeGoals > match.awayGoals) {
      home.points += 3;
      decisive += 1;
    } else if (match.homeGoals < match.awayGoals) {
      away.points += 3;
      decisive += 1;
    } else {
      home.points += 1;
      away.points += 1;
      drawn += 1;
    }
  }

  const rows = [...standings.values()].map(({ team, played, points }) => {
    const fullExpected = expected.teams[team.name];
    // 当前预期积分按已赛场次占全部轮次的比例折算；未赛球队不计算指数。
    const currentExpected = (fullExpected * played) / rounds;
    const index = currentExpected === 0 ? null : (points - currentExpected) / currentExpected;
    return { 球队: team.name, 已赛: played, 实际积分: points, 全季预期积分: fullExpected, 当前预期积分: currentExpected, 黑马指数: index };
  });
  // 同指数并列名次；排序使用未舍入值，同值按实际积分降序、再按球队名稳定排列。
  rows.sort((a, b) => {
    if (a.黑马指数 === null && b.黑马指数 === null) return 0;
    if (a.黑马指数 === null) return 1;
    if (b.黑马指数 === null) return -1;
    return b.黑马指数 - a.黑马指数 || b.实际积分 - a.实际积分 || a.球队.localeCompare(b.球队, 'zh-CN');
  });
  let rank = 0;
  let previous;
  const ranked = rows.map((row, position) => {
    if (position === 0 || row.黑马指数 !== previous) rank = position + 1;
    previous = row.黑马指数;
    return { 黑马指数排名: rank, ...row };
  });
  const columns = ['黑马指数排名', '球队', '已赛', '实际积分', '全季预期积分', '当前预期积分', '黑马指数'];
  return {
    available: true,
    title: '黑马指数',
    season,
    totalRounds: rounds,
    collectedAt: expected.collectedAt ?? null,
    source: expected.source ?? null,
    note: expected.note ?? null,
    columns,
    rows: ranked,
    summary: { teams: ranked.length, matches: matches.length, decisive, drawn },
  };
}

module.exports = { createBlackHorseData, completedMatches, totalRounds };

