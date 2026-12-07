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
    fs.writeFileSync(path.join(directory, 'config.js'), `module.exports = ${JSON.stringify({ leagueSlug: 'epl', teamChineseName: team, teamSerial: team, season: '2026-2027' })};\n`);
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
  const playersRouter = createTeamPlayersRouter(root);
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
