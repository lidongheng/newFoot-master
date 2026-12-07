const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {
  settleLine,
  formatHandicap,
  formatFairHandicap,
  comparableFairLine,
  buildGraham,
  avgAt,
  avgBefore,
  grahamNumber,
  emaLast,
  coverRate,
  classifyMarksSeason,
  classifyDowVolume,
  classifyDowSecondary,
  labelWaves,
  bollinger,
  atr,
  moatMetrics,
  moatPercentile,
  moatRating,
  moatCore,
  buildMemo,
  buildTiers,
  createMasterTheoryData,
} = require('../scripts/masterTheoryData.cjs');

// ---------------------------------------------------------------- 通用纯函数

test('亚盘结算：平手/半球半输归输、半球全赢、平手走盘、客队反向', () => {
  assert.equal(settleLine(2, 1, 0.25, 'home'), 1); // 主让0/0.5 赢1球 → 全赢
  assert.equal(settleLine(1, 1, 0.25, 'home'), -1); // 平 → 半输归输
  assert.equal(settleLine(3, 0, 0, 'home'), 1); // 平手盘 赢 → 赢
  assert.equal(settleLine(1, 1, 0, 'home'), 0); // 平手盘 平 → 走
  assert.equal(settleLine(2, 0, -0.5, 'away'), -1); // 客队让半球 输2球 → 客队输盘
  assert.equal(settleLine(0, 1, -0.5, 'away'), 1); // 客队让半球 赢1球 → 客队赢盘
});

test('实际初盘与合理让球均值分别格式化', () => {
  assert.equal(formatHandicap(0), '平手');
  assert.equal(formatHandicap(1), '让1');
  assert.equal(formatHandicap(-0.25), '受让0/0.5');
  assert.equal(formatHandicap(0.75), '让0.5/1');
  assert.equal(formatFairHandicap(0.3), '让0.3');
  assert.equal(formatFairHandicap(-0.5000000000000001), '受让0.5');
  assert.equal(formatFairHandicap(null), '—');
});

test('同类盘口：先筛同主客和对手档次，再取最近样本；排除当场、未来和缺失数据', () => {
  const byId = new Map([
    ['a', { team: { name: '甲' } }],
    ['b', { team: { name: '乙' } }],
    ['c', { team: { name: '丙' } }],
    ['d', { team: { name: '未分档' } }],
  ]);
  const tiers = new Map([['甲', 0], ['乙', 0], ['丙', 1]]);
  const series = [
    { date: '2026-01-01', side: 'home', opponentId: 'a', line: 0.25 },
    { date: '2026-01-02', side: 'away', opponentId: 'b', line: -1 },
    { date: '2026-01-03', side: 'home', opponentId: 'c', line: 3 },
    { date: '2026-01-04', side: 'home', opponentId: 'b', line: 0.75 },
    { date: '2026-01-05', side: 'home', opponentId: 'a', line: null },
    { date: '2026-01-06', side: 'home', opponentId: 'a', line: 2 },
    { date: '2026-01-07', side: 'home', opponentId: 'b', line: 4 },
  ];
  const result = comparableFairLine(series, 'home', 'b', '2026-01-06', 5, byId, tiers);
  assert.equal(result.fair, 0.5);
  assert.deepEqual(result.samples.map((item) => item.date), ['2026-01-01', '2026-01-04']);
  assert.equal(comparableFairLine(series, 'home', 'b', '2026-01-06', 1, byId, tiers).fair, 0.75);
  assert.equal(comparableFairLine(series, 'away', 'a', '2026-01-06', 5, byId, tiers).fair, -1);
  for (const opponentId of ['d', 'missing']) {
    assert.deepEqual(comparableFairLine(series, 'home', opponentId, '2026-01-06', 5, byId, tiers), { fair: null, samples: [] });
  }
  assert.equal(comparableFairLine(series, 'away', 'c', '2026-01-06', 5, byId, tiers).fair, null);
});

