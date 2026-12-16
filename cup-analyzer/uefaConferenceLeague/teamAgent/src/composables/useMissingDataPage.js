import { computed } from 'vue';
import { useUefaConferenceLeagueData } from './useUefaConferenceLeagueData';

const PAGE_TITLES = {
  blackHorse: '黑马指数',
  broadStrength: '球队广实排行榜',
  masterTheory: '大师理论 · 价值投注分析(供参考)',
  scheduleDifficulty: '赛程难度排行榜',
  teamOverview: '球队概览',
};

export function useMissingDataPage(pageKey) {
  const data = useUefaConferenceLeagueData();
  const page = computed(() => data.missingPages[pageKey]);
  const title = computed(() => PAGE_TITLES[pageKey]);
  return { data, page, title };
}
