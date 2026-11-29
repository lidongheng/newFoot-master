const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { buildRows, loadMarketInputs, main } = require('../bin/xgStory');
const { markdown, html } = require('../src/renderers');

function fixture() {
  return {
    standings: [{ '名次': 2, '球队': '乙' }, { '名次': 1, '球队': '甲' }],
    averageXg: [{ '球队': '乙', '球队ID': '2', '排名': null, '场均 xG': null }, { '球队': '甲', '球队ID': '1', '排名': 1, '场均 xG': 0 }],
    averageShots: [{ '球队': '甲', '排名': 1, '场均射门': 12.5 }, { '球队': '乙', '排名': 2, '场均射门': 9 }],
    goalsMinusXg: [{ '球队': '乙', '排名': 2, '实际进球 − xG': -2.25 }, { '球队': '甲', '排名': 1, '实际进球 − xG': 1.2 }],
    TotalPanLu: [[7, 2, 10, 0, 0, 0, 3, 0, 7, -4, 30], [3, 1, 10, 0, 0, 0, 0, 0, 10, -10, 0]],
    TotalBs: [[4, 1, 10, 6, 0, 4, 60], [2, 2, 10, 8, 0, 2, 80]],
  };
}

test('以积分榜排序和球队名关联，保留零、负值、缺失值，不改变输入', () => {
  const inputs = fixture();
  const before = JSON.stringify(inputs);
  assert.deepEqual(buildRows(inputs), [
    { '名次': 1, '球队': '甲', '场均xG排名': 1, '场均射门排名': 1, '实际进球-xG排名': 1, '总亚盘排名': 3, '总大小盘排名': 4, '场均xG': 0, '场均射门': 12.5, '实际进球-xG': 1.2, '总亚盘赢盘率（%）': 0, '大球率（%）': 60 },
    { '名次': 2, '球队': '乙', '场均xG排名': null, '场均射门排名': 2, '实际进球-xG排名': 2, '总亚盘排名': 7, '总大小盘排名': 2, '场均xG': null, '场均射门': 9, '实际进球-xG': -2.25, '总亚盘赢盘率（%）': 30, '大球率（%）': 80 },
  ]);
  assert.equal(JSON.stringify(inputs), before);
});

test('拒绝缺少字段、非数值、重复球队、关联不全和无效名次', () => {
  const mutations = [
    (input) => { delete input.averageXg[0]['场均 xG']; },
    (input) => { delete input.averageXg[0]['排名']; },
    (input) => { input.averageShots[0]['排名'] = 0; },
    (input) => { input.averageShots[0]['场均射门'] = '12'; },
    (input) => { input.averageShots.push(input.averageShots[0]); },
    (input) => { input.goalsMinusXg.pop(); },
    (input) => { input.averageXg[0]['球队'] = '丙'; },
    (input) => { input.standings[0]['名次'] = 1; },
    (input) => { input.standings = []; },
    (input) => { delete input.TotalPanLu; },
    (input) => { input.TotalBs = []; },
    (input) => { input.TotalPanLu[0][10] = null; },
    (input) => { input.TotalPanLu[0][10] = '30'; },
    (input) => { input.TotalBs[0][6] = 101; },
    (input) => { input.TotalBs[0][6] = NaN; },
    (input) => { input.TotalBs[0][0] = 0; },
    (input) => { input.TotalPanLu.push(input.TotalPanLu[0]); },
    (input) => { input.TotalBs[0][1] = 9; },
    (input) => { delete input.averageXg[0]['球队ID']; },
    (input) => { input.averageXg[0]['球队ID'] = '1'; },
  ];
  for (const mutate of mutations) {
    const input = fixture();
    mutate(input);
    assert.throws(() => buildRows(input));
  }
  assert.throws(() => main(['--league', 'laLiga']));
  assert.throws(() => main(['--league', '../laLiga', '--season', '2026-2027']));
});

test('MD两位小数与缺失展示，HTML保留数值并提供展示格式', () => {
  const rows = buildRows(fixture());
  const columns = Object.keys(rows[0]);
  const options = { decimalColumns: columns.slice(7, 10), description: '西甲 · 2026-2027；来源：JSON' };
  assert.match(markdown(rows, columns, options), /甲 \| 1 \| 1 \| 1 \| 3 \| 4 \| 0\.00 \| 12\.50 \| 1\.20 \| 0 \| 60/);
  assert.match(markdown(rows, columns, options), /乙 \| 缺失 \| 2 \| 2 \| 7 \| 2 \| 缺失 \| 9\.00 \| -2\.25 \| 30 \| 80/);
  const page = html('xG告诉我们的故事', rows, columns, '../../../shared-assets/', options);
  const data = JSON.parse(page.match(/<script id="ranking-data" type="application\/json">(.*?)<\/script>/s)[1]);
  assert.deepEqual(data.rows, rows);
  assert.match(page, /来源：JSON/);
  assert.match(page, /scope\.row\[column\]\.toFixed\(2\)/);
  assert.match(page, /sortable/);
});

test('实际报告逐队对应四项源JSON，MD与HTML一致，静态资源存在', () => {
  const root = path.resolve(__dirname, '../../laLiga');
  const source = path.join(root, 'leagueRanking/26-27/teams');
  const inputs = {};
  for (const id of ['standings', 'averageXg', 'averageShots', 'goalsMinusXg']) {
    inputs[id] = JSON.parse(fs.readFileSync(path.join(source, id, id + '.json'), 'utf8'));
  }
  Object.assign(inputs, loadMarketInputs({ league: 'laLiga', season: '2026-2027' }));
  const destination = path.join(root, 'teamAgent');
  const page = fs.readFileSync(path.join(destination, 'xG告诉我们的故事.html'), 'utf8');
  const data = JSON.parse(page.match(/<script id="ranking-data" type="application\/json">(.*?)<\/script>/s)[1]);
  assert.deepEqual(data.rows, buildRows(inputs));
  const md = fs.readFileSync(path.join(destination, 'xG告诉我们的故事.md'), 'utf8');
  assert.deepEqual(data.columns, ['名次', '球队', '场均xG排名', '场均射门排名', '实际进球-xG排名', '总亚盘排名', '总大小盘排名', '场均xG', '场均射门', '实际进球-xG', '总亚盘赢盘率（%）', '大球率（%）']);
  assert.ok(md.endsWith(markdown(data.rows, data.columns, { decimalColumns: data.columns.slice(7, 10) })));
  for (const [, resource] of page.matchAll(/(?:src|href)="([^"]+)"/g)) {
    assert.ok(fs.existsSync(path.resolve(destination, resource)), resource);
  }
});

test('盘口文件赛季不匹配时报错，不混用其他赛季', () => {
  assert.throws(() => loadMarketInputs({ league: 'laLiga', season: '2025-2026' }), /赛事或赛季不匹配/);
});
