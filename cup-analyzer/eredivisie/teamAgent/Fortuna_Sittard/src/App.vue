<script setup>
import { useTeamWorkspace } from '@eredivisie/team-app-shared/team-workspace';

const { activePage } = useTeamWorkspace();
</script>

<template>
  <div class="team-workspace">
    <el-tabs v-model="activePage" class="team-page-tabs">
      <el-tab-pane label="球员概览" name="PlayerOverview" />
      <el-tab-pane label="球队未来一个月赛程" name="FutureSchedule" />
      <el-tab-pane label="球队最近赛程" name="RecentSchedule" />
      <el-tab-pane label="单场球员表现" name="PlayerMatchRankings" />
      <el-tab-pane label="球队记忆" name="FootballMemory" />
    </el-tabs>
    <component :is="activePage" />
  </div>
</template>

<style scoped>
.team-workspace {
  min-height: 100vh;
  background: var(--el-fill-color-light);
}
.team-page-tabs {
  margin: 0;
}
.team-page-tabs :deep(.el-tabs__header) {
  margin-bottom: 0;
  padding: 0 32px;
  background: #fff;
}
.team-page-tabs :deep(.el-tabs__nav-wrap::after) {
  background-color: var(--el-border-color-lighter);
}
@media (max-width: 760px) {
  .team-page-tabs :deep(.el-tabs__header) {
    padding: 0 12px;
  }
}
</style>
