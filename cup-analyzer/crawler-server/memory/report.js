const path = require('node:path');
const fs = require('node:fs');
const { open, sync, history, current, check } = require('./store');
const { review } = require('./review');

function snapshot(db, match, stage, at) {
  const row = db.prepare('SELECT data FROM snapshots WHERE match=? AND stage=? AND at<=? ORDER BY at DESC LIMIT 1').get(match,stage,at);
  if (row) return JSON.parse(row.data);
}

function select(db, m, team, failed, until, ranking) {
  const rows = history(db,team,until);
  const notices = db.prepare('SELECT n.record,v.reason FROM notices n JOIN versions v ON n.version=v.id WHERE (shown IS NULL OR shown=?) AND v.at<=?').all(m.id,until);
  const items = current(rows).map(r => {
    const notice = notices.find(n => n.record === r.id);
    const forced = Boolean(notice || r.pinned || r.target === m.id);
    const evidence = db.prepare('SELECT e.data FROM evidence e JOIN matches m ON m.id=e.match WHERE e.record=? AND m.kick<? AND m.id!=? ORDER BY m.kick').all(r.id,until,m.id).map(e => JSON.parse(e.data));
    const rank = ranking?.get(r.id);
    const item = { ...r, forced, notice:notice?.reason, evidence };
    if (rank) {
      item.priority = rank.priority;
      item.important = r.important || rank.important;
    }
    return item;
  }).filter(r => r.forced || (!failed && !['暂时休眠','已失效','归档'].includes(r.status) &&
    (!r.target || r.target === m.id) && (r.priority !== 0 || r.important)))
    .sort((a,b) => Number(b.forced)-Number(a.forced) || Number(!!b.important)-Number(!!a.important) ||
      Number(b.priority)-Number(a.priority) || b.at-a.at);
  const personal = items.filter(r => r.source !== 'ai' || r.pinned).filter((r,i) => i < 5 || r.forced || r.important)
    .map(r => ({ ...r, revisions:rows.filter(v => v.id === r.id) }));
  // 公开层仅投影独立球队分析。个人筛选和置顶不能影响公开排序。
  const shared = failed ? [] : items.filter(r => r.source === 'ai' && !['暂时休眠','已失效','归档'].includes(r.status) &&
    (r.priority !== 0 || r.important))
    .sort((a,b) => Number(!!b.important)-Number(!!a.important) || b.priority-a.priority || a.id-b.id)
    .filter((r,i) => i < 5 || r.important)
    .map(({ id,text,status,condition,evidence }) => {
      const analysis = rows.findLast(v => v.id === id && v.automatic);
      return { text,status,reason:analysis?.reason,condition,evidence };
    });
  return { personal, shared };
}

async function prepare(db, catalog, id, analyze = review) {
  const m = catalog.matchesById.get(id);
  check(m,'比赛编号待核对');
  if (Date.now() >= m.kick) {
    const old = snapshot(db,id,'pre',m.kick);
    check(old,'已开球且无赛前快照');
    return old;
  }
  const shared = [];
  const personal = [];
  for (const team of [m.home,m.away]) {
    const info = db.prepare('SELECT name FROM teams WHERE id=?').get(team);
    if (!info) continue;
    const block = { team,name:info.name };
    let ranking;
    try {
      const result = await analyze(db,catalog,team,m);
      ranking = result.ranking;
      // 普通版只列缺口类别，不带本机文件名或网络异常的原始内容。
      block.gaps = result.gaps.map(s => {
        if (s.includes('赛程不可得')) return s.split('赛程不可得')[0] + '赛程不可得';
        if (s.includes('采集失败')) return s.split('采集失败')[0] + '采集失败';
        return s;
      });
    } catch (e) {
      block.error = /^(Codex|推理|分析|版本|证据|模型|观点|资料|缺少)/.test(e.message) ? e.message.slice(0,80) : '更新失败，请检查数据及调用权限';
    }
    const selected = select(db,m,team,block.error,Date.now(),ranking);
    shared.push({ ...block, items:selected.shared });
    const patterns = require('./stats').research(db,team,Date.now()).filter(p => p.count >= 2 && p.pattern !== '全部判断');
    personal.push({ team,name:info.name,items:selected.personal,patterns });
  }
  check(shared.length,'双方均无已登记球队');
  const at = Date.now();
  check(at < m.kick,'已过赛前截止时间');
  const data = { public:{ at,shared }, personal };
  db.transaction(() => {
    const last = db.prepare("SELECT max(at) at FROM snapshots WHERE match=? AND stage='pre'").get(id);
    if (last.at >= at) data.public.at = last.at + 1;
    check(data.public.at < m.kick,'已过赛前截止时间');
    db.prepare('INSERT INTO snapshots VALUES(?,?,?,?)').run(id,'pre',data.public.at,JSON.stringify(data));
  }).immediate();
  return data;
}

async function analyzeMatch(match) {
  let db;
  try {
    db = open();
    const catalog = sync(db);
    const id = Number(match.matchId);
    const m = catalog.matchesById.get(id);
    check(m && m.slug === match.leagueSlug && m.home === Number(match.homeId) && m.away === Number(match.awayId),'比赛归属待核对');
    const result = await prepare(db,catalog,id);
    for (const b of result.public.shared) if (b.error) console.warn('[记忆失败] ' + id + ' ' + b.name + ' ' + b.error);
    return result.public;
  } catch (e) {
    console.warn('[记忆失败] ' + match.matchId + ' ' + e.message);
    return { error:/^(比赛归属待核对|已开球且无赛前快照|双方均无已登记球队)$/.test(e.message) ? e.message : '记忆初始化或赛程校验失败' };
  } finally {
    db?.close();
  }
}

