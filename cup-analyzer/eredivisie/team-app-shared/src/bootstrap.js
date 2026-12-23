import FootballMemory from '../../../football-memory-ui/FootballMemory.vue';
import identity from 'virtual:eredivisie-team-identity';
import * as Vue from 'vue';
import { loadSharedAssets } from './sharedAssets.js';
import PlayerOverview from './pages/PlayerOverview.vue';
import FutureSchedule from './pages/FutureSchedule.vue';
import RecentSchedule from './pages/RecentSchedule.vue';
import PlayerMatchRankings from './pages/PlayerMatchRankings.vue';

export async function mountTeamApp(component) {
  // Element Plus 的浏览器成品依赖全局 Vue，必须与单文件组件使用同一个实例。
  window.Vue = Vue;
  await loadSharedAssets();
  const app = Vue.createApp(component);
  app.use(window.ElementPlus, { locale: window.ElementPlusLocaleZhCn });
  app.component('PlayerOverview', PlayerOverview);
  app.component('FutureSchedule', FutureSchedule);
  app.component('RecentSchedule', RecentSchedule);
  app.component('PlayerMatchRankings', PlayerMatchRankings);
  app.provide('footballTeam', { ...identity, league: 'eredivisie' });
  app.component('FootballMemory', FootballMemory);
  app.mount('#app');
  return app;
}

