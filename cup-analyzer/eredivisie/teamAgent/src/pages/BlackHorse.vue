<script setup>
import { useBlackHorse } from '../composables/useBlackHorse';

const { available, message, season, title, totalRounds, note, collectedAt, source, columns, rows, visibleRows, query, summary, sortBy, ariaSort, formatCell, barWidth, barClass } = useBlackHorse();
</script>

<template>
  <main class="app">
    <header>
      <p class="eyebrow">EREDIVISIE / TEAM AGENT · {{ season ?? '' }}</p>
      <h1>{{ title }}</h1>
      <p class="subtitle">黑马指数＝（实际积分−当前预期积分）÷当前预期积分。当前预期积分＝全季预期积分×已赛场次÷全部轮次。</p>
    </header>
    <template v-if="available">
      <section class="filters" aria-label="黑马指数筛选">
        <label>球队搜索
          <input v-model="query" type="search" placeholder="输入球队名称">
        </label>
        <span class="subtitle" aria-live="polite">显示 {{ visibleRows.length }} / {{ rows.length }} 支球队 · 已完赛 {{ summary.matches }} 场</span>
      </section>
      <p v-if="note" class="note">{{ note }}<span v-if="collectedAt"> 采集日期：{{ collectedAt }}。</span><span v-if="source"> 来源：{{ source }}。</span></p>
      <div class="table-wrap blackhorse-table" role="region" aria-label="黑马指数表格" tabindex="0">
        <table>
          <thead>
            <tr>
              <th v-for="column in columns" :key="column" scope="col" :aria-sort="ariaSort(column)">
                <button type="button" @click="sortBy(column)">{{ column }} <span aria-hidden="true">↕</span></button>
              </th>
              <th scope="col">偏离对比</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in visibleRows" :key="row['球队']">
              <td v-for="column in columns" :key="column" :class="{ 'team-name': column === '球队', missing: row[column] === null }">{{ formatCell(row[column], column) }}</td>
              <td class="blackhorse-bar-cell">
                <span v-if="row['黑马指数'] === null" class="missing">缺失</span>
                <span v-else class="blackhorse-bar" :class="barClass(row['黑马指数'])"><span :style="{ width: barWidth(row['黑马指数']) + '%' }"></span></span>
              </td>
            </tr>
            <tr v-if="!visibleRows.length"><td :colspan="columns.length + 1" class="empty">没有符合搜索条件的球队。</td></tr>
          </tbody>
        </table>
      </div>
      <p class="footnote">实际积分为本地赛程全部已完赛比赛累计（胜 3、平 1、负 0）；当前预期积分按已赛场次占 {{ totalRounds }} 轮的比例折算，使用未舍入值计算与排序；同指数并列名次，未赛球队指数缺失并排在最后。</p>
    </template>
    <section v-else class="note empty-state" role="status">
      <strong>{{ message }}</strong>
      <span>预期积分数据补齐后，本页自动显示黑马指数。</span>
    </section>
  </main>
</template>

