const fs = require('fs'), vm = require('vm');
const ROOT = 'C:/www/newFoot-master/cup-analyzer';
const cfg = JSON.parse(fs.readFileSync(ROOT + '/laLiga/data/config.json', 'utf8'));
const by = {};
for (const v of Object.values(cfg.team)) by[String(v.qiutanSerial)] = v.qiutanName;
const ctx = { jh: {} };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(ROOT + '/laLiga/data/s31.js', 'utf8'), ctx);
const games = ctx.jh.R_17.slice().sort((a, b) => a[3].localeCompare(b[3]) || a[0] - b[0]);
const lines = [];
for (const m of games) {
  const time = m[3].length === 16 ? m[3] + ':00' : m[3];
  const home = String(m[4]), away = String(m[5]);
  for (const [serial, role, opp] of [[home, '主队', away], [away, '客队', home]]) {
    const name = by[serial];
    if (!name) throw new Error('未找到球队 ' + serial);
    lines.push(`  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '${serial}', // ${name}（${role}）vs ${by[opp]}｜西甲第17轮
    matchTime: '${time}',
    roundSerial: '17',
    isNation: false,
    matchByName: false,
    teamChineseName: '${name}',
  },`);
  }
}
const out = `// 指定复跑：西甲第17轮（20 队，10 场 × 主客，赛程 2026-12-19~22；联赛格式 isNation:false + matchByName:false）。\nconst targets = [\n${lines.join('\n')}\n];\n`;
fs.writeFileSync(ROOT + '/.workbuddy/backups/targets-laLiga-r17/targets_block.js', out);
console.log('matches', games.length, 'entries', lines.length);
