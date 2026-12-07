import { computed, ref } from 'vue';
import XgStory from '../pages/XgStory.vue';
import MarketOdds from '../pages/MarketOdds.vue';
import BroadStrength from '../pages/BroadStrength.vue';
import BlackHorse from '../pages/BlackHorse.vue';
import MasterTheory from '../pages/MasterTheory.vue';

export function useTeamAgentPages() {
  const activePage = ref('theory');
  const pages = new Map([['xg', XgStory], ['odds', MarketOdds], ['strength', BroadStrength], ['blackHorse', BlackHorse], ['theory', MasterTheory]]);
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

  function showBlackHorse() {
    activePage.value = 'blackHorse';
  }

  function showMasterTheory() {
    activePage.value = 'theory';
  }

  return { activePage, activeComponent, showXgStory, showOdds, showBroadStrength, showBlackHorse, showMasterTheory };
}
