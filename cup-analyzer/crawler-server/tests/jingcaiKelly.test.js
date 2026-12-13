const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const iconv = require('iconv-lite');
const { dataUrl, officialRecord, parseInitial, checkKelly, requestTitan } = require('../utils/jingcaiKelly');
const { parseTime, dateWindow, renderReport, run } = require('../processors/jingcai');

const match = { id: 3018897, homeId: '160', awayId: '151', home: '汉堡', away: '沙尔克04',
  time: parseTime('2026-12-12 03:30'), slug: 'bundesliga', number: '周五001', unlisted: false };
const list = '<script src="//1x2d.titan007.com/3018897.js?r=fixture"></script>';

function script(row = '1129|163879151|Lottery Official') {
  const fields = row.split('|');
  while (fields.length < 27) fields.push('');
  return `var ScheduleID=3018897; var hometeamID=160; var guestteamID=151;
    var MatchTime="2026,12-1,11,19,30,00"; var game=Array(${JSON.stringify(fields.join('|'))});`;
}

function detail(values = ['0.91', '0.88', '0.84']) {
  const row = (kelly, time) => `<tr>${['2.20', '3.25', '2.65', '39.89%', '27%', '33.11%', '87.75%',
    ...kelly, time].map((value) => `<td>${value}</td>`).join('')}</tr>`;
  return `<html><head><title>汉堡VS沙尔克04</title></head><body>竞彩官*<span id="odds"><table>
    <tr><td>汉堡</td><td>和局</td><td>沙尔克04</td><td>主胜率</td><td>和率</td><td>客胜率</td>
    <td>返还率</td><td colspan="3">凯利指数</td><td>变化时间</td></tr>
    ${row(['0.80', '0.88', '1.00'], '12-11 12:53')}
    ${row(values, '12-10 13:34<font>(初盘)</font>')}</table></span></body></html>`;
}

test('从实际脚本引用提取URL并保留查询参数，拒绝缺失、重复及错场', () => {
  assert.equal(dataUrl(list, match), 'https://1x2d.titan007.com/3018897.js?r=fixture');
  for (const source of ['登录', list + list, list.replace('3018897', '1'), list.replace('1x2d.titan007.com', 'example.com')]) {
    assert.throws(() => dataUrl(source, match));
  }
});

test('解析官方赔率ID并核对比赛、主客队及UTC开球时间，不执行脚本', () => {
  assert.equal(officialRecord(script(), match), '163879151');
  for (const source of [script().replace('ScheduleID=3018897', 'ScheduleID=1'),
    script().replace('hometeamID=160', 'hometeamID=151'), script().replace('19,30', '18,30'),
    script().replace('1129|', '80|'), script().replace('163879151|', 'invalid|'),
    script().replace('Lottery Official', 'Other'), script().replace('Array(', 'Array(process.exit(),')]) {
    assert.throws(() => officialRecord(source, match));
  }
  const duplicate = script().replace(/Array\((.*)\);/, 'Array($1,$1);');
  assert.throws(() => officialRecord(duplicate, match), /重复/);
});

test('只用标注初盘的一行，汉堡最新主胜0.80不能令初盘命中', () => {
  assert.deepEqual(parseInitial(detail(), match), {
    win: '0.91', draw: '0.88', lose: '0.84', initialTime: '12-10 13:34', hits: [],
  });
  for (const [values, hits] of [[['0.80', '0.88', '0.84'], ['主胜']],
    [['0.84', '0.83', '0.84'], ['平局']], [['0.84', '0.84', '0.83'], ['客胜']],
    [['0.83', '0.80', '0.83'], ['主胜', '平局', '客胜']]]) {
    assert.deepEqual(parseInitial(detail(values), match).hits, hits);
  }
});

test('缺项、空值、无效数值、初盘重复或缺失、错场和登录页均明确失败', () => {
  for (const source of ['<title>登录</title>', detail().replace('(初盘)', ''),
    detail().replace('12-11 12:53', '12-11 12:53(初盘)'), detail().replace('汉堡VS沙尔克04', '沙尔克04VS汉堡'),
    detail().replace('<td>0.91</td>', ''), ...['', 'NaN', '0.00', '-0.10', 'Infinity'].map((value) => detail([value, '0.88', '0.84']))]) {
    assert.throws(() => parseInitial(source, match));
  }
});

