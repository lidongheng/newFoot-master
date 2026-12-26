const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseOptions, resolveMatch, run } = require('../crawlers/teamNewsCrawler');
const { fetchTeamNews } = require('../api/dongqiudiTeamNews');

const args = ['--league', 'demo', '--round', '3', '--team', '乙', '--side', 'both',
  '--match-time', '2026-12-21 00:30:00'];
const now = Date.parse('2026-03-09T01:23:45.678-04:00');
const end = Date.parse('2026-03-09T05:23:00Z') / 1000;
const startArg = ['--start', '2026-03-09 12:01:03'];
const endArg = ['--end', '2026-03-09 12:02:04'];

test('四种时间组合，默认截到分钟，跨夏令时仍为 48 小时', () => {
  const start = end - 4917;
  const until = end - 4856;
  for (const [extra, from, to] of [
    [[], end - 172800, end], [startArg, start, end],
    [endArg, until - 172800, until], [[...startArg, ...endArg], start, until],
  ]) {
    const options = parseOptions([...args, ...extra], now);
    assert.deepEqual([options.start, options.end], [from, to]);
  }
});

test('缺失、重复、未知、非法时间和反向时段均拒绝', () => {
  assert.throws(() => parseOptions(args.slice(2)));
  for (const extra of [['--team', '甲'], ['--unknown', '1'], ['--start', '2026-02-30 00:00:00'],
    ['--start', '2026-03-09 13:23:01'], ['--end', '']]) {
    assert.throws(() => parseOptions([...args, ...extra], now));
  }
});

const window = { start: 100, end: 200 };
const cursor = n => 'https://api.dongqiudi.com/v3/archive/app/channel/feeds?id=1&type=team&after=' + n;
const article = (id, time) => ({ id, show_time: time, title: '标题' + id });
const response = (articles, next) => ({ ok: true, json: async () => ({ code: 0, data: { articles, next } }) });

test('跨页、空页、乱序、首尾秒、同秒排序和正文去重', async () => {
  const item = { ...article(2, 200), description: '标题2', talk: { content: '正文' } };
  const pages = [
    response([article(9, 201), article(8, 50), item], cursor(99)),
    response([], cursor(98)),
    response([item, article(3, 200), article(1, 100)], cursor(97)),
    response([article(7, 99)], cursor(96)),
  ];
  const result = await fetchTeamNews('1', window, async () => pages.shift());
  assert.equal(result.pages, 4);
  assert.deepEqual(result.articles.map(row => row.id), [3, 2, 1]);
  assert.deepEqual(result.articles[1].content, ['标题2', '正文']);
});

test('拒绝跨队、跨域、循环、冲突、超时和业务错误', async () => {
  for (const next of [cursor(1).replace('id=1', 'id=2'), cursor(1).replace('api.', 'other.'), cursor(0), cursor(1)]) {
    await assert.rejects(fetchTeamNews('1', window, async () => response([], next)), /分页/);
  }
  await assert.rejects(fetchTeamNews('1', window, async () => response([article(1, 100), article(1, 101)], '')), /冲突/);
  await assert.rejects(fetchTeamNews('1', window, async () => { throw new Error('超时'); }), /超时/);
  await assert.rejects(fetchTeamNews('1', window, async () => ({ ok: true, json: async () => ({ code: 2 }) })), /业务/);
});

test('第 50 页完整结束才允许输出', async () => {
  let count = 0;
  const result = await fetchTeamNews('1', window, async () => response([], ++count === 50 ? '' : cursor(count)));
  assert.equal(result.pages, 50);
  await assert.rejects(fetchTeamNews('1', window, async () => response([], cursor(++count))), /50 页/);
});

test('按轮次和主客队名定位，单队覆盖、失败隔离、无新闻 JSON', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'team-news-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const data = path.join(root, 'data');
  fs.mkdirSync(data);
  const file = path.join(data, 'schedule.js');
  fs.writeFileSync(file, "var arrLeague=[5,0,0,0,'2026-2027']; var arrTeam=[[1,'甲',0,'A'],[2,'乙',0,'B']];" +
    "jh.R_3=[[7,5,0,'2026-12-21 00:30',1,2]]; jh.R_4=jh.R_3;");
  const team = { 11: { qiutanSerial: '1' }, 22: { qiutanSerial: '2' } };
  fs.writeFileSync(path.join(data, 'config.json'), JSON.stringify({ team }));
  const league = { type: 'league', cupSerial: 5, paths: { cupAnalyzer: root, cupScheduleData: file } };
  const options = parseOptions(args, now);
  const match = resolveMatch(options, league);
  assert.equal(resolveMatch({ ...options, team: '甲' }, league).markdownPath, match.markdownPath);
  for (const change of [{ team: '丙' }, { round: '2' }, { 'match-time': '2026-12-21 00:31:00' }]) {
    assert.throws(() => resolveMatch({ ...options, ...change }, league));
  }
  const home = path.join(match.directory, '甲vs乙-home-news.md');
  const away = path.join(match.directory, '甲vs乙-away-news.md');
  const read = name => fs.readFileSync(name, 'utf8');
  await run(options, league, async (id, range) => {
    assert.equal(range.end, end);
    return { pages: 1, articles: [{ time: end, id: 1, content: ['动态' + id] }] };
  });
  assert.match(read(home), /动态11/);
  const previous = read(away);
  assert.match(previous, /动态22/);
  fs.writeFileSync(match.jsonPath, 'json');
  fs.writeFileSync(match.markdownPath, 'md');
  await run({ ...options, side: 'home' }, league, async () => ({ pages: 1, articles: [] }));
  assert.match(read(home), /无动态/);
  assert.doesNotMatch(read(home), /动态11/);
  assert.equal(read(away), previous);
  delete team[22];
  fs.writeFileSync(path.join(data, 'config.json'), JSON.stringify({ team }));
  await assert.rejects(run(options, league, async () => ({ pages: 1, articles: [] })), /映射/);
  assert.equal(read(away), previous);
  assert.equal(read(match.jsonPath), 'json');
  assert.equal(read(match.markdownPath), 'md');
  assert.equal(fs.readdirSync(match.directory).length, 4);
});

test('未传 --league 时读取 CUP_ANALYZER_CUP，processors 入口复用同一命令', () => {
  const processor = require('../processors/teamNewsCrawler');
  const previous = process.env.CUP_ANALYZER_CUP;
  const base = ['--round', '17', '--team', '阿森纳', '--match-time', '2026-12-28 03:00:00', '--side', 'both'];
  try {
    process.env.CUP_ANALYZER_CUP = 'epl';
    const options = parseOptions(base, now);
    assert.equal(options.league, 'epl');
    assert.equal(options.team, '阿森纳');
    assert.equal(options.side, 'both');
    assert.equal(options.start, end - 172800);
    assert.equal(options.end, end);
    assert.equal(processor.parseOptions, parseOptions);
    assert.equal(typeof processor.main, 'function');

    process.env.CUP_ANALYZER_CUP = 'serieA';
    assert.equal(parseOptions(['--league', 'epl', ...base], now).league, 'epl');
    delete process.env.CUP_ANALYZER_CUP;
    assert.throws(() => parseOptions(base, now), /--league/);
  } finally {
    if (previous === undefined) delete process.env.CUP_ANALYZER_CUP;
    else process.env.CUP_ANALYZER_CUP = previous;
  }
});
