const { save, check } = require('./store');
const path = require('node:path');
const { root } = require('./store');

// 只解析明确的未来指向，球队别名必须来自已登记配置。
function bindTarget(db,team,input) {
  if (input.target != null || !input.text || !/下场|下一场|下轮|下次|届时|赛前提醒|到时提醒/.test(input.text)) return;
  const matches = db.prepare('SELECT * FROM matches WHERE (home=? OR away=?) AND kick>? ORDER BY kick').all(team,team,Date.now());
  const candidates = matches.filter(m => {
    const home = m.home === team;
    const name = home ? m.awayName : m.homeName;
    const opponent = db.prepare('SELECT * FROM teams WHERE id=?').get(home ? m.away : m.home);
    if (input.text.includes(name)) return true;
    if (!opponent) return false;
    const config = require(path.join(root,opponent.league,'teamAgent',opponent.folder,'config.js'));
    return config.teamAliases?.some(alias => input.text.includes(alias));
  });
  if (candidates.length === 1) input.target = candidates[0].id;
  else if (candidates.length && /下场|下一场|下轮/.test(input.text) && candidates[0].id === matches[0].id) input.target = candidates[0].id;
  else input.pendingTarget = true;
}

async function live(match, input) {
  const fetch = input.market === '亚盘' ? require('../utils/asianOdds').fetchCrown : require('../processors/overUnderReportGenerator').fetchCrown;
  const requested = Date.now();
  const company = await fetch(String(match.id),match.slug);
  check(String(company?.companyId) === '3', '皇冠缺失');
  const q = company.current;
  const field = { 主:'homeWater',客:'awayWater',大:'bigWater',小:'smallWater' }[input.side];
  check(Date.now() < match.kick && q[field] && Number.isFinite(q.line), '无法确认当时盘口');
  const observation = { source:'皇冠',requested,rawTime:q.changeTime,line:q.line,water:Number(q[field]) };
  if (!/^\d{4}-\d\d-\d\d \d\d:\d\d(:\d\d)?$/.test(q.changeTime)) {
    return { ...observation,unverified:true };
  }
  const time = Date.parse(q.changeTime.replace(' ','T') + '+08:00');
  check(time <= requested, '无法确认当时盘口');
  return { ...observation,time };
}

module.exports = async function record(db, team, input, source, fetch = live) {
  check(['chat','manual'].includes(source), '来源错误');
  bindTarget(db,team,input);
  if (input.market && !input.quote && input.match && ['初判','临场','改判'].includes(input.stage)) {
    const m = db.prepare('SELECT * FROM matches WHERE id=?').get(input.match);
    check(m && [m.home,m.away].includes(team), '比赛归属错误');
    if (Date.now() < m.kick) {
      try {
        const quote = await fetch(m,input);
        if (quote.unverified) input.quoteGap = '皇冠报价时间不完整，仅留存原始值，不计成绩';
        return save(db,team,{ ...input,quote },'live');
      } catch {
        input.quoteGap = '皇冠即时盘口或报价时间未确认，不计成绩';
      }
    }
  }
  return save(db, team, input, source);
};
