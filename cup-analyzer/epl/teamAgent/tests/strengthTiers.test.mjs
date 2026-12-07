import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildStrengthTiers, formatTierLines } from '../src/composables/useStrengthTiers.mjs';

const report = JSON.parse(readFileSync(new URL('../球队广实排行榜.json', import.meta.url), 'utf8'));

function scoreRows(scores) {
  return scores.map((score, index) => ({ '球队': `球队${index + 1}`, '广实排名分': score, '联赛排名': index + 1 }));
}

test('当前数据自动生成四档，与手工分组和括号分数逐队一致', () => {
  const before = JSON.stringify(report);
  const tiers = buildStrengthTiers(report.rows);
  assert.deepEqual(tiers.map((tier) => tier.length), [4, 5, 5, 6]);
  assert.deepEqual(formatTierLines(tiers), [
    '第一档次：阿森纳（2.75）、布莱顿（3.25）、曼城（3.75）、利物浦（4.00）',
    '第二档次：布伦特福德（5.75）、伯恩茅斯（7.50）、托特纳姆热刺（7.75）、利兹联（8.75）、切尔西（8.75）',
    '第三档次：埃弗顿（11.75）、纽卡斯尔联（11.75）、阿斯顿维拉（12.00）、曼联（12.00）、诺丁汉森林（12.75）',
    '第四档次：富勒姆（13.75）、赫尔城（14.00）、桑德兰（15.75）、考文垂（16.75）、伊普斯维奇（16.75）、水晶宫（17.50）',
  ]);
  assert.equal(JSON.stringify(report), before);
});

test('五个分隔明显的簇选择五档，档内连续且不丢队', () => {
  const rows = scoreRows(Array.from({ length: 20 }, (_, index) => 1 + Math.floor(index / 4) * 10 + index % 4 * 0.1));
  const tiers = buildStrengthTiers(rows);
  assert.deepEqual(tiers.map((tier) => tier.length), [4, 4, 4, 4, 4]);
  assert.deepEqual(tiers.flat(), rows);
});

test('同分不拆档，全部同分或同分块超过人数上限时没有可行方案', () => {
  const rows = scoreRows([1, 1, 1, 1, 3, 3, 3, 3, 3, 6, 6, 6, 6, 6, 9, 9, 9, 9, 9, 9]);
  const tiers = buildStrengthTiers(rows);
  assert.deepEqual(tiers.map((tier) => tier.length), [4, 5, 5, 6]);
  const scoreToTier = new Map();
  tiers.forEach((tier, tierIndex) => {
    for (const row of tier) {
      const score = row['广实排名分'];
      if (scoreToTier.has(score)) assert.equal(scoreToTier.get(score), tierIndex);
      scoreToTier.set(score, tierIndex);
    }
  });
  assert.deepEqual(buildStrengthTiers(scoreRows(Array(20).fill(4))), []);
  assert.deepEqual(buildStrengthTiers(scoreRows([...Array(8).fill(1), ...Array(4).fill(3), ...Array(4).fill(6), ...Array(4).fill(9)])), []);
  assert.deepEqual(buildStrengthTiers(scoreRows([1, 2, 3])), []);
});

test('同评分优先四档及较早边界，输入顺序不改变结果', () => {
  const forward = buildStrengthTiers(report.rows);
  const reversed = buildStrengthTiers([...report.rows].reverse());
  assert.equal(forward.length, 4);
  assert.deepEqual(forward, reversed);
  assert.equal(forward[0].at(-1)['球队'], '利物浦');
});

test('分档使用未舍入分数，显示两位小数不影响同分规则', () => {
  const scores = [1, 1, 1, 1, 1.001, 1.001, 1.001, 1.001, 1.001, 3, 3, 3, 3, 3, 5, 5, 5, 5, 5, 5];
  const tiers = buildStrengthTiers(scoreRows(scores));
  assert.deepEqual(tiers.map((tier) => tier.length), [4, 5, 5, 6]);
  assert.ok(formatTierLines(tiers)[1].includes('球队5（1.00）'));
});

test('非法广实分明确报出球队，不用字符串转换或零值替代', () => {
  for (const invalid of [null, undefined, '2.75', NaN, Infinity, -1, 0]) {
    const rows = scoreRows([1, 2, 3]);
    rows[1]['广实排名分'] = invalid;
    assert.throws(() => buildStrengthTiers(rows), /球队2的广实排名分无效/);
  }
});
