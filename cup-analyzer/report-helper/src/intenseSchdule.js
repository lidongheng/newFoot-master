'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { collectRound } = require('./reportRounds');

// 先按组的优先级，再比较同组的实际天数、首场开球时间。
const groups = [[6, 3], [10, 4], [7, 3], [11, 4]];

function compare(a, b) {
  return a.group - b.group || a.days - b.days || a.games[0].time - b.games[0].time;
}

function selectWindow(schedule) {
  const { recentMatches, currentMatch, matches } = schedule;
  if (!Array.isArray(recentMatches) || !currentMatch || !Array.isArray(matches)) {
    throw new Error('缺少历史、本场或未来赛程');
  }
  const ids = new Set();
  const games = [...recentMatches, currentMatch, ...matches].map((game) => {
    if (!game?.matchId || ids.has(String(game.matchId))) throw new Error('赛程比赛 ID 缺失或重复');
    ids.add(String(game.matchId));
    if (!game.competitionName || !game.homeTeamName || !game.awayTeamName) throw new Error('缺少赛事或对阵');
    if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(game.startTime)) throw new Error('开球时间格式无效');
    const local = game.startTime.replace(' ', 'T');
    const time = Date.parse(local + '+08:00');
    if (!Number.isFinite(time) || new Date(time + 8 * 3600000).toISOString().slice(0, 19) !== local) {
      throw new Error('开球日期无效');
    }
    // 先取 UTC 日期序号，避免按开球间隔小时数取整造成跨日偏差。
    return { ...game, time, day: Math.floor(time / 86400000), current: game === currentMatch };
  });
  games.sort((a, b) => a.time - b.time);
  const index = games.findIndex((game) => game.current);
  for (const [group, [limit, count]] of groups.entries()) {
    let best;
    // 仅枚举包含本场的连续比赛，本场可在任一位置。
    for (let start = Math.max(0, index - count + 1); start <= index && start + count <= games.length; start += 1) {
      const days = games[start + count - 1].day - games[start].day + 1;
      if (days > limit || (best && days >= best.days)) continue;
      best = { group, days, games: games.slice(start, start + count) };
    }
    if (best) return best;
  }
}

function readWindow(root, team, report) {
  const folder = team.profile?.split(/[\\/]/)[0];
  if (!folder || folder === '.' || folder === '..' || folder.includes(':')) throw new Error('球队档案路径无效');
  const file = path.join(root, 'teamProfile', folder, folder + '.json');
  const { teamId, futureSchedule: schedule } = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!team.id || String(teamId) !== String(team.id) || String(schedule?.teamId) !== String(team.id)) {
    throw new Error('缺少球队赛程或球队 ID 不匹配');
  }
  // 档案随轮次更新，必须用懂球帝比赛 ID 和开球时间确认仍是报告本场。
  if (!report.dongqiudiMatchId || String(schedule.currentMatch?.matchId) !== String(report.dongqiudiMatchId) ||
      schedule.timezone !== 'Asia/Shanghai' || schedule.anchorTime !== report.time || schedule.currentMatch.startTime !== report.time) {
    throw new Error('档案本场比赛 ID、开球时间或时区与报告不符');
  }
  return selectWindow(schedule);
}

function intenseSchdule(targets) {
  const missing = [];
  const teams = new Map();
  const rounds = targets.map((target) => {
    function recordMatch(report, context) {
      for (const team of [report.homeTeam, report.awayTeam]) {
        let window;
        try {
          window = readWindow(target.league.paths.cupAnalyzer, team, report);
        } catch (error) {
          missing.push({ ...context, team: team.name, reason: error.message });
          continue;
        }
        const id = String(team.id);
        if (window && (!teams.has(id) || compare(window, teams.get(id)) < 0)) {
          teams.set(id, { ...window, team: team.name, leagueName: context.leagueName });
        }
      }
    }
    return collectRound(target, teams, missing, { recordMatch });
  });
  return { rounds, teams: [...teams.values()].sort(compare), missing };
}

function renderSchedule({ rounds, teams, missing }) {
  const output = ['# 密集赛程', '', `共 ${teams.length} 支球队。所有赛事按 UTC+0 自然日计算，首尾均计入。`, ''];
  for (const round of rounds) {
    const label = round.stage ?? `第 ${round.round} 轮`;
    const total = round.expectedMatches === null ? '未知' : round.expectedMatches;
    output.push(`- ${round.leagueName} ${label} · 已读取 ${round.availableMatches}/${total} 场`);
  }
  for (const [group, [limit, count]] of groups.entries()) {
    const rows = teams.filter((team) => team.group === group);
    output.push('', `## ${group + 1}. ${limit} 天内打 ${count} 场（${rows.length} 队）`);
    for (const row of rows) {
      output.push('', `### ${row.team}（${row.leagueName}）｜${row.days} 天打 ${count} 场`, '',
        '| 开球时间（UTC+0） | 赛事 | 对阵 |', '| --- | --- | --- |');
      for (const game of row.games) {
        const time = new Date(game.time).toISOString().slice(0, 16).replace('T', ' ');
        const cells = [time, game.competitionName, `${game.homeTeamName} vs ${game.awayTeamName}`];
        if (game.current) cells[2] += '（本场）';
        const text = cells.map((cell) => cell.replaceAll('|', '\\|'));
        output.push('| ' + text.map((cell) => game.current ? `**${cell}**` : cell).join(' | ') + ' |');
      }
    }
  }
  output.push('', '## 缺失项', '');
  if (!missing.length) output.push('无缺失项。');
  for (const item of missing) {
    const fixture = item.home ? `${item.home} vs ${item.away}` : item.matchId;
    output.push('- ' + [item.leagueName, fixture, item.team, item.file, item.reason].filter(Boolean).join(' · '));
  }
  return output.join('\n') + '\n';
}

module.exports = { intenseSchdule, renderSchedule, selectWindow };
