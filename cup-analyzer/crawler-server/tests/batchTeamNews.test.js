const test = require('node:test');
const assert = require('node:assert/strict');
const { targets } = require('../config/batchTeamProfileUpdater');
const { generateBatch, newsArgs, newsEnvironment } = require('../config/batchTeamNewsCrawler');
const { collectFixtures } = require('../config/batchCycleReportGenerator');
const { parseOptions } = require('../crawlers/teamNewsCrawler');

test('全部 targets 按比赛去重，命令使用赛事环境变量和默认 48 小时', async (t) => {
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'table', () => {});
  const fixtures = collectFixtures(targets).fixtures;
  const calls = [];
  const results = await generateBatch(targets, async (fixture) => calls.push(fixture));
  assert.equal(calls.length, fixtures.length);
  assert.equal(new Set(calls.map((fixture) => fixture.matchId)).size, calls.length);
  assert.ok(results.every((result) => result.success));

  for (const fixture of calls) {
    const args = newsArgs(fixture);
    assert.equal(args[0], 'processors/teamNewsCrawler.js');
    assert.equal(args[args.indexOf('--round') + 1], String(fixture.roundSerial));
    assert.equal(args[args.indexOf('--team') + 1], fixture.squadTarget.teamChineseName);
    assert.equal(args[args.indexOf('--match-time') + 1], fixture.squadTarget.matchTime);
    assert.equal(args[args.indexOf('--side') + 1], 'both');
    assert.ok(!args.includes('--league'));
    assert.ok(!args.includes('--start'));
    assert.ok(!args.includes('--end'));
    const env = newsEnvironment(fixture, { KEEP: 'yes' });
    assert.equal(env.CUP_ANALYZER_CUP, fixture.leagueSlug);
    assert.equal(env.KEEP, 'yes');
  }

  const previous = process.env.CUP_ANALYZER_CUP;
  try {
    process.env.CUP_ANALYZER_CUP = fixtures[0].leagueSlug;
    const now = Date.parse('2026-12-26T09:00:00Z');
    const options = parseOptions(newsArgs(fixtures[0]).slice(1), now);
    assert.equal(options.league, fixtures[0].leagueSlug);
    assert.equal(options.side, 'both');
    assert.equal(options.end, Math.floor(now / 60000) * 60);
    assert.equal(options.start, options.end - 172800);
  } finally {
    if (previous === undefined) delete process.env.CUP_ANALYZER_CUP;
    else process.env.CUP_ANALYZER_CUP = previous;
  }
});

test('单场新闻失败不影响后续比赛', async (t) => {
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'table', () => {});
  t.mock.method(console, 'error', () => {});
  const expected = collectFixtures(targets).fixtures.length;
  let calls = 0;
  const results = await generateBatch(targets, async () => {
    calls++;
    if (calls === 1) throw new Error('模拟失败');
  });
  assert.equal(calls, expected);
  assert.equal(results.length, expected);
  assert.equal(results[0].success, false);
  assert.match(results[0].error, /模拟失败/);
  assert.ok(results.slice(1).every((result) => result.success));
});
