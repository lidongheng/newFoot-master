const test = require('node:test');
const assert = require('node:assert/strict');
const { study,settle } = require('./stats');
test('两种玩法，改判，回忆，独立下注及跨队样本边界', () => {
  const m = { kick:10000,score:'2-1' };
  const base = { source:'manual',market:'亚盘',side:'主',stage:'初判',at:1,pattern:'客场压迫',quote:{line:0.75,water:0.9} };
  const until = 9000000;
  assert.equal(settle(m,base,{ line:2.75,water:1,unverified:true },until),'未结算');
  assert.deepEqual([0,0.75,1,1.25,2].map(line=>settle(m,base,{line,water:1},until)),['赢','赢半','走','输半','输']);
  const rows = [];
  const matches = new Map();
  for (let i=1;i<=5;i++) {
    matches.set(i,m);
    rows.push({...base,team:i,match:i});
    if (i===1) rows.push({...base,match:i,stage:'改判',side:'客',quote:{line:0,water:1},bet:{market:'大小',side:'大',line:2.75,water:1}});
    const [p] = study(rows,matches,until);
    assert.equal(p.level,['','记录经历','相似案例','跟踪可能习惯','跟踪可能习惯','统计分析'][i]);
    assert.equal(p.eligible,i);
    assert.equal(p.groups['实际下注/大小/改判'].赢半,1);
    assert.equal(p.groups['判断/亚盘/改判'].输,1);
    assert.equal(p.groups['判断/亚盘/初判'].赢半,i);
  }
  for (const r of [{stage:'回忆'},{at:10001},{quote:null},{source:'ai'}]) {
    const p = study([{...base,match:1,...r}],matches,until);
    assert.ok(!p.length || p[0].eligible===0);
  }
});
