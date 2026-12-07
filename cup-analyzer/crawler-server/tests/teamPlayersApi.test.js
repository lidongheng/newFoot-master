const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const Koa = require('koa');
const Router = require('koa-router');
const Database = require('better-sqlite3');
const { createTeamPlayersRouter } = require('../routes/teamPlayers');

test('只读 HTTP 接口保留全部 19 列及 NULL/0，隔离球队并处理错误状态', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'epl-player-api-'));
  t.after(() => {
    assert.equal(path.dirname(root), os.tmpdir());
    fs.rmSync(root, { recursive: true, force: true });
  });
  const schema = fs.readFileSync(path.resolve(__dirname, '../database/epl/schema.sql'), 'utf8');
  for (const team of ['Arsenal', 'Liverpool', 'NoTable', 'Missing', 'Corrupt']) {
    const directory = path.join(root, team);
    fs.mkdirSync(directory);
    fs.writeFileSync(path.join(directory, 'config.js'), `module.exports = ${JSON.stringify({ leagueSlug: 'epl', leagueSerial: '36', teamChineseName: team, teamSerial: team, season: '2026-2027' })};\n`);
    if (team === 'Missing') {
      continue;
    }
    fs.mkdirSync(path.join(directory, 'database'));
    const file = path.join(directory, 'database/team.sqlite');
    if (team === 'Corrupt') {
      fs.writeFileSync(file, 'not a database');
      continue;
    }
    const database = new Database(file);
    if (team !== 'NoTable') {
      database.exec(schema);
    }
    if (team === 'Arsenal') {
      database.prepare('INSERT INTO players (person_id, person_name, attr, shirt_number, goals, weight) VALUES (?, ?, ?, ?, ?, ?)').run(1, '球员', '前锋', '01', 0, null);
    }
    database.close();
  }
  fs.mkdirSync(path.join(root, 'src'));
  const app = new Koa();
  app.use(async (ctx, next) => {
    try {
      await next();
    } catch (error) {
      if (typeof error.status === 'number') {
        ctx.status = error.status;
      } else {
        ctx.status = 500;
      }
      ctx.body = { success: false, message: error.message };
    }
  });
  const router = new Router({ prefix: '/api/epl' });
  const playersRouter = createTeamPlayersRouter(root, { cupName: 'epl', chineseName: '英超' });
  router.use(playersRouter.routes(), playersRouter.allowedMethods());
  app.use(router.routes());
  app.use(router.allowedMethods());
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => { server.once('listening', resolve); });
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
    server.closeAllConnections();
  }));
  const base = `http://127.0.0.1:${server.address().port}/api/epl/teams`;
  const file = path.join(root, 'Arsenal/database/team.sqlite');
  const digest = () => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  const before = digest();
  const response = await fetch(`${base}/Arsenal/players`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const body = await response.json();
  assert.equal(body.data.team.directory, 'Arsenal');
  assert.equal(body.data.players.length, 1);
  assert.equal(Object.keys(body.data.players[0]).length, 19);
  assert.equal(body.data.players[0].shirt_number, '01');
  assert.equal(body.data.players[0].goals, 0);
  assert.equal(body.data.players[0].weight, null);
  assert.equal(digest(), before);
  const empty = await (await fetch(`${base}/Liverpool/players`)).json();
  assert.deepEqual(empty.data.players, []);
  for (const [team, status] of [['Unknown', 404], ['src', 404], ['%2E%2E%2FArsenal', 404], ['NoTable', 503], ['Missing', 503], ['Corrupt', 500]]) {
    const result = await fetch(`${base}/${team}/players`);
    assert.equal(result.status, status, team);
    const error = await result.json();
    assert.equal(error.success, false);
    assert.equal(typeof error.message, 'string');
  }
  const write = await fetch(`${base}/Arsenal/players`, { method: 'POST' });
  assert.equal(write.status, 405);
  assert.equal(digest(), before);
  assert.equal(fs.existsSync(path.join(root, 'Missing/database')), false);
});

test('未来一个月赛程接口按联赛校验报告身份，意甲目录匹配意甲报告', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'serieA-player-api-'));
  t.after(() => {
    assert.equal(path.dirname(root), os.tmpdir());
    fs.rmSync(root, { recursive: true, force: true });
  });
  const team = path.join(root, 'AC_Milan');
  fs.mkdirSync(team);
  fs.writeFileSync(path.join(team, 'config.js'), "module.exports = { leagueSlug: 'serieA', leagueSerial: '34', season: '2026-2027', teamSerial: '150', teamChineseName: 'AC米兰' };\n");
  const columns = ['类型', '日期时间', '赛事', '轮次或阶段', '对阵', '间隔', '等级', '备注'];
  const row = Object.fromEntries(columns.map((column) => [column, `${column}值`]));
  const html = `<html><body><p class="ranking-note">AC米兰 · serieA · 2026-2027；来源：../../teamProfile/AC_Milan/AC_Milan.json。</p><script id="ranking-data" type="application/json">${JSON.stringify({ title: '球队未来一个月赛程', columns, rows: [row] })}</script></body></html>`;
  fs.writeFileSync(path.join(team, '球队未来一个月赛程.html'), html);
  const eplTeam = path.join(root, 'Arsenal');
  fs.mkdirSync(eplTeam);
  fs.writeFileSync(path.join(eplTeam, 'config.js'), "module.exports = { leagueSlug: 'epl', leagueSerial: '36', season: '2026-2027', teamSerial: '19', teamChineseName: '阿森纳' };\n");
  fs.writeFileSync(path.join(eplTeam, '球队未来一个月赛程.html'), html.replaceAll('AC米兰', '阿森纳').replaceAll('serieA', 'epl'));

  const app = new Koa();
  app.use(async (ctx, next) => {
    try {
      await next();
    } catch (error) {
      ctx.status = typeof error.status === 'number' ? error.status : 500;
      ctx.body = { success: false, message: error.message };
    }
  });
  const router = new Router({ prefix: '/api/serieA' });
  const playersRouter = createTeamPlayersRouter(root, { cupName: 'serieA', chineseName: '意甲' });
  router.use(playersRouter.routes(), playersRouter.allowedMethods());
  app.use(router.routes());
  app.use(router.allowedMethods());
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => { server.once('listening', resolve); });
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
    server.closeAllConnections();
  }));

  const base = `http://127.0.0.1:${server.address().port}/api/serieA/teams`;
  const response = await fetch(`${base}/AC_Milan/future-schedule`);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data.team.directory, 'AC_Milan');
  assert.equal(body.data.schedule.title, '球队未来一个月赛程');
  assert.deepEqual(body.data.schedule.columns, columns);
  const mismatch = await fetch(`${base}/Arsenal/future-schedule`);
  assert.equal(mismatch.status, 503);
  const missing = await fetch(`${base}/Unknown/future-schedule`);
  assert.equal(missing.status, 404);
  assert.match((await missing.json()).message, /意甲/);
});
