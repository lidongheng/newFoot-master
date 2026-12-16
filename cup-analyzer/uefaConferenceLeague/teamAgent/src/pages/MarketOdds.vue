<script setup>
import { useMarketOdds } from '../composables/useMarketOdds';

const { data, report, query, rows, visibleRows, sortBy, ariaSort, formatCell } = useMarketOdds();
</script>

<template>
  <main class="app">
    <header>
      <p class="eyebrow">UEFA CONFERENCE LEAGUE / TEAM AGENT · {{ data.season }}</p>
      <h1>{{ report.title }}</h1>
      <p class="subtitle">本地手工维护的冠军欧赔快照；欧会杯没有降级赔率榜。</p>
    </header>
    <section v-if="!report.available" class="empty-state missing-report" role="status">
      <strong>当前没有可展示的冠军赔率</strong>
      <p>{{ report.detail }}</p>
    </section>
    <template v-else>
    <section class="filters" aria-label="欧会杯赔率筛选">
      <label class="search">搜索球队<input v-model="query" type="search" placeholder="输入球队名称"></label>
      <span class="subtitle" aria-live="polite">显示 {{ visibleRows.length }} / {{ rows.length }} 支球队</span>
    </section>
    <p class="note">来源：{{ report.source }}<span v-if="report.updatedAt"> · 更新日期：{{ report.updatedAt }}</span>。赔率沿用源文件十进制值。</p>
    <div class="table-wrap odds-table" role="region" aria-label="欧会杯冠军赔率表格" tabindex="0">
      <table>
        <thead><tr>
          <th scope="col" aria-sort="none">序号</th>
          <th v-for="column in report.columns" :key="column" scope="col" :aria-sort="ariaSort(column)">
            <button type="button" @click="sortBy(column)">{{ column }} <span aria-hidden="true">↕</span></button>
          </th>
        </tr></thead>
        <tbody>
          <tr v-for="(row, index) in visibleRows" :key="row[report.columns[0]]">
            <td>{{ index + 1 }}</td>
            <td v-for="column in report.columns" :key="column" :class="{ 'team-name': column === '球队' }">{{ formatCell(row[column]) }}</td>
          </tr>
          <tr v-if="visibleRows.length === 0"><td :colspan="report.columns.length + 1" class="empty">没有符合搜索条件的球队。</td></tr>
        </tbody>
      </table>
    </div>
    </template>
  </main>
</template>
