<script setup>
import { useBroadStrength } from '../composables/useBroadStrength';

const { title, season, columns, total, description, query, tierLines, tierError, visibleRows, sortBy, ariaSort, formatCell } = useBroadStrength();
</script>

<template>
  <main class="app">
    <header>
      <p class="eyebrow">EREDIVISIE / TEAM AGENT · {{ season }}</p>
      <h1>{{ title }}</h1>
    </header>
    <section class="strength-tiers" aria-label="自动分档">
      <p v-for="line in tierLines" :key="line">{{ line }}</p>
      <p v-if="tierError" class="error" role="alert">{{ tierError }}</p>
    </section>
    <p class="subtitle">广实分越低越靠前。自动分为四至五档，兼顾相邻分差与每档人数，同分球队不拆档。</p>
    <details class="strength-rules">
      <summary>查看分档算法与评分口径</summary>
      <p>同时评估四档、五档的连续分组，每档 3–7 队，只在正分差处切分。方案评分＝边界分差之和÷正分差中位数−0.5×各档人数偏离平均人数的平方和−2×（档数−4）。</p>
      <p>选择评分最高的方案；评分差小于 1e-9 时，优先四档，再优先边界位置较早的方案。算法使用未舍入分数，括号内保留两位小数。</p>
      <p>{{ description }}</p>
    </details>
    <section class="filters" aria-label="广实榜筛选">
      <label>球队搜索
        <input v-model="query" type="search" placeholder="输入球队名称">
      </label>
      <span class="subtitle" aria-live="polite">显示 {{ visibleRows.length }} / {{ total }} 支球队</span>
    </section>
    <div class="table-wrap" role="region" aria-label="球队广实排行榜表格" tabindex="0">
      <table>
        <thead>
          <tr>
            <th v-for="column in columns" :key="column" scope="col" :aria-sort="ariaSort(column)">
              <button type="button" @click="sortBy(column)">{{ column }} <span aria-hidden="true">↕</span></button>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in visibleRows" :key="row['球队']">
            <td v-for="column in columns" :key="column" :class="{ 'team-name': column === '球队' }">{{ formatCell(row[column], column) }}</td>
          </tr>
          <tr v-if="!visibleRows.length"><td :colspan="columns.length" class="empty">没有符合搜索条件的球队。</td></tr>
        </tbody>
      </table>
    </div>
    <p class="footnote">读取本地广实排行榜快照，保留原分数与排名。搜索、表格排序不影响上方的全队分档。</p>
  </main>
</template>

