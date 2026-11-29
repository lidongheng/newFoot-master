'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { buildRows, summaries, writeReport, main } = require('../bin/teamBroadStrength');

function fixture() {
  return {
    standings: [
      { '球队': '甲', '名次': 1, '积分': 20, '失': 8 },
      { '球队': '乙', '名次': 2, '积分': 18, '失': 2 },
      { '球队': '丙', '名次': 3, '积分': 16, '失': 2 },
      { '球队': '丁', '名次': 4, '积分': 0, '失': 0 },
    ],
    totalMarketValue: ['甲', '乙', '丙', '丁'].map((name, i) => ({ '球队': name, '排名': [3, 1, 2, 4][i], '总身价（万）': [100.5, 200, 150, 0][i] })),
    averageXg: ['甲', '乙', '丙', '丁'].map((name, i) => ({ '球队': name, '排名': [1, 2, 3, 4][i], '场均 xG': [2.1, 1.8, 1.5, 0][i] })),
    averageShots: ['甲', '乙', '丙', '丁'].map((name, i) => ({ '球队': name, '排名': [1, 3, 2, 4][i], '场均射门': [12, 10, 11, 0][i] })),
    goalsMinusXg: ['甲', '乙', '丙', '丁'].map((name, i) => ({ '球队': name, '排名': [4, 1, 1, 3][i], '实际进球 − xG': [-1.5, 4, 4, 0][i] })),
  };
}

test('先排进攻综合名次再等权计算广实分，防守少失球优先，并列使用1、1、3', () => {
  const input = fixture();
  const before = JSON.stringify(input);
  const rows = buildRows(input);
  assert.equal(JSON.stringify(input), before);
  const byTeam = new Map(rows.map((row) => [row['球队'], row]));
  assert.equal(byTeam.get('甲')['进攻指标平均排名'], 2);
  assert.deepEqual(['甲', '乙', '丙', '丁'].map((name) => byTeam.get(name)['进攻效率排名']), [1, 1, 1, 4]);
  assert.deepEqual(['甲', '乙', '丙', '丁'].map((name) => byTeam.get(name)['防守效率排名']), [4, 2, 2, 1]);
  assert.deepEqual(rows.map((row) => [row['球队'], row['广实排名分'], row['广实排名']]), [['乙', 1.5, 1], ['丙', 2, 2], ['甲', 2.25, 3], ['丁', 3.25, 4]]);
  assert.equal(summaries(rows)[2], '甲积20分，联赛排名第1，总身价100.5万，场均xG 2.10，场均射门 12.00，实际进球与xG差值 -1.50，进攻效率排第1，失球数 8，防守效率排第4，广实排名分 2.25。');
  input.totalMarketValue[0]['排名'] = 2;
  const tied = buildRows(input).filter((row) => row['广实排名分'] === 2);
  assert.deepEqual(tied.map((row) => row['广实排名']), [2, 2]);
  assert.equal(buildRows(input).at(-1)['广实排名'], 4);
});

test('缺失排名、字段、球队或无效值阻止生成，零值与负差值保留', () => {
  for (const mutate of [
    (input) => { input.averageXg[0]['排名'] = null; },
    (input) => { input.averageShots[0]['场均射门'] = null; },
    (input) => { input.goalsMinusXg[0]['排名'] = 1.5; },
    (input) => { input.totalMarketValue[0]['总身价（万）'] = '100'; },
    (input) => { input.standings[0]['失'] = -1; },
    (input) => { input.standings[1]['名次'] = 1; },
    (input) => { input.totalMarketValue.pop(); },
    (input) => { input.averageXg.push(input.averageXg[0]); },
  ]) {
    const input = fixture();
    mutate(input);
    assert.throws(() => buildRows(input));
  }
  assert.equal(buildRows(fixture()).find((row) => row['球队'] === '丁')['场均xG'], 0);
});

test('MD、HTML与JSON表格和总结一致，失败不覆盖旧文件', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'broad-strength-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'teamAgent'));
  const context = { league: 'epl', season: '2026-2027', shortSeason: '26-27', directory: root, teams: ['甲', '乙', '丙', '丁'].map((name) => ({ name })) };
  const input = fixture();
  const result = writeReport(context, input, [{ file: 'source.json' }]);
  const [md, html, json] = result.files.map((file) => fs.readFileSync(file, 'utf8'));
  const data = JSON.parse(json);
  const embedded = JSON.parse(html.match(/<script id="ranking-data" type="application\/json">([\s\S]*?)<\/script>/)[1]);
  assert.deepEqual(embedded.rows, data.rows);
  assert.deepEqual(data.summaries, summaries(data.rows));
  for (const summary of data.summaries) {
    assert.ok(md.includes(summary));
    assert.ok(html.includes(summary));
  }
  assert.ok(md.indexOf('## 总结') > md.indexOf('| 广实排名'));
  assert.ok(html.indexOf('<h2>总结</h2>') > html.indexOf('</el-table>'));
  input.averageXg[0]['排名'] = null;
  assert.throws(() => writeReport(context, input, []));
  assert.deepEqual(result.files.map((file) => fs.readFileSync(file, 'utf8')), [md, html, json]);
});

test('仅支持四个联赛和完整赛季参数，不隐式刷新范围', () => {
  assert.throws(() => main(['--league', 'jLeague', '--season', '2026']), /仅支持/);
  assert.throws(() => main(['--league', 'epl', '--season', '2026-2027', '--round', '1-6']));
});
