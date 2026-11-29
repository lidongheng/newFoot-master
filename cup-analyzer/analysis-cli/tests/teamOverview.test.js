'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { buildOverview, renderOverview, generateLeague, readReport, oddsLine, readOdds, monthlyScheduleParagraph } = require('../src/teamOverview');
const { html } = require('../src/renderers');
const { main } = require('../bin/teamOverview');

function fixture() {
  const team = { id: '60', name: '布莱顿' };
  const xg = { '球队': '布莱顿', '名次': 2, '场均xG': 1.9, '场均xG排名': 2, '场均射门': 16.73, '场均射门排名': 3, '实际进球-xG': 5.07, '实际进球-xG排名': 2, '总亚盘赢盘率（%）': 63.6, '总亚盘排名': 4, '大球率（%）': 45.5, '总大小盘排名': 7 };
  const strength = { '球队': '布莱顿', '积分排名': 2, '积分': 22, '胜场': 7, '胜场排名': 2, '主场胜场': 4, '主场胜场排名': 2, '球队总身价（万）': 62900, '球队总身价排名': 8 };
  const keys = ['首发', '不首发'].map((status) => ({ '球衣号': 13, '球员': '缩写名', '球员ID': '38544', '关键指标': '进球（Goal＋Penalty，不含乌龙）：4；助攻事件：4', '首发情况': status }));
  const profile = { teamId: '60', chineseName: '布莱顿', season: '2026-2027', players: [{ number: 13, name: '格罗斯' }] };
  const profileMarkdown = '# 布莱顿球队画像\n\n## 二、球队阵容\n\n### 阵型：4-2-3-1\n后腰(CDM)：13-格罗斯(11场11首发5球4助，CDM，78，德国，35岁，250万)\n\n### 预测首发：\n13-格罗斯(CDM，78)\n';
  const winnerOdds = { '布莱顿': 1501, '缺画像队': 2 };
  const relegationOdds = { '布莱顿': 3.49, '缺画像队': 2 };
  const schedule = { '球队': '布莱顿', '比赛数': 5, '对手平均排名': 12.4, '排名': 7, '未来赛程（对手/积分排名/时间/主客）': ['甲', '乙', '丙', '丁', '戊'].map((name, i) => `${name}（第${i + 1}名 / 2026-12-0${i + 1} 12:00:00 / ${i % 2 === 0 ? '客' : '主'}）`).join('；') };
  const monthlySchedule = { title: '球队未来一个月赛程', columns: ['类型', '日期时间', '赛事', '对阵', '间隔'], rows: [
    { '类型': '已完赛', '日期时间': '11月20日 22:00', '赛事': '英超', '对阵': '阿森纳vs布莱顿', '间隔': '120小时' },
    { '类型': '本场', '日期时间': '11月29日 22:05', '赛事': '英超', '对阵': '布莱顿vs纽卡斯尔联', '间隔': '68.33小时' },
    { '类型': '未来', '日期时间': '12月3日 04:15', '赛事': '英超', '对阵': '阿森纳vs布莱顿', '间隔': '78.17小时' },
    { '类型': '未来', '日期时间': '12月5日 23:00', '赛事': '英超', '对阵': '布莱顿vs利物浦', '间隔': '66.75小时' },
  ], source: { file: 'monthly.html', description: '布莱顿 · epl · 2026-2027；来源：profile.json。基准比赛时间（matchTime）：2026-11-29 22:05:00；截止时间：2026-12-29 22:05:00，均为北京时间。本场距上一场：68.33小时。展示最近3场已完赛、本场及之后30天内（含截止时刻）的全部赛事，共4场。' } };
  return { team, xg, strength, keys, profile, profileMarkdown, winnerOdds, relegationOdds, schedule, monthlySchedule };
}

function build(f) {
  return buildOverview(f.team, '2026-2027', f.xg, f.strength, f.keys, f.profile, f.profileMarkdown, f.winnerOdds, f.relegationOdds, f.schedule, f.monthlySchedule, 'epl');
}

