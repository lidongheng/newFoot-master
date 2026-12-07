const assert = require('node:assert/strict');
const test = require('node:test');

// 四个联赛各有一份 team-app-shared，排行工具行为必须一致。
const implementations = [
  ['英超', '../../epl/team-app-shared/src/utils/playerMatchRankings.js'],
  ['意甲', '../../serieA/team-app-shared/src/utils/playerMatchRankings.js'],
  ['西甲', '../../laLiga/team-app-shared/src/utils/playerMatchRankings.js'],
  ['德甲', '../../bundesliga/team-app-shared/src/utils/playerMatchRankings.js'],
];

for (const [leagueName, file] of implementations) {
  test(`${leagueName}单场排行按本场有效数值计算并只返回当前范围前五名`, async () => {
    const { rankPlayersForIndicator, topFiveForScope } = await import(file);
    const players = [
      { key: 'h1', side: 'home', minutes: 90, values: { shots: 10 } },
      { key: 'h2', side: 'home', minutes: 90, values: { shots: 10 } },
      { key: 'h3', side: 'home', minutes: 90, values: { shots: 8 } },
      { key: 'h4', side: 'home', minutes: 90, values: { shots: 7 } },
      { key: 'h5', side: 'home', minutes: 90, values: { shots: 6 } },
      { key: 'h6', side: 'home', minutes: 0, values: { shots: 20 } },
      { key: 'a1', side: 'away', minutes: 90, values: { shots: 9 } },
      { key: 'a2', side: 'away', minutes: 90, values: { shots: 8 } },
      { key: 'a3', side: 'away', minutes: 90, values: { shots: 7 } },
      { key: 'a4', side: 'away', minutes: 90, values: { shots: 0 } },
      { key: 'a5', side: 'away', minutes: 90, values: { shots: null } },
    ];
    const ranked = rankPlayersForIndicator(players, 'shots');
    assert.equal(ranked.some((player) => player.key === 'h6'), false);
    assert.equal(ranked.some((player) => player.key === 'a5'), false);
    assert.deepEqual(ranked.filter((player) => player.value === 10).map((player) => player.allRank), [1, 1]);
    assert.equal(ranked.find((player) => player.key === 'h3').allRank, 4);
    assert.deepEqual(topFiveForScope(ranked, 'all', 'home').map((player) => player.key), ['h1', 'h2', 'a1', 'h3', 'a2']);
    assert.deepEqual(topFiveForScope(ranked, 'own', 'home').map((player) => player.key), ['h1', 'h2', 'h3', 'h4', 'h5']);
    assert.deepEqual(topFiveForScope(ranked, 'opponent', 'home').map((player) => player.key), ['a1', 'a2', 'a3', 'a4']);
    assert.equal(ranked.find((player) => player.key === 'a4').value, 0);
  });
}
