'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { cups } = require('../config');
const { readSchedule } = require('../utils/teamAgent');
const { resolveMatchInCompetition, reportContext } = require('../utils/reportMatchResolver');
const { updateMatchups } = require('../processors/leagueLineupMatchups');
const { renderMarkdown } = require('../processors/preMatchReportGenerator');
const { generateBatch, processorArgs } = require('../config/batchCupPreMatchReportGenerator');
const news = require('../crawlers/teamNewsCrawler');

function fixture(slug) {
  const cup = cups[slug];
  const schedule = readSchedule(cup);
  const stage = Object.keys(schedule.rounds).find((key) => key.startsWith('G'));
  const row = schedule.rounds[stage][0];
  const matchTime = row[3].length === 16 ? row[3] + ':00' : row[3];
  return resolveMatchInCompetition(slug, String(row[4]), matchTime);
}

for (const slug of ['championsLeague', 'uefaConferenceLeague']) {
  test(slug + ' 新闻按比赛阶段输出到临时目录，拒绝错误阶段和球队', async (t) => {
    const match = fixture(slug);
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cup-news-'));
    t.after(() => fs.rmSync(root, { recursive: true }));
    fs.mkdirSync(path.join(root, 'data'));
    const cup = match.league;
    fs.copyFileSync(path.join(cup.paths.cupAnalyzer, 'data', 'config.json'), path.join(root, 'data', 'config.json'));
    const league = { ...cup, paths: { ...cup.paths, cupAnalyzer: root } };
    const options = news.parseOptions(processorArgs(match, 'teamNewsCrawler.js').slice(1));
    const context = reportContext({ ...match, league });
    assert.equal(news.resolveMatch(options, league).markdownPath, context.markdownPath);
    assert.throws(() => news.resolveMatch({ ...options, round: 'G0' }, league), /阶段/);
    assert.throws(() => news.resolveMatch({ ...options, team: '不存在的球队' }, league), /队名/);
    const ids = new Set();
    await news.run(options, league, async (id) => {
      ids.add(id);
      return { pages: 1, articles: [{ id, time: options.end, content: ['模拟新闻'] }] };
    });
    assert.equal(ids.size, 2);
    for (const side of ['home', 'away']) {
      const file = context.markdownPath.replace(/\.md$/, '-' + side + '-news.md');
      const md = fs.readFileSync(file, 'utf8');
      assert.ok(md.includes('阶段：' + match.round));
      assert.ok(md.includes('模拟新闻'));
    }
    assert.equal(fs.existsSync(context.jsonPath), false);
  });

  test(slug + ' 批处理去重，新闻失败仍执行双方对比和对位', (t) => {
    t.mock.method(console, 'table', () => {});
    const match = fixture(slug);
    const items = [match.homeId, match.awayId, match.homeId].map((id) => ({
      leagueSlug: slug, leagueSerial: match.league.cupSerial, season: match.scheduleSeason,
      teamSerial: String(id), matchTime: match.matchTime,
    }));
    const calls = [];
    const results = generateBatch(items, (game, steps) => {
      for (const [name] of steps) {
        calls.push([name, game.teamSerial]);
        if (name === 'teamNewsCrawler.js') throw new Error('模拟新闻失败');
      }
    });
    assert.equal(results.length, 2);
    assert.ok(results.every((row) => !row.success && row.error.includes('模拟新闻失败')));
    assert.equal(calls.filter(([name]) => name === 'teamNewsCrawler.js').length, 1);
    assert.deepEqual(calls.slice(-3), [
      ['leaguePlayerComparison.js', String(match.homeId)],
      ['leaguePlayerComparison.js', String(match.awayId)],
      ['leagueLineupMatchups.js', String(match.homeId)],
    ]);
  });
}

test('杯赛首发只提供号码与位置，资料取自各自联赛，缺一侧时清除旧对位', () => {
  function team(name, position, league) {
    const cup = '9-杯赛资料(1场，' + position + ')';
    const detail = '9-' + name + '(10场，CM，80，法国，25岁，100万)';
    return {
      name, sections: { predictedLineup: cup, roster: cup },
      playerComparisonSource: { league, season: '2026-2027' },
      playerComparison: [{ title: '传球次数', players: [{ detail, total: 20, appearances: 10 }] }],
    };
  }
  const report = { leagueSlug: 'championsLeague', round: 'G29090A',
    homeTeam: team('甲', 'ST', 'epl'), awayTeam: team('乙', 'CB', 'serieA') };
  updateMatchups(report);
  assert.equal(report.lineupMatchups.length, 1);
  assert.match(report.lineupMatchups[0].home[0], /甲\(10场/);
  assert.match(report.lineupMatchups[0].away[0], /乙\(10场/);
  assert.match(renderMarkdown(report), /同位置球员对比[\s\S]+双方对位的比拼/);
  delete report.awayTeam.playerComparisonSource;
  updateMatchups(report);
  assert.ok(!Object.hasOwn(report, 'lineupMatchups'));
  const single = renderMarkdown(report);
  assert.match(single, /国内联赛来源：epl/);
  assert.doesNotMatch(single, /serieA|双方对位的比拼/);
  delete report.homeTeam.playerComparisonSource;
  assert.doesNotMatch(renderMarkdown(report), /同位置球员对比|双方对位的比拼/);
});