const expected = [
  '布莱顿，联赛排名第2，场均xG 1.90，排名第2，场均射门16.73，排名第3，实际进球与预期进球差值5.07，排名第2，总亚盘赢率63.6%，排名第4，大球率45.5%，排名第7',
  '球队战力方面，球队积22分排名第2，胜场数7场，排名第2，主场胜场数4场，排名第2，球队总身价62900万，排名第8',
  '争冠赔率：1501，倒数第一\n降级赔率：3.49，倒数第一',
  '未来5轮将对阵甲（客）、乙（主）、丙（客）、丁（主）、戊（客），对手平均排名第12.40，位列排行榜第7。',
  '关键球员：\n13-格罗斯(11场11首发5球4助，CDM，78，德国，35岁，250万)，进球，助攻',
  '球队未来一个月赛程：\n11月29日 周日 22:05 英超 布莱顿vs纽卡斯尔联 68.33小时\n12月3日 周四 04:15 英超 阿森纳vs布莱顿 78.17小时\n12月5日 周六 23:00 英超 布莱顿vs利物浦 66.75小时',
];

test('逐字匹配指定文案，保留画像全名、括号及数据，不改变输入', () => {
  const f = fixture();
  const before = JSON.stringify(f);
  assert.deepEqual(build(f), expected);
  assert.equal(JSON.stringify(f), before);
  const output = renderOverview(expected);
  assert.equal(output.markdown, expected.join('\n\n') + '\n');
  const paragraphs = [...output.html.matchAll(/<p>([\s\S]*?)<\/p>/g)].map((match) => match[1]);
  assert.deepEqual(paragraphs, expected);
  assert.doesNotMatch(output.html, /<table|<ul|<h1/);
});

test('并列第一全部保留，指标按固定顺序，每名球员只展示一次', () => {
  const f = fixture();
  f.profile.players.push({ number: 25, name: '完整姓名' });
  f.profileMarkdown = f.profileMarkdown.replace('\n\n### 预测首发', '、25-完整姓名(12场8首发，RM，71，25岁，150万)\n\n### 预测首发');
  f.keys.push(...['首发', '不首发'].map((status) => ({ '球衣号': 25, '球员ID': '999', '关键指标': '封堵：3；拦截：4；争顶成功：8；传球成功次数：10；解围次数：4；抢断：9；助攻事件：4；进球（Goal＋Penalty，不含乌龙）：4', '首发情况': status })));
  const result = build(f)[4];
  assert.equal(result.split('\n').length, 3);
  assert.ok(result.endsWith('25-完整姓名(12场8首发，RM，71，25岁，150万)，进球，助攻，抢断，解围，传球，争顶，拦截，封堵'));
});

test('零值、负进球差值及小数身价直接展示，不套用兜底', () => {
  const f = fixture();
  f.xg['场均xG'] = 0;
  f.xg['实际进球-xG'] = -1.2;
  f.xg['总亚盘赢盘率（%）'] = 0;
  f.strength['球队总身价（万）'] = 150.25;
  assert.match(build(f)[0], /场均xG 0\.00.*差值-1\.20.*总亚盘赢率0%/);
  assert.match(build(f)[1], /总身价150\.25万/);
});

test('旧关键球员报告中的纯0指标不关联号码，混合指标只输出正数项', () => {
  const f = fixture();
  for (const row of f.keys) row['关键指标'] += '；封堵：0';
  f.keys.push(...['首发', '不首发'].map((status) => ({ '球员ID': '999', '球衣号': '-', '关键指标': '封堵：0', '首发情况': status })));
  f.keys.push(...['首发', '不首发'].map((status) => ({ '球员ID': '888', '球衣号': 13, '关键指标': '封堵：0', '首发情况': status })));
  assert.equal(build(f)[4], expected[4]);
  f.keys = f.keys.filter((row) => row['球员ID'] === '999');
  assert.throws(() => build(f), /没有正数关键指标/);
});

