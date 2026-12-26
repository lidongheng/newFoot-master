const { history, current, save, sync, check } = require('./store');
const { collect } = require('./collect');
const { hash, infer, fingerprint, prompt, selectionPrompt } = require('./model');
const active = new Map();
const states = ['待验证','获得支持','相对稳定','出现反证','暂时休眠','已失效','归档'];

function validate(result, input) {
  if (input.selection) {
    const ids = new Set(input.records.map(r => r.id));
    check(Array.isArray(result?.ranking) && result.ranking.every(r => ids.delete(r.id) &&
      Number.isInteger(r.priority) && r.priority >= 0 && r.priority <= 100 && typeof r.important === 'boolean') &&
      !ids.size, '分析排序无效');
    return;
  }
  check(Array.isArray(result?.changes), '分析结构错误');
  const seen = new Set();
  for (const c of result.changes) {
    const old = input.records.find(r => r.id === c.id);
    check(c.id === null ? !input.private : old && !seen.has(c.id), '观点归属错误');
    seen.add(c.id);
    check(states.includes(c.status) && Number.isInteger(c.priority) && c.priority >= 0 && c.priority <= 100 &&
      typeof c.important === 'boolean' && [c.text,c.reason,c.condition].every(v => typeof v === 'string' && v.trim()) &&
      Array.isArray(c.evidence) && c.evidence.length, '分析字段错误');
    const matches = new Set();
    for (const e of c.evidence) {
      const game = input.games.find(g => g.id === e.match);
      check(game && game.kick < input.until && game.id !== input.target?.id && [game.home,game.away].includes(input.team) &&
        !matches.has(e.match) && ['支持','反驳','未知'].includes(e.sign) && typeof e.detail === 'string' && e.detail.trim(), '证据时间、归属或内容错误');
      matches.add(e.match);
      check(e.sign === '未知' || game.stats || game.summary || game.review, '资料不足');
      if (input.private) check(game.kick >= old.at || game.id === old.match, '观点时间错误');
    }
    if (['已失效','归档'].includes(c.status)) check(c.evidence.some(e => e.sign === '反驳'), '缺少反证');
  }
}

async function ask(db, input, call) {
  const key = hash([fingerprint(),input.selection ? selectionPrompt : prompt,input]);
  const scope = db.name + ':' + key;
  if (active.has(scope)) return active.get(scope);
  const job = (async () => {
    // 短事务抢占任务。CLI 退出或进程崩溃后，超过推理时限允许接管。
    const claim = db.transaction(() => {
      const task = db.prepare('SELECT * FROM tasks WHERE key=?').get(key);
      if (task?.result) return task.result;
      if (task && !task.error && Date.now()-task.at < 250000) return false;
      db.prepare('INSERT OR REPLACE INTO tasks VALUES(?,NULL,NULL,?)').run(key,Date.now());
      return true;
    });
    let state = claim.immediate();
    while (state === false) {
      await require('node:timers/promises').setTimeout(400);
      state = claim.immediate();
    }
    if (typeof state === 'string') {
      const result = JSON.parse(state);
      validate(result,input);
      return result;
    }
    try {
      const answer = await call(input);
      validate(answer, input);
      db.prepare('INSERT OR REPLACE INTO tasks VALUES(?,?,NULL,?)').run(key, JSON.stringify(answer), Date.now());
      return answer;
    } catch (error) {
      db.prepare('UPDATE tasks SET error=?,at=? WHERE key=? AND result IS NULL').run(error.message, Date.now(),key);
      throw error;
    }
  })();
  active.set(scope,job);
  try {
    return await job;
  } finally {
    active.delete(scope);
  }
}

function schedule(catalog, team, target, until) {
  return [...catalog.matchesById.values()].filter(m => [m.home,m.away].includes(team) &&
    m.id !== target?.id && m.score && m.kick + 90 * 60000 < until && (!target || m.season === target.season))
    .sort((a,b) => a.kick - b.kick);
}

