<script setup>
import { useXgStory } from '../composables/useXgStory';

const { season, rounds, columns, startRound, endRound, isAllRounds, rangeLabel, marketNote, selectRange, showAllRounds, query, rangeError, report, rows, visibleRows, incompleteSamples, sortBy, formatCell, ariaSort } = useXgStory();
</script>

<template>
  <main class="app">
    <header>
      <p class="eyebrow">EREDIVISIE / TEAM AGENT · {{ season }}</p>
      <h1>xG告诉我们的故事</h1>
      <p class="subtitle">选择一段赛程，观察创造机会、射门与实际进球之间的差异。</p>
    </header>

    <section class="filters" aria-label="报告筛选">
      <label>开始轮次
        <select v-model="startRound" aria-label="开始轮次" @change="selectRange">
          <option v-for="round in rounds" :key="round" :value="round">第 {{ round }} 轮</option>
        </select>
      </label>
      <span class="range-divider">至</span>
      <label>结束轮次
        <select v-model="endRound" aria-label="结束轮次" @change="selectRange">
          <option v-for="round in rounds" :key="round" :value="round">第 {{ round }} 轮</option>
        </select>
      </label>
      <button class="all-rounds" type="button" :aria-pressed="isAllRounds" @click="showAllRounds">全部轮次</button>
      <label class="search">球队搜索
        <input v-model="query" type="search" placeholder="输入球队名称">
      </label>
    </section>

    <p v-if="rangeError" class="error" role="alert">{{ rangeError }}</p>
    <template v-else>
      <div class="summary" aria-live="polite">
        <strong>{{ rangeLabel }}</strong>
        <span>已完赛 {{ report.expectedMatches }} 场 · 通过数据校验 {{ report.availableMatches }} 场</span>
        <span>显示 {{ visibleRows.length }} / {{ rows.length }} 支球队</span>
      </div>
      <p class="note">积分名次与三个表现指标按所选轮次统计。{{ marketNote }}</p>

      <div class="table-wrap" role="region" aria-label="xG球队排行榜" tabindex="0">
        <table>
          <thead>
            <tr>
              <th v-for="column in columns" :key="column" :aria-sort="ariaSort(column)" scope="col">
                <button type="button" @click="sortBy(column)">{{ column }} <span aria-hidden="true">↕</span></button>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in visibleRows" :key="row['球队']">
              <td v-for="column in columns" :key="column" :class="{ 'team-name': column === '球队', missing: row[column] === null }">{{ formatCell(row[column], column) }}</td>
            </tr>
            <tr v-if="!visibleRows.length">
              <td :colspan="columns.length" class="empty">
                <span v-if="!report.expectedMatches">所选轮次暂无已完赛比赛。</span>
                <span v-else>没有符合搜索条件的球队。</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <details v-if="incompleteSamples.length" class="quality">
        <summary>{{ incompleteSamples.length }} 支球队存在缺失样本，查看有效场次</summary>
        <ul>
          <li v-for="sample in incompleteSamples" :key="sample.team">{{ sample.team }}：应有 {{ sample.expected }} 场，xG 有效 {{ sample.xg }} 场，射门有效 {{ sample.shots }} 场。</li>
        </ul>
      </details>
      <p class="footnote">点击表头排序。场均数据只使用有效样本，缺失显示“缺失”；进球 − xG 使用同场有效 xG 样本。积分按胜 3、平 1、负 0 分计算，不含纪律扣分。数据为本地快照，更新源文件后需重启开发服务或重新构建。</p>
    </template>
  </main>
</template>

