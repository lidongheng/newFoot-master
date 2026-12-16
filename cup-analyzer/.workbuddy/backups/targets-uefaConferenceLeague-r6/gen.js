const fs = require('fs');
const vm = require('vm');
const root = 'C:/www/newFoot-master/cup-analyzer';
const code = fs.readFileSync(root + '/uefaConferenceLeague/data/c2187.js', 'utf8');
const ctx = { jh: {} };
vm.createContext(ctx);
vm.runInContext(code, ctx);
const g = ctx.jh['G29095A'].filter((m) => m[3].startsWith('2026-12-18'));
const map = {};
for (const line of fs.readFileSync(root + '/uefaConferenceLeague/data/球队与序号对照表.md', 'utf8').split('\n')) {
  const m = line.match(/^\| (\d+) \| ([^|]+?) \|/);
  if (m) map[m[1]] = m[2];
}
const lines = [];
for (const m of g) {
  const t = m[3].length === 16 ? m[3] + ':00' : m[3];
  const home = map[String(m[4])];
  const away = map[String(m[5])];
  const pair = [
    [String(m[4]), '主队', away],
    [String(m[5]), '客队', home],
  ];
  for (const [id, role, opp] of pair) {
    lines.push(
      [
        '  {',
        "    leagueSerial: '2187',",
        "    leagueSlug: 'uefaConferenceLeague',",
        "    season: '2026-2027',",
        "    teamSerial: '" + id + "', // " + map[id] + '（' + role + '）vs ' + opp + '｜欧协联联赛阶段第6轮',
        "    matchTime: '" + t + "',",
        "    roundSerial: '6',",
        '    isNation: true,',
        '    matchByName: false,',
        "    teamChineseName: '" + map[id] + "',",
        '  },',
      ].join('\n')
    );
  }
}
fs.writeFileSync('C:/www/newFoot-master/cup-analyzer/.workbuddy/backups/targets-uefaConferenceLeague-r6/targets_r6.txt', lines.join('\n'));
console.log('entries:', lines.length);
console.log(lines.slice(0, 2).join('\n'));
