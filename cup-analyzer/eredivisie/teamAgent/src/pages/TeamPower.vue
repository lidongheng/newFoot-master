<script setup>
import { useTeamPower } from '../composables/useTeamPower';

const { title, league, season, columns, description, total, query, visibleRows, sortBy, ariaSort, formatCell } = useTeamPower();
</script>

<template>
  <main class="app team-power-page">
    <header>
      <p class="eyebrow">{{ league }} / TEAM AGENT · {{ season }}</p>
      <h1>{{ title }}</h1>
      <p class="subtitle">从积分、胜场、主场胜场与球队总身价，横向比较各队表现和阵容投入。</p>
    </header>
    <p class="note">默认按积分排名排列。点击表头可切换排序；胜场相同保留并列名次，身价保留源值，缺失项如实标注。</p>
    <section class="filters" aria-label="球队战力筛选">
      <label class="search">搜索球队<input v-model="query" type="search" placeholder="输入球队名称"></label>
      <span class="subtitle" aria-live="polite">显示 {{ visibleRows.length }} / {{ total }} 支球队</span>
    </section>
    <div class="table-wrap team-power-table" role="region" aria-label="球队战力表格" tabindex="0">
      <table>
        <thead><tr>
          <th v-for="column in columns" :key="column" scope="col" :aria-sort="ariaSort(column)">
            <button type="button" @click="sortBy(column)">{{ column }} <span aria-hidden="true">↕</span></button>
          </th>
        </tr></thead>
        <tbody>
          <tr v-for="row in visibleRows" :key="row['球队']">
            <td v-for="column in columns" :key="column" :class="{ 'team-name': column === '球队' }">{{ formatCell(row[column], column) }}</td>
          </tr>
          <tr v-if="!visibleRows.length"><td :colspan="columns.length" class="empty">没有符合搜索条件的球队。</td></tr>
        </tbody>
      </table>
    </div>
    <details class="strength-rules team-power-source"><summary>数据来源与统计口径</summary><p>{{ description }}</p></details>
  </main>
</template>

