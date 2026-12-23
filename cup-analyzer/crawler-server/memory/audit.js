const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { init,sync,history } = require('./store');
const { review,schedule } = require('./review');
const { cached,missing } = require('./collect');

// 对真实赛程和本地文件做离线验收。模拟分析仅保存在内存数据库。
async function audit() {
  const db = await init(':memory:');
  const catalog = sync(db);
  const all = new Map();
  const results = [];
  const load = async m => {
    if (!all.has(m.id)) all.set(m.id,cached(m));
    const data = all.get(m.id);
    const gaps = missing(data).map(k => m.id + ' ' + k);
    return { data,gaps };
  };
  for (const { id,name,league } of db.prepare('SELECT * FROM teams ORDER BY league,id').all()) {
    const matches = schedule(catalog,id,undefined,Date.now());
    const observed = [];
    const mock = async input => {
      observed.push(...input.games.map(g => g.id));
      return { changes:input.games.map(g => ({ id:null,text:'离线验收',reason:'模拟',condition:'仅验收',important:false,
        priority:1,status:'待验证',evidence:[{match:g.id,sign:'未知',detail:'仅验证归属'}] })) };
    };
    const result = await review(db,catalog,id,undefined,mock,load);
    assert.deepEqual(observed,matches.map(m => m.id));
    assert.equal(history(db,id).length,matches.length);
    assert.equal((await review(db,catalog,id,undefined,mock,load)).processed,0);
    results.push({ id,name,league,processed:result.processed,cups:[...new Set(matches.map(m=>m.slug))],gaps:result.gaps });
  }
  const gaps = [...all].filter(([,d]) => missing(d).length).map(([id,d]) => ({ id,missing:missing(d) }));
  const local = path.join(__dirname,'local');
  fs.mkdirSync(local,{recursive:true});
  fs.writeFileSync(path.join(local,'audit.json'),JSON.stringify({ results,gaps },null,2));
  console.log(results.length,all.size,gaps.length,results.filter(t=>[24,27].includes(t.id)));
  db.close();
}
audit().catch(e => { console.error(e); process.exitCode = 1; });
