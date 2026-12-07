<script setup>
import { useTeamAgentPages } from './composables/useTeamAgentPages';

const { activePage, activeComponent, showXgStory, showOdds, showBroadStrength, showSplitStandings } = useTeamAgentPages();
</script>

<template>
  <nav class="page-nav" aria-label="页面导航">
    <button type="button" :aria-pressed="activePage === 'xg'" @click="showXgStory">xG告诉我们的故事</button>
    <button type="button" :aria-pressed="activePage === 'odds'" @click="showOdds">冠军与降级赔率</button>
    <button type="button" :aria-pressed="activePage === 'strength'" @click="showBroadStrength">球队广实排行榜</button>
    <button type="button" :aria-pressed="activePage === 'splitStandings'" @click="showSplitStandings">分割全场积分榜</button>
  </nav>
  <KeepAlive>
    <component :is="activeComponent" />
  </KeepAlive>
</template>
