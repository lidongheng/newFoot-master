const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseTime, parseOptions, dateWindow, loadLeague, collectMatches, parseOfficial, poolState,
  compare, renderReport, run } = require('../processors/jingcai');

function pool(code, single = 0) {
  return { poolCode: code, cbtValue: 1, cbtSingle: single, cbtAllUp: 1 };
}

function officialRow(overrides = {}) {
  return { matchId: 1, leagueId: '25', homeTeamAllName: '甲', awayTeamAllName: '乙', matchNumStr: '周日001',
    matchDate: '2026-12-06', matchTime: '22:00', sellStatus: '1', poolList: [pool('HAD'), pool('HHAD')], ...overrides };
}

function payload(rows) {
  return { errorCode: 0, value: { lastUpdateTime: '2026-12-06 08:56:30', totalCount: rows.length,
    matchInfoList: [{ businessDate: '2026-12-06', subMatchList: rows }] } };
}

function localRow(id = 1, time = '2026-12-06 22:00', status = 0) {
  return [id, 36, status, time, 1, 2, ''];
}

function league(rows = [localRow()]) {
  return { slug: 'epl', type: 'league', season: '2026-2027', data: { jh: { R_1: rows } },
    byName: new Map([['甲', '1'], ['乙', '2']]),
    byId: new Map([['1', { qiutanName: '甲本地' }], ['2', { qiutanName: '乙本地' }]]) };
}

const options = { ...dateWindow('20261206'), leagues: ['epl'] };
const now = parseTime('2026-12-06 12:00');

test('北京时间默认窗口在11点切换，独立于系统时区', () => {
  assert.equal(parseOptions([], parseTime('2026-12-06 10:59:59')).date, '2026-12-05');
  assert.equal(parseOptions([], parseTime('2026-12-06 11:00:00')).date, '2026-12-06');
  assert.equal(parseOptions([], parseTime('2027-01-01 02:00')).date, '2026-12-31');
  assert.equal(parseOptions([], parseTime('2026-12-01 10:00')).date, '2026-11-30');
  assert.deepEqual(parseOptions(['--leagues', 'serieA,epl', '--date', '20261206']).leagues, ['serieA', 'epl']);
  assert.equal(dateWindow('20240229').end, parseTime('2024-03-01 11:00'));
});

test('拒绝无效日期、参数、联赛及重复参数', () => {
  for (const args of [['--date', '20260229'], ['--date', '20261301'], ['--date', '2026-12-06'],
    ['--date'], ['--date', '20261206', '--date', '20261207'], ['--unknown', 'a'],
    ['--leagues', 'epl,epl'], ['--leagues', 'epl,'], ['--leagues', 'unknown']]) {
    assert.throws(() => parseOptions(args));
  }
  assert.throws(() => parseTime('2026-12-06 25:00'));
});

test('赛程窗口左闭右开，重复比赛去重，冲突记录报错', () => {
  const l = league([localRow(1, '2026-12-06 10:59'), localRow(2, '2026-12-06 11:00'),
    localRow(3, '2026-12-07 10:59'), localRow(4, '2026-12-07 11:00')]);
  l.data.jh.R_2 = [localRow(2, '2026-12-06 11:00')];
  assert.deepEqual(collectMatches(l, options).map((row) => row.id), [2, 3]);
  l.data.jh.R_2 = [localRow(2, '2026-12-06 12:00')];
  assert.throws(() => collectMatches(l, options), /冲突/);
});

test('杯赛递归解析两回合比赛，不把汇总数组或统计表当作比赛', () => {
  const l = league();
  l.type = 'cup';
  l.data.jh = { G1: [[1, 2, 2, 1, localRow(), localRow(2, '2026-12-07 01:00')]], S1: [[1, 2]] };
  assert.equal(collectMatches(l, options).length, 2);
});

test('四大联赛78条名称完整、唯一，与赛程球队一一对应', () => {
  let count = 0;
  for (const slug of ['epl', 'bundesliga', 'laLiga', 'serieA']) {
    const l = loadLeague(slug);
    count += l.byId.size;
    assert.equal(l.byName.size, l.byId.size);
  }
  assert.equal(count, 78);
  assert.equal(loadLeague('bundesliga').byName.get('埃尔沃斯堡'), '1076');
  assert.equal(loadLeague('laLiga').byName.get('赫塔费'), '98');
});

test('默认包含欧冠和欧协联，支持杯赛单独或与联赛组合运行', () => {
  assert.deepEqual(parseOptions([]).leagues, ['epl', 'bundesliga', 'laLiga', 'serieA', 'championsLeague', 'uefaConferenceLeague']);
  assert.deepEqual(parseOptions(['--leagues', 'uefaConferenceLeague']).leagues, ['uefaConferenceLeague']);
  assert.deepEqual(parseOptions(['--leagues', 'championsLeague']).leagues, ['championsLeague']);
  assert.deepEqual(parseOptions(['--leagues', 'epl,championsLeague']).leagues, ['epl', 'championsLeague']);
});

test('欧冠36条映射覆盖正赛球队，资格赛阶段在校验前已排除', () => {
  const l = loadLeague('championsLeague');
  assert.equal(l.byName.size, 36);
  assert.equal(l.data.arrTeam.length, 36);
  assert.equal(l.byName.get('里斯本竞技'), '466');
  assert.equal(l.byName.get('萨巴赫'), '35445');
  assert.equal(Object.hasOwn(l.data.jh, 'G28780'), false);
  assert.equal(Object.hasOwn(l.data.jh, 'G29090A'), true);
  const matches = collectMatches(l, dateWindow('20261208'));
  assert.equal(matches.length, 9);
});

