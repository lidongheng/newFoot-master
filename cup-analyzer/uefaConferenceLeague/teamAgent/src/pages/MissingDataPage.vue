<script setup>
import { useMissingDataPage } from '../composables/useMissingDataPage';

const props = defineProps({ pageKey: { type: String, required: true } });
const { data, page, title } = useMissingDataPage(props.pageKey);
</script>

<template>
  <main class="app">
    <header>
      <p class="eyebrow">UEFA CONFERENCE LEAGUE / TEAM AGENT · {{ data.season }}</p>
      <h1>{{ title }}</h1>
    </header>
    <section class="empty-state missing-report" role="status">
      <strong>当前没有可展示的数据来源</strong>
      <p>{{ page.detail }}</p>
      <p class="source-path">缺少来源：{{ page.source }}</p>
    </section>
  </main>
</template>
