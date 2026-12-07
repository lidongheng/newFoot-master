import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildStrengthTiers, formatTierLines } from '../src/composables/useStrengthTiers.mjs';

const report = JSON.parse(readFileSync(new URL('../球队广实排行榜.json', import.meta.url), 'utf8'));

function scoreRows(scores) {
  return scores.map((score, index) => ({ '球队': `球队${index + 1}`, '广实排名分': score, '联赛排名': index + 1 }));
}

test('当前数据自动分档符合四至五档规则，逐队保留、顺序不变且同分不拆档', () => {
  const before = JSON.stringify(report);
  const tiers = buildStrengthTiers(report.rows);
  assert.ok(tiers.length >= 4 && tiers.length <= 5);
  assert.deepEqual(tiers.flat(), report.rows);
  for (const tier of tiers) assert.ok(tier.length >= 3 && tier.length <= 7);
  const scoreToTier = new Map();
  tiers.forEach((tier, tierIndex) => {
    for (const row of tier) {
      const score = row['广实排名分'];
      if (scoreToTier.has(score)) assert.equal(scoreToTier.get(score), tierIndex);
      scoreToTier.set(score, tierIndex);
    }
  });
  const lines = formatTierLines(tiers);
  assert.equal(lines.length, tiers.length);
  assert.ok(lines.every((line) => /^第.+档次：.+（\d+\.\d{2}）/.test(line)));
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
  assert.ok([4, 5].includes(forward.length));
  assert.deepEqual(forward, reversed);
  // 分档只在正分差处切分：第一档末队分数必须小于第二档首队分数。
  assert.ok(forward[0].at(-1)['广实排名分'] < forward[1][0]['广实排名分']);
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