test('格雷厄姆：客场初盘反向、无样本不估值，回测各窗口独立结算', () => {
  const team = { team: { id: 'own', name: '本队' }, series: [] };
  const opponent = { team: { id: 'opp', name: '对手' }, series: [] };
  const byId = new Map([['own', team], ['opp', opponent]]);
  const tiers = new Map([['对手', 0]]);
  // 早5场让2，后5场平手：目标初盘让0.25时，5场与10场信号应相反。
  team.series = Array.from({ length: 11 }, (_, index) => ({
    matchId: String(index), date: `2026-01-${String(index + 1).padStart(2, '0')}`,
    round: index + 1, side: 'away', venue: '客', opponentId: 'opp', opponent: '对手',
    line: index < 5 ? 2 : 0, settle: 1,
  }));
  team.series[10].line = 0.25;
  const next = [100, null, 0, '2026-01-12', 'opp', 'own'];
  next[10] = -0.5;
  const result = buildGraham(team, byId, new Map([['100', next]]), new Map([['100', 12]]), tiers);
  assert.equal(result.scenarios[0].line, 0.5);
  assert.equal(result.scenarios[0].fair, 0.05);
  assert.equal(result.scenarios[0].sampleCount, 5);
  const target = result.backtest.rows.at(-1);
  assert.equal(target.fair5, 0);
  assert.equal(target.fair10, 1);
  assert.equal(target.prediction, 'own');
  assert.equal(result.backtest.byN[10].trials, result.backtest.byN[5].trials);
  assert.equal(result.backtest.byN[10].hits, result.backtest.byN[5].hits + 1);
  const missing = buildGraham(team, byId, new Map([['100', next]]), new Map(), new Map());
  assert.equal(missing.scenarios[0].fair, null);
  assert.equal(missing.scenarios[0].verdict, '数据不足');
  assert.equal(missing.conclusion, null);
});

test('滚动均值：窗口不足时用已有样本，赛前均值不含当前场', () => {
  const list = [1, 2, 3, 4, 5, 6];
  assert.equal(avgAt(list, 3, (v) => v), 5);
  assert.equal(avgAt(list, 10, (v) => v), 3.5);
  assert.equal(avgBefore(list, 4, 3, (v) => v), 3); // 第4场前：2,3,4 → 3
  assert.equal(avgBefore(list, 0, 5, (v) => v), null);
});

test('格雷厄姆数与 EMA', () => {
  // sqrt(22.5 × 4 × 20) = sqrt(1800) ≈ 42.43
  assert.ok(Math.abs(grahamNumber(4, 20) - 42.43) < 0.01);
  assert.equal(grahamNumber(0, 20), null);
  assert.equal(grahamNumber(4, -1), null);
  // EMA(3)：k=0.5，[1,2,3] → 1 → 1.5 → 2.25
  const ema = emaLast([1, 2, 3], 3);
  assert.ok(Math.abs(ema - 2.25) < 1e-9);
  const step = emaLast([1, 1, 1], 3);
  assert.ok(Math.abs(step - 1) < 1e-9);
});

test('赢盘率：走盘计入分母', () => {
  const series = [{ settle: 1 }, { settle: 1 }, { settle: 0 }, { settle: -1 }];
  assert.equal(coverRate(series, 4), 50);
});

// ---------------------------------------------------------------- 理论章节

test('马克斯四季分类：过热/过冷/降温/复苏', () => {
  assert.equal(classifyMarksSeason({ rsi10: 85, macdCross: '', last5: ['W', 'W', 'W', 'W', 'D'], prev5: [] }).code, 'summer');
  assert.equal(classifyMarksSeason({ rsi10: 10, macdCross: '', last5: ['L', 'L', 'L', 'D', 'L'], prev5: [] }).code, 'winter');
  assert.equal(classifyMarksSeason({ rsi10: 55, macdCross: '', last5: ['D', 'D', 'L', 'D', 'L'], prev5: ['W', 'W', 'W', 'D', 'W'] }).code, 'autumn');
  assert.equal(classifyMarksSeason({ rsi10: 35, macdCross: 'golden', last5: ['W', 'D', 'W', 'D', 'L'], prev5: [] }).code, 'spring');
});

