function settle(m, r, quote, until) {
  if (quote?.unverified || !m?.score || m.kick + 90 * 60000 >= until || r.at >= m.kick || !['初判','临场','改判'].includes(r.stage) ||
    !Number.isFinite(quote?.line) || !(quote.water > 0) || !Number.isInteger(quote.line * 4)) return '未结算';
  const [home,away] = m.score.split('-').map(Number);
  let margin;
  if (r.market === '亚盘' && ['主','客'].includes(r.side)) margin = (home-away-quote.line) * (r.side === '主' ? 1 : -1);
  else if (r.market === '大小' && ['大','小'].includes(r.side)) margin = (home+away-quote.line) * (r.side === '大' ? 1 : -1);
  else return '未结算';
  if (margin === 0) return '走';
  if (margin === 0.25) return '赢半';
  if (margin === -0.25) return '输半';
  return margin > 0 ? '赢' : '输';
}

function study(rows, matches, until) {
  const patterns = new Map();
  for (const r of rows) {
    if (r.source === 'ai' || r.at > until || !r.match || r.automatic || r.pinOnly) continue;
    if (!r.pattern && !r.market && !r.bet) continue;
    const key = r.pattern;
    if (!patterns.has(key)) patterns.set(key,new Map());
    const cases = patterns.get(key);
    if (!cases.has(r.match)) cases.set(r.match,[]);
    cases.get(r.match).push(r);
  }
  return [...patterns].map(([pattern,cases]) => {
    const count = cases.size;
    let level = '记录经历';
    if (count === 2) level = '相似案例';
    if (count >= 3) level = '跟踪可能习惯';
    if (count >= 5) level = '统计分析';
    const groups = {};
    const examples = [];
    const settled = new Set();
    for (const [match,versions] of cases) {
      const latest = new Map();
      for (const r of versions) {
        const m = matches.get(match);
        if (!r.market && !r.bet) examples.push({ match,key:r.stage,text:r.text,at:r.at });
        for (const type of ['判断','实际下注']) {
          if (type === '实际下注' && !r.bet) continue;
          const item = type === '判断' ? r : { ...r, ...r.bet, at:r.at, stage:r.stage };
          if (!['大小','亚盘'].includes(item.market)) continue;
          const quote = type === '判断' ? r.quote : r.bet;
          const result = settle(m,item,quote,until);
          const key = [type,item.market,r.stage].join('/');
          examples.push({ match, key, result, text:r.text, at:r.at, side:item.side });
          // 同场同阶段以最后一次方向为准，历史版本仍展示。
          latest.set(key,result);
        }
      }
      for (const [key,result] of latest) {
        groups[key] ??= { 分母:0, 赢:0, 赢半:0, 走:0, 输半:0, 输:0, 未结算:0 };
        groups[key][result]++;
        if (result !== '未结算') {
          groups[key].分母++;
          if (key.startsWith('判断/')) settled.add(match);
        }
      }
    }
    return { pattern,count,level,eligible:settled.size,groups,examples,limit:'同场合并，样本不足以证明偏差' };
  });
}

function research(db,team,until) {
  const rows = db.prepare('SELECT r.team,r.source,v.at,v.data,o.data quote FROM records r JOIN versions v ON r.id=v.record LEFT JOIN odds o ON o.version=v.id WHERE v.at<=? ORDER BY v.id').all(until)
    .map(r => ({ ...JSON.parse(r.data),team:r.team,source:r.source,at:r.at,quote:JSON.parse(r.quote) }));
  const own = rows.filter(r => r.team === team && r.source !== 'ai');
  const related = new Set(own.filter(r => r.pattern).map(r => r.pattern));
  const matches = new Map(db.prepare('SELECT * FROM matches').all().map(m => [m.id,m]));
  const all = own.filter(r => r.market || r.bet).map(r => ({ ...r,pattern:'全部判断' }));
  return [...study(all,matches,until), ...study(rows.filter(r => related.has(r.pattern)),matches,until)];
}
module.exports = { study, settle, research };
