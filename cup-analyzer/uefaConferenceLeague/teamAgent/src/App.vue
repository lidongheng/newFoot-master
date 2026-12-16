<script setup>
import { useTeamAgentPages } from './composables/useTeamAgentPages';

const { activePage, activeComponent, activePageProps, pages, showPage } = useTeamAgentPages();
</script>

<template>
  <nav class="page-nav" aria-label="页面导航">
    <button
      v-for="page in pages"
      :key="page.key"
      type="button"
      :aria-pressed="activePage === page.key"
      @click="showPage(page.key)"
    >{{ page.label }}</button>
  </nav>
  <KeepAlive>
    <component :is="activeComponent" :key="activePage" v-bind="activePageProps" />
  </KeepAlive>
</template>
