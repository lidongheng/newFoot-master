import { computed, ref } from 'vue';
import XgStory from '../pages/XgStory.vue';
import MarketOdds from '../pages/MarketOdds.vue';
import TeamPower from '../pages/TeamPower.vue';
import MissingDataPage from '../pages/MissingDataPage.vue';

const PAGE_DEFINITIONS = [
  { key: 'blackHorse', label: '黑马指数', component: MissingDataPage },
  { key: 'xg', label: 'xG告诉我们的故事', component: XgStory },
  { key: 'odds', label: '欧会杯冠军赔率', component: MarketOdds },
  { key: 'broadStrength', label: '球队广实排行榜', component: MissingDataPage },
  { key: 'masterTheory', label: '大师理论 · 价值投注分析(供参考)', component: MissingDataPage },
  { key: 'teamPower', label: '球队战力', component: TeamPower },
  { key: 'scheduleDifficulty', label: '赛程难度排行榜', component: MissingDataPage },
  { key: 'teamOverview', label: '球队概览', component: MissingDataPage },
];

const MISSING_PAGE_KEYS = new Set(['blackHorse', 'broadStrength', 'masterTheory', 'scheduleDifficulty', 'teamOverview']);

export function useTeamAgentPages() {
  const activePage = ref('blackHorse');
  const pages = PAGE_DEFINITIONS;
  const activeDefinition = computed(() => pages.find((page) => page.key === activePage.value));
  const activeComponent = computed(() => activeDefinition.value.component);
  const activePageProps = computed(() => {
    if (MISSING_PAGE_KEYS.has(activePage.value)) return { pageKey: activePage.value };
    return {};
  });

  function showPage(pageKey) {
    if (!pages.some((page) => page.key === pageKey)) throw new Error(`未知的欧会杯 TeamAgent 页面：${pageKey}`);
    activePage.value = pageKey;
  }

  return { activePage, activeComponent, activePageProps, pages, showPage };
}