test('未来一个月赛程沿用第六步顺序、间隔和时区，排除已完赛并跨年计算星期', () => {
  const f = fixture();
  assert.equal(monthlyScheduleParagraph(f.team.name, f.monthlySchedule, 'epl', '2026-2027'), expected[5]);
  const report = {
    ...f.monthlySchedule,
    rows: [
      { '类型': '本场', '日期时间': '12月29日 22:05', '赛事': '英超', '对阵': '布莱顿vs纽卡斯尔联', '间隔': '68.33小时' },
      { '类型': '未来', '日期时间': '1月3日 04:15', '赛事': '英超', '对阵': '阿森纳vs布莱顿', '间隔': '78.17小时' },
    ],
    source: { ...f.monthlySchedule.source, description: f.monthlySchedule.source.description
      .replace('2026-11-29 22:05:00', '2026-12-29 22:05:00')
      .replace('2026-12-29 22:05:00，均为北京时间', '2027-01-28 22:05:00，均为北京时间') },
  };
  assert.equal(monthlyScheduleParagraph(f.team.name, report, 'epl', '2026-2027'), '球队未来一个月赛程：\n12月29日 周二 22:05 英超 布莱顿vs纽卡斯尔联 68.33小时\n1月3日 周日 04:15 英超 阿森纳vs布莱顿 78.17小时');
  for (const mutate of [
    (value) => { value.source.description = value.source.description.replace('展示最近3场已完赛、本场及之后30天内（含截止时刻）的全部赛事', '展示未来15天内的赛程'); },
    (value) => { value.source.description = value.source.description.replace('布莱顿 · epl', '布莱顿 · laLiga'); },
    (value) => { value.source.description = value.source.description.replace('2026-2027；来源', '2025-2026；来源'); },
    (value) => { value.source.description = value.source.description.replace('2026-12-29 22:05:00', '2026-12-28 22:05:00'); },
    (value) => { value.rows[1]['间隔'] = ''; },
    (value) => { value.rows[2]['对阵'] = '纽卡斯尔联vs利物浦'; },
    (value) => { value.rows[1]['日期时间'] = '2月30日 04:15'; },
  ]) {
    const invalid = structuredClone(f.monthlySchedule);
    mutate(invalid);
    assert.throws(() => monthlyScheduleParagraph(f.team.name, invalid, 'epl', '2026-2027'));
  }
});

test('月赛程只接受配置中的来源译名，保留源对阵并拒绝错队和自己对阵自己', () => {
  const f = fixture();
  f.monthlySchedule.rows = f.monthlySchedule.rows.map((row) => ({ ...row, '对阵': row['对阵'].replace('布莱顿', '布赖顿') }));
  assert.throws(() => monthlyScheduleParagraph(f.team.name, f.monthlySchedule, 'epl', '2026-2027'), /球队不匹配/);
  const result = monthlyScheduleParagraph(f.team.name, f.monthlySchedule, 'epl', '2026-2027', ['布赖顿']);
  assert.ok(result.includes('布赖顿vs纽卡斯尔联'));
  assert.ok(result.includes('阿森纳vs布赖顿'));
  f.monthlySchedule.rows[1]['对阵'] = '布莱顿vs布赖顿';
  assert.throws(() => monthlyScheduleParagraph(f.team.name, f.monthlySchedule, 'epl', '2026-2027', ['布赖顿']), /球队不匹配/);
});

test('缺项、号码冲突、无效指标及赛季或球队冲突时拒绝生成', () => {
  const mutations = [
    (f) => { f.xg['场均xG'] = null; },
    (f) => { f.strength['球队总身价排名'] = null; },
    (f) => { f.strength['积分排名'] = 3; },
    (f) => { f.profile.season = '2025-2026'; },
    (f) => { f.profile.teamId = '19'; },
    (f) => { f.profile.players.push(f.profile.players[0]); },
    (f) => { f.profileMarkdown = f.profileMarkdown.replace('13-格罗斯', '14-格罗斯'); },
    (f) => { f.profileMarkdown = ''; },
    (f) => { f.profileMarkdown = f.profileMarkdown.replace('后腰(CDM)：', '后腰(CDM)：13-重复球员(CDM)、'); },
    (f) => { f.keys[0]['球衣号'] = '-'; },
    (f) => { f.keys[1]['球衣号'] = 14; },
    (f) => { f.keys[0]['关键指标'] = '未知指标：3'; },
    (f) => { f.keys[1]['关键指标'] = '封堵：3'; },
    (f) => { f.keys.push({ ...f.keys[0], '球员ID': '888' }); },
    (f) => { f.keys.pop(); },
    (f) => { f.keys = []; },
    (f) => { delete f.winnerOdds['布莱顿']; },
    (f) => { delete f.relegationOdds['布莱顿']; },
    (f) => { f.winnerOdds['布莱顿'] = '1501'; },
    (f) => { f.relegationOdds['布莱顿'] = 1; },
    (f) => { f.schedule = undefined; },
    (f) => { f.schedule['球队'] = '其他球队'; },
    (f) => { f.schedule['比赛数'] = 4; },
    (f) => { f.schedule['对手平均排名'] = null; },
    (f) => { f.schedule['排名'] = null; },
    (f) => { f.schedule['未来赛程（对手/积分排名/时间/主客）'] = ''; },
    (f) => { f.schedule['未来赛程（对手/积分排名/时间/主客）'] = f.schedule['未来赛程（对手/积分排名/时间/主客）'].replace(' / 客）', ' / 未知）'); },
  ];
  for (const mutate of mutations) {
    const f = fixture();
    mutate(f);
    assert.throws(() => build(f));
  }
});

