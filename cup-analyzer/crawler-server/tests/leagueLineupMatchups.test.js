'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildMatchups } = require('../processors/leagueLineupMatchups');

function team(codes) {
  const players = codes.split(' ').map((pos, i) => (i + 1) + '-甲(2场，' + pos + '，80');
  return { sections: {
    roster: players.map((p) => p + '，巴西，25岁，1000万)').reverse().join('、'),
    predictedLineup: players.map((p) => p + '，25岁，1000万)').join('/'),
  } };
}

const full = team('GK LB CB RCB RB CDM CM LW CAM RM ST');

test('八组按指定顺序，按号码补全国籍，保留首发顺序和多人对位', () => {
  const rows = buildMatchups({ homeTeam: full, awayTeam: full });
  assert.deepEqual(rows.map((g) => g.title), [
    '主队ST、CF对客队CB、RCB、LCB', '主队LW、LM对客队RB、RWB', '主队RW、RM对客队LB、LWB',
    '主队CAM、RAM、LAM对客队CDM、LDM、RDM、CM', '主队CDM、LDM、RDM、CM对客队CAM、RAM、LAM',
    '主队LB、LWB对客队RW、RM', '主队RB、RWB对客队LW、LM', '主队CB、RCB、LCB对客队ST、CF',
  ]);
  assert.deepEqual(rows[0].away, ['3-甲(2场，CB，80，巴西，25岁，1000万)', '4-甲(2场，RCB，80，巴西，25岁，1000万)']);
  assert.doesNotMatch(JSON.stringify(rows), /GK/);
});

test('缺前腰合并中场，单侧缺人只合并对应边路，另一侧保持攻防两组', () => {
  const rows = buildMatchups({ homeTeam: full, awayTeam: team('GK LB CB CB RB CM CM RW ST ST ST') });
  assert.equal(rows.length, 6);
  assert.equal(rows[2].title, '主队RW、RM、RB、RWB对客队LW、LM、LB、LWB');
  assert.equal(rows[2].home.length, 2);
  assert.equal(rows[3].home.length, 3);
  assert.equal(rows[3].away.length, 2);
  assert.equal(rows[4].title, '主队LB、LWB对客队RW、RM');
});

test('整侧、锋线或中场无人时跳过，不按阵型猜测站位', () => {
  const rows = buildMatchups({ homeTeam: team('CB GK LB LW'), awayTeam: full });
  assert.deepEqual(rows.map((g) => g.title), ['主队LW、LM对客队RB、RWB', '主队LB、LWB对客队RW、RM', '主队CB、RCB、LCB对客队ST、CF']);
});
