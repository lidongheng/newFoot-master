<script setup>
import { usePlayerOverview } from '../composables/usePlayerOverview.js';

const { teamIdentity, columns, selectedColumns, visibleColumns, players, sortedPlayers, summary, loading, error, refresh, selectAllColumns, clearColumns, handleSortChange, formatCell } = usePlayerOverview();
</script>

<template>
  <main class="player-page">
    <header class="page-heading">
      <div>
        <div class="team-name">{{ teamIdentity.name }} · {{ teamIdentity.season }}</div>
        <h1>球员概览</h1>
      </div>
      <el-tag effect="plain">英足总杯</el-tag>
    </header>

    <el-card shadow="never" class="players-card">
      <div class="table-toolbar">
        <div class="table-title">
          <span>球队人员</span>
          <el-text v-if="summary" type="info" size="small">
            共 {{ summary.total }} 人 · {{ summary.players }} 名球员 / {{ summary.coaches }} 名主教练
          </el-text>
        </div>
        <div class="table-actions">
          <el-button :loading="loading" @click="refresh">刷新</el-button>
          <el-popover placement="bottom-end" :width="340" trigger="click">
            <template #reference>
              <el-button circle aria-label="筛选展示列" title="筛选展示列">
                <el-icon :size="18">
                  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="m9.5 3-.7 2.1-2 .9-2-.5-2.3 4 1.4 1.6v2.3L2.5 15l2.3 4 2-.5 2 .9.7 2.1h4.6l.7-2.1 2-.9 2 .5 2.3-4-1.4-1.6v-2.3L21.1 9l-2.3-4-2 .5-2-.9L14.1 3Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
                    <circle cx="11.8" cy="12.2" r="3.2" stroke="currentColor" stroke-width="1.5" />
                  </svg>
                </el-icon>
              </el-button>
            </template>
            <div class="column-toolbar">
              <strong>展示列</strong>
              <div>
                <el-button link type="primary" @click="selectAllColumns">全选</el-button>
                <el-button link @click="clearColumns">清空</el-button>
              </div>
            </div>
            <el-checkbox-group v-model="selectedColumns" class="column-options" aria-label="选择展示列">
              <el-checkbox v-for="column in columns" :key="column.key" :value="column.key">{{ column.label }}</el-checkbox>
            </el-checkbox-group>
          </el-popover>
        </div>
      </div>

      <el-alert v-if="error" :title="error" type="error" show-icon :closable="false" class="load-error" />
      <el-skeleton v-if="loading && players === null" animated :rows="8" />
      <template v-if="players !== null">
        <el-table v-if="visibleColumns.length" v-loading="loading" :data="sortedPlayers" row-key="person_id" stripe border height="calc(100vh - 270px)" empty-text="暂无球员数据" @sort-change="handleSortChange">
          <el-table-column v-for="column in visibleColumns" :key="column.key" :prop="column.key" :label="column.label" :min-width="column.width" :fixed="column.fixed" :formatter="formatCell" sortable="custom" show-overflow-tooltip />
        </el-table>
        <el-empty v-else description="请选择需要展示的列" />
        <p class="table-note">“缺失”表示未提供的数据；出场、首发、进球、助攻及扑救为对应赛季的英足总杯统计。</p>
      </template>
    </el-card>
  </main>
</template>

<style>
body { margin: 0; }
</style>

<style scoped>
.player-page {
  min-height: calc(100vh - 48px);
  box-sizing: border-box;
  padding: 28px 32px;
  background: var(--el-fill-color-light);
  color: var(--el-text-color-primary);
  font-family: 'Helvetica Neue', Helvetica, 'PingFang SC', 'Microsoft YaHei', Arial, sans-serif;
}
.page-heading, .table-toolbar, .table-actions, .column-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.page-heading { margin-bottom: 24px; }
.team-name { color: var(--el-text-color-secondary); font-size: 14px; }
h1 { margin: 8px 0 0; font-size: 26px; font-weight: 600; }
.players-card { border-radius: 8px; }
.table-toolbar { gap: 16px; margin-bottom: 18px; }
.table-title { display: flex; align-items: baseline; gap: 16px; font-weight: 600; }
.table-actions { flex-shrink: 0; gap: 10px; }
.table-actions > .el-button { margin-left: 0; }
.column-toolbar { padding-bottom: 12px; border-bottom: 1px solid var(--el-border-color-lighter); }
.column-options { display: grid; grid-template-columns: 1fr 1fr; gap: 2px 12px; padding-top: 10px; }
.column-options :deep(.el-checkbox) { margin-right: 0; }
.load-error { margin-bottom: 16px; }
.table-note { margin: 14px 0 0; font-size: 12px; color: var(--el-text-color-secondary); }
@media (max-width: 760px) {
  .player-page { padding: 20px 12px; }
  .table-title { flex-direction: column; gap: 6px; }
}
</style>