function verify(condition, side) {
  if (!side?.lineup || !condition) return [];
  const checks = [];
  const formation = side.lineup.match(/实际首发\(([\d-]+)\)/)?.[1];
  const expected = condition.match(/\d(?:-\d)+/)?.[0];
  if (formation && (expected || condition.includes('三中卫'))) {
    const ok = expected ? formation === expected : /^[35]-/.test(formation);
    checks.push('阵型 ' + formation + (ok ? ' 符合' : ' 不符合'));
  }
  for (const [,number] of condition.matchAll(/(\d+)号首发/g)) {
    const numbers = [...side.lineup.matchAll(/(?:^|[\n，/])(\d+)(?:-|号)/g)].map(m => m[1]);
    if (numbers.includes(number)) checks.push(number + '号首发');
    else checks.push(number + '号' + (numbers.length === 11 ? '未首发' : '首发待核对'));
  }
  checks.push('比赛中战术与主动退守未知');
  return checks;
}

function personalFiles(paths,report,render,connect = open) {
  if (!report.footballMemory) return;
  const dir = path.join(path.dirname(paths.jsonPath),'personal');
  const id = Number(report.matchId);
  const full = { ...report };
  let db;
  try {
    if (report.footballMemory.at) {
      db = connect();
      const snap = snapshot(db,id,'pre',report.footballMemory.at);
      check(snap?.public.at === report.footballMemory.at,'缺少对应个人快照');
      full.personalMemory = snap.personal;
      for (const b of full.personalMemory) {
        const side = b.team === Number(report.homeTeam.id) ? 'home' : 'away';
        for (const r of b.items) r.checks = verify(r.condition,report.actualLineups?.[side]);
      }
      if (report.actualLineups) {
        const data = JSON.stringify({ at:snap.public.at, personal:full.personalMemory, actual:report.actualLineups });
        const last = snapshot(db,id,'lineup',Date.now());
        if (JSON.stringify(last) !== data) db.prepare('INSERT INTO snapshots VALUES(?,?,?,?)').run(id,'lineup',Date.now(),data);
      }
    }
    fs.mkdirSync(dir,{ recursive:true });
    fs.writeFileSync(path.join(dir,path.basename(paths.jsonPath)),JSON.stringify(full,null,2)+'\n');
    fs.writeFileSync(path.join(dir,path.basename(paths.markdownPath)),render(full));
    for (const b of full.personalMemory ?? []) {
      for (const r of b.items) if (r.notice) db.prepare('UPDATE notices SET shown=? WHERE record=? AND shown IS NULL').run(id,r.id);
    }
  } catch (error) {
    console.warn('[记忆失败] ' + id + ' 个人版 ' + error.message);
  } finally {
    db?.close();
  }
}

function renderMemory(lines,report) {
  const memory = report.footballMemory;
  if (!memory) return;
  lines.push('## 球队记忆','');
  if (memory.error) lines.push(memory.error,'');
  const pinned = new Set(report.personalMemory?.flatMap(b => b.items.filter(r => r.source === 'ai').map(r => r.text)));
  for (const b of [...(report.personalMemory ?? []),...(memory.shared ?? [])]) {
    lines.push('### ' + b.name + (report.personalMemory?.includes(b) ? ' · 个人提醒' : ' · 球队观察'),'');
    if (b.error) lines.push('本次未核验：' + b.error);
    if (b.gaps?.length) lines.push('资料缺口：' + b.gaps.join('、'));
    for (const p of b.patterns ?? []) {
      lines.push('- ' + p.level + ' · ' + p.pattern + '，相关 ' + p.count + ' 场，可统计 ' + p.eligible + ' 场。' + p.limit);
      if (p.count >= 5) lines.push('  - ' + JSON.stringify(p.groups));
      for (const e of p.examples) lines.push('  - ' + [e.match,e.key,e.side,e.result,e.text].join(' '));
    }
    for (const r of b.items) {
      if (memory.shared?.includes(b) && pinned.has(r.text)) continue;
      lines.push('- ' + r.status + ' · ' + r.text);
      if (r.pendingTarget) lines.push('  - 指定比赛待核对');
      if (r.notice) lines.push('  - 重要观点首次变化：' + r.notice);
      if (r.condition) lines.push('  - 条件：' + r.condition);
      if (r.reason) lines.push('  - 依据：' + r.reason);
      for (const e of r.evidence) lines.push('  - ' + [e.slug,e.home,e.away,e.match,e.sign,e.detail].join(' '));
      for (const v of r.revisions ?? []) lines.push('  - ' + [new Date(v.at).toISOString(),v.stage,v.text,v.basis,v.reason,v.market,v.side,v.quoteGap,JSON.stringify(v.quote),JSON.stringify(v.bet)].filter(Boolean).join(' '));
      const side = b.team === Number(report.homeTeam.id) ? 'home' : 'away';
      const checks = verify(r.condition,report.actualLineups?.[side]);
      for (const c of checks) lines.push('  - ' + c);
    }
    lines.push('');
  }
}
module.exports = { analyzeMatch, prepare, personalFiles, renderMemory, verify, snapshot };