test('道氏量价四象限与次要趋势', () => {
  assert.equal(classifyDowVolume(true, true).code, 'healthy');
  assert.equal(classifyDowVolume(true, false).code, 'fake');
  assert.equal(classifyDowVolume(false, false).code, 'bad');
  assert.equal(classifyDowVolume(false, true).code, 'lucky');
  assert.equal(classifyDowSecondary(['W', 'L', 'W', 'D', 'W', 'W', 'L', 'W']).code, 'flat');
  assert.equal(classifyDowSecondary(['W', 'W', 'W', 'D', 'W', 'W', 'W', 'W']).code, 'streak');
  assert.equal(classifyDowSecondary(['W', 'D', 'W', 'W', 'W', 'L', 'D', 'L']).code, 'pullback');
  assert.equal(classifyDowSecondary(['L', 'W', 'D', 'L', 'L', 'L', 'L', 'L']).code, 'slump');
  assert.equal(classifyDowSecondary(['L', 'L', 'L', 'D', 'L', 'W', 'W', 'D']).code, 'rebound');
});

function match(points, xg, round) {
  return { points, xg, round };
}

test('艾略特波浪：典型 1-2-3-4 序列与单调下行', () => {
  const series = [
    match(3, 1.5, 1), match(3, 1.6, 2), match(3, 1.7, 3), match(3, 1.8, 4),
    match(0, 1.5, 5), match(0, 1.5, 6), match(3, 2.0, 7), match(3, 2.1, 8),
    match(3, 2.2, 9), match(1, 1.6, 10), match(1, 1.5, 11), match(1, 1.4, 12),
  ];
  const result = labelWaves(series, series, series.map((item) => item.round));
  assert.ok(result.waves.length >= 3);
  assert.ok(result.waves.some((wave) => wave.label === '浪3'));
  assert.equal(typeof result.confidence, 'string');
  const downhill = labelWaves(
    [match(3, 2, 1), match(1, 1, 2), match(1, 1, 3), match(0, 0.5, 4), match(0, 0.5, 5), match(0, 0.4, 6)],
    [match(3, 2, 1), match(1, 1, 2), match(1, 1, 3), match(0, 0.5, 4), match(0, 0.5, 5), match(0, 0.4, 6)],
    [1, 2, 3, 4, 5, 6],
  );
  assert.equal(downhill.current, '浪C');
});

test('布林带与 ATR', () => {
  const goals = [1, 2, 0, 1, 3, 1, 2, 0, 1, 2];
  const band = bollinger(goals, 10);
  assert.ok(band.up > band.mid && band.mid > band.down);
  assert.ok(['偏高', '正常', '偏低'].includes(band.position));
  const series = [
    { gf: 2, ga: 0, line: 1 },
    { gf: 0, ga: 2, line: -1 },
    { gf: 1, ga: 0, line: 0 },
    { gf: 1, ga: 1, line: 1 },
  ];
  assert.equal(atr(series, 4), 1);
});

// ---------------------------------------------------------------- 护城河评分回归

function moatFixture(name, points, xg, xga, ability) {
  return {
    team: { id: name, name },
    series: Array.from({ length: 12 }, (_, index) => ({
      points, xg, xga, side: index % 2 === 0 ? 'home' : 'away',
    })),
    squad: { players: Array.from({ length: 18 }, () => ({ ability })) },
  };
}

test('护城河百分位：相同值同分、全相同50分，单队不能比较', () => {
  assert.equal(moatPercentile(2, [1, 2, 2, 3]), 50);
  assert.equal(moatPercentile(1, [1, 1, 1]), 50);
  assert.equal(moatPercentile(1, [1, 2, 3]), 0);
  assert.equal(moatPercentile(3, [1, 2, 3]), 100);
  assert.equal(moatPercentile(1, [1]), null);
});

