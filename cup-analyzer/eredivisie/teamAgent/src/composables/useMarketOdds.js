import { computed } from 'vue';
import data from 'virtual:market-odds-data';

export function useMarketOdds() {
  const markets = computed(() => data.map((market) => {
    if (!market.available) return market;
    const { title, source } = market;
    return {
      title,
      available: true,
      season: source.season,
      collectedAt: source.collectedAt,
      timezone: source.collectionTimezone,
      quoteTimeNote: source.quoteTimeNote,
      sourceUrl: source.sourceUrl,
      oddsBasis: source.oddsBasis,
      notes: source.notes,
      // 各市场独立按原始数值升序排列，只在展示时格式化为两位小数。
      rows: Object.entries(source.odds).map(([team, odds]) => ({ team, odds })).sort((a, b) => a.odds - b.odds),
    };
  }));

  function formatOdds(odds) {
    return odds.toFixed(2);
  }

  return { markets, formatOdds };
}

