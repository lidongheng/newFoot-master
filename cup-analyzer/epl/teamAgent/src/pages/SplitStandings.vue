<script setup>
import { useSplitStandings } from '../composables/useSplitStandings';

const { season, columns, cutoff, firstKickoff, lastKickoff, rangeError, leftRows, rightRows, movement, weeklyMovement, weeklyPoints, leftMatchCount, rightMatchCount, kickoffSummary, updateCutoff } = useSplitStandings();
</script>

<template>
  <main class="app">
    <header>
      <p class="eyebrow">EPL / TEAM AGENT · {{ season }}</p>
      <h1>分割全场积分榜</h1>
      <p class="subtitle">选择一个开赛时间，将已完赛场次分成前后两段，分别计算全场积分榜。</p>
    </header>
    <section class="filters" aria-label="积分榜时间切分">
      <label>切分时间（北京时间）
        <input v-model="cutoff" type="datetime-local" :min="firstKickoff" :max="lastKickoff" aria-label="切分时间（北京时间）" @change="updateCutoff">
      </label>
      <span class="split-summary">{{ kickoffSummary }}</span>
    </section>
    <p v-if="rangeError" class="error" role="alert">{{ rangeError }}</p>
    <template v-else>
      <div class="standings-grid">
        <section class="standings-panel" aria-label="指定时间之前的全场积分榜">
          <h2>指定时间之前 <span>({{ leftMatchCount }} 场)</span></h2>
          <div class="table-wrap standings-table" role="region" aria-label="指定时间之前积分榜表格" tabindex="0">
            <table>
              <thead><tr><th v-for="column in columns" :key="column" scope="col">{{ column }}</th></tr></thead>
              <tbody>
                <tr v-for="row in leftRows" :key="row['球队']">
                  <td>{{ row['名次'] ?? '—' }}</td><td class="team-name">{{ row['球队'] }}</td>
                  <td>{{ row['赛'] }}</td><td>{{ row['胜'] }}</td><td>{{ row['平'] }}</td><td>{{ row['负'] }}</td>
                  <td>{{ row['进'] }}</td><td>{{ row['失'] }}</td><td>{{ row['净'] }}</td><td>{{ row['积分'] }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
        <section class="standings-panel" aria-label="指定时间起的全场积分榜">
          <h2>指定时间起 <span>({{ rightMatchCount }} 场)</span></h2>
          <div class="table-wrap standings-table" role="region" aria-label="指定时间起积分榜表格" tabindex="0">
            <table>
              <thead><tr><th v-for="column in columns" :key="column" scope="col">{{ column }}</th></tr></thead>
              <tbody>
                <tr v-for="row in rightRows" :key="row['球队']">
                  <td>{{ row['名次'] ?? '—' }}</td><td class="team-name">{{ row['球队'] }}</td>
                  <td>{{ row['赛'] }}</td><td>{{ row['胜'] }}</td><td>{{ row['平'] }}</td><td>{{ row['负'] }}</td>
                  <td>{{ row['进'] }}</td><td>{{ row['失'] }}</td><td>{{ row['净'] }}</td><td>{{ row['积分'] }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>
      <section class="movement-summary" aria-label="排名变化总结">
        <h2>排名变化最快的球队</h2>
        <div class="movement-grid">
          <section>
            <h3>上升最快</h3>
            <ol>
              <li v-for="item in movement.up" :key="item.team">{{ item.team }}：第 {{ item.before }} → 第 {{ item.after }}（上升 {{ item.positions }} 位）</li>
              <li v-if="!movement.up.length" class="muted">没有球队排名上升。</li>
            </ol>
          </section>
          <section>
            <h3>下降最快</h3>
            <ol>
              <li v-for="item in movement.down" :key="item.team">{{ item.team }}：第 {{ item.before }} → 第 {{ item.after }}（下降 {{ item.positions }} 位）</li>
              <li v-if="!movement.down.length" class="muted">没有球队排名下降。</li>
            </ol>
          </section>
        </div>
      </section>
      <p class="footnote">积分榜按积分、净胜球、进球数、球队 ID 排序。任一阶段没有参赛场次的球队保留在榜单中，排名显示“—”，不参与升降名次统计。</p>
    </template>
    <section class="weekly-movement" aria-label="每周固定排名变化">
      <h2>每周三 21:00 分割榜排名变化</h2>
      <p class="subtitle">从首场完赛后的首个周三开始，到末场完赛日期之前的最后一个周三。此处始终按固定周三时刻计算，不受上方切分时间影响。</p>
      <div class="table-wrap weekly-movement-table" role="region" aria-label="每周分割榜排名变化表格" tabindex="0">
        <table>
          <thead>
            <tr><th scope="col">切分时间</th><th scope="col">上升最快前五位</th><th scope="col">下降最快前五位</th></tr>
          </thead>
          <tbody>
            <tr v-for="week in weeklyMovement" :key="week.cutoff">
              <td class="week-time">{{ week.cutoff }}</td>
              <td>
                <ol v-if="week.up.length">
                  <li v-for="item in week.up" :key="item.team">{{ item.team }}：第 {{ item.before }} → 第 {{ item.after }}（上升 {{ item.positions }} 位）</li>
                </ol>
                <span v-else class="muted">暂无排名上升</span>
              </td>
              <td>
                <ol v-if="week.down.length">
                  <li v-for="item in week.down" :key="item.team">{{ item.team }}：第 {{ item.before }} → 第 {{ item.after }}（下降 {{ item.positions }} 位）</li>
                </ol>
                <span v-else class="muted">暂无排名下降</span>
              </td>
            </tr>
            <tr v-if="!weeklyMovement.length"><td colspan="3" class="empty">当前赛程范围内没有符合条件的周三切分时刻。</td></tr>
          </tbody>
        </table>
      </div>
    </section>
    <section class="weekly-points" aria-label="每周排名变化积分榜">
      <h2>周度排名变化积分榜</h2>
      <p class="subtitle">每个周度上升榜按名次计 5、4、3、2、1 分，下降榜按 −5、−4、−3、−2、−1 分；累计总分，同分并列。此榜固定使用上方列出的周三切分数据。</p>
      <div class="table-wrap weekly-points-table" role="region" aria-label="周度排名变化积分表格" tabindex="0">
        <table>
          <thead>
            <tr><th scope="col">名次</th><th scope="col">球队</th><th scope="col">总分</th><th scope="col">上升积分</th><th scope="col">下降积分</th></tr>
          </thead>
          <tbody>
            <tr v-for="team in weeklyPoints" :key="team.team">
              <td>{{ team.rank }}</td><td class="team-name">{{ team.team }}</td><td>{{ team.totalPoints }}</td><td>{{ team.upPoints }}</td><td>{{ team.downPoints }}</td>
            </tr>
            <tr v-if="!weeklyPoints.length"><td colspan="5" class="empty">暂无可计分的周度排名变化。</td></tr>
          </tbody>
        </table>
      </div>
    </section>
  </main>
</template>
