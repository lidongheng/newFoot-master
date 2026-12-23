<script setup>
import { useFootballMemory } from './useFootballMemory.js';

const { identity, views, stages, page, visible, patterns, matches, error, busy, form, date, label, matchLabel, sides, isLatest, edit, pin, submit, refresh } = useFootballMemory();
</script>

<template>
  <main class="memory">
    <header>
      <h2>{{ identity.name }} · 球队记忆</h2>
      <el-button :loading="busy" @click="refresh()">刷新</el-button>
      <el-button type="primary" @click="edit()">新增记录</el-button>
    </header>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <el-radio-group v-model="page">
      <el-radio-button v-for="view in views" :key="view" :value="view">{{ view }}</el-radio-button>
    </el-radio-group>
    <form v-if="form" @submit.prevent="submit">
      <label>判断阶段<select v-model="form.stage"><option v-for="s in stages" :key="s">{{ s }}</option></select></label>
      <label>关联比赛<select v-model="form.match"><option :value="null">无</option><option v-for="m in matches" :key="m.id" :value="m.id">{{ label(m) }}</option></select></label>
      <textarea v-model="form.text" required placeholder="本人原话" />
      <input v-if="form.id" v-model="form.reason" required placeholder="修正或补充原因">
      <input v-model="form.basis" placeholder="判断依据">
      <input v-model="form.condition" placeholder="待验证条件，如三中卫、8号首发">
      <input v-model="form.pattern" placeholder="同类经历标签">
      <label>指定提醒<select v-model="form.target"><option :value="null">无</option><option v-for="m in matches" :key="m.id" :value="m.id">{{ label(m) }}</option></select></label>
      <label>玩法<select v-model="form.market"><option :value="null">只记观察</option><option>亚盘</option><option>大小</option></select></label>
      <template v-if="form.market">
        <select v-model="form.side" required><option v-for="s in sides" :key="s">{{ s }}</option></select>
        <input v-model.number="form.line" type="number" step="0.25" placeholder="主让为正或总进球线">
        <input v-model.number="form.water" type="number" step="any" placeholder="对应水位">
        <input v-model.number="form.stake" type="number" step="any" min="0.01" placeholder="仅实际下注填写金额">
      </template>
      <button :disabled="busy" type="submit">保存记录</button>
      <button type="button" @click="form = null">取消</button>
    </form>
    <section v-if="page === '个人判断'">
      <article v-for="p in patterns" :key="p.pattern">
        <strong>{{ p.pattern }} · {{ p.level }} · {{ p.count }} 场，可统计 {{ p.eligible }} 场</strong>
        <p>{{ p.limit }}</p>
        <p v-for="(g,k) in p.groups" :key="k">{{ k }} · {{ g }}</p>
        <p v-for="e in p.examples" :key="e.at + e.key">{{ e.match }} · {{ e.text }} · {{ e.result }}</p>
      </article>
    </section>
    <el-empty v-if="!busy && !visible.length" description="本视图暂无记录" />
    <article v-for="r in visible" :key="r.version">
      <small>{{ date(r.at) }} · {{ r.source === 'ai' ? 'AI 观察' : '本人' }} · {{ r.stage }} · {{ r.status }} · #{{ r.id }}</small>
      <h3>{{ r.text }}</h3>
      <p v-if="r.match">关联 · {{ label(matchLabel(r.match)) }}</p>
      <p v-if="r.target">提醒 · {{ label(matchLabel(r.target)) }}</p>
      <p>{{ r.condition }} {{ r.basis }} {{ r.reason }}</p>
      <p v-if="r.market">{{ r.market }} {{ r.side }} {{ r.quote }} {{ r.quoteGap }} {{ r.bet }}</p>
      <p v-for="e in r.evidence" :key="e.match">{{ e.slug }} · {{ e.home }} vs {{ e.away }} · {{ e.sign }} · {{ e.detail }}</p>
      <template v-if="isLatest(r)">
        <el-button @click="edit(r)">修正或补充</el-button>
        <el-button :disabled="busy" @click="pin(r)">{{ r.pinned ? '取消置顶' : '置顶' }}</el-button>
      </template>
    </article>
  </main>
</template>

<style scoped>
.memory { max-width: 1024px; margin: auto; padding: 24px; color: var(--el-text-color-primary); }
header { display: flex; align-items: center; flex-wrap: wrap; }
h2 { margin-right: auto; }
article, form { background: white; border: 1px solid var(--el-border-color); padding: 20px; border-radius: 10px; margin-top: 16px; overflow-wrap: anywhere; }
form { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(280px,100%),1fr)); gap: 12px; }
input, textarea, select, button { padding: 10px; border: 1px solid #c3cfdf; border-radius: 6px; min-width: 0; max-width: 100%; }
textarea { grid-column: 1 / -1; min-height: 72px; }
small { color: var(--el-text-color-secondary); }
button[type=submit] { background: #175d95; color: white; }
</style>
