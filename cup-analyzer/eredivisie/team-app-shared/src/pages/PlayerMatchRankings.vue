<script setup>
import { usePlayerMatchRankings } from '../composables/usePlayerMatchRankings.js';

const {
  teamIdentity,
  matches,
  matchesLoading,
  matchesError,
  selectedMatchId,
  matchData,
  detailLoading,
  detailError,
  selectedIndicatorIds,
  indicatorQuery,
  filteredIndicators,
  scope,
  focusedPlayerKey,
  focusedPlayer,
  focusedMetricRows,
  ownTeamName,
  opponentTeamName,
  visibleMetricCards,
  loadMatches,
  selectMatch,
  matchOptionLabel,
  playerOptionLabel,
  selectAllIndicators,
  clearIndicators,
  toggleIndicator,
  formatMetricValue,
  formatMinutes,
  formatRank,
  playerRowClass,
} = usePlayerMatchRankings();
</script>

<template>
  <main class="match-rankings-page">
    <header class="page-heading">
      <div>
        <div class="team-name">{{ teamIdentity.name }} · {{ teamIdentity.season }}</div>
        <h1>单场球员表现</h1>
      </div>
      <el-tag effect="plain">只统计选中的本场比赛</el-tag>
    </header>

    <el-card shadow="never" class="match-picker-card">
      <div class="picker-heading">
        <div>
          <strong>先选择一场已完赛比赛</strong>
          <p>选择后加载本场双方球员指标，不会自动选中比赛。</p>
        </div>
        <el-button :loading="matchesLoading" @click="loadMatches">刷新比赛列表</el-button>
      </div>
      <el-select
        :model-value="selectedMatchId"
        filterable
        clearable
        :loading="matchesLoading"
        placeholder="请选择本队的一场比赛"
        aria-label="选择已完赛比赛"
        class="match-select"
        @change="selectMatch"
      >
        <el-option v-for="match in matches" :key="match.matchId" :value="match.matchId" :label="matchOptionLabel(match)" />
      </el-select>
      <el-alert v-if="matchesError" :title="matchesError" type="error" show-icon :closable="false" class="status-alert" />
      <el-alert v-if="detailError" :title="detailError" type="error" show-icon :closable="false" class="status-alert" />
      <el-skeleton v-if="matchesLoading && matches === null" animated :rows="3" />
      <el-empty v-if="matches !== null && matches.length === 0" description="本赛季暂无已完赛比赛" />
      <el-skeleton v-if="detailLoading" animated :rows="6" class="detail-skeleton" />
    </el-card>

    <template v-if="matchData !== null">
      <el-card shadow="never" class="match-summary-card">
        <div class="match-summary">
          <div>
            <div class="match-date">{{ matchData.match.date }} · 第 {{ matchData.match.round }} 轮</div>
            <div class="match-teams">
              <strong>{{ matchData.match.home.teamName }}</strong>
              <span class="match-score">{{ matchData.match.score }}</span>
              <strong>{{ matchData.match.away.teamName }}</strong>
            </div>
          </div>
          <el-tag type="info" effect="plain">{{ matchData.players.length }} 名球员记录</el-tag>
        </div>
      </el-card>

      <el-card shadow="never" class="indicator-filter-card">
        <div class="section-toolbar">
          <div>
            <strong>本场指标筛选</strong>
            <el-text type="info" size="small">已选 {{ selectedIndicatorIds.length }} / {{ matchData.indicators.length }}</el-text>
          </div>
          <div class="filter-actions">
            <el-input v-model="indicatorQuery" clearable placeholder="搜索指标名称" aria-label="搜索指标" />
            <el-button link type="primary" @click="selectAllIndicators">全选</el-button>
            <el-button link @click="clearIndicators">清空</el-button>
          </div>
        </div>
        <el-table v-if="filteredIndicators.length" :data="filteredIndicators" row-key="id" border stripe height="320">
          <el-table-column label="显示" width="72" align="center">
            <template #default="{ row }">
              <el-checkbox :model-value="selectedIndicatorIds.includes(row.id)" :aria-label="`显示${row.label}`" @change="toggleIndicator(row.id, $event)" />
            </template>
          </el-table-column>
          <el-table-column prop="group" label="类别" width="120" />
          <el-table-column prop="label" label="指标" min-width="200" />
          <el-table-column prop="unit" label="单位" width="100" />
          <el-table-column prop="field" label="源字段" min-width="170" show-overflow-tooltip />
        </el-table>
        <el-empty v-else description="没有匹配的指标" />
      </el-card>

      <el-card shadow="never" class="focus-card">
        <div class="section-toolbar">
          <div>
            <strong>关注球员</strong>
            <p>汇总他在本场各指标的数值、全场名次和队内名次。</p>
          </div>
          <el-select v-model="focusedPlayerKey" filterable clearable placeholder="选择本场球员" aria-label="选择关注球员" class="player-select">
            <el-option v-for="player in matchData.players" :key="player.key" :value="player.key" :label="playerOptionLabel(player)" />
          </el-select>
        </div>
        <template v-if="focusedPlayer !== null">
          <div class="focused-player-summary">
            <strong>{{ focusedPlayer.playerName }}</strong>
            <el-tag effect="plain">{{ focusedPlayer.teamName }}</el-tag>
            <el-tag type="info" effect="plain">{{ focusedPlayer.shirtNumber === null ? '球衣号码缺失' : `#${focusedPlayer.shirtNumber}` }}</el-tag>
            <el-tag type="info" effect="plain">{{ focusedPlayer.position === null ? '位置缺失' : focusedPlayer.position }}</el-tag>
            <el-tag type="info" effect="plain">上场 {{ formatMinutes(focusedPlayer.minutes) }}</el-tag>
          </div>
          <el-table v-if="focusedMetricRows.length" :data="focusedMetricRows" border stripe height="360" class="focus-metrics-table">
            <el-table-column prop="group" label="类别" width="120" />
            <el-table-column prop="label" label="指标" min-width="210" />
            <el-table-column prop="value" label="本场数据" min-width="130" />
            <el-table-column prop="allRank" label="全场名次" min-width="130" />
            <el-table-column prop="teamRank" label="所属队名次" min-width="140" />
          </el-table>
          <el-empty v-else description="当前没有选中的指标" />
        </template>
        <el-empty v-else description="选择球员后查看他的本场数据" />
      </el-card>

      <section class="ranking-section">
        <div class="ranking-heading">
          <div>
            <h2>本场指标前五名</h2>
            <p>名次按本场数值从高到低排列；并列名次采用 1、1、3。0 分钟球员不参与排名。</p>
          </div>
          <el-tabs v-model="scope" class="scope-tabs">
            <el-tab-pane label="全部（双方）" name="all" />
            <el-tab-pane :label="`本队（${ownTeamName}）`" name="own" />
            <el-tab-pane :label="`对手（${opponentTeamName}）`" name="opponent" />
          </el-tabs>
        </div>
        <el-empty v-if="visibleMetricCards.length === 0" description="先在上方选择需要查看的指标" />
        <el-row v-else :gutter="16">
          <el-col v-for="metric in visibleMetricCards" :key="metric.id" :xs="24" :xl="12" class="metric-column">
            <el-card shadow="never" class="metric-card">
              <div class="metric-heading">
                <div>
                  <strong>{{ metric.label }}</strong>
                  <el-tag size="small" effect="plain">{{ metric.unit }}</el-tag>
                  <el-tag size="small" type="info" effect="plain">{{ metric.group }}</el-tag>
                </div>
                <el-text type="info" size="small">显示前 {{ metric.rows.length }} 名</el-text>
              </div>
              <el-text type="info" size="small" class="metric-note">
                有效 {{ metric.rankedCount }} 人 · 缺失 {{ metric.missingCount }} 人 · 0 分钟未排名 {{ metric.zeroMinuteCount }} 人
              </el-text>
              <el-table :data="metric.rows" row-key="key" border stripe :row-class-name="playerRowClass" empty-text="本场没有可排名的数据">
                <el-table-column label="球员" min-width="170">
                  <template #default="{ row }">
                    <div class="rank-player-name">{{ row.playerName }}</div>
                    <div class="rank-player-detail">
                      {{ row.shirtNumber === null ? '号码缺失' : `#${row.shirtNumber}` }} · {{ row.position === null ? '位置缺失' : row.position }}
                    </div>
                  </template>
                </el-table-column>
                <el-table-column prop="teamName" label="球队" min-width="120" show-overflow-tooltip />
                <el-table-column label="上场时间" min-width="110">
                  <template #default="{ row }">{{ formatMinutes(row.minutes) }}</template>
                </el-table-column>
                <el-table-column label="数据" min-width="100">
                  <template #default="{ row }">{{ formatMetricValue(row.value, metric.unit) }}</template>
                </el-table-column>
                <el-table-column label="全场名次" width="100">
                  <template #default="{ row }">{{ formatRank(row.allRank) }}</template>
                </el-table-column>
                <el-table-column label="队内名次" width="100">
                  <template #default="{ row }">{{ formatRank(row.teamRank) }}</template>
                </el-table-column>
              </el-table>
            </el-card>
          </el-col>
        </el-row>
      </section>
    </template>
  </main>