test('护城河原始值：连续窗口下四分位，不跨缺失记录拼接；阵容取第12—18人绝对能力', () => {
  const team = moatFixture('甲', 2, 1, 0, 70);
  team.series = Array.from({ length: 10 }, (_, index) => ({ points: 2, side: 'away', xg: index + 1, xga: 0 }));
  team.squad.players = Array.from({ length: 20 }, (_, index) => ({ ability: 90 - index }));
  const metrics = moatMetrics(team);
  assert.equal(metrics.windowCount, 6);
  assert.equal(metrics.persistence, 4.25);
  assert.equal(metrics.first11, 85);
  assert.equal(metrics.reserve7, 76);
  assert.equal(metrics.depth, 85 * 0.4 + 76 * 0.6);
  team.series[4].xg = null;
  assert.equal(moatMetrics(team).windowCount, 1);
  assert.equal(moatMetrics(team).persistence, 8);
});

test('护城河门槛：高总分须同时满足真实压制、积分及客场要求', () => {
  const metrics = { pressure: 0.1, results: 1.6, away: 1.2 };
  assert.equal(moatRating(75, metrics), '宽');
  assert.equal(moatRating(74.999, metrics), '窄');
  assert.equal(moatRating(80, { ...metrics, away: 1.1 }), '窄');
  assert.equal(moatRating(80, { ...metrics, results: 1.5 }), '窄');
  assert.equal(moatRating(80, { ...metrics, results: 1.2 }), '无');
  assert.equal(moatRating(80, { ...metrics, pressure: 0 }), '无');
  assert.equal(moatRating(55, metrics), '窄');
  assert.equal(moatRating(54.999, metrics), '无');
  assert.equal(moatRating(null, metrics), '未知');
});

test('护城河完整评分：强弱分明；固定阵型、少轮换、休息长和赢盘不再抬分', () => {
  const strong = moatFixture('强队', 3, 2, 0.5, 90);
  const weak = moatFixture('弱队', 0, 0.5, 2, 60);
  const teams = [strong, weak];
  const high = moatCore(strong, teams);
  assert.equal(high.score, 100);
  assert.equal(high.rating, '宽');
  assert.equal(high.reasons.length, 0);
  const low = moatCore(weak, teams);
  assert.equal(low.score, 0);
  assert.equal(low.rating, '无');
  for (const item of weak.series) {
    item.formation = '4-4-2';
    item.starters = [1, 2, 3];
    item.restDays = 30;
    item.settle = 1;
  }
  assert.deepEqual(moatCore(weak, teams), low);
  const tied = moatFixture('并列', 3, 2, 0.5, 90);
  assert.ok(moatCore(strong, [strong, tied]).dims.every((dim) => dim.score === 50));
});

test('护城河缺失：不补值、不重分配权重，样本不足或无联赛对照均为未知', () => {
  const team = moatFixture('甲', 2, 1.5, 1, 80);
  const peer = moatFixture('乙', 1, 1, 1.5, 70);
  const missing = { ...team, squad: null };
  const result = moatCore(missing, [missing, peer]);
  assert.equal(result.rating, '未知');
  assert.equal(result.score, null);
  assert.equal(result.dims.find((dim) => dim.key === 'depth').score, null);
  assert.ok(result.dims.filter((dim) => dim.key !== 'depth').every((dim) => dim.score === 100));
  assert.ok(result.reasons.includes('阵容厚度样本不足'));
  const cases = [
    { ...team, series: team.series.slice(0, 9) },
    { ...team, series: team.series.map((item, index) => ({ ...item, xg: index < 5 ? null : item.xg })) },
    { ...team, series: team.series.map((item, index) => ({ ...item, side: index < 3 ? 'away' : 'home' })) },
    { ...team, squad: { players: team.squad.players.slice(0, 17) } },
  ];
  for (const sample of cases) {
    assert.equal(moatCore(sample, [sample, peer]).rating, '未知');
    assert.equal(moatCore(sample, [sample, peer]).score, null);
  }
  assert.equal(moatCore(team, [team]).rating, '未知');
});

