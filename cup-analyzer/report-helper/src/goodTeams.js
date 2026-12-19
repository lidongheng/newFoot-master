'use strict';

const { collectRound } = require('./reportRounds');

function recordTeam({ id, name, section, market }, context, ranking) {
  // 概况中的盘口数据与全场排名口径不同，只从概况提取进球差值。
  const overview = section.teamOverview;
  const match = typeof overview === 'string' && overview.match(/实际进球与预期进球差值\s*([+-]?\d+(?:\.\d+)?)(?=[，,\s]|$)/);
  const values = {
    blackHorse: section.blackHorseIndex?.row?.黑马指数,
    winRate: market?.asianHandicap?.total?.winRate,
    overRate: market?.overUnder?.total?.overRate,
    goalDiff: match ? Number(match[1]) : null,
  };
  const row = { ...context, teamId: id, team: name };
  for (const [key, value] of Object.entries(values)) {
    row[key] = Number.isFinite(value) ? value : null;
  }
  ranking.push(row);
}

// Node 与 HTML 共用比较规则，只有有效数值参与方向反转。
function sortTeams(rows, prop, order) {
  const direction = order === 'ascending' ? 1 : -1;
  return [...rows].sort((a, b) => {
    if (a[prop] === null || b[prop] === null) {
      return Number(a[prop] === null) - Number(b[prop] === null);
    }
    return direction * (a[prop] - b[prop]);
  });
}

function rankGoodTeams(targets) {
  const ranking = [];
  const missing = [];
  const rounds = targets.map((target) => {
    if (target.league.type !== 'league') throw new Error(`goodTeams 仅支持联赛：${target.leagueSlug}`);
    return collectRound(target, ranking, missing, { recordTeam });
  });
  return { rounds, ranking: sortTeams(ranking, 'blackHorse', 'descending'), missing };
}

module.exports = { rankGoodTeams, sortTeams };
