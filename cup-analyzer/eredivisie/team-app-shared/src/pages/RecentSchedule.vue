<script setup>
import { useRecentSchedule } from '../composables/useRecentSchedule.js';

const { teamIdentity, schedule, loading, error, query, rows, columns, metadataRows, filteredRows, visibleRows, refresh, handleSortChange, rowKey, hasField, formatRowValue } = useRecentSchedule();
</script>

<template>
  <main class="recent-schedule-page">
    <header class="page-heading">
      <div>
        <div class="team-name">{{ teamIdentity.name }} · {{ teamIdentity.season }}</div>
        <h1>球队最近赛程</h1>
      </div>
      <el-tag effect="plain">包含近期已完赛</el-tag>
    </header>

    <el-card shadow="never" class="schedule-card">
      <div class="table-toolbar">
        <div>
          <strong>结构化赛程</strong>
          <p v-if="schedule !== null" class="schedule-counts">
            近期已完赛 {{ schedule.recentMatches.length }} 场 · 本场 1 场 · 后续赛程 {{ schedule.matches.length }} 场
          </p>
        </div>
        <div class="table-actions">
          <el-text v-if="rows !== null" type="info" size="small">共 {{ rows.length }} 条，当前显示 {{ filteredRows.length }} 条</el-text>
          <el-input v-model="query" placeholder="搜索赛程字段或内容" clearable aria-label="搜索赛程" />
          <el-button :loading="loading" @click="refresh">刷新</el-button>
        </div>
      </div>

      <el-alert v-if="error" :title="error" type="error" show-icon :closable="false" class="load-error" />
      <el-skeleton v-if="loading && schedule === null" animated :rows="8" />
      <template v-if="schedule !== null">
        <section class="schedule-metadata">
          <h2>赛程 JSON 字段</h2>
          <el-descriptions :column="4" border size="small">
            <el-descriptions-item v-for="item in metadataRows" :key="item.field" :label="item.field">
              {{ item.value }}
            </el-descriptions-item>
          </el-descriptions>
        </section>

        <section class="schedule-records">
          <h2>全部比赛记录</h2>
          <p class="schedule-note">比赛字段按来源 JSON 原样展示；近期已完赛取自 recentMatches，本场取自 currentMatch，后续赛程取自 matches。不按日期再次截断 recentMatches，以保留 JSON 中的完整记录。</p>
          <el-table
            v-loading="loading"
            :data="visibleRows"
            :row-key="rowKey"
            stripe
            border
            height="calc(100vh - 470px)"
            empty-text="没有匹配的赛程"
            @sort-change="handleSortChange"
          >
            <el-table-column v-for="column in columns" :key="column" :prop="column" :label="column" min-width="150" sortable="custom" show-overflow-tooltip>
              <template #default="{ row }">
                <span v-if="hasField(row, column)">{{ formatRowValue(row[column]) }}</span>
              </template>
            </el-table-column>
          </el-table>
        </section>
      </template>
    </el-card>
  </main>
</template>

<style scoped>
.recent-schedule-page {
  min-height: calc(100vh - 48px);
  box-sizing: border-box;
  padding: 24px 32px;
  background: var(--el-fill-color-light);
  color: var(--el-text-color-primary);
  font-family: 'Helvetica Neue', Helvetica, 'PingFang SC', 'Microsoft YaHei', Arial, sans-serif;
}
.page-heading, .table-toolbar, .table-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.page-heading { margin-bottom: 20px; }
.team-name { color: var(--el-text-color-secondary); font-size: 14px; }
h1 { margin: 8px 0 0; font-size: 26px; font-weight: 600; }
.schedule-card { border-radius: 8px; }
.table-toolbar { gap: 16px; margin-bottom: 18px; }
.table-actions { flex-shrink: 0; gap: 12px; }
.table-actions .el-input { width: 280px; }
.schedule-counts { margin: 7px 0 0; color: var(--el-text-color-secondary); font-size: 13px; }
.schedule-metadata { margin-bottom: 22px; }
.schedule-records h2, .schedule-metadata h2 { margin: 0 0 12px; font-size: 16px; font-weight: 600; }
.schedule-note { margin: 0 0 12px; color: var(--el-text-color-secondary); font-size: 13px; line-height: 1.8; }
.load-error { margin-bottom: 16px; }
@media (max-width: 760px) {
  .recent-schedule-page { padding: 20px 12px; }
  .table-toolbar, .table-actions { align-items: stretch; flex-direction: column; }
  .table-actions .el-input { width: 100%; }
  .schedule-counts { line-height: 1.8; }
}
</style>