test('备忘录明细与最终结果一致：七项贡献、累计分、方向区间和仓位条件均可追溯', () => {
  const sections = {
    graham: { conclusion: { text: '值得投', tone: 'good' }, next: { opponent: '乙', venue: '主', lineHome: 1 }, scenarios: [{ n: 10, margin: 0.75, fair: 1.75, line: 1, sampleCount: 3 }] },
    moat: { rating: '宽', dims: [] },
    marks: { season: { name: '冬', code: 'winter' }, rsi10: 20, macd: { cross: '金叉' }, lineTrend: { direction: '稳定' }, hotWarning: null, schedule: { injuriesLast: 0 } },
    dow: { volume: { name: '上涨放量', code: 'healthy' }, primary: { name: '争冠', code: 'title' }, secondary: { name: '上涨' }, support: { ppg: 2 }, resistance: { ppg: 3 }, reversal: { signals: [] } },
    elliott: { current: '浪3', confidence: '高', currentDesc: '推动浪' },
    canslim: { rating: 'A', total: 55, lights: 5, verdict: '强' },
    indicators: { macd: { tone: 'good', text: '金叉' }, ma: { text: '金叉' }, rsi: { value: 20 }, atr: { value: 0.8 }, bollinger: null },
  };
  const result = buildMemo({ rank: 5 }, sections);
  assert.deepEqual(result.rows.map((row) => row.points), [2, 1, 1, 1, 1, 1, 0.5]);
  assert.equal(result.vote, 7.5);
  assert.equal(result.rows.at(-1).runningText, '+7.5');
  assert.equal(result.scoring.equation, '(+2) + (+1) + (+1) + (+1) + (+1) + (+1) + (+0.5) = +7.5');
  assert.equal(result.scoring.supportText, '+7.5');
  assert.equal(result.scoring.oppositionText, '0');
  assert.equal(result.action.text, '支持本队');
  assert.equal(result.size, '重仓');
  assert.match(result.scoring.sizeReason, /同时满足/);
  // 高波动必须先于重仓判定，过程展示也要解释实际命中的优先级。
  sections.indicators.atr.value = 2;
  const volatile = buildMemo({ rank: 5 }, sections);
  assert.equal(volatile.size, '轻仓（波动大）');
  assert.match(volatile.scoring.sizeReason, /高波动优先/);
  sections.dow.volume.code = 'fake';
  const fake = buildMemo({ rank: 5 }, sections);
  assert.equal(fake.rows[3].points, -1);
  assert.match(fake.rows[3].rule, /上涨缩量减1分/);
});

// ---------------------------------------------------------------- 集成测试

test('广实分档：同分不拆档、每档 3-7 队、分档与「球队广实排行榜」页算法一致', () => {
  const rows = [
    { 球队: '甲', 广实排名分: 1, 联赛排名: 1 },
    { 球队: '乙', 广实排名分: 2, 联赛排名: 2 },
    { 球队: '丙', 广实排名分: 3.5, 联赛排名: 3 },
    { 球队: '丁', 广实排名分: 3.5, 联赛排名: 4 },
    { 球队: '戊', 广实排名分: 8, 联赛排名: 5 },
    { 球队: '己', 广实排名分: 9, 联赛排名: 6 },
    { 球队: '庚', 广实排名分: 10, 联赛排名: 7 },
    { 球队: '辛', 广实排名分: 11, 联赛排名: 8 },
    { 球队: '壬', 广实排名分: 20, 联赛排名: 9 },
    { 球队: '癸', 广实排名分: 21, 联赛排名: 10 },
    { 球队: '子', 广实排名分: 22, 联赛排名: 11 },
    { 球队: '丑', 广实排名分: 23, 联赛排名: 12 },
    { 球队: '寅', 广实排名分: 30, 联赛排名: 13 },
    { 球队: '卯', 广实排名分: 31, 联赛排名: 14 },
    { 球队: '辰', 广实排名分: 32, 联赛排名: 15 },
    { 球队: '巳', 广实排名分: 33, 联赛排名: 16 },
  ];
  const tiers = buildTiers(rows);
  assert.ok(tiers.length >= 3 && tiers.length <= 5);
  const flat = tiers.flat();
  assert.equal(flat.length, rows.length);
  for (const tier of tiers) assert.ok(tier.length >= 3 && tier.length <= 7);
  // 同分球队必须在同一档（3.5 与 3.5 之间没有正分差，不允许切分）
  const tierOf = (name) => tiers.findIndex((tier) => tier.some((row) => row['球队'] === name));
  assert.equal(tierOf('丙'), tierOf('丁'));
  assert.throws(() => buildTiers([{ 球队: '坏队', 广实排名分: 0.5, 联赛排名: 1 }]), /无效/);
});

