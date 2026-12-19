'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { selectWindow, renderSchedule } = require('../src/intenseSchdule');

function schedule(days, index) {
  const games = days.map((day, i) => ({
    startTime: '2026-01-' + String(day).padStart(2, '0') + ' 20:00:00',
    matchId: String(i + 1), competitionName: '杯赛', homeTeamName: '甲', awayTeamName: '乙',
  }));
  return { recentMatches: games.slice(0, index), currentMatch: games[index], matches: games.slice(index + 1) };
}

test('首尾都计入，各组按上限和指定顺序选择', () => {
  for (const [days, group] of [
    [[1, 4, 6, 10], 0], [[1, 4, 7, 10], 1], [[1, 4, 7], 2], [[1, 4, 8, 11], 3],
  ]) {
    assert.equal(selectWindow(schedule(days, 1)).group, group);
  }
  assert.equal(selectWindow(schedule([1, 5, 9, 12], 1)), undefined);
});

test('本场可在首中末，排除纯历史或纯未来的密集赛程', () => {
  for (const index of [0, 1, 2]) {
    const window = selectWindow(schedule([1, 3, 5], index));
    assert.equal(window.days, 5);
    assert.ok(window.games[index].current);
  }
  assert.equal(selectWindow(schedule([1, 3, 5, 16, 26, 28, 30], 3)), undefined);
});

test('同一组先选天数最少的，再选最早开始的', () => {
  const shorter = selectWindow(schedule([1, 4, 6, 8], 2));
  assert.equal(shorter.days, 5);
  assert.equal(shorter.games[0].matchId, '2');
  const earlier = selectWindow(schedule([1, 3, 6, 8], 1));
  assert.equal(earlier.games[0].matchId, '1');
});

test('UTC 跨年换日后计算自然日，只有本场整行加粗', () => {
  const input = schedule([1, 3, 6], 1);
  input.recentMatches[0].startTime = '2026-01-01 07:59:00';
  const window = selectWindow(input);
  assert.equal(window.days, 7);
  const md = renderSchedule({ rounds: [], teams: [{ ...window, team: '甲', leagueName: '联赛' }], missing: [] });
  assert.ok(md.includes('2025-12-31 23:59'));
  assert.ok(md.includes('| **2026-01-03 12:00** | **杯赛** | **甲 vs 乙（本场）** |'));
  assert.equal(md.match(/（本场）/g).length, 1);
});

test('不使用重复比赛和无效日期拼出密集赛程', () => {
  const input = schedule([1, 3, 5], 1);
  input.matches.push(input.currentMatch);
  assert.throws(() => selectWindow(input), /重复/);
  assert.throws(() => selectWindow(schedule([1, 3, 32], 1)), /日期无效/);
});
