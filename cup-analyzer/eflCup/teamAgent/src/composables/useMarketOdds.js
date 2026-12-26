import { computed } from 'vue';
import winner from '../../../data/冠军赔率.json';
import relegation from '../../../data/降级赔率.json';

export function useMarketOdds() {
  const markets = computed(() => [
    { title: '冠军赔率', source: winner },
    { title: '降级赔率', source: relegation },
  ].map(({ title, source }) => ({
    title,
    season: source.season,
    collectedAt: source.collectedAt,
    timezone: source.collectionTimezone,
    quoteTimeNote: source.quoteTimeNote,
    sourceUrl: source.sourceUrl,
    oddsBasis: source.oddsBasis,
    notes: source.notes,
    // 各市场独立按原始数值升序排列，只在展示时格式化为两位小数。
    rows: Object.entries(source.odds).map(([team, odds]) => ({ team, odds })).sort((a, b) => a.odds - b.odds),
  })));

  function formatOdds(odds) {
    return odds.toFixed(2);
  }

  return { markets, formatOdds };
}
