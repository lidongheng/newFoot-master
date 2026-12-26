<script setup>
import { useTeamOverview } from '../composables/useTeamOverview';
import SourceMark from '../components/SourceMark.vue';

const { data, selectedId, selected, readyCount } = useTeamOverview();
</script>

<template>
  <main class="app overview-page">
    <header>
      <p class="eyebrow">TEAM AGENT · {{ data.season }} · 球队概览</p>
      <h1>球队概览</h1>
      <p class="subtitle">从球队表现、战力、关键球员到后续赛程，一页了解所选球队。内容沿用各队已有概览，统计范围以源报告为准。</p>
    </header>
    <section class="filters" aria-label="概览球队选择">
      <label>查看球队
        <select v-model="selectedId" aria-label="查看球队"><option v-for="team in data.teams" :key="team.id" :value="team.id">{{ team.name }}</option></select>
      </label>
      <p class="filter-note">已接入 {{ readyCount }} / {{ data.teams.length }} 支球队。切换球队即可查看；资料缺失会单独说明，更新概览后需重启开发服务或重新构建。</p>
    </section>
    <section v-if="selected.status === 'error'" class="theory-card overview-error" role="alert">
      <p class="overview-kicker">资料待补齐</p><h2>{{ selected.name }} · 概览暂不可用</h2>
      <p>{{ selected.error }}</p><p class="card-desc">未填入替代数据。其他已生成球队可正常查看。</p>
    </section>
    <template v-if="selected.status === 'ready'">
      <div class="overview-team-heading"><h2>{{ selected.name }}</h2><span>杯赛历程与表现</span><SourceMark :source="selected.source" /></div>
      <section class="theory-card" aria-labelledby="overview-performance">
        <h2 id="overview-performance">一、球队表现</h2>
        <p class="card-desc">场面创造、进球兑现与盘路表现，数值及排名均保留源报告口径。</p>
        <div class="stat-grid">
          <div v-for="stat in selected.sections.performance" :key="stat.label" class="stat"><span class="stat-label">{{ stat.label }}</span><strong>{{ stat.value === null ? '缺失' : stat.value }}</strong><span v-if="stat.rank !== null" class="overview-rank">第 {{ stat.rank }} 名</span></div>
        </div>
      </section>
      <section class="theory-card" aria-labelledby="overview-power">
        <h2 id="overview-power">二、球队战力</h2>
        <div class="stat-grid"><div v-for="stat in selected.sections.power" :key="stat.label" class="stat"><span class="stat-label">{{ stat.label }}</span><strong>{{ stat.value === null ? '缺失' : stat.value }}</strong><span v-if="stat.rank !== null" class="overview-rank">第 {{ stat.rank }} 名</span></div></div>
      </section>
      <section class="theory-card" aria-labelledby="overview-odds">
        <h2 id="overview-odds">三、赔率定位</h2>
        <div class="stat-grid"><div v-for="item in selected.sections.odds" :key="item.label" class="stat"><span class="stat-label">{{ item.label }}</span><strong>{{ item.text }}</strong></div></div>
        <p class="card-desc">赔率和名次沿用概览快照，包括并列排名等原始表述。</p>
      </section>
      <section class="theory-card" aria-labelledby="overview-next-five">
        <h2 id="overview-next-five">四、已公布杯赛对手</h2>
        <div class="overview-fixture-summary"><span>对手平均排名 <strong>第 {{ selected.sections.future.averageRank }} 名</strong></span><span>赛程难度排行榜 <strong>第 {{ selected.sections.future.difficultyRank }} 名</strong></span></div>
        <ol class="overview-opponents"><li v-for="(opponent, index) in selected.sections.future.opponents" :key="index"><span class="overview-fixture-index">{{ index + 1 }}</span><strong>{{ opponent.name }}</strong><span class="overview-venue">{{ opponent.venue }}</span></li></ol>
        <p class="card-desc">顺序、主客场及难度排名保留概览生成时的赛程快照。</p>
      </section>
      <section class="theory-card" aria-labelledby="overview-players">
        <h2 id="overview-players">五、关键球员</h2>
        <p class="card-desc">每位球员的出场统计、能力与关键指标来自原概览。</p>
        <p v-if="!selected.sections.players.length">暂无关键球员样本</p><div class="overview-players"><article v-for="player in selected.sections.players" :key="player.number" class="overview-player"><span class="overview-shirt">{{ player.number }}</span><div><h3>{{ player.name }}</h3><p>{{ player.profile }}</p><span class="overview-player-metrics">{{ player.metrics }}</span></div></article></div>
      </section>
      <section class="theory-card" aria-labelledby="overview-month">
        <h2 id="overview-month">六、未来一个月赛程</h2>
        <p class="card-desc">日期、赛事、对阵及开球间隔沿用概览记录，不以当前时间重算。</p>
        <ol class="overview-schedule"><li v-for="(match, index) in selected.sections.monthly" :key="index"><div class="overview-match-date"><strong>{{ match.date }}</strong><span>{{ match.time }}</span></div><div class="overview-match-main"><span>{{ match.competition }}</span><strong>{{ match.fixture }}</strong></div><div class="overview-match-interval"><span>距上场开球</span><strong>{{ match.interval }}</strong></div></li></ol>
      </section>
      <details class="overview-original"><summary>查看原始概览正文与来源</summary><p class="footnote">{{ selected.source }}</p><p v-for="(paragraph, index) in selected.sections.paragraphs" :key="index">{{ paragraph }}</p></details>
    </template>
  </main>
</template>