test('顺序请求、传递Cookie和Referer；失败继续，未列出比赛不请求', async () => {
  const calls = [];
  const result = await checkKelly([{ ...match, id: 1 }, match, { ...match, id: 2, unlisted: true }], {
    readCookie: () => 'fixture-cookie', request: async (url, options) => {
      calls.push(url);
      assert.equal(options.cookie, 'fixture-cookie');
      assert.equal(options.timeout, 20000);
      assert.match(options.referer, /oddslist/);
      if (url.includes('/1.htm')) throw new Error('球探凯利 HTTP 500');
      if (url.includes('oddslist')) return list;
      if (url.includes('1x2d')) return script();
      return detail(['0.83', '0.88', '0.84']);
    },
  });
  assert.equal(calls.length, 4);
  assert.equal(result.target, 2);
  assert.equal(result.checked, 1);
  assert.equal(result.failed, 1);
  assert.equal(result.complete, false);
  assert.deepEqual(result.anomalies[0].hits, ['主胜']);
  assert.match(result.anomalies[0].url, /id=163879151&sid=3018897&cid=1129/);
  assert.match(result.issues[0], /HTTP 500/);
});

test('Cookie不可用时不请求，不把失败标成无命中；无目标不读取Cookie', async () => {
  const result = await checkKelly([match], { readCookie: () => { throw new Error('Cookie缺失'); },
    request: () => assert.fail('不能请求') });
  assert.equal(result.failed, 1);
  assert.equal(result.complete, false);
  assert.match(result.issues[0], /Cookie缺失/);
  const empty = await checkKelly([], { readCookie: () => assert.fail('不能读取') });
  assert.equal(empty.complete, true);
  assert.equal(empty.target, 0);
});

test('请求按声明解码，HTTP失败及站外地址拒绝，禁止重定向', async () => {
  const original = global.fetch;
  try {
    for (const encoding of ['utf-8', 'gb2312']) {
      global.fetch = async (url, options) => {
        assert.equal(options.redirect, 'error');
        assert.equal(options.headers.Cookie, 'fixture');
        return new Response(iconv.encode('竞彩官方', encoding), { headers: { 'content-type': `text/html; charset=${encoding}` } });
      };
      assert.equal(await requestTitan('https://1x2.titan007.com/', { cookie: 'fixture', referer: '', timeout: 20000 }), '竞彩官方');
    }
    global.fetch = async () => new Response('错误', { status: 500 });
    await assert.rejects(requestTitan('https://1x2.titan007.com/', { cookie: 'fixture', timeout: 20000 }), /HTTP 500/);
    await assert.rejects(requestTitan('https://example.com/', { cookie: 'fixture', timeout: 20000 }), /地址无效/);
  } finally {
    global.fetch = original;
  }
});

test('报告保留两位小数和全部命中项，不完整时不会宣称无命中', () => {
  const options = { ...dateWindow('20261211'), leagues: ['bundesliga'] };
  const kelly = { fetchedAt: match.time, target: 2, checked: 1, failed: 1, complete: false,
    anomalies: [{ ...match, ...parseInitial(detail(['0.80', '0.83', '0.84']), match), url: 'https://1x2.titan007.com/OddsHistory.aspx?id=1' }] };
  const report = renderReport(options, [{ slug: 'bundesliga', season: '2026-2027' }], { updated: '时间' },
    { results: [], issues: ['抓取失败'] }, match.time, undefined, kelly);
  assert.match(report, /0.80 \| 0.83 \| 0.84 \| 主胜、平局/);
  assert.match(report, /目标 2 场；成功 1 场；失败 1 场/);
  const incomplete = renderReport(options, [], { updated: '时间' }, { results: [], issues: [] },
    match.time, undefined, { ...kelly, anomalies: [] });
  assert.match(incomplete, /检查未完成，无法确认是否存在初盘凯利命中/);
});

test('run返回凯利结果并合并问题，生成报告时保持原有竞彩分类', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'jingcai-kelly-'));
  const pool = { poolCode: 'HAD', cbtValue: 1, cbtSingle: 1, cbtAllUp: 1 };
  const data = { errorCode: 0, value: { lastUpdateTime: '2026-12-11 12:00', totalCount: 1,
    matchInfoList: [{ businessDate: '2026-12-11', subMatchList: [{ matchId: 1, leagueId: '37',
      matchDate: '2026-12-12', matchTime: '03:30', homeTeamAllName: '汉堡', awayTeamAllName: '沙尔克04',
      matchNumStr: '周五001', sellStatus: '1', poolList: [pool] }] }] } };
  try {
    const result = await run(['--date', '20261211', '--leagues', 'bundesliga'], {
      outputDir: directory, clock: () => parseTime('2026-12-11 12:00'), request: async () => ({ data }),
      requestOkooo: async () => { throw new Error('澳客离线'); }, readTitanCookie: () => 'fixture',
      requestTitan: async () => { throw new Error('球探凯利 HTTP 500'); },
    });
    assert.equal(result.kelly.failed, 1);
    assert.ok(result.issues.some((issue) => issue.includes('HTTP 500')));
    assert.equal(result.results[0].had.single, true);
    const report = fs.readFileSync(result.file, 'utf8');
    assert.match(report, /结果不完整/);
    assert.match(report, /竞彩官方初盘凯利 ≤ 0.83/);
  } finally {
    fs.rmSync(directory, { recursive: true });
  }
});
