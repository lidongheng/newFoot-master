<script setup>
import { useTeamPower } from '../composables/useTeamPower';

const { data, report, query, rows, visibleRows, sortBy, ariaSort, formatCell } = useTeamPower();
</script>

<template>
  <main class="app">
    <header>
      <p class="eyebrow">UEFA CONFERENCE LEAGUE / TEAM AGENT · {{ data.season }}</p>
      <h1>{{ report.title }}</h1>
      <p class="subtitle">积分、胜场、主场胜场与球队总身价的跨队比较。欧会杯各阶段积分不等同于官方联赛阶段排名。</p>
    </header>
    <section v-if="!report.available" class="empty-state missing-report" role="status">
      <strong>当前没有可展示的球队战力报告</strong>
      <p>{{ report.detail }}</p>
    </section>
    <template v-else>
    <p class="note">默认按积分排名排列，列值直接读取报告快照。来源：{{ report.source }}。</p>
    <section class="filters" aria-label="球队战力筛选">
      <label class="search">搜索球队<input v-model="query" type="search" placeholder="输入球队名称"></label>
      <span class="subtitle" aria-live="polite">显示 {{ visibleRows.length }} / {{ rows.length }} 支球队</span>
    </section>
    <div class="table-wrap team-power-table" role="region" aria-label="球队战力表格" tabindex="0">
      <table>
        <thead><tr>
          <th v-for="column in report.columns" :key="column" scope="col" :aria-sort="ariaSort(column)">
            <button type="button" @click="sortBy(column)">{{ column }} <span aria-hidden="true">↕</span></button>
          </th>
        </tr></thead>
        <tbody>
          <tr v-for="row in visibleRows" :key="row['球队']">
            <td v-for="column in report.columns" :key="column" :class="{ 'team-name': column === '球队', missing: row[column] === null }">{{ formatCell(row[column]) }}</td>
          </tr>
          <tr v-if="visibleRows.length === 0"><td :colspan="report.columns.length" class="empty">没有符合搜索条件的球队。</td></tr>
        </tbody>
      </table>
    </div>
    <details class="strength-rules team-power-source"><summary>查看数据来源与统计口径</summary><p>{{ report.description }}</p></details>
    </template>
  </main>
</template>
