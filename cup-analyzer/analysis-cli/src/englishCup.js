'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { cups } = require('../../crawler-server/config');
const { readSchedule } = require('../../crawler-server/utils/teamAgent');

// 按双平台编号关联已有联赛，保留所属联赛内的排名，禁止跨级别重新分档。
function domesticRows(slug, kind) {
  const league = cups[slug];
  const schedule = readSchedule(league);
  const rows = [];
  const mapping = root => JSON.parse(fs.readFileSync(path.join(root, 'data/config.json'), 'utf8')).team;
  const members = mapping(league.paths.cupAnalyzer);
  for (const key of ['epl', 'eflChampionship']) {
    const domestic = cups[key];
    const root = domestic.paths.cupAnalyzer;
    const local = mapping(root);
    const source = readSchedule(domestic);
    if (source.season !== schedule.season) continue;
    let report;
    if (kind === 'broad') {
      const file = path.join(root, 'teamAgent/球队广实排行榜.json');
      if (!fs.existsSync(file)) continue;
      report = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (report.league !== key) throw new Error('广实来源不一致');
    } else {
      const script = path.join(root, 'teamAgent/scripts/blackHorseData.cjs');
      if (!fs.existsSync(script)) continue;
      report = require(script).createBlackHorseData();
      if (!report.available) continue;
    }
    if (report.season !== schedule.season) continue;
    for (const [id, team] of Object.entries(members)) {
      if (local[id]?.qiutanSerial !== team.qiutanSerial) continue;
      const identity = source.arrTeam.find(item => String(item[0]) === team.qiutanSerial);
      if (!identity) continue;
      const row = report.rows.find(item => item['球队'] === identity[1]);
      if (row) rows.push({ ...row, '球队': team.qiutanName, '所属联赛': domestic.chineseName });
    }
  }
  if (new Set(rows.map(row => row['球队'])).size !== rows.length) throw new Error('所属联赛不唯一');
  return rows;
}

function blackHorse(slug) {
  const rows = domesticRows(slug, 'black');
  const season = readSchedule(cups[slug]).season;
  if (!rows.length) return { available: false, season, message: '所属联赛缺少黑马指数。' };
  return { available: true, title: '所属联赛黑马指数', season, rows, columns: Object.keys(rows[0]), note: '仅列出本地可核验的所属联赛数据，排名沿用原联赛。' };
}

function cupOverview(context, team, xg, power, keys, difficulty, monthly) {
  const stat = (row, label, rank) => ({ label, value: row[label], rank: row[rank] });
  const performance = ['场均xG','场均射门','实际进球-xG'].map(label => stat(xg, label, label + '排名'));
  performance.push(stat(xg, '总亚盘赢盘率（%）', '总亚盘排名'), stat(xg, '大球率（%）', '总大小盘排名'));
  const strength = ['积分','胜场','主场胜场'].map(label => stat(power, label, label + '排名'));
  strength.push(stat(power, '球队总身价（万）', '球队总身价排名'));
  const players = [...new Map(keys.map(row => [row['球员ID'], { number: row['球衣号'], name: row['球员'], metrics: row['关键指标'] }])).values()];
  const games = [...context.matches.values()].filter(m => m.homeId === team.id || m.awayId === team.id).sort((a,b) => a.timestamp - b.timestamp);
  const opponents = games.filter(m => m.status === 0).map(m => {
    const home = m.homeId === team.id;
    return { name: context.opponents.get(home ? m.awayId : m.homeId).name, venue: home ? '主' : '客' };
  });
  const history = games.map(m => [m.stage, m.time, context.opponents.get(m.homeId).name, m.score, context.opponents.get(m.awayId).name].join(' '));
  const lines = items => items.map(item => item.label + ' ' + (item.value === null ? '缺失' : item.value)).join('，');
  const odds = [{ label: '降级赔率', text: '不适用' }];
  const market = JSON.parse(fs.readFileSync(path.join(context.directory, 'data/冠军赔率.json'), 'utf8'));
  odds.unshift({ label: '冠军赔率', text: Object.hasOwn(market.odds, team.name) ? market.odds[team.name] : '暂无报价' });
  const paragraphs = [team.name + ' · ' + context.season + ' 杯赛历程（球探）\n' + history.join('\n'), lines(performance), lines(strength), odds.map(o => o.label + ' ' + o.text).join('，'), players.length ? players.map(p => p.name + ' ' + p.metrics).join('\n') : '暂无关键球员样本', '懂球帝赛程\n' + monthly.map(row => Object.values(row).join(' ')).join('\n')];
  return { teamId: team.id, season: context.season, league: context.league, paragraphs, performance, power: strength, odds, players,
    future: { opponents, averageRank: difficulty['对手平均排名'], difficultyRank: difficulty['排名'] },
    monthly: monthly.map(row => ({ date: row['日期时间'], competition: row['赛事'], fixture: row['对阵'], interval: row['间隔'] })) };
}

module.exports = { domesticRows, blackHorse, cupOverview };