</template>

<style scoped>
.match-rankings-page {
  min-height: calc(100vh - 48px);
  box-sizing: border-box;
  padding: 24px 32px 40px;
  background: var(--el-fill-color-light);
  color: var(--el-text-color-primary);
  font-family: 'Helvetica Neue', Helvetica, 'PingFang SC', 'Microsoft YaHei', Arial, sans-serif;
}
.page-heading, .picker-heading, .section-toolbar, .match-summary, .ranking-heading, .metric-heading, .filter-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.page-heading { margin-bottom: 20px; }
.team-name { color: var(--el-text-color-secondary); font-size: 14px; }
h1 { margin: 8px 0 0; font-size: 26px; font-weight: 600; }
h2 { margin: 0; font-size: 20px; }
.match-picker-card, .match-summary-card, .indicator-filter-card, .focus-card { margin-bottom: 16px; border-radius: 8px; }
.picker-heading p, .section-toolbar p, .ranking-heading p { margin: 6px 0 0; color: var(--el-text-color-secondary); font-size: 13px; }
.match-select { width: min(100%, 760px); margin-top: 16px; }
.status-alert { margin-top: 14px; }
.detail-skeleton { margin-top: 18px; }
.match-date { color: var(--el-text-color-secondary); font-size: 14px; }
.match-teams { display: flex; align-items: center; gap: 18px; margin-top: 8px; font-size: 20px; }
.match-score { font-size: 24px; font-weight: 700; font-variant-numeric: tabular-nums; }
.section-toolbar { gap: 16px; margin-bottom: 14px; }
.filter-actions { gap: 10px; }
.filter-actions .el-input { width: 240px; }
.player-select { width: min(100%, 480px); }
.focused-player-summary { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 12px 0; }
.focused-player-summary strong { margin-right: 4px; font-size: 18px; }
.focus-metrics-table { margin-top: 10px; }
.ranking-section { margin-top: 26px; }
.ranking-heading { align-items: flex-end; gap: 16px; margin-bottom: 16px; }
.scope-tabs { min-width: 430px; }
.scope-tabs :deep(.el-tabs__header) { margin-bottom: 0; }
.metric-column { margin-bottom: 16px; }
.metric-card { height: 100%; border-radius: 8px; }
.metric-heading { gap: 8px; margin-bottom: 6px; }
.metric-heading > div { display: flex; align-items: center; flex-wrap: wrap; gap: 7px; }
.metric-note { display: block; margin-bottom: 10px; }
.rank-player-name { font-weight: 600; }
.rank-player-detail { margin-top: 3px; color: var(--el-text-color-secondary); font-size: 12px; }
.metric-card :deep(.focused-player-row > td) { background: var(--el-color-primary-light-9) !important; }
@media (max-width: 760px) {
  .match-rankings-page { padding: 20px 12px 32px; }
  .picker-heading, .section-toolbar, .ranking-heading { align-items: stretch; flex-direction: column; }
  .filter-actions { flex-wrap: wrap; justify-content: flex-start; }
  .filter-actions .el-input { width: 100%; }
  .match-teams { gap: 10px; font-size: 16px; }
  .match-score { font-size: 20px; }
  .scope-tabs { min-width: 0; width: 100%; }
}
</style>