test('失败球队保留旧文件，其他球队继续生成，来源范围保留在汇总中', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'team-overview-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const f = fixture();
  const directory = path.join(root, 'teamAgent', 'Brighton');
  const broken = path.join(root, 'teamAgent', 'Broken');
  const profileRoot = path.join(root, 'teamProfile', 'Brighton');
  for (const folder of [directory, broken, profileRoot]) fs.mkdirSync(folder, { recursive: true });
  const writeReport = (file, title, rows, description) => fs.writeFileSync(file, html(title, rows, Object.keys(rows[0]), '', { description }));
  const scheduleDescription = 'epl · 2026-2027；统计时刻：北京时间2026/11/29 12:00:00。每队取状态为0、开赛时间晚于统计时刻的最近5场联赛比赛。';
  const scheduleFile = path.join(root, 'teamAgent', '赛程难度排行榜.html');
  const monthlyFile = path.join(directory, '球队未来一个月赛程.html');
  writeReport(scheduleFile, '赛程难度排行榜', [f.schedule], scheduleDescription);
  fs.mkdirSync(path.join(root, 'data'));
  const writeOdds = (name, market, odds) => fs.writeFileSync(path.join(root, 'data', name + '.json'), JSON.stringify({ league: 'epl', season: '2026/27', market, oddsFormat: 'decimal', sourceUrl: 'https://example.com/odds', collectedAt: '2026-11-29', quoteTimeNote: '未提供报价时间', odds }));
  writeOdds('冠军赔率', 'winner', f.winnerOdds);
  writeOdds('降级赔率', 'relegation', f.relegationOdds);
  writeReport(path.join(root, 'teamAgent', 'xG告诉我们的故事.html'), 'xG告诉我们的故事', [f.xg, { ...f.xg, '球队': '缺画像队' }], '英超（epl） · 2026-2027；源范围');
  writeReport(path.join(root, 'teamAgent', '球队战力.html'), '球队战力', [f.strength, { ...f.strength, '球队': '缺画像队' }], '英超（epl） · 2026-2027；源范围');
  writeReport(path.join(directory, '关键球员不首发时球队的表现.html'), '关键球员不首发时球队的表现', f.keys, '布莱顿 · epl · 2026-2027；源范围');
  writeReport(path.join(broken, '关键球员不首发时球队的表现.html'), '关键球员不首发时球队的表现', f.keys, '缺画像队 · epl · 2026-2027；源范围');
  writeReport(monthlyFile, '球队未来一个月赛程', f.monthlySchedule.rows, f.monthlySchedule.source.description);
  fs.writeFileSync(path.join(profileRoot, 'Brighton.json'), JSON.stringify(f.profile));
  fs.writeFileSync(path.join(profileRoot, '布莱顿.md'), f.profileMarkdown);
  for (const extension of ['md', 'html']) fs.writeFileSync(path.join(broken, '球队概览.' + extension), '原有报告');
  const context = { league: 'epl', directory: root, teams: [{ id: '999', name: '缺画像队' }, f.team], directories: new Map([['60', directory], ['999', broken]]) };
  const summary = generateLeague(context, '2026-2027');
  assert.deepEqual(summary.results.map((item) => item.status), ['failed', 'generated']);
  for (const extension of ['md', 'html']) assert.equal(fs.readFileSync(path.join(broken, '球队概览.' + extension), 'utf8'), '原有报告');
  assert.equal(fs.readFileSync(path.join(directory, '球队概览.md'), 'utf8'), expected.join('\n\n') + '\n');
  assert.match(summary.sources[0].description, /源范围/);
  assert.equal(summary.sources[2].file, scheduleFile);
  assert.equal(summary.sources[3].sourceUrl, 'https://example.com/odds');
  assert.equal(summary.sources[4].quoteTimeNote, '未提供报价时间');
  assert.equal(summary.results[1].sources[1].file, monthlyFile);
  assert.throws(() => readReport(path.join(root, 'teamAgent', '球队战力.html'), '球队战力', 'epl', '2025-2026'), /赛事或赛季/);
  const previous = fs.readFileSync(path.join(directory, '球队概览.md'), 'utf8');
  const previousHtml = fs.readFileSync(path.join(directory, '球队概览.html'), 'utf8');
  f.xg['场均xG'] = null;
  writeReport(path.join(root, 'teamAgent', 'xG告诉我们的故事.html'), 'xG告诉我们的故事', [f.xg], '英超（epl） · 2026-2027；源范围');
  const failed = generateLeague(context, '2026-2027');
  assert.ok(failed.results.every((item) => item.status === 'failed'));
  assert.equal(fs.readFileSync(path.join(directory, '球队概览.md'), 'utf8'), previous);
  assert.equal(fs.readFileSync(path.join(directory, '球队概览.html'), 'utf8'), previousHtml);

  // 新增输入失败也必须保留两种旧报告，且继续处理后面的球队。
  f.xg['场均xG'] = 1.9;
  writeReport(path.join(root, 'teamAgent', 'xG告诉我们的故事.html'), 'xG告诉我们的故事', [f.xg], '英超（epl） · 2026-2027；源范围');
  for (const mutate of [
    () => { writeOdds('冠军赔率', 'winner', { '缺画像队': 2 }); },
    () => { writeOdds('降级赔率', 'winner', f.relegationOdds); },
    () => { writeReport(scheduleFile, '赛程难度排行榜', [f.schedule], scheduleDescription.replace('最近5场', '最近6场')); },
    () => { writeReport(scheduleFile, '赛程难度排行榜', [{ ...f.schedule, '比赛数': 4 }], scheduleDescription); },
    () => { writeReport(monthlyFile, '球队未来一个月赛程', f.monthlySchedule.rows, f.monthlySchedule.source.description.replace('之后30天内', '之后15天内')); },
  ]) {
    writeOdds('冠军赔率', 'winner', f.winnerOdds);
    writeOdds('降级赔率', 'relegation', f.relegationOdds);
    writeReport(scheduleFile, '赛程难度排行榜', [f.schedule], scheduleDescription);
    writeReport(monthlyFile, '球队未来一个月赛程', f.monthlySchedule.rows, f.monthlySchedule.source.description);
    mutate();
    const result = generateLeague(context, '2026-2027');
    assert.ok(result.results.every((item) => item.status === 'failed'));
    assert.equal(fs.readFileSync(path.join(directory, '球队概览.md'), 'utf8'), previous);
    assert.equal(fs.readFileSync(path.join(directory, '球队概览.html'), 'utf8'), previousHtml);
  }
});

