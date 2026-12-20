'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { main } = require('../bin/cli');
const { rankGoodTeams, sortTeams } = require('../src/goodTeams');
const { renderMarkdown, renderHtml } = require('../src/renderRankings');

test('goodTeams 拒绝杯赛数字轮次和阶段键', () => {
  for (const target of ['championsLeague:6', 'uefaConferenceLeague:G29095A']) {
    assert.throws(() => main(['goodTeams', '--rounds', target]), /仅支持联赛/);
  }
});

test('正负数和零按数值排序，两个方向都将缺失置底', () => {
  const rows = [null, 0, -2.32, 9, 100].map((value) => ({ value }));
  const sorted = (order) => sortTeams(rows, 'value', order).map((row) => row.value);
  assert.deepEqual(sorted('ascending'), [-2.32, 0, 9, 100, null]);
  assert.deepEqual(sorted('descending'), [100, 9, 0, -2.32, null]);
});

test('无伤停名单也提取主客队，盘口仅取全场排名，保留不完整的球队', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'goodTeams-'));
  t.after(() => fs.rmSync(root, { recursive: true }));
  const directory = path.join(root, 'report', '26-27', 'round-2');
  fs.mkdirSync(directory, { recursive: true });
  const league = {
    type: 'league', season: '2026-2027', chineseName: '测试联赛',
    paths: { cupAnalyzer: root, cupScheduleData: path.join(root, 'schedule.js') },
  };
  const report = {
    leagueSlug: 'test', season: '26-27', round: 2, matchId: '11',
    homeTeam: { name: '甲', teamOverview: '实际进球与预期进球差值-2.32，总亚盘赢率99%' },
    awayTeam: { name: '乙', blackHorseIndex: { row: { 黑马指数: -0.123 } } },
    marketRankings: {
      homeTeam: { asianHandicap: { total: { winRate: 46.7 } }, overUnder: { total: { overRate: 0 } } },
      awayTeam: { asianHandicap: { total: { winRate: 80 } } },
    },
  };
  fs.writeFileSync(path.join(directory, '甲vs乙.json'), JSON.stringify(report));
  const filtered = (timeRange) => rankGoodTeams([{ leagueSlug: 'test', league, round: 2, timeRange }]);
  const time = '2026-12-21 00:30:00';
  assert.ok(filtered({ start: time }).missing.some(({ reason }) => reason.includes('time')));
  fs.writeFileSync(path.join(directory, '甲vs乙.json'), JSON.stringify({ ...report, time }));
  assert.equal(filtered({ start: time, end: time }).rounds[0].availableMatches, 1);
  assert.equal(filtered({ start: '2026-12-21 00:30:01' }).rounds[0].availableMatches, 0);
  assert.equal(filtered({ end: '2026-12-21 00:29:59' }).rounds[0].availableMatches, 0);
  const result = rankGoodTeams([{ leagueSlug: 'test', league, round: 2 }]);
  const md = renderMarkdown(result, 'goodTeams');
  assert.ok(md.includes('| 1 | 乙 | 测试联赛 | 第 2 轮 | -12.3% | 80% | — | — |'));
  assert.ok(md.includes('| 2 | 甲 | 测试联赛 | 第 2 轮 | — | 46.7% | 0% | -2.32 |'));
  const html = renderHtml(result, 'goodTeams');
  const { rows } = JSON.parse(html.match(/const report = (.+);/)[1]);
  assert.equal(rows[0].blackHorse, -0.123);
  assert.equal(rows[1].display.blackHorse, '—');
  assert.equal(rows[1].goalDiff, -2.32);
});
