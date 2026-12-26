<script setup>
import { useFutureSchedule } from '../composables/useFutureSchedule.js';

const { teamIdentity, schedule, loading, error, query, totalRows, filteredRows, visibleRows, refresh, handleSortChange, levelClass, columnWidth } = useFutureSchedule();
</script>

<template>
  <main class="schedule-page">
    <header class="page-heading">
      <div>
        <div class="team-name">{{ teamIdentity.name }} · {{ teamIdentity.season }}</div>
        <h1>球队未来一个月赛程</h1>
      </div>
      <el-tag effect="plain">英足总杯</el-tag>
    </header>

    <el-card shadow="never" class="schedule-card">
      <div class="table-toolbar">
        <strong>{{ schedule?.title }}</strong>
        <div class="table-actions">
          <el-text v-if="totalRows !== null" type="info" size="small">共 {{ totalRows }} 条，当前显示 {{ filteredRows.length }} 条</el-text>
          <el-input v-model="query" placeholder="搜索赛事、轮次、对阵或备注" clearable aria-label="搜索赛程" />
          <el-button :loading="loading" @click="refresh">刷新</el-button>
        </div>
      </div>

      <el-alert v-if="error" :title="error" type="error" show-icon :closable="false" class="load-error" />
      <el-skeleton v-if="loading && schedule === null" animated :rows="8" />
      <template v-if="schedule !== null">
        <p class="schedule-note">{{ schedule.note }}</p>
        <el-table v-loading="loading" :data="visibleRows" stripe border height="calc(100vh - 370px)" empty-text="没有匹配的赛程" @sort-change="handleSortChange">
          <el-table-column v-for="column in schedule.columns" :key="column" :prop="column" :label="column" :min-width="columnWidth(column)" sortable="custom" show-overflow-tooltip>
            <template v-if="column === '等级'" #default="{ row }">
              <span v-if="row['等级']" class="schedule-level" :class="levelClass(row['等级'])">{{ row['等级'] }}</span>
            </template>
          </el-table-column>
        </el-table>
      </template>
    </el-card>
  </main>
</template>

<style scoped>
.schedule-page {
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
.table-toolbar { gap: 16px; margin-bottom: 16px; }
.table-actions { flex-shrink: 0; gap: 12px; }
.table-actions .el-input { width: 280px; }
.schedule-note { margin: 0 0 16px; color: var(--el-text-color-secondary); font-size: 13px; line-height: 1.8; }
.load-error { margin-bottom: 16px; }
.schedule-level { display: inline-block; padding: 2px 9px; border-radius: 4px; font-weight: 600; white-space: nowrap; }
.schedule-level--danger { color: var(--el-color-danger); background: var(--el-color-danger-light-9); }
.schedule-level--warning { color: #9a6700; background: var(--el-color-warning-light-9); }
.schedule-level--good { color: #303133; background: var(--el-fill-color-light); }
.schedule-level--weekly { color: var(--el-color-success); background: var(--el-color-success-light-9); }
@media (max-width: 760px) {
  .schedule-page { padding: 20px 12px; }
  .table-toolbar, .table-actions { align-items: stretch; flex-direction: column; }
  .table-actions .el-input { width: 100%; }
}
</style>
