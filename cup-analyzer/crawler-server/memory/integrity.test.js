const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { init,sync,history,save } = require('./store');
const { prepare } = require('./report');
const record = require('./record');
const { review,validate } = require('./review');

test('自动指定、冻结盘口、置顶不改成绩、无报价保留方向',async () => {
  const db = await init(':memory:');
  sync(db);
  const input = { text:'下场对诺丁汉森林要复核',stage:'初判',market:'大小',side:'大',match:3004016,pattern:'案例' };
  const fetch = async () => ({ source:'皇冠',line:2.75,water:0.91,time:Date.now()-5000,requested:Date.now() });
  const first = await record(db,27,input,'manual',fetch);
  const pinned = save(db,27,{ ...first,pinned:true,reason:'手动置顶' });
  await record(db,27,{ ...input,...pinned,stage:'改判',side:'小',reason:'新证据' },'chat',async () => { throw new Error('无报价'); });
  const rows = history(db,27);
  assert.equal(rows[0].target,3004016);
  assert.equal(rows[0].quote.line,2.75);
  assert.equal(rows[1].pinOnly,true);
  assert.equal(rows[2].quote,null);
  assert.equal(rows[2].side,'小');
  assert.match(rows[2].quoteGap,/未确认/);
  db.close();
});

test('公开层不读取个人原因，赛前排序复用，模型证据归属校验',async () => {
  const db = await init(':memory:');
  const catalog = sync(db,true);
  const target = catalog.matchesById.get(3004016);
  const change = { id:null,text:'公开观察',condition:'三中卫',reason:'公开依据',important:false,
    status:'待验证',priority:30,evidence:[{ match:3004000,sign:'支持',detail:'样例' }] };
  assert.throws(()=>validate({changes:[change]},{ records:[],team:24,games:[catalog.matchesById.get(3004000)],until:target.kick }),/归属/);
  const ai = save(db,27,{text:change.text,stage:'观察',reason:change.reason},'ai',{status:'待验证',priority:30});
  save(db,27,{...ai,pinned:true,reason:'机密置顶'});
  save(db,27,{text:'机密原话',stage:'观察',target:target.id});
  let count = 0;
  const mock = async input => {
    if (!input.private) assert.doesNotMatch(JSON.stringify(input),/机密/);
    if (input.selection) {
      count++;
      return { ranking:input.records.map(r => ({id:r.id,priority:60,important:true})) };
    }
    return { changes:[] };
  };
  const analyze = (...args) => review(...args,mock,async () => ({data:{},gaps:[]}));
  const one = await prepare(db,catalog,target.id,analyze);
  assert.doesNotMatch(JSON.stringify(one.public),/机密/);
  assert.match(JSON.stringify(one.personal),/机密原话/);
  await prepare(db,catalog,target.id,analyze);
  assert.equal(count,2);
  db.close();
});

test('report-helper 只索引普通版',() => {
  const { collectRound } = require('../../report-helper/src/reportRounds');
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'report-round-'));
  const league = require('../config').cups.epl;
  const dir = path.join(root,'report','26-27','round-17');
  fs.mkdirSync(path.join(dir,'personal'),{recursive:true});
  const report = { leagueSlug:'epl',season:'26-27',round:17,matchId:'3004016',homeTeam:{id:27},awayTeam:{id:49} };
  for (const name of ['a.json','personal/a.json']) fs.writeFileSync(path.join(dir,name),JSON.stringify(report));
  let count = 0;
  const result = collectRound({leagueSlug:'epl',league:{ ...league,paths:{...league.paths,cupAnalyzer:root} },round:17},[],[],{recordMatch(){count++;}});
  assert.equal(result.availableMatches,1);
  assert.equal(count,1);
});
