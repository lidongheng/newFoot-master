const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const iconv = require('iconv-lite');
const { dateWindow, parseTime, parseOkooo, checkHandicaps, renderReport, run, loadLeague } = require('../processors/jingcai');

const options = { ...dateWindow('20261206'), leagues: ['serieA'] };
const time = parseTime('2026-12-07 03:45');
const now = parseTime('2026-12-06 12:00');

function html(handicap = '-2', kickoff = '2026-12-07 03:45:00', number = '周日020') {
  return `<div class='touzhu_1' data-mid='1328196' data-rq='${handicap}' data-ordercn='${number}'>
    <div class='liansai'><a class='saiming' href='//www.okooo.com/soccer/league/23/'>意甲</a>
    <div class='shijian' title='比赛时间:${kickoff}'>23:00</div></div></div>`;
}

function parse(source) {
  return parseOkooo(iconv.encode(source, 'gb18030'), options);
}

function local(asianHandicap) {
  return { id: 2993885, slug: 'serieA', time, home: 'AC米兰', away: '帕尔马', number: '周日020',
    asianHandicap, unlisted: false };
}

test('GB18030解码、赛事与完整开球时间解析，排除窗口外比赛', () => {
  const rows = parse(html());
  assert.deepEqual(rows, [{ slug: 'serieA', time, number: '周日020', handicap: -2 }]);
  assert.equal(parse(html('-2', '2026-12-07 11:00:00')).length, 0);
  assert.equal(parse(html('-2', '2026-12-06 11:00:00')).length, 1);
  assert.equal(parseOkooo(iconv.encode(html(), 'gb18030'), { ...options, leagues: ['epl'] }).length, 0);
});

test('页面、编号、让球值及开球字段缺失时拒绝解析，不把空值转为0', () => {
  for (const source of ['<html>访问受限</html>', html('').replace("data-rq=''", ''), html(''), html('x'),
    html('1.5'), html('-2', '错误时间'), html('-2', '2026-12-07 03:45:00', ''),
    html().replace('/soccer/league/23/', '/missing/')]) {
    assert.throws(() => parse(source));
  }
  assert.equal(parse(html('0'))[0].handicap, 0);
});

test('只检查竞彩绝对值大于1，统一正负号后识别主让与客让差异', () => {
  const cases = [
    [1.75, -2, 1, 0.25], [2, -2, 0], [-1.75, 2, 1, -0.25], [-2, 2, 0],
    [0, -2, 1, 2], [2.75, -3, 1, 0.25], [0.75, -1, 0], [-0.75, 1, 0], [0.5, 0, 0],
  ];
  for (const [asian, handicap, count, difference] of cases) {
    const result = checkHandicaps([local(asian)], parse(html(String(handicap))));
    assert.equal(result.anomalies.length, count);
    assert.equal(result.complete, true);
    if (count) assert.equal(result.anomalies[0].difference, difference);
    assert.equal(result.checked, Math.abs(handicap) > 1 ? 1 : 0);
  }
});

test('缺失或无效的本地盘口列为待核对，数值0保持有效', () => {
  for (const asian of [undefined, null, '', '1.75', NaN, Infinity]) {
    const result = checkHandicaps([local(asian)], parse(html()));
    assert.equal(result.complete, false);
    assert.equal(result.anomalies.length, 0);
    assert.match(result.issues[0], /下标10/);
  }
  assert.equal(checkHandicaps([local(0)], parse(html())).checked, 1);
});

test('澳客记录缺失、重复、时间冲突或本地匹配冲突均不产生确定异常', () => {
  for (const [locals, rows] of [[ [local(1.75)], [] ], [ [local(1.75)], parse(html() + html()) ],
    [ [local(1.75)], parse(html('-2', '2026-12-07 03:30:00')) ],
    [ [local(1.75), { ...local(1.75), id: 2 }], parse(html()) ], [ [], parse(html()) ]]) {
    const result = checkHandicaps(locals, rows);
    assert.equal(result.complete, false);
    assert.equal(result.anomalies.length, 0);
    assert.ok(result.issues.length > 0);
  }
});

test('报告展示澳客来源、盘口差值；未完成时不会显示无异常', () => {
  const comparison = { results: [], issues: [] };
  const loaded = [{ slug: 'serieA', season: '2026-2027' }];
  const success = { ...checkHandicaps([local(1.75)], parse(html())), fetchedAt: now };
  const report = renderReport(options, loaded, { updated: '2026-12-06 12:00' }, comparison, now, success);
  assert.match(report, /AC米兰 \| 帕尔马 \| 周日020 \| 1.75 \| -2 \| 0.25/);
  assert.match(report, /https:\/\/www.okooo.com\/jingcai\//);
  const failure = { ...success, anomalies: [], complete: false };
  const incomplete = renderReport(options, loaded, { updated: '2026-12-06 12:00' }, comparison, now, failure);
  assert.match(incomplete, /检查未完成，无法确认/);
  assert.doesNotMatch(incomplete, /无异常/);
});

test('澳客失败或页面异常仍生成原有结果，标记整份报告不完整', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'jingcai-handicap-'));
  const pool = { cbtValue: 1, cbtSingle: 0, cbtAllUp: 1, poolCode: 'HHAD' };
  const data = { errorCode: 0, value: { lastUpdateTime: '2026-12-06 12:00', totalCount: 1,
    matchInfoList: [{ businessDate: '2026-12-06', subMatchList: [{ matchId: 1, leagueId: '40',
      matchDate: '2026-12-07', matchTime: '03:45', homeTeamAllName: 'AC米兰', awayTeamAllName: '帕尔马',
      matchNumStr: '周日020', sellStatus: '1', poolList: [pool] }] }] } };
  try {
    for (const requestOkooo of [async () => { throw new Error('timeout'); },
      async () => Buffer.from('blocked'), async () => iconv.encode(html(), 'gb18030')]) {
      const result = await run(['--date', '20261206', '--leagues', 'serieA'], {
        clock: () => now, outputDir: directory, request: async () => ({ data }), requestOkooo,
        readTitanCookie: () => { throw new Error('测试中的球探离线'); },
        // 固定比赛状态，避免历史赛程更新为完赛后破坏待开赛场景。
        load: () => ({ ...loadLeague('serieA'), data: { jh: {
          R_1: [[2993885, 34, 0, '2026-12-07 03:45', 150, 189, '', '', '', '', 1.75]],
        } } }),
      });
      const text = fs.readFileSync(result.file, 'utf8');
      const milan = result.results.find((row) => row.id === 2993885);
      assert.equal(milan.had.unavailable, true);
      assert.equal(milan.hhad.unavailable, false);
      if (!result.handicap.complete) {
        assert.match(text, /结果不完整/);
        assert.match(text, /检查未完成/);
      } else {
        assert.equal(result.handicap.anomalies[0].difference, 0.25);
      }
    }
  } finally {
    fs.rmSync(directory, { recursive: true });
  }
});
