<script setup>
import { useScheduleDifficulty } from '../composables/useScheduleDifficulty';

const { title, league, season, columns, description, total, query, visibleRows, sortBy, ariaSort, formatCell, scheduleItems } = useScheduleDifficulty();
</script>

<template>
  <main class="app schedule-difficulty-page">
    <header>
      <p class="eyebrow">{{ league }} / TEAM AGENT · {{ season }}</p>
      <h1>{{ title }}</h1>
      <p class="subtitle">按报告统计时点的未来联赛对手平均排名，比较各队赛程难度。平均排名越低，赛程越凶险。</p>
    </header>
    <p class="note">沿用现有报告快照，统计时点及比赛范围见下方说明；保留原排名，不自动更新赛程。点击表头可切换排序。</p>
    <section class="filters" aria-label="赛程难度排行榜筛选">
      <label class="search">搜索球队<input v-model="query" type="search" placeholder="输入球队名称"></label>
      <span class="subtitle" aria-live="polite">显示 {{ visibleRows.length }} / {{ total }} 支球队</span>
    </section>
    <div class="table-wrap schedule-difficulty-table" role="region" aria-label="赛程难度排行榜表格" tabindex="0">
      <table>
        <thead><tr>
          <th v-for="column in columns" :key="column" scope="col" :aria-sort="ariaSort(column)">
            <button type="button" @click="sortBy(column)">{{ column }} <span aria-hidden="true">↕</span></button>
          </th>
        </tr></thead>
        <tbody>
          <tr v-for="row in visibleRows" :key="row['球队']">
            <td v-for="column in columns" :key="column" :class="{ 'team-name': column === '球队', 'schedule-fixtures': column === '未来赛程（对手/积分排名/时间/主客）' }">
              <ul v-if="column === '未来赛程（对手/积分排名/时间/主客）' && row[column] !== null"><li v-for="fixture in scheduleItems(row)" :key="fixture">{{ fixture }}</li></ul>
              <template v-else>{{ formatCell(row[column], column) }}</template>
            </td>
          </tr>
          <tr v-if="!visibleRows.length"><td :colspan="columns.length" class="empty">没有符合搜索条件的球队。</td></tr>
        </tbody>
      </table>
    </div>
    <p class="footnote schedule-source">{{ description }}</p>
  </main>
</template>

