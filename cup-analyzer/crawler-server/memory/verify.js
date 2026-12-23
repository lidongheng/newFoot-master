const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const Koa = require('koa');
const Router = require('koa-router');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { root, init, sync, open } = require('./store');
const memory = require('./router');

// 只在临时数据库和内存中的生产构建执行浏览器交互。
function smoke() {
  const sleep = () => new Promise(resolve => setTimeout(resolve,60));
  async function wait(find) {
    for (let i=0;i<120;i++) {
      const el = find();
      if (el) return el;
      await sleep();
    }
    throw new Error(document.body.innerText.slice(0,220));
  }
  const click = async text => (await wait(() => [...document.querySelectorAll('button,[role=tab]')].find(n => !n.disabled && n.innerText.trim() === text))).click();
  async function fill(selector,text) {
    const el = await wait(() => document.querySelector(selector));
    el.value = text;
    el.dispatchEvent(new Event('input',{ bubbles:true }));
  }
  (async () => {
    await click('球队记忆');
    await click('新增记录');
    await fill('textarea','样例观点');
    await click('保存记录');
    await click('置顶');
    await wait(() => document.body.innerText.includes('取消置顶'));
    await click('修正或补充');
    await fill('textarea','修订样例');
    await fill('input[placeholder="修正或补充原因"]','样例依据');
    await click('保存记录');
    await wait(() => document.querySelector('h3')?.textContent === '修订样例');
    document.body.setAttribute('data-smoke','passed');
  })().catch(error => document.body.setAttribute('data-error',error.message));
}

async function main() {
  const { build } = await import('vite');
  const pilot = process.argv.includes('--pilot');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'team-ui-'));
  const file = path.join(dir,'ui.sqlite');
  const db = await init(file);
  const catalog = sync(db,pilot);
  assert.equal(catalog.teams,pilot ? 2 : 96);
  const server = new Koa();
  const routes = new Router({ prefix:'/api' });
  routes.use(memory(() => open(file)).routes());
  server.use(require('koa-bodyparser')());
  server.use(routes.routes());
  let files;
  server.use(ctx => {
    const key = ctx.path === '/' ? 'index.html' : ctx.path.slice(1);
    if (files.has(key)) {
      ctx.type = path.extname(key);
      ctx.body = files.get(key);
    } else if (/^shared-assets\/(echarts|element-plus)\/[\w.-]+\.(js|css)$/.test(key)) {
      ctx.type = path.extname(key);
      ctx.body = fs.createReadStream(path.join(root,'..',key));
    }
  });
  const http = server.listen(0,'127.0.0.1');
  await require('node:events').once(http,'listening');
  const url = 'http://127.0.0.1:' + http.address().port;
  const tested = new Set();
  const log = [];
  try {
    for (const t of db.prepare('SELECT * FROM teams ORDER BY league,id').all()) {
      const result = { ...t };
      log.push(result);
      try {
        const app = path.join(root,t.league,'teamAgent',t.folder);
        const api = url + '/api/football-memory/' + t.league + '/' + encodeURIComponent(t.folder);
        assert.equal((await fetch(api)).status,403);
        const response = await fetch(api,{headers:{ 'X-Football-Memory':'1' }});
        const data = await response.json();
        assert.deepEqual(data.team,t);
        assert.ok(data.matches.length);
        result.route = true;
        const bundle = await build({root:app,configLoader:'native',logLevel:'error',build:{write:false}});
        files = new Map(bundle.output.map(o => [o.fileName,o.type === 'chunk' ? o.code : o.source]));
        const js = bundle.output.filter(o => o.type === 'chunk').map(o => o.code).join('');
        assert.ok(js.includes('FootballMemory') && js.includes(t.folder) && js.includes(t.name) && js.includes('/api/football-memory/'));
        result.build = true;
        if (process.argv.includes('--browser') && (!tested.has(t.league) || [24,27].includes(t.id))) {
          files.set('index.html',files.get('index.html').replace('</body>','<script>(' + smoke.toString() + ')();</script></body>'));
          const { stdout } = await promisify(execFile)(process.env.CHROME_PATH,[
            '--headless','--disable-gpu','--disable-background-networking','--no-first-run','--user-data-dir='+path.join(dir,'chrome'+t.id),
            '--virtual-time-budget=12000','--dump-dom',url
          ],{ windowsHide:true,timeout:30000,maxBuffer:3000000 });
          assert.ok(stdout.includes('<body data-smoke="passed"'),stdout.match(/<body[^>]*>/)?.[0]);
          tested.add(t.league);
          result.browser = true;
        }
      } catch (e) {
        result.error = e.message.slice(0,420);
        process.exitCode = 1;
      }
      console.log(JSON.stringify(result));
    }
  } finally {
    http.close();
    db.close();
    const local = path.join(__dirname,'local');
    fs.mkdirSync(local,{recursive:true});
    fs.writeFileSync(path.join(local,pilot ? 'pilot.json' : 'verify.json'),JSON.stringify(log,null,2));
    console.log('build',log.filter(r=>r.build).length,'route',log.filter(r=>r.route).length,'browser',log.filter(r=>r.browser).length);
  }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