test('欧冠正赛保留后续淘汰赛，排除资格赛和积分统计并递归去重', () => {
  const { mainStageSchedule } = require('../utils/cupStages');
  const row = (id) => [id, 103, 0, '2026-12-06 22:00', 1, 2, ''];
  const schedule = mainStageSchedule({ arrTeam: [[1], [2], [3]], stageKinds: [[1, 0], [2, 1], [3, 0]],
    rounds: { G1: [row(1)], G2A: [row(2)], G3: [[1, 2, 0, 0, row(3), row(4)], row(3)], S2A: [[1, 2]] } });
  const l = { ...league(), slug: 'championsLeague', type: 'cup', data: { jh: schedule.rounds } };
  assert.deepEqual(collectMatches(l, options).map((match) => match.id), [2, 3, 4]);
  assert.deepEqual(schedule.arrTeam, [[1], [2]]);
});

test('官方覆盖日期、结构、业务状态、重复记录、总数均校验', () => {
  assert.equal(parseOfficial(payload([officialRow()]), options).matches.length, 1);
  assert.throws(() => parseOfficial(payload([]), { ...options, date: '2026-12-05' }), /未覆盖/);
  assert.throws(() => parseOfficial({ errorCode: 1 }, options), /业务失败/);
  const broken = payload([officialRow()]);
  broken.value.totalCount = 2;
  assert.throws(() => parseOfficial(broken, options), /总数/);
  assert.throws(() => parseOfficial(payload([officialRow(), officialRow()]), options), /重复/);
  assert.throws(() => parseOfficial(payload([officialRow({ poolList: undefined })]), options), /字段异常/);
});

test('胜平负和让球胜平负分别判断单关、过关与未开售', () => {
  const row = officialRow({ poolList: [pool('HAD', 1), pool('HHAD')] });
  assert.equal(poolState(row, 'HAD').single, true);
  assert.equal(poolState(row, 'HHAD').single, false);
  assert.equal(poolState(row, 'HHAD').label, '仅过关开售');
  row.poolList = [pool('HHAD', 1)];
  assert.equal(poolState(row, 'HAD').unavailable, true);
  assert.equal(poolState(row, 'HHAD').single, true);
  row.sellStatus = '2';
  assert.equal(poolState(row, 'HHAD').label, '暂停销售');
  assert.equal(poolState(row, 'HHAD').single, false);
  row.sellStatus = '0';
  assert.equal(poolState(row, 'HHAD').label, '待开售');
  row.sellStatus = '1';
  row.poolList[0].cbtValue = 2;
  assert.equal(poolState(row, 'HHAD').unavailable, true);
  delete row.poolList[0].cbtSingle;
  assert.throws(() => poolState(row, 'HHAD'), /异常/);
});

test('名称映射后匹配成功，官方未列出场次分别列入两玩法未开售', () => {
  const official = parseOfficial(payload([officialRow({ poolList: [pool('HAD', 1), pool('HHAD')] })]), options);
  const result = compare([league()], official, options, now);
  assert.equal(result.results[0].had.single, true);
  assert.equal(result.results[0].home, '甲本地');
  assert.equal(result.issues.length, 0);
  const missing = compare([league()], { matches: [] }, options, now);
  assert.equal(missing.results[0].unlisted, true);
  const text = renderReport(options, [league()], official, missing, now);
  assert.match(text, /胜平负未开售比赛/);
  assert.match(text, /让球胜平负未开售比赛/);
  assert.equal((text.match(/甲本地/g) || []).length, 3);
});

test('未知名称、时间冲突、已开球及异常状态不误报未开售', () => {
  for (const row of [officialRow({ homeTeamAllName: '未知名称' }), officialRow({ matchTime: '21:00' })]) {
    const result = compare([league()], parseOfficial(payload([row]), options), options, now);
    assert.equal(result.results.length, 0);
    assert.ok(result.issues.length > 0);
  }
  for (const l of [league([localRow(1, '2026-12-06 11:30')]), league([localRow(1, '2026-12-06 22:00', -14)])]) {
    const result = compare([l], { matches: [] }, options, now);
    assert.equal(result.results.length, 0);
    assert.ok(result.issues.length > 0);
  }
});

test('请求失败、业务失败、日期未覆盖均不覆盖已有报告；成功原子替换', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'jingcai-test-'));
  const file = path.join(directory, '2026-12-06-jingcai.md');
  const dependencies = { clock: () => now, outputDir: directory, load: () => league(),
    readTitanCookie: () => { throw new Error('测试中的球探离线'); },
    requestOkooo: async () => { throw new Error('测试中的澳客离线'); } };
  fs.writeFileSync(file, '旧报告');
  try {
    const requests = [async () => { throw new Error('timeout'); }, async () => ({ data: { errorCode: 1 } }),
      async () => ({ data: { errorCode: 0, value: { lastUpdateTime: '2026-12-06 12:00', totalCount: 0, matchInfoList: [] } } })];
    for (const request of requests) {
      await assert.rejects(run(['--date', '20261206', '--leagues', 'epl'], { ...dependencies, request }));
      assert.equal(fs.readFileSync(file, 'utf8'), '旧报告');
      assert.deepEqual(fs.readdirSync(directory), ['2026-12-06-jingcai.md']);
    }
    await run(['--date', '20261206', '--leagues', 'epl'], { ...dependencies,
      request: async () => ({ data: payload([officialRow()]) }) });
    assert.match(fs.readFileSync(file, 'utf8'), /竞彩开售比对/);
    assert.deepEqual(fs.readdirSync(directory), ['2026-12-06-jingcai.md']);
  } finally {
    fs.rmSync(directory, { recursive: true });
  }
});
