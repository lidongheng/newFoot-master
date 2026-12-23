import { computed, inject, ref, onMounted } from 'vue';

export function useFootballMemory() {
  const identity = inject('footballTeam');
  const url = '/api/football-memory/' + identity.league + '/' + encodeURIComponent(identity.directory);
  const views = ['当前认知','时间线','个人判断','待验证','指定提醒','归档'];
  const stages = ['观察','初判','临场','改判','比赛中','复盘','回忆'];
  const page = ref('当前认知');
  const rows = ref([]);
  const patterns = ref([]);
  const matches = ref([]);
  const error = ref('');
  const busy = ref(false);
  const form = ref(null);
  const latest = computed(() => [...new Map(rows.value.map(r => [r.id,r])).values()]);
  const visible = computed(() => {
    const archived = r => ['归档','已失效','暂时休眠'].includes(r.status);
    if (page.value === '时间线') return [...rows.value].reverse();
    if (page.value === '个人判断') return rows.value.filter(r => r.source !== 'ai').reverse();
    if (page.value === '待验证') return latest.value.filter(r => ['待验证','出现反证'].includes(r.status));
    if (page.value === '指定提醒') return latest.value.filter(r => r.target || r.pinned);
    if (page.value === '归档') return latest.value.filter(archived);
    return latest.value.filter(r => !archived(r)).sort((a,b) => Number(!!b.pinned)-Number(!!a.pinned) || b.at-a.at);
  });
  const date = time => new Date(time).toLocaleString('zh-CN',{ timeZone:'Asia/Shanghai', hour12:false });
  const label = m => [date(m.kick),m.slug,m.homeName,'vs',m.awayName,m.score].join(' ');
  const matchLabel = id => matches.value.find(m => m.id === id);
  const sides = computed(() => form.value?.market === '亚盘' ? ['主','客'] : ['大','小']);
  const isLatest = r => latest.value.some(v => v.version === r.version);

  async function request(body) {
    const response = await fetch(url,{
      method:body ? 'POST' : 'GET',
      headers:{ 'X-Football-Memory':'1','Content-Type':'application/json' },
      body:JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message);
    return data;
  }

  async function refresh(change) {
    busy.value = true;
    error.value = '';
    try {
      if (change) {
        await request(change);
        form.value = null;
        page.value = '当前认知';
      }
      const data = await request();
      if (data.team.name !== identity.name || data.team.folder !== identity.directory) throw new Error('球队身份不一致');
      rows.value = data.rows;
      matches.value = data.matches;
      patterns.value = data.patterns;
    } catch (e) {
      error.value = e.message;
    } finally {
      busy.value = false;
    }
  }
  function edit(row) {
    if (!row) {
      form.value = { stage:'观察' };
      return;
    }
    if (row.source === 'ai') {
      form.value = { stage:'观察',basis:'补充 AI 观察 #' + row.id + ' ' + row.text };
      return;
    }
    const { id,version,text,stage,match,target,condition,pattern,market,side,basis } = row;
    form.value = { id,version,text,stage,match,target,condition,pattern,market,side,basis };
  }
  function pin(r) {
    return refresh({ id:r.id,version:r.version,pinned:!r.pinned,reason:r.pinned ? '取消置顶' : '手动置顶' });
  }
  function submit() {
    const { line,water,stake,...input } = form.value;
    if (typeof line === 'number' || typeof water === 'number') input.quote = { source:'本人明确',line,water };
    if (typeof stake === 'number') input.bet = { market:input.market,side:input.side,line,water,stake };
    return refresh(input);
  }
  onMounted(() => refresh());
  return { identity,views,stages,page,visible,patterns,matches,error,busy,form,date,label,matchLabel,sides,isLatest,edit,pin,submit,refresh };
}
