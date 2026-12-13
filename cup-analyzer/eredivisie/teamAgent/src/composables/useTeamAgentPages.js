import { computed, ref } from 'vue';
import XgStory from '../pages/XgStory.vue';
import MarketOdds from '../pages/MarketOdds.vue';
import BroadStrength from '../pages/BroadStrength.vue';
import BlackHorse from '../pages/BlackHorse.vue';
import MasterTheory from '../pages/MasterTheory.vue';
import TeamPower from '../pages/TeamPower.vue';
import ScheduleDifficulty from '../pages/ScheduleDifficulty.vue';
import TeamOverview from '../pages/TeamOverview.vue';

export function useTeamAgentPages() {
  const activePage = ref('blackHorse');
  const pages = new Map([['xg', XgStory], ['odds', MarketOdds], ['strength', BroadStrength], ['blackHorse', BlackHorse], ['theory', MasterTheory], ['power', TeamPower], ['scheduleDifficulty', ScheduleDifficulty], ['overview', TeamOverview]]);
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

  function showTeamPower() {
    activePage.value = 'power';
  }

  function showScheduleDifficulty() {
    activePage.value = 'scheduleDifficulty';
  }

  function showTeamOverview() {
    activePage.value = 'overview';
  }

  return { activePage, activeComponent, showXgStory, showOdds, showBroadStrength, showBlackHorse, showMasterTheory, showTeamPower, showScheduleDifficulty, showTeamOverview };
}

