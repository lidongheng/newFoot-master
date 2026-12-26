const test = require('node:test');
const assert = require('node:assert/strict');
const { init, sync } = require('./store');
const { review } = require('./review');

test('复核结果只保留与本队相关的赛程缺口', async () => {
  const db = await init(':memory:');
  try {
    const catalog = sync(db);
    const addGap = (slug, text) => {
      catalog.gaps.push(text);
      if (!catalog.gapsBySlug.has(slug)) catalog.gapsBySlug.set(slug, []);
      catalog.gapsBySlug.get(slug).push(text);
    };
    addGap('eliteSerien', 'eliteSerien 赛程不可得 模拟');
    addGap('faCup', 'faCup 赛程不可得 模拟');
    const result = await review(db, catalog, 20, undefined, async () => ({ changes: [] }),
      async game => ({ data: { stats: { marker: game.id } }, gaps: [] }));
    assert.ok(!result.gaps.includes('eliteSerien 赛程不可得 模拟'));
    assert.ok(result.gaps.includes('faCup 赛程不可得 模拟'));
  } finally {
    db.close();
  }
});
