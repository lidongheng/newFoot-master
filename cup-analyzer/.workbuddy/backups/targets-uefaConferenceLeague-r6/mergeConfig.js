const fs = require('fs');
const path = require('path');

const root = 'C:/www/newFoot-master/cup-analyzer';
const configPath = path.join(root, 'uefaConferenceLeague/data/config.json');
const backupDir = path.join(root, '.workbuddy/backups/targets-uefaConferenceLeague-r6');
const raw = fs.readFileSync(configPath, 'utf8');
fs.writeFileSync(path.join(backupDir, 'config.json.bak'), raw);
const cfg = JSON.parse(raw);

// dqd团队: [qiutanSerial, dqdId, dqdName, qiutanName]
const additions = [
  ['11672', '50000021', '艾斯卡迪斯国际', '伊斯卡尔德斯'],
  ['247', '50000461', '奥胡斯', '奥胡斯'],
  ['627', '50000274', '索菲亚中央陆军', '索非亚中央陆军'],
  ['430', '50001911', '图恩', '图恩'],
  ['566', '50000870', '帕纳辛奈科斯', '帕纳辛纳科斯'],
  ['459', '50001450', '布拉加', '布拉加'],
  ['4038', '50052656', '伊纳迪亚', '埃格纳蒂亚'],
  ['23131', '50005568', '林肯红魔', '林肯红魔'],
  ['20675', '50005848', '考纳斯扎尔吉里斯', '考诺萨基列斯'],
  ['14945', '50014112', '克拉约瓦大学', '克拉约瓦大学'],
  ['227', '50000456', '哥本哈根', '哥本哈根'],
  ['238', '50000459', '中日德兰', '中日德兰'],
  ['657', '50000369', '哈伊杜克', '斯普利特海杜克'],
  ['612', '50001685', '贝尔格莱德红星', '贝尔格莱德红星'],
  ['530', '50001943', '特拉布宗体育', '特拉布宗体育'],
  ['140', '50000138', '根特', '根特'],
  ['498', '50001366', '布兰', '布兰'],
  ['1603', '50016040', '帕福斯', '帕福斯'],
  ['76', '50001643', '哈茨', '哈茨'],
  ['4614', '50002343', '巴尼亚卢卡战士', '巴尼亚卢卡战士'],
  ['23055', '50015743', '里加', '里加FC'],
  ['231', '50000462', '北西兰', '北西兰'],
  ['1986', '50000667', '古比斯', '古比斯'],
  ['2556', '50001154', '阿拉木图凯拉特', '阿拉木图凯拉特'],
  ['1229', '50002513', '卢加诺', '卢加诺'],
  ['156', '50000153', '圣图尔登', '圣图尔登'],
  ['1052', '50000421', '亚布洛内茨', '亚布洛内茨'],
  ['22112', '50013925', '伊比利亚1999', '伊比利亚1999'],
];

for (const [serial, dqdId, dqdName, qiutanName] of additions) {
  if (cfg.team[dqdId]) {
    console.log('skip existing', dqdId, cfg.team[dqdId]);
    continue;
  }
  cfg.team[dqdId] = { dqdName, qiutanName, qiutanSerial: serial };
}
const sorted = {};
for (const key of Object.keys(cfg.team).sort()) sorted[key] = cfg.team[key];
cfg.team = sorted;
fs.writeFileSync(configPath, JSON.stringify(cfg, null, 2) + '\n', 'utf8');
console.log('total teams:', Object.keys(cfg.team).length);