test('真实数据：全部球队生成六大章节、数值有效、含同档次对手与来源标注', () => {
  // 测试文件位于 <联赛>/teamAgent/tests/，据此推断联赛，避免误用默认 epl。
  const league = path.basename(path.resolve(__dirname, '..', '..'));
  const data = createMasterTheoryData({ league });
  assert.ok(data.teams.length >= 8, `球队数不足：${data.teams.length}`);
  assert.ok(data.sources.score && data.sources.xg && data.sources.line && data.sources.tier);
  // 给普通读者看的大白话解释必须存在（ATR / 护城河 / CAN SLIM）。
  for (const key of ['atr', 'moat', 'canslim']) {
    assert.ok(typeof data.sources[key] === 'string' && data.sources[key].length > 120, `来源说明 ${key} 过短`);
  }
  const first = data.teams[0];
  assert.ok(first.matches.length >= 1);
  const sections = first.sections;
  assert.ok(sections.overview.points >= 0);
  assert.ok(sections.grahamNumber.number > 0);
  assert.ok(['宽', '窄', '无', '未知'].includes(sections.moat.rating));
  assert.ok(['summer', 'winter', 'autumn', 'spring', 'neutral'].includes(sections.marks.season.code));
  assert.ok(sections.dow.primary.name);
  assert.ok(Array.isArray(sections.elliott.waves));
  assert.equal(sections.canslim.dims.length, 7);
  assert.ok(sections.canslim.dims.every((dim) => dim.score >= 1 && dim.score <= 10));
  assert.ok(sections.indicators.bollinger);
  assert.ok(sections.memo.rows.length >= 5);
  assert.ok(sections.memo.risks.length >= 1);
  assert.ok(sections.memo.stops.length >= 1);
  // 格雷厄姆场景与回测均带预格式化的让球文本（页面不再依赖运行时函数）。
  for (const scenario of sections.graham.scenarios) {
    assert.equal(typeof scenario.fairText, 'string');
    assert.equal(typeof scenario.lineText, 'string');
  }
  for (const row of sections.graham.backtest.rows) {
    assert.equal(row.fairTexts.length, 3);
    assert.equal(typeof row.lineText, 'string');
  }
  // 对比组为同档次对手（不是固定的曼城/阿森纳/利物浦）。
  const withPeers = data.teams.filter((team) => team.peers.list.length > 0);
  assert.ok(withPeers.length >= data.teams.length - 4, '大部分球队应有同档次对手');
  for (const team of data.teams) {
    const memo = team.sections.memo;
    assert.equal(memo.rows.reduce((sum, row) => sum + row.points, 0), memo.vote);
    assert.ok(memo.rows.every((row) => row.rule.length > 0));
    const active = memo.scoring.actionRules.filter((rule) => rule.active);
    assert.equal(active.length, 1);
    assert.ok(memo.action.text.startsWith(active[0].label));
    for (const dim of team.sections.canslim.dims) assert.ok(dim.score >= 1 && dim.score <= 10, `${team.name} CAN SLIM ${dim.key} 越界`);
    assert.ok(!Number.isNaN(team.sections.memo.vote), `${team.name} 投票无效`);
    for (const peer of team.peers.list) assert.notEqual(peer.name, team.name, '同档次对手不能包含本队');
    for (const row of team.sections.moat.compare) assert.notEqual(row.name, team.name, '护城河对比不能包含本队');
  }
});
