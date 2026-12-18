const fs = require('fs');
const c = require('C:/www/newFoot-master/cup-analyzer/bundesliga/data/config.json');
const bySerial = {};
for (const v of Object.values(c.team)) bySerial[String(v.qiutanSerial)] = v.qiutanName;

const matches = [
  ['3018905', '2026-12-19 03:30:00', '88', '132'],
  ['3018906', '2026-12-19 22:30:00', '1076', '160'],
  ['3018908', '2026-12-19 22:30:00', '162', '490'],
  ['3018903', '2026-12-19 22:30:00', '1135', '1720'],
  ['3018904', '2026-12-19 22:30:00', '165', '423'],
  ['3018909', '2026-12-20 01:30:00', '13201', '99'],
  ['3018907', '2026-12-20 22:30:00', '172', '155'],
  ['3018911', '2026-12-21 00:30:00', '1087', '1078'],
  ['3018910', '2026-12-21 02:30:00', '151', '128'],
];
const lines = [];
matches.forEach(([id, time, home, away]) => {
  for (const [serial, role, opp] of [[home, '主队', away], [away, '客队', home]]) {
    const name = bySerial[serial];
    if (!name) throw new Error('未找到球队 ' + serial);
    lines.push(`  {
    leagueSerial: '8',
    leagueSlug: 'bundesliga',
    season: '2026-2027',
    teamSerial: '${serial}', // ${name}（${role}）vs ${bySerial[opp]}｜德甲第14轮
    matchTime: '${time}',
    roundSerial: '14',
    isNation: false,
    matchByName: false,
    teamChineseName: '${name}',
  },`);
  }
});
const out = `// 指定复跑：德甲第14轮（18 队，9 场 × 主客，赛程 2026-12-19~21；联赛格式 isNation:false + matchByName:false）。\nconst targets = [\n${lines.join('\n')}\n];\n`;
fs.writeFileSync('C:/www/newFoot-master/cup-analyzer/.workbuddy/backups/targets-bundesliga-r14/targets_block.js', out);
console.log('entries', lines.length);
