const test = require('node:test');
const assert = require('node:assert/strict');
const { requestOdds } = require('../utils/oddsRequest');
const { generateBatch } = require('../config/batchPreMatchReportGenerator');

test('429 按秒数和 HTTP 日期等待，恢复后停止重试', async (t) => {
  t.mock.method(Date, 'now', () => 0);
  const responses = [
    { status: 429, headers: { 'retry-after': '3' } },
    { status: 429, headers: { 'retry-after': new Date(5000).toUTCString() } },
    { status: 200 },
  ];
  const waits = [];
  const response = await requestOdds('test', {}, () => responses.shift(), (ms) => waits.push(ms));
  assert.equal(response.status, 200);
  assert.deepEqual(waits, [3000, 5000]);
});

test('持续限流最多重试两次，其他错误不重试', async () => {
  for (const status of [429, 403]) {
    const waits = [];
    const response = await requestOdds('test', {}, () => ({ status, headers: {} }), (ms) => waits.push(ms));
    assert.equal(response.status, status);
    assert.deepEqual(waits, status === 429 ? [2000, 4000] : []);
  }
});

const targets = ['88', '132', '1076', '160'].map((teamSerial, index) => ({
  leagueSlug: 'bundesliga', leagueSerial: '8', season: '2026-2027', roundSerial: '14', teamSerial,
  matchTime: index < 2 ? '2026-12-19 03:30:00' : '2026-12-19 22:30:00',
}));

test('同场只采一次，限流后继续两队章节，球队错误只记本队', (t) => {
  t.mock.method(console, 'table', () => {});
  const calls = [];
  const results = generateBatch([...targets, targets[0]], (match, script, timeArgument) => {
    if (script === 'leaguePlayerComparison.js') {
      assert.equal(calls.at(-1), 'leagueBlackHorseIndex.js');
      assert.equal(timeArgument, '--match-time');
    }
    calls.push(script);
    if (match.teamSerial === '88' && script === 'asianOddsReportGenerator.js') throw new Error('HTTP 429');
    if (match.teamSerial === '160' && script === 'leaguePointsRanking.js') throw new Error('积分失败');
  });
  assert.equal(calls.length, 2 * 7 + 4 * 6);
  assert.deepEqual(calls.flatMap((s, i) => s === 'leagueLineupMatchups.js' ? [i] : []), [18, 37]);
  assert.equal(calls.filter((s) => s === 'leaguePlayerComparison.js').length, 4);
  assert.equal(calls.filter((s) => s === 'leagueBlackHorseIndex.js').length, 4);
  assert.deepEqual(results.map((r) => r.success), [false, false, true, false]);
  assert.match(results[1].error, /asianOddsReportGenerator.js.*HTTP 429/);
  assert.match(results[3].error, /积分失败/);
});

test('对位失败记入双方，仅影响本场比赛', (t) => {
  t.mock.method(console, 'table', () => {});
  const results = generateBatch(targets, (match, script, flag) => {
    if (script === 'leagueLineupMatchups.js' && match.teamSerial === '88') throw new Error(flag);
  });
  assert.deepEqual(results.map((r) => r.success), [false, false, true, true]);
  for (const result of results.slice(0, 2)) assert.match(result.error, /leagueLineupMatchups.js.*--match-time/);
});

test('主报告失败时跳过该场追加步骤，不影响下一场', (t) => {
  t.mock.method(console, 'table', () => {});
  const calls = [];
  const results = generateBatch(targets, (match, script) => {
    calls.push(script);
    if (match.teamSerial === '88') throw new Error('主报告失败');
  });
  assert.equal(calls.length, 20);
  assert.deepEqual(results.map((r) => r.success), [false, false, true, true]);
});
