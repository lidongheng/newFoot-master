'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { recordMatch, renderPlate } = require('../src/specificPlate');

function history(form, isHome) {
  const scores = { 胜: '2-0', 平: '1-1', 负: '0-2' };
  return [...form].map((result, index) => ({
    league: index === 1 ? '杯赛' : '联赛',
    isHome,
    score: isHome ? scores[result] : scores[result].split('-').reverse().join('-'),
  }));
}

function fixture(line, home, away) {
  return {
    asianOdds: { companies: [{ name: 'Crown', companyId: '3', initial: { line }, current: { line: 0 } }] },
    matchStatistics: { homeTeamMatches: history(home, true), awayTeamMatches: history(away, false) },
  };
}

function check(report) {
  const matches = [];
  const missing = [];
  recordMatch(report, {}, matches, missing);
  return { matches, missing };
}

test('六组条件均可由任意一侧单独命中，客队按客场比分判断', () => {
  for (const [id, line, home, away] of [
    ['①', 0, '平负平', '负负平'], ['②', 1, '负平负', '胜胜胜'],
    ['③', -1, '平胜平', '负平负'], ['④', 0, '胜胜胜', '胜胜胜'],
    ['⑤', 1, '胜胜胜', '平平负'], ['⑥', -1, '负负负', '胜胜胜'],
  ]) {
    for (const report of [fixture(line, home, '胜平负'), fixture(line, '负平胜', away)]) {
      assert.deepEqual(check(report).matches.map((row) => row.hits), [[id]]);
    }
  }
});

test('跨赛事跳过相反场地，合并多个命中并在首次中断处停止', () => {
  const report = fixture(0, '胜胜胜胜平', '平负负胜');
  report.matchStatistics.homeTeamMatches.splice(1, 0, ...history('负', false));
  report.matchStatistics.awayTeamMatches.splice(2, 0, ...history('胜', true));
  const { matches } = check(report);
  assert.equal(matches.length, 1);
  assert.deepEqual(matches[0].hits, ['①', '④']);
  assert.match(matches[0].homeForm, /4 场连胜/);
  assert.match(matches[0].awayForm, /3 场不胜/);
});

test('反向投注合并一致方向，冲突时跳过，盘口按所选球队展示', () => {
  function render(line, home, away) {
    const result = check(fixture(line, home, away));
    Object.assign(result.matches[0], { home: 'AC米兰', away: '科莫' });
    return renderPlate({ rounds: [], ...result });
  }
  assert.match(render(0, '胜胜胜', '平负负'), /科莫 0/);
  assert.match(render(0, '胜胜胜', '胜胜胜'), /方向冲突，跳过/);
  assert.match(render(1, '平负负', '胜胜胜'), /AC米兰 -1/);
  assert.match(render(-1, '平胜平', '平负负'), /科莫 -1/);
  assert.match(render(1, '胜胜胜', '平负负'), /科莫 \+1/);
  assert.match(render(-1, '负负负', '胜胜胜'), /AC米兰 \+1/);
});

test('第⑥组遇平局即中断，不能跳过近期比赛或把两场算成三场', () => {
  assert.equal(check(fixture(-1, '负负平负负负', '胜胜平胜胜胜')).matches.length, 0);
  const { matches, missing } = check(fixture(-1, '负负', '胜胜胜'));
  assert.match(matches[0].awayForm, /至少3 场连胜/);
  assert.equal(missing.length, 1);
  assert.equal(check(fixture(-1, '负负', '胜胜')).matches.length, 0);
});

test('只接受唯一 Crown 初盘，不混用即时盘和相邻盘口', () => {
  for (const line of [0.25, -0.75, 1.25, -1.25]) {
    assert.equal(check(fixture(line, '胜胜胜', '胜胜胜')).matches.length, 0);
  }
  for (const line of [null, undefined]) {
    assert.equal(check(fixture(line, '胜胜胜', '胜胜胜')).missing.length, 1);
  }
  const report = fixture(0, '胜胜胜', '胜胜胜');
  report.asianOdds.companies.push(report.asianOdds.companies[0]);
  assert.equal(check(report).missing.length, 1);
  delete report.asianOdds;
  assert.equal(check(report).missing.length, 1);
});
