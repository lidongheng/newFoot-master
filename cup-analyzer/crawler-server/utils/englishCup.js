'use strict';

const { scheduleRows } = require('../../analysis-cli/src/scheduleRows');
const { readSchedule } = require('./teamAgent');

// 仅在按数字区间筛选的赛事视图中映射阶段。源数据和报告保留 G 键。
function stageSchedule(league, data) {
  const selectedIds = new Set(readSchedule(league).arrTeam.map(row => row[0]));
  const stageNumbers = new Map();
  const jh = {};
  for (const { row, stage } of scheduleRows(data, 'cup').values()) {
    if (!selectedIds.has(row[4]) && !selectedIds.has(row[5])) continue;
    if (!stageNumbers.has(stage)) {
      const index = data.arrCupKind.findIndex(item => 'G' + item[0] === stage);
      if (index < 0) throw new Error('未识别的阶段 ' + stage);
      stageNumbers.set(stage, index + 1);
      jh['R_' + (index + 1)] = [];
    }
    jh['R_' + stageNumbers.get(stage)].push(row);
  }
  return { ...data, jh, selectedIds, stageNumbers };
}

module.exports = { stageSchedule };
