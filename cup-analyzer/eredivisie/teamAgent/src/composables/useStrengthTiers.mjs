const tierNames = ['第一档次', '第二档次', '第三档次', '第四档次', '第五档次'];
const displayNames = new Map([['曼彻斯特城', '曼城'], ['曼彻斯特联', '曼联']]);
const epsilon = 1e-9;

export function buildStrengthTiers(rows) {
  for (const row of rows) {
    const score = row['广实排名分'];
    if (typeof score !== 'number' || !Number.isFinite(score) || score < 1) {
      throw new Error(`${row['球队']}的广实排名分无效，无法自动分档。`);
    }
  }
  const sorted = [...rows].sort((a, b) => a['广实排名分'] - b['广实排名分'] || a['联赛排名'] - b['联赛排名']);
  const gaps = sorted.slice(1).map((row, index) => row['广实排名分'] - sorted[index]['广实排名分']);
  const positiveGaps = gaps.filter((gap) => gap > 0).sort((a, b) => a - b);
  if (!positiveGaps.length) return [];
  const middle = Math.floor(positiveGaps.length / 2);
  let median = positiveGaps[middle];
  if (positiveGaps.length % 2 === 0) median = (positiveGaps[middle - 1] + positiveGaps[middle]) / 2;
  let best = null;

  function consider(count, sizes, cuts) {
    const boundaryScore = cuts.reduce((sum, cut) => sum + gaps[cut - 1], 0) / median;
    const imbalance = sizes.reduce((sum, size) => sum + (size - sorted.length / count) ** 2, 0);
    const score = boundaryScore - 0.5 * imbalance - 2 * (count - 4);
    const candidate = { count, sizes, cuts, score };
    if (best === null || score - best.score >= epsilon) {
      best = candidate;
      return;
    }
    if (Math.abs(score - best.score) >= epsilon) return;
    if (count < best.count) {
      best = candidate;
      return;
    }
    if (count !== best.count) return;
    // 浮点评分相同时先选较少档数，再按数字比较边界，保证结果稳定。
    const different = cuts.findIndex((cut, index) => cut !== best.cuts[index]);
    if (different !== -1 && cuts[different] < best.cuts[different]) best = candidate;
  }

  function enumerate(count, start, sizes, cuts) {
    const remainingGroups = count - sizes.length;
    const remainingTeams = sorted.length - start;
    if (remainingTeams < remainingGroups * 3 || remainingTeams > remainingGroups * 7) return;
    if (remainingGroups === 1) {
      consider(count, [...sizes, remainingTeams], cuts);
      return;
    }
    for (let size = 3; size <= 7; size++) {
      const cut = start + size;
      // 只允许从正分差处切开，完全相同的广实分始终留在同档。
      if (cut >= sorted.length || gaps[cut - 1] === 0) continue;
      enumerate(count, cut, [...sizes, size], [...cuts, cut]);
    }
  }

  for (const count of [4, 5]) enumerate(count, 0, [], []);
  if (best === null) return [];
  let start = 0;
  return best.sizes.map((size) => {
    const teams = sorted.slice(start, start + size);
    start += size;
    return teams;
  });
}

export function formatTierLines(tiers) {
  return tiers.map((teams, index) => `${tierNames[index]}：${teams.map((team) => {
    let name = team['球队'];
    if (displayNames.has(name)) name = displayNames.get(name);
    return `${name}（${team['广实排名分'].toFixed(2)}）`;
  }).join('、')}`);
}

