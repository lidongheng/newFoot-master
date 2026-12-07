import { computed, ref } from 'vue';
import data from 'virtual:split-standings-data';

const columns = ['名次', '球队', '赛', '胜', '平', '负', '进', '失', '净', '积分'];

function createTable(teams, matches, cutoff, side) {
  const stats = new Map(teams.map((team) => [team.id, {
    id: team.id,
    name: team.name,
    played: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    goalDifference: 0,
    points: 0,
    rank: null,
  }]));
  for (const match of matches) {
    const inRange = side === 'before' ? match.time < cutoff : match.time >= cutoff;
    if (!inRange) continue;
    if (typeof match.score !== 'string' || !/^\d+-\d+$/.test(match.score)) throw new Error(`比赛 ${match.id} 的完场比分无效。`);
    const [homeGoals, awayGoals] = match.score.split('-').map(Number);
    if (![homeGoals, awayGoals].every(Number.isSafeInteger)) throw new Error(`比赛 ${match.id} 的完场比分超出有效范围。`);
    const home = stats.get(match.homeId);
    const away = stats.get(match.awayId);
    if (!home || !away || home === away) throw new Error(`比赛 ${match.id} 的主客队 ID 无法与赛程球队关联。`);
    home.played++;
    away.played++;
    home.goalsFor += homeGoals;
    home.goalsAgainst += awayGoals;
    away.goalsFor += awayGoals;
    away.goalsAgainst += homeGoals;
    if (homeGoals > awayGoals) {
      home.wins++;
      home.points += 3;
      away.losses++;
    } else if (homeGoals < awayGoals) {
      away.wins++;
      away.points += 3;
      home.losses++;
    } else {
      home.draws++;
      away.draws++;
      home.points++;
      away.points++;
    }
  }
  const rows = [...stats.values()];
  for (const row of rows) row.goalDifference = row.goalsFor - row.goalsAgainst;
  rows.sort((a, b) => {
    if (a.played === 0 && b.played > 0) return 1;
    if (b.played === 0 && a.played > 0) return -1;
    return b.points - a.points || b.goalDifference - a.goalDifference || b.goalsFor - a.goalsFor || a.id.localeCompare(b.id, 'en', { numeric: true });
  });
  rows.forEach((row, index) => {
    if (row.played > 0) row.rank = index + 1;
  });
  return rows;
}

function toDisplayRows(rows) {
  return rows.map((row) => ({
    名次: row.rank,
    球队: row.name,
    赛: row.played,
    胜: row.wins,
    平: row.draws,
    负: row.losses,
    进: row.goalsFor,
    失: row.goalsAgainst,
    净: row.goalDifference,
    积分: row.points,
  }));
}

function calculateMovement(leftRows, rightRows) {
  const left = new Map(leftRows.filter((row) => row['名次'] !== null).map((row) => [row['球队'], row]));
  const right = new Map(rightRows.filter((row) => row['名次'] !== null).map((row) => [row['球队'], row]));
  const changes = [...left].flatMap(([team, before]) => {
    const after = right.get(team);
    if (!after) return [];
    const positions = before['名次'] - after['名次'];
    if (positions === 0) return [];
    return [{ team, before: before['名次'], after: after['名次'], positions: Math.abs(positions), direction: positions > 0 ? 'up' : 'down' }];
  });
  const compare = (a, b) => b.positions - a.positions || a.after - b.after || a.team.localeCompare(b.team, 'zh-CN');
  const up = changes.filter((item) => item.direction === 'up').sort(compare).slice(0, 5);
  const down = changes.filter((item) => item.direction === 'down').sort(compare).slice(0, 5);
  return { up, down };
}

// 周度明细和积分榜只从固定周三切分生成，不受页面手动切分时间影响。
const weeklyMovement = data.weeklyCutoffs.map((cutoff) => {
  const before = toDisplayRows(createTable(data.teams, data.matches, cutoff, 'before'));
  const after = toDisplayRows(createTable(data.teams, data.matches, cutoff, 'after'));
  return { cutoff, ...calculateMovement(before, after) };
});

function calculateWeeklyPoints(weeks) {
  // 所有球队从 0 分开始，未进入周榜前五的球队也保留在总榜中。
  const pointsByTeam = new Map(data.teams.map(({ name }) => [name, { team: name, upPoints: 0, downPoints: 0 }]));
  const pointsByPlace = [5, 4, 3, 2, 1];
  for (const week of weeks) {
    for (const [direction, entries] of [['up', week.up], ['down', week.down]]) {
      entries.forEach((entry, index) => {
        const teamPoints = pointsByTeam.get(entry.team);
        if (!teamPoints) throw new Error(`周度排名变化中的球队 ${entry.team} 不在英超球队数据中。`);
        if (direction === 'up') {
          teamPoints.upPoints += pointsByPlace[index];
        } else {
          teamPoints.downPoints -= pointsByPlace[index];
        }
      });
    }
  }
  const rows = [...pointsByTeam.values()].map((teamPoints) => ({
    ...teamPoints,
    totalPoints: teamPoints.upPoints + teamPoints.downPoints,
  }));
  rows.sort((a, b) => b.totalPoints - a.totalPoints || b.upPoints - a.upPoints || b.downPoints - a.downPoints || a.team.localeCompare(b.team, 'zh-CN'));
  let rank = 0;
  let previousPoints = null;
  return rows.map((row, index) => {
    if (row.totalPoints !== previousPoints) rank = index + 1;
    previousPoints = row.totalPoints;
    return { ...row, rank };
  });
}

const weeklyPoints = calculateWeeklyPoints(weeklyMovement);

export function useSplitStandings() {
  const cutoff = ref(data.defaultCutoff);
  const rangeError = ref('');
  const leftRows = computed(() => {
    if (!cutoff.value || rangeError.value) return [];
    return toDisplayRows(createTable(data.teams, data.matches, cutoff.value.replace('T', ' '), 'before'));
  });
  const rightRows = computed(() => {
    if (!cutoff.value || rangeError.value) return [];
    return toDisplayRows(createTable(data.teams, data.matches, cutoff.value.replace('T', ' '), 'after'));
  });
  const movement = computed(() => {
    if (rangeError.value) return { up: [], down: [] };
    return calculateMovement(leftRows.value, rightRows.value);
  });
  const leftMatchCount = computed(() => leftRows.value.reduce((sum, row) => sum + row['赛'], 0) / 2);
  const rightMatchCount = computed(() => rightRows.value.reduce((sum, row) => sum + row['赛'], 0) / 2);
  const kickoffSummary = computed(() => {
    if (!cutoff.value) return '本地赛程没有已完赛比赛。';
    return '左榜统计开赛时间早于指定时刻的比赛；右榜统计开赛时间等于或晚于指定时刻的比赛。';
  });

  function updateCutoff() {
    rangeError.value = '';
    if (!cutoff.value) {
      rangeError.value = '请选择切分时间。';
      return;
    }
    const normalized = cutoff.value.replace('T', ' ');
    if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(normalized)) {
      rangeError.value = '切分时间格式无效。';
      return;
    }
  }

  return {
    season: data.season,
    columns,
    cutoff,
    firstKickoff: data.firstKickoff,
    lastKickoff: data.lastKickoff,
    rangeError,
    leftRows,
    rightRows,
    movement,
    weeklyMovement,
    weeklyPoints,
    leftMatchCount,
    rightMatchCount,
    kickoffSummary,
    updateCutoff,
  };
}
