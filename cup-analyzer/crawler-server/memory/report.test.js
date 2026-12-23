const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { init,sync,save,open } = require('./store');
const { prepare,personalFiles,snapshot } = require('./report');
const { renderMarkdown } = require('../processors/preMatchReportGenerator');
const { writeForecast } = require('../processors/updateForecastLineups');

test('森林对曼联：失败时保留指定原话、反证和阵型核验，普通回写不修改个人版', async () => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'memory-report-'));
  const file = path.join(dir,'test.sqlite');
  const db = await init(file);
  const catalog = sync(db,true);
  const id = 3004016;
  const first = save(db,27,{ stage:'回忆', text:'私密三中卫，放低姿态', condition:'三中卫 8号首发', target:id,important:true });
  save(db,27,{...first,reason:'反证样例'},'ai',{status:'已失效',evidence:[{match:3004000,sign:'反驳',detail:'反证样例'}]});
  for (let i=0;i<7;i++) save(db,27,{ stage:'观察',text:'例'+i,pinned:true });
  const data = await prepare(db,catalog,id,async () => { throw new Error('推理超时'); });
  assert.equal(data.personal[0].items.length,8);
  const report = { leagueSlug:'epl',season:'26-27',round:'17',matchId:String(id),time:'2026-12-27 22:30:00',leagueName:'英超',
    footballMemory:data.public,homeTeam:{ id:27,name:'曼彻斯特联',sections:{ predictedLineup:'### 预测首发\n'+Array.from({length:11},(_,i)=>i+1+'-球员').join('，'),predictedSubstitutes:'### 预测替补（1人）\n12-替补' } },
    awayTeam:{ id:49,name:'诺丁汉森林',sections:{} } };
  const paths = { jsonPath:path.join(dir,'a.json'),markdownPath:path.join(dir,'a.md') };
  fs.writeFileSync(paths.jsonPath,JSON.stringify(report));
  fs.writeFileSync(paths.markdownPath,renderMarkdown(report).replace('12-替补','12-手工'));
  const write = r => personalFiles(paths,r,renderMarkdown,()=>open(file));
  write(report);
  const md = () => fs.readFileSync(path.join(dir,'personal/a.md'),'utf8');
  assert.doesNotMatch(JSON.stringify(report)+renderMarkdown(report),/私密|反证样例/);
  assert.match(md(),/私密三中卫/);
  assert.match(md(),/反证样例/);
  assert.match(md(),/本次未核验/);
  writeForecast({ ...paths,homeTeam:[27],awayTeam:[49],expected:{...report,homeTeam:report.homeTeam.name,awayTeam:report.awayTeam.name} },'27');
  assert.doesNotMatch(md(),/手工/);
  const updated = JSON.parse(fs.readFileSync(paths.jsonPath));
  updated.actualLineups = {home:{lineup:'### 实际首发(3-4-3)：\n8-球员'},away:{}};
  save(db,27,{stage:'观察',text:'未来信息',pinned:true});
  write(updated);
  assert.match(md(),/手工/);
  assert.match(md(),/3-4-3 符合/);
  assert.match(md(),/主动退守未知/);
  assert.doesNotMatch(md(),/未来信息/);
  assert.ok(snapshot(db,id,'lineup',Date.now()));
  assert.equal(fs.readdirSync(dir).filter(n=>n.endsWith('.json')).length,1);
  db.close();
});