async function review(db, catalog, team, target, call = infer, load = collect) {
  const until = target ? Math.min(Date.now(), target.kick) : Date.now();
  check(!target || target.kick > Date.now(), '已开球，只可使用历史快照');
  const rows = history(db,team,until);
  const live = current(rows);
  const dirty = [];
  const recent = [];
  const ranking = new Map();
  // 赛程同步会检查所有已配置赛事；报告只保留本队实际参加或本场所属赛事的缺口。
  const slugs = new Set([db.prepare('SELECT league FROM teams WHERE id=?').get(team)?.league, target?.slug].filter(Boolean));
  for (const m of catalog.matchesById.values()) if (m.home === team || m.away === team) slugs.add(m.slug);
  const gaps = catalog.gapsBySlug
    ? [...slugs].flatMap(slug => catalog.gapsBySlug.get(slug) ?? [])
    : [...catalog.gaps];
  for (const m of schedule(catalog,team,target,until)) {
    const { data, gaps: issues } = await load(m);
    gaps.push(...issues);
    const game = { ...m,...data };
    recent.push({ id:m.id,home:m.homeName,away:m.awayName,score:m.score,lineup:data.lineup,summary:data.summary });
    const digest = hash(game);
    const old = db.prepare('SELECT hash FROM reviewed WHERE team=? AND match=?').get(team,m.id);
    if (old?.hash !== digest) dirty.push({ game, digest });
  }
  const updates = [];
  // 推理在事务外。整队通过校验后一次提交，失败重试复用已验证批次。
  for (const personal of [false,true]) {
    const records = live.filter(r => (r.source !== 'ai') === personal).map(r => ({
      id:r.id, text:r.text, condition:r.condition, status:r.status, at:r.created, match:r.match,
      reason:r.automatic || personal ? r.reason : undefined
    }));
    if (personal && !records.length) continue;
    for (let i = 0; i < dirty.length; i += 8) {
      const games = dirty.slice(i,i+8).map(d => d.game);
      const applicable = records.filter(r => !personal || games.some(g => g.kick >= r.at || g.id === r.match));
      if (personal && !applicable.length) continue;
      const input = { private:personal, team, target, until:games.at(-1).kick + 1, games, records:applicable };
      const { changes } = await ask(db,input,call);
      for (const c of changes) {
        const old = records.find(r => r.id === c.id);
        updates.push(c);
        if (old) Object.assign(old,{ status:c.status,reason:c.reason });
        else records.push({ id:-updates.length, text:c.text, condition:c.condition, status:c.status,reason:c.reason });
      }
    }
    if (target && records.length) {
      // 本批新观点尚无正式 ID，按稳定顺序编号让相同输入复用筛选结果。
      const candidates = records.map(({text,condition,status,reason},i) => ({ id:i+1,text,condition,status,reason }));
      const input = { selection:true, private:personal, team, target, recent:recent.slice(-3), records:candidates };
      const answer = await ask(db,input,call);
      for (const item of answer.ranking) ranking.set(records[item.id-1].id,item);
    }
  }
  db.transaction(() => {
    check(history(db,team).at(-1)?.version === rows.at(-1)?.version, '版本冲突，请重试');
    check(!target || Date.now() < target.kick, '分析期间已开球');
    const ids = new Map(live.map(r => [r.id,r]));
    updates.forEach((c,index) => {
      const old = ids.get(c.id);
      const input = old ? { id:old.id, version:old.version, reason:c.reason } : { stage:'观察', text:c.text, reason:c.reason };
      const evidence = c.evidence.map(e => {
        const m = catalog.matchesById.get(e.match);
        return { match:e.match, sign:e.sign, detail:e.detail, slug:m.slug, kick:m.kick, home:m.homeName, away:m.awayName };
      });
      const result = save(db,team,input,'ai',{ status:c.status, priority:c.priority, evidence,
        important:old?.important || c.important, condition:old?.condition ?? c.condition });
      ids.set(c.id ?? -(index+1),{ ...old,...result });
      if (c.id === null && ranking.has(-(index+1))) {
        ranking.set(result.id,ranking.get(-(index+1)));
        ranking.delete(-(index+1));
      }
    });
    const mark = db.prepare('INSERT OR REPLACE INTO reviewed VALUES(?,?,?)');
    for (const { game,digest } of dirty) mark.run(team,game.id,digest);
  }).immediate();
  return { team, processed:dirty.length, updates:updates.length, gaps, ranking };
}

async function run(db, team, mode) {
  const catalog = sync(db);
  if (mode === 'scan') return schedule(catalog,team,undefined,Date.now()).map(m => m.id);
  return review(db,catalog,team);
}
module.exports = { review, run, schedule, validate, ask };
