'use strict';

// 只从本地阶段元数据确定正赛起点，保留其后的联赛/分组阶段和淘汰赛。
function mainStageSchedule(schedule, knockoutStart) {
  if (!Array.isArray(schedule.stageKinds)) throw new Error('杯赛缺少arrCupKind，无法确定正赛起点。');
  // 纯淘汰赛以本赛季配置的轮次名定位，阶段编号随赛季变化。
  const start = schedule.stageKinds.findIndex((row) => knockoutStart ? row[2] === knockoutStart : row[1] === 1);
  if (knockoutStart && start < 0) throw new Error('赛程缺少指定阶段：' + knockoutStart);
  if (start < 0) throw new Error('杯赛尚无已确认的联赛或分组阶段。');
  const stages = new Set(schedule.stageKinds.slice(start).map((row) => String(row[0])));
  const rounds = {};
  const teams = new Set();
  function visit(rows) {
    for (const row of rows) {
      if (!Array.isArray(row)) continue;
      if (row.length >= 7 && Number.isInteger(row[0]) && Number.isInteger(row[4]) && Number.isInteger(row[5])) {
        teams.add(row[4]);
        teams.add(row[5]);
      } else visit(row.filter(Array.isArray));
    }
  }
  for (const [key, rows] of Object.entries(schedule.rounds)) {
    const match = key.match(/^[GS](\d+)[A-Z]*$/);
    if (!match || !stages.has(match[1])) continue;
    rounds[key] = rows;
    if (key.startsWith('G')) visit(rows);
  }
  if (!teams.size) throw new Error('杯赛正赛阶段没有已确认的比赛球队。');
  return { ...schedule, arrTeam: schedule.arrTeam.filter((row) => teams.has(row[0])), rounds };
}

function leagueStageRounds(schedule) {
  if (!Array.isArray(schedule.stageKinds)) throw new Error('杯赛缺少 arrCupKind，无法确定联赛阶段');
  // arrCupKind 的第二项为 1 表示联赛或分组赛，只读取这些阶段的比赛数组。
  const stageIds = new Set(schedule.stageKinds.filter((stage) => stage[1] === 1).map(([id]) => String(id)));
  const rounds = Object.fromEntries(Object.entries(schedule.rounds).filter(([key]) => {
    const stage = /^G(\d+)[A-Z]*$/.exec(key);
    return stage && stageIds.has(stage[1]);
  }));
  if (!Object.keys(rounds).length) throw new Error('杯赛赛程没有可用的联赛阶段比赛数组');
  return rounds;
}

module.exports = { leagueStageRounds, mainStageSchedule };
