<script setup>
import { useMarketOdds } from '../composables/useMarketOdds';

const { markets, formatOdds } = useMarketOdds();
</script>

<template>
  <main class="app">
    <header>
      <p class="eyebrow">EREDIVISIE / TEAM AGENT</p>
      <h1>冠军与降级赔率</h1>
      <p class="subtitle">本地赔率快照 · 十进制赔率（含本金） · 各表按赔率从低到高排列</p>
    </header>
    <div class="odds-grid">
      <section v-for="market in markets" :key="market.title" class="odds-card" :aria-label="market.title">
        <template v-if="market.available">
        <header class="odds-header">
          <h2>{{ market.title }}</h2>
          <p>{{ market.season }} · {{ market.rows.length }} 支球队</p>
          <p>采集日期：{{ market.collectedAt }}（{{ market.timezone }}）</p>
          <p>报价时间：{{ market.quoteTimeNote }}</p>
          <a :href="market.sourceUrl" target="_blank" rel="noopener noreferrer">查看来源页面 ↗</a>
        </header>
        <div class="table-wrap odds-table" role="region" :aria-label="market.title + '表格'" tabindex="0">
          <table>
            <thead>
              <tr>
                <th scope="col">序号</th>
                <th scope="col">球队</th>
                <th scope="col">赔率</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(row, index) in market.rows" :key="row.team">
                <td>{{ index + 1 }}</td>
                <td class="team-name">{{ row.team }}</td>
                <td>{{ formatOdds(row.odds) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <footer class="odds-footer">
          <p>{{ market.oddsBasis }}</p>
          <p v-for="note in market.notes" :key="note">{{ note }}</p>
        </footer>
        </template>
        <p v-else class="note empty-state" role="status">{{ market.message }}</p>
      </section>
    </div>
  </main>
</template>