test('赔率按整个市场排名，保留普通、并列及唯一末名，不追加小数零', () => {
  const odds = { '甲': 2, '乙': 2, '丙': 3.49, '丁': 1501 };
  assert.equal(oddsLine('争冠赔率', odds, '甲'), '争冠赔率：2，并列第1');
  assert.equal(oddsLine('降级赔率', odds, '丙'), '降级赔率：3.49，第3');
  assert.equal(oddsLine('争冠赔率', odds, '丁'), '争冠赔率：1501，倒数第一');
  odds['戊'] = 1501;
  assert.equal(oddsLine('争冠赔率', odds, '丁'), '争冠赔率：1501，并列第4');
});

test('赔率JSON校验赛事、赛季、市场、球队与数值，并保留来源元信息', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'overview-odds-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, 'odds.json');
  const data = { league: 'epl', season: '2026/27', market: 'winner', oddsFormat: 'decimal', sourceUrl: 'https://example.com', odds: { '布莱顿': 17 } };
  const teams = [{ name: '布莱顿' }];
  for (const patch of [{ league: 'laLiga' }, { season: '2025/26' }, { market: 'relegation' }, { oddsFormat: 'fractional' }, { odds: [] }, { odds: {} }, { odds: { '陌生球队': 2 } }, { odds: { '布莱顿': null } }, { odds: { '布莱顿': '17' } }]) {
    fs.writeFileSync(file, JSON.stringify({ ...data, ...patch }));
    assert.throws(() => readOdds(file, 'epl', '2026-2027', 'winner', teams));
  }
  fs.writeFileSync(file, JSON.stringify(data));
  const result = readOdds(file, 'epl', '2026-2027', 'winner', teams);
  assert.deepEqual(result.odds, data.odds);
  assert.equal(result.source.sourceUrl, data.sourceUrl);
  assert.equal(result.source.file, file);
  assert.equal(Object.hasOwn(result.source, 'odds'), false);
});

test('概览命令拒绝范围参数，不隐式刷新上游数据', () => {
  assert.throws(() => main(['--league', 'epl', '--season', '2026-2027', '--round', '1-6']));
});
