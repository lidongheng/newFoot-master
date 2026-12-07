import { computed, ref } from 'vue';
import XgStory from '../pages/XgStory.vue';
import MarketOdds from '../pages/MarketOdds.vue';
import BroadStrength from '../pages/BroadStrength.vue';
import SplitStandings from '../pages/SplitStandings.vue';

export function useTeamAgentPages() {
  const activePage = ref('xg');
  const pages = new Map([['xg', XgStory], ['odds', MarketOdds], ['strength', BroadStrength], ['splitStandings', SplitStandings]]);
  const activeComponent = computed(() => pages.get(activePage.value));

  function showXgStory() {
    activePage.value = 'xg';
  }

  function showOdds() {
    activePage.value = 'odds';
  }

  function showBroadStrength() {
    activePage.value = 'strength';
  }

  function showSplitStandings() {
    activePage.value = 'splitStandings';
  }

  return { activePage, activeComponent, showXgStory, showOdds, showBroadStrength, showSplitStandings };
}
