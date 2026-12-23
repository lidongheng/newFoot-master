const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { open,sync } = require('./store');
const { review } = require('./review');
const { prepare,personalFiles } = require('./report');
const { renderMarkdown } = require('../processors/preMatchReportGenerator');
const { cached,missing } = require('./collect');

// 离线复用真实分析结果。所有验收快照及报告只写在验收目录的副本中。
async function replay() {
  const dir = fs.mkdtempSync(path.join(__dirname,'local','replay-'));
  const file = path.join(dir,'copy.sqlite');
  const source = open();
  await source.backup(file);
  source.close();
  const db = open(file);
  const catalog = sync(db,true);
  const load = async m => {
    const data = cached(m);
    return { data,gaps:missing(data).map(key => m.id + ' ' + key) };
  };
  const noCall = () => { throw new Error('未命中缓存'); };
  const analyze = (db,catalog,team,m) => {
    if (![24,27].includes(team)) throw new Error('分析范围仅含曼联、切尔西');
    return review(db,catalog,team,m,noCall,load);
  };
  for (const id of [3004016,3004010]) {
    const m = catalog.matchesById.get(id);
    const snap = await prepare(db,catalog,id,analyze);
    const pilot = snap.public.shared.find(b => [24,27].includes(b.team));
    assert.ok(pilot.items.length,pilot.error);
    const report = { matchId:String(id),leagueSlug:m.slug,leagueName:'英超',season:'26-27',round:17,
      time:new Date(m.kick+28800000).toISOString().slice(0,19).replace('T',' '),
      homeTeam:{id:m.home,name:m.homeName,sections:{}},awayTeam:{id:m.away,name:m.awayName,sections:{}},
      footballMemory:snap.public };
    const paths = { jsonPath:path.join(dir,id+'.json'),markdownPath:path.join(dir,id+'.md') };
    fs.writeFileSync(paths.jsonPath,JSON.stringify(report,null,2));
    fs.writeFileSync(paths.markdownPath,renderMarkdown(report));
    personalFiles(paths,report,renderMarkdown,()=>open(file));
    assert.ok(fs.existsSync(path.join(dir,'personal',id+'.md')));
    console.log(id,pilot.items.length,paths.markdownPath);
  }
  db.close();
}
replay().catch(error => { console.error(error); process.exitCode = 1; });
