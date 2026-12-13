<script setup>
import { useMasterTheory } from '../composables/useMasterTheory';
import SourceMark from '../components/SourceMark.vue';

const { data, selectedId, selected, comparisonPeers } = useMasterTheory();
const fmt = (value, unit = '') => (value === null || value === undefined ? '—' : `${value}${unit}`);
const src = data.sources;
</script>

<template>
  <main class="app">
    <header>
      <p class="eyebrow">TEAM AGENT · {{ data.season }} · 大师理论</p>
      <h1>大师理论 · 价值投注分析(供参考)</h1>
      <p class="subtitle">把格雷厄姆、巴菲特、马克斯、道氏、艾略特、欧奈尔的投资框架迁移到足球亚盘，用各球队文件夹里的比赛数据逐队实算。每个数据点旁的「?」可查看来源。</p>
    </header>

    <section class="filters" aria-label="球队选择">
      <label>分析球队
        <select v-model="selectedId" aria-label="分析球队">
          <option v-for="team in data.teams" :key="team.id" :value="team.id">{{ team.displayName }}（第 {{ team.rank }} 名）</option>
        </select>
      </label>
      <p class="filter-note">切换球队后全部章节即时重算；数据为本地快照，更新球队数据后需重启开发服务或重新构建。</p>
    </section>

    <template v-if="selected">
      <!-- 一、数据采集 -->
      <section class="theory-card" aria-labelledby="sec-data">
        <h2 id="sec-data">一、数据采集 · 关键数据概览</h2>
        <p class="card-desc">近 10 场战绩、进球、失球、赢盘率，场均 xG / xGA、控球率、射门，主客场拆分，并与同档次对手（广实分档）对比。</p>
        <div class="stat-grid">
          <div class="stat"><span class="stat-label">积分 / 排名<SourceMark :source="src.standings" /></span><strong>{{ selected.sections.overview.points }} 分 · 第 {{ selected.sections.overview.rank }} 名</strong></div>
          <div class="stat"><span class="stat-label">赛季战绩（{{ selected.sections.overview.played }} 场）<SourceMark :source="src.score" /></span><strong>{{ selected.sections.overview.w }}胜{{ selected.sections.overview.d }}平{{ selected.sections.overview.l }}负</strong></div>
          <div class="stat"><span class="stat-label">场均进球 / 失球<SourceMark :source="src.score" /></span><strong>{{ fmt(selected.sections.overview.gfAvg) }} / {{ fmt(selected.sections.overview.gaAvg) }}</strong></div>
          <div class="stat"><span class="stat-label">场均 xG / xGA<SourceMark :source="src.xg" /></span><strong>{{ fmt(selected.sections.overview.xgAvg) }} / {{ fmt(selected.sections.overview.xgaAvg) }}</strong></div>
          <div class="stat"><span class="stat-label">场均射门 / 控球率<SourceMark :source="src.shots" /></span><strong>{{ fmt(selected.sections.overview.shotsAvg) }} 次 / {{ fmt(selected.sections.overview.possAvg, '%') }}</strong></div>
          <div class="stat"><span class="stat-label">近10场赢盘率<SourceMark :source="src.cover" /></span><strong>{{ fmt(selected.sections.overview.coverRate, '%') }}</strong></div>
          <div class="stat"><span class="stat-label">近10场战绩<SourceMark :source="src.score" /></span><strong>{{ selected.sections.overview.last10.w }}胜{{ selected.sections.overview.last10.d }}平{{ selected.sections.overview.last10.l }}负</strong></div>
          <div class="stat"><span class="stat-label">近5场战绩<SourceMark :source="src.score" /></span><strong>{{ selected.sections.overview.last5.w }}胜{{ selected.sections.overview.last5.d }}平{{ selected.sections.overview.last5.l }}负（场均 {{ fmt(selected.sections.overview.last5.ppg) }} 分）</strong></div>
        </div>
        <h3>主客场拆分</h3>
        <div class="table-wrap">
          <table class="venue-table">
            <thead>
              <tr><th>场地</th><th>场次<SourceMark :source="src.score" /></th><th>战绩<SourceMark :source="src.score" /></th><th>场均得分<SourceMark :source="src.standings" /></th><th>场均进球<SourceMark :source="src.score" /></th><th>场均失球<SourceMark :source="src.score" /></th><th>场均xG<SourceMark :source="src.xg" /></th><th>赢盘率<SourceMark :source="src.cover" /></th></tr>
            </thead>
            <tbody>
              <tr v-for="venue in [['home', '主场'], ['away', '客场']]" :key="venue[0]">
                <template v-if="selected.sections.overview[venue[0]]">
                  <td>{{ venue[1] }}</td>
                  <td>{{ selected.sections.overview[venue[0]].played }}</td>
                  <td>{{ selected.sections.overview[venue[0]].w }}胜{{ selected.sections.overview[venue[0]].d }}平{{ selected.sections.overview[venue[0]].l }}负</td>
                  <td>{{ fmt(selected.sections.overview[venue[0]].ppg) }}</td>
                  <td>{{ fmt(selected.sections.overview[venue[0]].gfAvg) }}</td>
                  <td>{{ fmt(selected.sections.overview[venue[0]].gaAvg) }}</td>
                  <td>{{ fmt(selected.sections.overview[venue[0]].xgAvg) }}</td>
                  <td>{{ fmt(selected.sections.overview[venue[0]].coverRate, '%') }}</td>
                </template>
              </tr>
            </tbody>
          </table>
        </div>
        <h3>对比组（本队 vs 同档次对手 · {{ selected.peers.tierName }}<SourceMark :source="src.tier" />）</h3>
        <p v-if="selected.peers.list.length === 0" class="empty-note">当前无同档次对手（分档数据缺失或档内仅本队）。</p>
        <div v-else class="table-wrap">
          <table class="compare-table">
            <thead>
              <tr>
                <th>指标</th>
                <th v-for="entry in comparisonPeers" :key="entry.team.id" :class="{ highlight: entry.team.id === selected.id }">{{ entry.team.displayName }}</th>
              </tr>
            </thead>
            <tbody>
              <tr><td>积分 / 排名<SourceMark :source="src.standings" /></td><td v-for="entry in comparisonPeers" :key="entry.team.id" :class="{ highlight: entry.team.id === selected.id }">{{ entry.overview.points }} 分 · 第 {{ entry.overview.rank }} 名</td></tr>
              <tr><td>场均得分<SourceMark :source="src.standings" /></td><td v-for="entry in comparisonPeers" :key="entry.team.id" :class="{ highlight: entry.team.id === selected.id }">{{ fmt(entry.overview.ppg) }}</td></tr>
              <tr><td>场均进球<SourceMark :source="src.score" /></td><td v-for="entry in comparisonPeers" :key="entry.team.id" :class="{ highlight: entry.team.id === selected.id }">{{ fmt(entry.overview.gfAvg) }}</td></tr>
              <tr><td>场均失球<SourceMark :source="src.score" /></td><td v-for="entry in comparisonPeers" :key="entry.team.id" :class="{ highlight: entry.team.id === selected.id }">{{ fmt(entry.overview.gaAvg) }}</td></tr>
              <tr><td>场均 xG<SourceMark :source="src.xg" /></td><td v-for="entry in comparisonPeers" :key="entry.team.id" :class="{ highlight: entry.team.id === selected.id }">{{ fmt(entry.overview.xgAvg) }}</td></tr>
              <tr><td>场均 xGA<SourceMark :source="src.xga" /></td><td v-for="entry in comparisonPeers" :key="entry.team.id" :class="{ highlight: entry.team.id === selected.id }">{{ fmt(entry.overview.xgaAvg) }}</td></tr>
              <tr><td>近10场赢盘率<SourceMark :source="src.cover" /></td><td v-for="entry in comparisonPeers" :key="entry.team.id" :class="{ highlight: entry.team.id === selected.id }">{{ fmt(entry.overview.coverRate, '%') }}</td></tr>
              <tr><td>近10场 ATR<SourceMark :source="src.atr" /></td><td v-for="entry in comparisonPeers" :key="entry.team.id" :class="{ highlight: entry.team.id === selected.id }">{{ fmt(entry.team.sections.indicators.atr.value) }}</td></tr>
              <tr><td>护城河评级<SourceMark :source="src.moat" /></td><td v-for="entry in comparisonPeers" :key="entry.team.id" :class="{ highlight: entry.team.id === selected.id }">{{ entry.team.sections.moat.rating }}（{{ fmt(entry.team.sections.moat.score) }}）</td></tr>
              <tr><td>CAN SLIM 评级<SourceMark :source="src.canslim" /></td><td v-for="entry in comparisonPeers" :key="entry.team.id" :class="{ highlight: entry.team.id === selected.id }">{{ entry.team.sections.canslim.rating }}（{{ entry.team.sections.canslim.total }}/70）</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- 二、格雷厄姆安全边际 -->
      <section class="theory-card" aria-labelledby="sec-graham">
        <h2 id="sec-graham">二、格雷厄姆安全边际估值<SourceMark :source="src.formula" /></h2>
        <p class="card-desc">合理让球 = 本队同主客、对手与目标对手同广实档次的历史初盘均值（本队视角）。5/10/20为筛选后最近的同类样本数，实际场数见表；无匹配样本不估值。偏差 = 合理让球 − 初盘，安全边际阈值为 {{ data.marginMin }}。</p>
        <template v-if="selected.sections.graham.next">
          <p class="next-match">下一场：<strong>第 {{ selected.sections.graham.next.round }} 轮 · {{ selected.sections.graham.next.date }}</strong><SourceMark :source="src.rest" /> · {{ selected.sections.graham.next.venue === '主' ? '主场' : '客场' }}对 {{ selected.sections.graham.next.opponent }}<SourceMark :source="src.oppRank" /> · 初盘 {{ selected.sections.graham.next.lineText }}（主队视角）<SourceMark :source="src.line" /></p>
          <div class="table-wrap">
            <table>
              <thead>
                <tr><th>场景</th><th>合理让球（本队视角）<SourceMark :source="src.formula" /></th><th>初盘（本队视角）<SourceMark :source="src.line" /></th><th>偏差</th><th>判断</th></tr>
              </thead>
              <tbody>
                <tr v-for="scenario in selected.sections.graham.scenarios" :key="scenario.n">
                  <td>最近 {{ scenario.n }} 场同类样本（实际 {{ scenario.sampleCount }} 场）</td>
                  <td>{{ scenario.fairText }}<SourceMark v-if="scenario.sampleCount" :source="scenario.sampleSource" /></td>
                  <td>{{ scenario.lineText }}</td>
                  <td :class="{ positive: scenario.margin > 0, negative: scenario.margin < 0 }">{{ scenario.margin === null ? '—' : (scenario.margin > 0 ? '+' : '') + scenario.margin }}</td>
                  <td><span :class="['badge', `badge--${scenario.tone}`]">{{ scenario.verdict }}</span></td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-if="selected.sections.graham.conclusion" class="verdict-line">格雷厄姆视角判断：<span :class="['badge', `badge--${selected.sections.graham.conclusion.tone}`]">{{ selected.sections.graham.conclusion.text }}</span></p>
        </template>
        <p v-else class="empty-note">暂无下一场未赛比赛或初盘数据，无法计算安全边际。</p>
        <h3>历史验证（赛前合理让球 vs 实际初盘）</h3>
        <p class="card-desc">逐场取开赛前同主客、同档次对手的历史初盘均值（最近5/10/20个同类样本），与该场初盘对比。分档使用当前广实分档，非历史时点分档；偏差 ≥ {{ data.marginMin }} 视为低估本队，≤ −{{ data.marginMin }} 视为高估本队；再检验该信号是否赢盘。</p>
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>轮次</th><th>对手</th><th>主/客</th><th>合理让球（5/10/20个同类样本；括号为实际场数）<SourceMark :source="src.formula" /></th><th>初盘<SourceMark :source="src.line" /></th><th>信号判断</th><th>盘路结果<SourceMark :source="src.cover" /></th></tr>
            </thead>
            <tbody>
              <tr v-for="row in selected.sections.graham.backtest.rows" :key="row.round">
                <td>{{ row.round }}</td>
                <td>{{ row.opponent }}</td>
                <td>{{ row.venue }}</td>
                <td>{{ row.fairTexts.join(' / ') }}</td>
                <td>{{ row.lineText }}</td>
                <td>{{ row.verdict }}</td>
                <td>{{ row.prediction ? (row.hit ? '✓ 赢盘' : row.push ? '＝ 走盘' : '✗ 输盘') : '—' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="verdict-line">信号命中率<SourceMark :source="src.cover" />：5个同类样本 {{ fmt(selected.sections.graham.backtest.byN[5].rate, '%') }}（{{ selected.sections.graham.backtest.byN[5].hits }}/{{ selected.sections.graham.backtest.byN[5].trials }} 场）· 10个同类样本 {{ fmt(selected.sections.graham.backtest.byN[10].rate, '%') }}（{{ selected.sections.graham.backtest.byN[10].hits }}/{{ selected.sections.graham.backtest.byN[10].trials }} 场）· 20个同类样本 {{ fmt(selected.sections.graham.backtest.byN[20].rate, '%') }}（{{ selected.sections.graham.backtest.byN[20].hits }}/{{ selected.sections.graham.backtest.byN[20].trials }} 场）。走盘计半次命中；各窗口独立统计发出信号的场次。</p>
      </section>

      <!-- 三、格雷厄姆数 -->
      <section class="theory-card" aria-labelledby="sec-graham-number">
        <h2 id="sec-graham-number">三、格雷厄姆数（足球版）<SourceMark :source="src.formula" /></h2>
        <p class="card-desc">格雷厄姆数 = √(22.5 × 进攻产出 × 防守底蕴)。进攻产出（EPS 类比）= 场均进球 + 场均 xG；防守底蕴（BVPS 类比）= 3.5 −（场均失球 + 场均 xGA）。用「广实排名分」作为市场定价的对照。</p>
        <div class="stat-grid">
          <div class="stat"><span class="stat-label">进攻产出<SourceMark :source="src.xg" /></span><strong>{{ fmt(selected.sections.grahamNumber.attack) }}</strong></div>
          <div class="stat"><span class="stat-label">防守底蕴<SourceMark :source="src.xga" /></span><strong>{{ fmt(selected.sections.grahamNumber.defense) }}</strong></div>
          <div class="stat"><span class="stat-label">格雷厄姆数<SourceMark :source="src.formula" /></span><strong>{{ fmt(selected.sections.grahamNumber.number) }}（联赛第 {{ selected.sections.grahamNumber.numberRank }}）</strong></div>
          <div class="stat"><span class="stat-label">广实排名分（市价）<SourceMark :source="src.broad" /></span><strong>{{ fmt(selected.sections.grahamNumber.marketScore) }}（联赛第 {{ selected.sections.grahamNumber.marketRank }}）</strong></div>
        </div>
        <p class="verdict-line">格雷厄姆 vs 市场：<span :class="['badge', `badge--${selected.sections.grahamNumber.tone}`]">{{ selected.sections.grahamNumber.verdict }}</span></p>
        <details class="league-details">
          <summary>查看全联赛格雷厄姆数排行榜</summary>
          <div class="table-wrap">
            <table>
              <thead><tr><th>排名</th><th>球队</th><th>格雷厄姆数<SourceMark :source="src.formula" /></th><th>广实排名分<SourceMark :source="src.broad" /></th></tr></thead>
              <tbody>
                <tr v-for="(row, index) in selected.sections.grahamNumber.league" :key="row.name" :class="{ highlight: row.name === selected.name }">
                  <td>{{ index + 1 }}</td>
                  <td>{{ row.name }}</td>
                  <td>{{ fmt(row.number) }}</td>
                  <td>{{ fmt(row.marketScore) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </details>
      </section>

      <!-- 四、巴菲特护城河 -->
      <section class="theory-card" aria-labelledby="sec-moat">
        <h2 id="sec-moat">四、巴菲特护城河分析<SourceMark :source="src.moat" /></h2>
        <p class="card-desc">场面压制力30%、成绩兑现能力25%、客场竞争力20%、优势持续性15%、阵容厚度10%，按联赛百分位加权评分。宽：≥75分且净xG&gt;0、场均积分≥1.6、客场场均积分≥1.2；窄：≥55分且净xG&gt;0、场均积分≥1.3；其余为无。数据或样本不足为未知，不补值、不重分配权重。</p>
        <p class="verdict-line">护城河评级：<span :class="['badge', `badge--${selected.sections.moat.tone}`]">{{ selected.sections.moat.rating }}护城河（{{ fmt(selected.sections.moat.score) }} 分）</span></p>
        <p class="card-desc">本赛季样本：{{ selected.sections.moat.metrics.played }}场联赛、{{ selected.sections.moat.metrics.xgCount }}场有效xG、{{ selected.sections.moat.metrics.awayCount }}场有效客场、{{ selected.sections.moat.metrics.abilityCount }}名有能力记录的球员。最低要求分别为10场、8场、4场、18人。初始规则尚未历史校准。</p>
        <ul v-if="selected.sections.moat.reasons.length" class="dim-evidence">
          <li v-for="reason in selected.sections.moat.reasons" :key="reason">{{ reason }}</li>
        </ul>
        <div class="dim-list">
          <div v-for="dim in selected.sections.moat.dims" :key="dim.key" class="dim-item">
            <div class="dim-head">
              <strong>{{ dim.name }}（{{ dim.weight }}%）<SourceMark :source="src.moat" /></strong>
              <span class="dim-score">{{ dim.score === null ? '—' : dim.score }}</span>
            </div>
            <div class="dim-bar"><span :style="{ width: `${dim.score ?? 0}%` }"></span></div>
            <ul class="dim-evidence">
              <li v-for="line in dim.evidence" :key="line">{{ line }}</li>
            </ul>
          </div>
        </div>
        <h3>护城河对比（同档次对手）</h3>
        <p v-if="selected.sections.moat.compare.length === 0" class="empty-note">当前无同档次对手可比。</p>
        <div v-else class="table-wrap">
          <table>
            <thead><tr><th>球队</th><th>护城河评分<SourceMark :source="src.moat" /></th><th>评级</th></tr></thead>
            <tbody>
              <tr v-for="row in selected.sections.moat.compare" :key="row.name" :class="{ highlight: row.name === selected.name }">
                <td>{{ row.name }}</td>
                <td>{{ fmt(row.score) }}</td>
                <td>{{ row.rating }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- 五、马克斯周期 -->
      <section class="theory-card" aria-labelledby="sec-marks">
        <h2 id="sec-marks">五、霍华德·马克斯周期思维<SourceMark :source="src.formula" /></h2>
        <p class="card-desc">把市场情绪当钟摆：盘口围绕合理让球上下波动，推动力是大众情绪。用赢盘率（RSI）、状态动量（MACD）、盘口趋势判断球队处于周期的哪个位置。</p>
        <p class="verdict-line">周期位置：<span :class="['badge', `badge--${selected.sections.marks.season.tone}`]">{{ selected.sections.marks.season.name }}</span> {{ selected.sections.marks.season.desc }}</p>
        <div class="stat-grid">
          <div class="stat"><span class="stat-label">RSI（近10场赢盘率）<SourceMark :source="src.cover" /></span><strong>{{ fmt(selected.sections.marks.rsi10, '%') }} <span :class="['badge', `badge--${selected.sections.marks.rsiTone}`]">{{ selected.sections.marks.rsiStatus }}</span></strong></div>
          <div class="stat"><span class="stat-label">MACD（状态动量）<SourceMark :source="src.standings" /></span><strong>DIF {{ fmt(selected.sections.marks.macd.dif) }} · DEA {{ fmt(selected.sections.marks.macd.dea) }} · 柱 {{ fmt(selected.sections.marks.macd.hist) }}</strong></div>
          <div class="stat"><span class="stat-label">盘口趋势<SourceMark :source="src.line" /></span><strong>近5场均深 {{ fmt(selected.sections.marks.lineTrend.abs5) }} vs 前8场 {{ fmt(selected.sections.marks.lineTrend.abs8) }}：<span :class="['badge', `badge--${selected.sections.marks.lineTrend.tone}`]">{{ selected.sections.marks.lineTrend.direction }}</span></strong></div>
          <div class="stat"><span class="stat-label">赛程 / 阵容信号<SourceMark :source="src.injuries" /></span><strong>上一场休 {{ fmt(selected.sections.marks.schedule.nextRest, ' 天') }} · 场均休 {{ fmt(selected.sections.marks.schedule.avgRest, ' 天') }} · 近3场首发换血 {{ fmt(selected.sections.marks.schedule.churn3, '%') }} · 伤病 {{ selected.sections.marks.schedule.injuriesLast }} 人</strong></div>
        </div>
        <p v-if="selected.sections.marks.macd.trend" class="verdict-line">MACD 信号：<span :class="['badge', `badge--${selected.sections.marks.macd.tone}`]">{{ selected.sections.marks.macd.cross }}</span> {{ selected.sections.marks.macd.trend }}</p>
        <p v-if="selected.sections.marks.rsiDivergence" class="verdict-line">{{ selected.sections.marks.rsiDivergence }}</p>
        <p v-if="selected.sections.marks.hotWarning" class="warning-line">{{ selected.sections.marks.hotWarning }}</p>
        <p class="verdict-line">马克斯视角风险：<span :class="['badge', `badge--${selected.sections.marks.risk.tone}`]">{{ selected.sections.marks.risk.verdict }}</span> <SourceMark :source="src.market" /> {{ selected.sections.marks.schedule.note }}</p>
      </section>

      <!-- 六、道氏理论 -->
      <section class="theory-card" aria-labelledby="sec-dow">
        <h2 id="sec-dow">六、道氏理论趋势分析<SourceMark :source="src.formula" /></h2>
        <p class="card-desc">主要趋势看整个赛季大方向，次要趋势看 5-8 场波段；用 xG 当“成交量”验证战绩真假（量价配合 vs 背离）。</p>
        <div class="stat-grid">
          <div class="stat"><span class="stat-label">主要趋势<SourceMark :source="src.standings" /></span><strong>{{ selected.sections.dow.primary.name }}</strong><span class="stat-desc">{{ selected.sections.dow.primary.desc }}</span></div>
          <div class="stat"><span class="stat-label">次要趋势<SourceMark :source="src.score" /></span><strong>{{ selected.sections.dow.secondary.name }}</strong><span class="stat-desc">{{ selected.sections.dow.secondary.desc }}</span></div>
          <div class="stat"><span class="stat-label">量价验证<SourceMark :source="src.xg" /></span><strong><span :class="['badge', `badge--${selected.sections.dow.volume.tone}`]">{{ selected.sections.dow.volume.name }}</span></strong><span class="stat-desc">{{ selected.sections.dow.volume.desc }}</span></div>
          <div class="stat"><span class="stat-label">支撑位 / 阻力位（3场滚动）<SourceMark :source="src.standings" /></span><strong>得分 {{ fmt(selected.sections.dow.support.ppg) }} ~ {{ fmt(selected.sections.dow.resistance.ppg) }} 分 · xG {{ fmt(selected.sections.dow.support.xg) }} ~ {{ fmt(selected.sections.dow.resistance.xg) }}</strong></div>
        </div>
        <h3>趋势反转信号<SourceMark :source="src.lineup" /></h3>
        <ul v-if="selected.sections.dow.reversal.signals.length" class="signal-list">
          <li v-for="signal in selected.sections.dow.reversal.signals" :key="signal">{{ signal }}</li>
        </ul>
        <p v-else class="empty-note">近期未检测到明确的反转信号（核心缺阵、xG 骤变、软柿子假胜等）。</p>
      </section>

      <!-- 七、艾略特波浪 -->
      <section class="theory-card" aria-labelledby="sec-elliott">
        <h2 id="sec-elliott">七、艾略特波浪定位<SourceMark :source="src.formula" /></h2>
        <p class="card-desc">{{ selected.sections.elliott.note }}</p>
        <p class="verdict-line">当前位置：<span class="badge badge--neutral">{{ selected.sections.elliott.current ?? '无法定位' }}</span> 置信度 <span class="badge" :class="selected.sections.elliott.confidence === '高' ? 'badge--good' : selected.sections.elliott.confidence === '低' ? 'badge--danger' : 'badge--warn'">{{ selected.sections.elliott.confidence }}</span></p>
        <p v-if="selected.sections.elliott.currentDesc" class="verdict-line">{{ selected.sections.elliott.currentDesc }}</p>
        <p v-if="selected.sections.elliott.nextHint" class="verdict-line">下一转折观察点：{{ selected.sections.elliott.nextHint }}</p>
        <ul v-if="selected.sections.elliott.violations.length" class="signal-list">
          <li v-for="violation in selected.sections.elliott.violations" :key="violation">{{ violation }}</li>
        </ul>
        <div class="table-wrap">
          <table>
            <thead><tr><th>浪位</th><th>轮次</th><th>场次<SourceMark :source="src.score" /></th><th>战绩<SourceMark :source="src.score" /></th><th>场均得分<SourceMark :source="src.standings" /></th><th>场均xG（滚动3场）<SourceMark :source="src.xg" /></th></tr></thead>
            <tbody>
              <tr v-for="(wave, index) in selected.sections.elliott.waves" :key="index" :class="{ highlight: index === selected.sections.elliott.waves.length - 1 }">
                <td>{{ wave.label }}</td>
                <td>第 {{ wave.from }} ~ {{ wave.to }} 轮</td>
                <td>{{ wave.matches }}</td>
                <td>{{ wave.record }}</td>
                <td>{{ fmt(wave.ppg) }}</td>
                <td>{{ fmt(wave.xg) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- 八、CAN SLIM -->
      <section class="theory-card" aria-labelledby="sec-canslim">
        <h2 id="sec-canslim">八、欧奈尔 CAN SLIM 七维度<SourceMark :source="src.canslim" /></h2>
        <p class="card-desc">不赌冷门，找正在变强的球队：七个维度各打 1-10 分，全部亮灯（≥7 分）才是最佳标的。新闻类变量（新帅/新资本/引援）以数据代理近似并标注。</p>
        <p class="verdict-line">综合评级：<span class="badge" :class="selected.sections.canslim.rating === 'S' || selected.sections.canslim.rating === 'A' ? 'badge--good' : selected.sections.canslim.rating === 'D' ? 'badge--danger' : 'badge--warn'">{{ selected.sections.canslim.rating }}</span>（{{ selected.sections.canslim.total }}/70 · 亮灯 {{ selected.sections.canslim.lights }}/7）· {{ selected.sections.canslim.verdict }} <SourceMark :source="src.canslim" /></p>
        <div class="dim-list">
          <div v-for="dim in selected.sections.canslim.dims" :key="dim.key" class="dim-item">
            <div class="dim-head">
              <strong>{{ dim.key }} — {{ dim.name }}<SourceMark :source="dim.key === 'C' ? src.cover : dim.key === 'A' ? src.standings : dim.key === 'N' ? src.injuries : dim.key === 'S' ? src.line : dim.key === 'L' ? src.standings : dim.key === 'I' ? src.line : src.rest" /></strong>
              <span class="dim-score">{{ dim.score.toFixed(1) }}</span>
            </div>
            <div class="dim-bar canslim"><span :style="{ width: `${dim.score * 10}%` }" :class="{ lit: dim.score >= 7 }"></span></div>
            <ul class="dim-evidence">
              <li v-for="line in dim.evidence" :key="line">{{ line }}</li>
            </ul>
          </div>
        </div>
      </section>

      <!-- 九、五大技术指标 -->
      <section class="theory-card" aria-labelledby="sec-indicators">
        <h2 id="sec-indicators">九、五大技术指标<SourceMark :source="src.formula" /></h2>
        <p class="card-desc">均线看方向，MACD 看加速度，RSI 看过不过度，布林带看正不正常，ATR 管下多少注。</p>
        <div class="indicator-grid">
          <div class="indicator-item">
            <h3>RSI · 近10场赢盘率<SourceMark :source="src.cover" /></h3>
            <strong class="indicator-value">{{ fmt(selected.sections.indicators.rsi.value, '%') }}</strong>
            <p :class="['verdict-line', `tone-${selected.sections.indicators.rsi.tone}`]">{{ selected.sections.indicators.rsi.text }}</p>
          </div>
          <div class="indicator-item">
            <h3>MACD · 状态动量<SourceMark :source="src.standings" /></h3>
            <strong class="indicator-value">DIF {{ fmt(selected.sections.indicators.macd.dif) }} / DEA {{ fmt(selected.sections.indicators.macd.dea) }}</strong>
            <p :class="['verdict-line', `tone-${selected.sections.indicators.macd.tone}`]">{{ selected.sections.indicators.macd.text }}</p>
          </div>
          <div class="indicator-item">
            <h3>布林带 · 近20场进球<SourceMark :source="src.score" /></h3>
            <strong class="indicator-value">{{ fmt(selected.sections.indicators.bollinger.down) }} ~ {{ fmt(selected.sections.indicators.bollinger.up) }}（中轨 {{ fmt(selected.sections.indicators.bollinger.mid) }}）</strong>
            <p class="verdict-line">上1场进 {{ fmt(selected.sections.indicators.bollinger.last) }} 球（{{ selected.sections.indicators.bollinger.position }}）· 带宽{{ selected.sections.indicators.bollinger.squeeze }}</p>
          </div>
          <div class="indicator-item">
            <h3>10场/30场均线 · 状态转折<SourceMark :source="src.standings" /></h3>
            <strong class="indicator-value">中期 {{ fmt(selected.sections.indicators.ma.short) }} 分 vs 长期 {{ fmt(selected.sections.indicators.ma.long) }} 分</strong>
            <p :class="['verdict-line', `tone-${selected.sections.indicators.ma.tone}`]">{{ selected.sections.indicators.ma.text }}<template v-if="selected.sections.indicators.ma.ago">（{{ selected.sections.indicators.ma.ago }} 场前）</template></p>
          </div>
          <div class="indicator-item">
            <h3>ATR · 波动与仓位<SourceMark :source="src.atr" /></h3>
            <strong class="indicator-value">{{ fmt(selected.sections.indicators.atr.value) }}</strong>
            <p :class="['verdict-line', `tone-${selected.sections.indicators.atr.tone}`]">{{ selected.sections.indicators.atr.text }}</p>
            <p v-if="selected.sections.indicators.atr.compare.length" class="card-desc">同档次对手对比：<span v-for="row in selected.sections.indicators.atr.compare" :key="row.name">{{ row.name }} {{ fmt(row.atr) }}；</span>ATR 越小越可预测。</p>
          </div>
        </div>
      </section>

      <!-- 十、投注备忘录 -->
      <section class="theory-card memo-card" aria-labelledby="sec-memo">
        <h2 id="sec-memo">十、投注备忘录 · 综合研判<SourceMark :source="src.formula" /></h2>
        <div class="memo-verdict">
          <div class="memo-block"><span class="memo-label">建议操作<SourceMark :source="src.formula" /></span><span :class="['badge', `badge--${selected.sections.memo.action.tone}`, 'badge-lg']">{{ selected.sections.memo.action.text }}</span></div>
          <div class="memo-block"><span class="memo-label">建议仓位<SourceMark :source="src.line" /></span><span class="badge badge--neutral badge-lg">{{ selected.sections.memo.size }}</span></div>
          <div class="memo-block"><span class="memo-label">框架综合投票<SourceMark :source="src.formula" /></span><strong>{{ selected.sections.memo.vote > 0 ? '+' : '' }}{{ selected.sections.memo.vote }}</strong></div>
        </div>
        <div class="memo-score-panel">
          <div class="memo-score-intro">
            <span class="memo-kicker">SCORE BREAKDOWN · 评分拆解</span>
            <h3>7个框架，一笔一笔算清楚</h3>
            <p>正分支持本队，负分反对本队，0分不加减。综合分是规则投票，不是胜率；缺失信息计0分不代表已验证中性。</p>
          </div>
          <div class="memo-score-stats">
            <div><span>支持分合计</span><strong class="tone-good">{{ selected.sections.memo.scoring.supportText }}</strong></div>
            <div><span>反对分合计</span><strong class="tone-danger">{{ selected.sections.memo.scoring.oppositionText }}</strong></div>
            <div><span>未加减分</span><strong>{{ selected.sections.memo.scoring.neutralCount }}<small>项</small></strong></div>
          </div>
          <div class="memo-equation"><span>本队计算式</span><code>{{ selected.sections.memo.scoring.equation }}</code></div>
        </div>
        <div class="memo-step-heading"><span>01</span><h3>每项为什么加分或减分</h3><small>按展示顺序累计</small></div>
        <div class="memo-ledger">
          <article v-for="(row, index) in selected.sections.memo.rows" :key="row.name" class="memo-ledger-item">
            <div class="memo-ledger-heading">
              <span class="memo-row-index">{{ index + 1 }}</span>
              <h4>{{ row.name }}</h4>
              <span :class="['badge', `badge--${row.tone}`]">{{ row.verdict }}</span>
            </div>
            <div class="memo-ledger-points"><strong :class="`tone-${row.tone}`">{{ row.pointsText }}</strong><span>累计 {{ row.runningText }}</span></div>
            <p class="memo-ledger-rule"><span>计分规则</span>{{ row.rule }}</p>
            <details class="memo-evidence"><summary>查看本队依据</summary><p>{{ row.detail }}</p></details>
          </article>
        </div>
        <div class="memo-step-heading"><span>02</span><h3>总分落在哪个判断区间</h3></div>
        <div class="memo-action-scale">
          <div v-for="rule in selected.sections.memo.scoring.actionRules" :key="rule.label" :class="['memo-range', { 'is-active': rule.active }]">
            <span class="memo-range-current" v-if="rule.active">当前 {{ selected.sections.memo.scoring.totalText }} 分</span>
            <strong :class="`tone-${rule.tone}`">{{ rule.label }}</strong>
            <span>{{ rule.range }}</span>
          </div>
        </div>
        <p class="memo-method-note">这里的支持或反对始终针对当前所选球队，与本队是让球方还是受让方无关；双方分别评分，可能出现意见冲突。</p>
        <div class="memo-step-heading"><span>03</span><h3>仓位为什么是这个档位</h3></div>
        <div class="memo-sizing">
          <div><span class="memo-kicker">本次命中条件</span><p class="memo-size-reason">{{ selected.sections.memo.scoring.sizeReason }}</p><p class="memo-size-inputs">{{ selected.sections.memo.scoring.sizeInputs }}</p></div>
          <details class="memo-evidence"><summary>查看仓位判断顺序</summary><ol><li v-for="rule in selected.sections.memo.scoring.sizeRules" :key="rule">{{ rule }}</li></ol></details>
        </div>
        <h3>主要风险点<SourceMark :source="src.formula" /></h3>
        <ul class="signal-list">
          <li v-for="risk in selected.sections.memo.risks" :key="risk">{{ risk }}</li>
        </ul>
        <h3>止损条件<SourceMark :source="src.formula" /></h3>
        <ul class="signal-list">
          <li v-for="stop in selected.sections.memo.stops" :key="stop">{{ stop }}</li>
        </ul>
      </section>

      <p class="footnote">
        <template v-for="note in data.notes" :key="note">{{ note }}<br></template>
        方法论详见项目根目录《股票中常用的理论方法.md》与《分析球队prompt.md》；本页为其联赛落地的数据化实现。
      </p>
    </template>
  </main>
</template>

