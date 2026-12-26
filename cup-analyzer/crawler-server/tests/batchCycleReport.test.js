const test = require('node:test');
const assert = require('node:assert/strict');
const { targets } = require('../config/batchTeamProfileUpdater');
const { generateBatch, collectFixtures, cycleEnvironment } = require('../config/batchCycleReportGenerator');
const { resolveMatchInCompetition } = require('../utils/reportMatchResolver');

function uniqueMatchIds(items) {
  return new Set(items.map((target) => {
    const match = resolveMatchInCompetition(target.leagueSlug, target.teamSerial, target.matchTime);
    return `${match.leagueSlug}:${match.matchId}`;
  }));
}

test('同场主客两条 target 去重，并给周期报告注入当场 squadTarget', async (t) => {
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'table', () => {});
  const first = targets[0];
  const firstId = resolveMatchInCompetition(first.leagueSlug, first.teamSerial, first.matchTime).matchId;
  const partner = targets.find((target) => target !== first &&
    resolveMatchInCompetition(target.leagueSlug, target.teamSerial, target.matchTime).matchId === firstId);
  assert.ok(partner, 'targets 中应有同场的另一支球队');

  const items = [first, partner, first];
  const { fixtures, errors } = collectFixtures(items);
  assert.deepEqual(errors, []);
  assert.equal(fixtures.length, 1);
  const [fixture] = fixtures;
  assert.equal(fixture.matchId, firstId);
  assert.equal(fixture.squadTarget.matchSerial, String(firstId));
  assert.equal(fixture.squadTarget.roundSerial, first.roundSerial);
  assert.equal(fixture.squadTarget.leagueSlug, first.leagueSlug);
  const [start, end] = first.season.split('-');
  assert.equal(fixture.season, end ? `${start.slice(2)}-${end.slice(2)}` : first.season);
  assert.equal(fixture.squadTarget.season, fixture.season);
  assert.deepEqual(fixture.teams, [first.teamSerial, partner.teamSerial]);

  const env = cycleEnvironment(fixture, { NODE_OPTIONS: '--max-old-space-size=512', KEEP: 'yes' });
  assert.equal(env.CUP_ANALYZER_CUP, first.leagueSlug);
  assert.equal(env.KEEP, 'yes');
  assert.match(env.NODE_OPTIONS, /--max-old-space-size=512/);
  assert.match(env.NODE_OPTIONS, /--require ".*batchTeamProfileUpdater\.js"/);
  assert.deepEqual(JSON.parse(env.CUP_ANALYZER_BATCH_SQUAD_TARGET), fixture.squadTarget);

  const calls = [];
  const results = await generateBatch(items, async (target) => {
    calls.push(target.matchId);
    assert.equal(target.matchId, firstId);
  });
  assert.deepEqual(calls, [firstId]);
  assert.equal(results.length, 1);
  assert.equal(results[0].success, true);
});

test('全部 targets 按唯一比赛逐场执行', async (t) => {
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'table', () => {});
  const expected = uniqueMatchIds(targets);
  const calls = [];
  const results = await generateBatch(targets, async (fixture) => {
    calls.push(fixture.matchId);
  });
  assert.equal(calls.length, expected.size);
  assert.equal(results.length, expected.size);
  assert.ok(results.every((result) => result.success));
  assert.ok(new Set(calls).size === calls.length);
});

test('单场失败继续后续场次，配置解析失败单独记录', async (t) => {
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'table', () => {});
  t.mock.method(console, 'error', () => {});
  const first = targets[0];
  const firstId = resolveMatchInCompetition(first.leagueSlug, first.teamSerial, first.matchTime).matchId;
  const partner = targets.find((target) => target !== first &&
    resolveMatchInCompetition(target.leagueSlug, target.teamSerial, target.matchTime).matchId === firstId);
  const next = targets.find((target) => {
    const id = resolveMatchInCompetition(target.leagueSlug, target.teamSerial, target.matchTime).matchId;
    return id !== firstId;
  });
  const calls = [];
  const results = await generateBatch([first, partner, next], async (fixture) => {
    calls.push(fixture.matchId);
    if (calls.length === 1) throw new Error('模拟失败');
  });
  assert.equal(calls.length, 2);
  assert.equal(results.length, 2);
  assert.equal(results[0].success, false);
  assert.match(results[0].error, /模拟失败/);
  assert.equal(results[1].success, true);

  const invalid = { ...first, teamSerial: '99999999' };
  const bad = await generateBatch([invalid, first, partner], async () => {});
  assert.equal(bad.length, 2);
  assert.ok(bad.some((result) => result.success === false && /匹配到 0 场/.test(result.error)));
  assert.ok(bad.some((result) => result.success === true));
});
