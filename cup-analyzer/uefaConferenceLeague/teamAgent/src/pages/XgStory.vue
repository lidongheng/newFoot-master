<script setup>
import { useXgStory } from '../composables/useXgStory';

const { data, report, query, visibleRows, sortBy, ariaSort, formatCell, startStage, endStage, rangeError, rangeLabel, sourceMessage, isWholeRange, showAllStages } = useXgStory();
</script>

<template>
  <main class="app">
    <header>
      <p class="eyebrow">UEFA CONFERENCE LEAGUE / TEAM AGENT · {{ data.season }}</p>
      <h1>xG告诉我们的故事</h1>
      <p class="subtitle">阶段积分为所选正赛比赛按胜 3、平 1、负 0 计算的比较榜，不是官方积分榜或晋级榜。</p>
    </header>

    <section class="filters" aria-label="xG 报告筛选">
      <label>开始阶段
        <select v-model="startStage" aria-label="开始阶段">
          <option v-for="stage in data.stages" :key="stage.key" :value="stage.key">{{ stage.label }}</option>
        </select>
      </label>
      <span class="range-divider">至</span>
      <label>结束阶段
        <select v-model="endStage" aria-label="结束阶段">
          <option v-for="stage in data.stages" :key="stage.key" :value="stage.key">{{ stage.label }}</option>
        </select>
      </label>
      <button class="all-rounds" type="button" :aria-pressed="isWholeRange" @click="showAllStages">全部正赛阶段</button>
      <label class="search">球队搜索
        <input v-model="query" type="search" placeholder="输入球队名称">
      </label>
    </section>

    <p v-if="rangeError" class="error" role="alert">{{ rangeError }}</p>
    <template v-else-if="!report.available">
      <section class="empty-state missing-report" role="status">
        <strong>当前没有可展示的 xG 报告</strong>
        <p>{{ report.detail }}</p>
      </section>
    </template>
    <template v-else>
      <p class="note">当前范围：{{ rangeLabel }}。赛程已完赛 {{ data.completedScheduleMatches }} 场；球队目录中通过核心文件校验的比赛有 {{ data.completeBasicDataMatches }} 场。来源：{{ report.source }}。</p>
      <p v-if="sourceMessage" class="error" role="status">{{ sourceMessage }}</p>
      <div v-else class="table-wrap xg-table" role="region" aria-label="xG 比较表格" tabindex="0">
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
      <details class="strength-rules team-power-source">
        <summary>查看数据来源与统计口径</summary>
        <p>{{ report.description }}</p>
        <p>总盘字段沿用源文件统计范围，不随阶段筛选重算；杯赛源总盘可能包含资格赛。</p>
      </details>
    </template>
  </main>
</template>
