const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const { createBlackHorseData } = require('../scripts/blackHorseData.cjs');

const data = createBlackHorseData();

test('黑马指数按当前预期积分计算，覆盖全部赛程球队', () => {
  assert.equal(data.available, true);
  assert.equal(data.season, '2026-2027');
  assert.equal(data.totalRounds, 38);
  assert.equal(data.rows.length, 20);
  assert.deepEqual(data.columns, ['黑马指数排名', '球队', '已赛', '实际积分', '全季预期积分', '当前预期积分', '黑马指数']);
  for (const row of data.rows) {
    assert.equal(row['当前预期积分'], row['全季预期积分'] * row['已赛'] / data.totalRounds);
    if (row['黑马指数'] === null) {
      assert.equal(row['已赛'], 0);
    } else {
      assert.equal(row['黑马指数'], (row['实际积分'] - row['当前预期积分']) / row['当前预期积分']);
    }
  }
  // 每场已完赛比赛计入两支球队；实际积分按胜 3、平 1 累计。
  assert.equal(data.rows.reduce((sum, row) => sum + row['已赛'], 0), data.summary.matches * 2);
  assert.equal(data.rows.reduce((sum, row) => sum + row['实际积分'], 0), 3 * data.summary.decisive + 2 * data.summary.drawn);
});

test('排名按未舍入指数降序，同指数并列，缺失排在最后', () => {
  let previous = Infinity;
  let seenMissing = false;
  for (const row of data.rows) {
    if (row['黑马指数'] === null) {
      seenMissing = true;
      continue;
    }
    assert.equal(seenMissing, false, '缺失值之后不应再出现数值行');
    assert.ok(row['黑马指数'] <= previous + 1e-12, `${row['球队']} 的指数未按降序排列`);
    previous = row['黑马指数'];
  }
  let rank = 0;
  let lastIndex;
  data.rows.forEach((row, position) => {
    if (position === 0 || row['黑马指数'] !== lastIndex) rank = position + 1;
    lastIndex = row['黑马指数'];
    assert.equal(row['黑马指数排名'], rank);
  });
});

test('预期积分文件缺失时返回暂无数据占位', () => {
  assert.deepEqual(createBlackHorseData({ expectedPointsFile: path.join(os.tmpdir(), 'no-such-expected-points.json') }), {
    available: false,
    title: '黑马指数',
    season: null,
    message: '暂无数据：预期积分数据尚未提供。',
  });
});
