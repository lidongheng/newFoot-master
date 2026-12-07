const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const Koa = require('koa');
const Router = require('koa-router');
const { createTeamMatchRankingsRouter } = require('../routes/teamMatchRankings');

function fixturePlayerStats(matchId = 100) {
  return {
    matchId,
    homeName: '阿森纳',
    awayName: '切尔西',
    statTitles: [
      { infoTitle: '位置', infoKind: 'Position' },
      { infoTitle: '射门', infoKind: 'Shots' },
      { infoTitle: '关键传球', infoKind: 'KeyPass' },
      { infoTitle: '抢断', infoKind: 'Steal' },
      { infoTitle: '传球成功率', infoKind: 'PassSucceeRatio' },
      { infoTitle: '上场时间', infoKind: 'PlayingTime' },
    ],
    home: {
      teamId: 19,
      teamName: '阿森纳',
      players: [
        { playerId: 1, playerName: '本队球员', playerNum: 10, events: [{ kind: 'Goal' }], stats: { Position: '前锋', Shots: '2', KeyPass: '5', PassSucceeRatio: '87%', PlayingTime: '90' } },
        { playerId: 2, playerName: '替补球员', playerNum: 11, events: [], stats: { Position: '中场', Shots: '0', KeyPass: '0', Steal: '0', PassSucceeRatio: '0%', PlayingTime: '0' } },
      ],
    },
    away: {
      teamId: 24,
      teamName: '切尔西',
      players: [
        { playerId: 3, playerName: '对手球员', playerNum: 9, events: [{ kind: 'Penalty' }, { kind: 'Assist' }], stats: { Position: '前锋', Shots: '4', KeyPass: '1', PassSucceeRatio: '72%', PlayingTime: '90' } },
        { playerId: 4, playerName: '事件缺失球员', playerNum: 20, stats: { Position: '后卫', Shots: '1', PlayingTime: '45' } },
      ],
    },
  };
}

test('单场球员接口只列本队已完赛比赛并保留本场双方数据与缺失状态', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'epl-match-rankings-'));
  t.after(() => {
    assert.equal(path.dirname(root), os.tmpdir());
    fs.rmSync(root, { recursive: true, force: true });
  });
  const teams = [
    { directory: 'Arsenal', id: 19, name: '阿森纳' },
    { directory: 'Chelsea', id: 24, name: '切尔西' },
    { directory: 'Liverpool', id: 25, name: '利物浦' },
  ];
  for (const team of teams) {
    const directory = path.join(root, team.directory);
    fs.mkdirSync(directory);
    fs.writeFileSync(path.join(directory, 'config.js'), `module.exports = ${JSON.stringify({ leagueSlug: 'epl', leagueSerial: '36', season: '2026-2027', teamSerial: String(team.id), teamChineseName: team.name })};\n`);
  }
  const schedulePath = path.join(root, 's36.js');
  fs.writeFileSync(schedulePath, [
    `var arrLeague = [36, '英超', '', '', '2026-2027'];`,
    `var arrTeam = ${JSON.stringify([[19, '阿森纳'], [24, '切尔西'], [25, '利物浦']])};`,
    'var jh = {};',
    `jh['R_14'] = ${JSON.stringify([
      [100, 36, -1, '2026-12-01 20:00', 19, 24, '2-1', '1-0'],
      [101, 36, -1, '2026-12-02 20:00', 25, 19, '0-1', '0-0'],
      [102, 36, 0, '2026-12-03 20:00', 19, 25, '', ''],
      [103, 36, -1, '2026-12-04 20:00', 24, 25, '0-0', '0-0'],
    ])};`,
  ].join('\n'));
  const matchDirectory = path.join(root, 'Arsenal', 'basicData', '26-27', '100');
  fs.mkdirSync(matchDirectory, { recursive: true });
  fs.writeFileSync(path.join(matchDirectory, 'playerStats.json'), JSON.stringify(fixturePlayerStats()));

  const app = new Koa();
  app.use(async (ctx, next) => {
    try {
      await next();
    } catch (error) {
      ctx.status = error.status || 500;
      ctx.body = { success: false, message: error.message };
    }
  });
  const router = new Router({ prefix: '/api/epl' });
  const teamRouter = createTeamMatchRankingsRouter(root, {
    cupSerial: '36',
    cupName: 'epl',
    chineseName: '英超',
    season: '2026-2027',
    paths: { cupScheduleData: schedulePath },
  });
  router.use(teamRouter.routes(), teamRouter.allowedMethods());
  app.use(router.routes());
  app.use(router.allowedMethods());
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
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
  const listResponse = await fetch(`${base}/Arsenal/matches`);
  const list = await listResponse.json();
  assert.equal(listResponse.status, 200, JSON.stringify(list));
  assert.equal(listResponse.headers.get('cache-control'), 'no-store');
  assert.equal(list.data.team.directory, 'Arsenal');
  assert.deepEqual(list.data.matches.map((match) => match.matchId), ['101', '100']);
  assert.equal(list.data.matches[1].dataStatus, 'available');
  assert.equal(list.data.matches[0].dataStatus, 'missing');
  assert.equal(list.data.matches[0].issue, '该场比赛缺少 playerStats.json');

  const detailResponse = await fetch(`${base}/Arsenal/matches/100/player-rankings`);
  assert.equal(detailResponse.status, 200);
  const detail = await detailResponse.json();
  assert.equal(detail.data.match.ownSide, 'home');
  assert.equal(detail.data.players.length, 4);
  assert.equal(detail.data.players[0].values['stat:KeyPass'], 5);
  assert.equal(detail.data.players[0].values['stat:PassSucceeRatio'], 87);
  assert.equal(detail.data.players[1].values['stat:Shots'], 0);
  assert.equal(detail.data.players[1].values['event:Goal'], 0);
  assert.equal(detail.data.players[0].values['event:Goal'], 1);
  assert.equal(detail.data.players[2].values['event:Penalty'], 1);
  assert.equal(detail.data.players[2].values['event:Goal'], 0);
  assert.equal(detail.data.players[2].values['stat:Steal'], null);
  assert.equal(detail.data.players[3].values['event:Goal'], null);
  assert.equal(detail.data.players[0].values['stat:MissingMetric'], undefined);
  assert.ok(detail.data.indicators.some((indicator) => indicator.label === '关键传球'));
  assert.ok(detail.data.indicators.some((indicator) => indicator.label === '换上'));

  const missingResponse = await fetch(`${base}/Arsenal/matches/101/player-rankings`);
  assert.equal(missingResponse.status, 503);
  const notOwnMatchResponse = await fetch(`${base}/Arsenal/matches/103/player-rankings`);
  assert.equal(notOwnMatchResponse.status, 404);
  const traversalResponse = await fetch(`${base}/%2E%2E%2FLiverpool/matches`);
  assert.equal(traversalResponse.status, 404);

  const changed = fixturePlayerStats(999);
  fs.writeFileSync(path.join(matchDirectory, 'playerStats.json'), JSON.stringify(changed));
  const conflictResponse = await fetch(`${base}/Arsenal/matches/100/player-rankings`);
  assert.equal(conflictResponse.status, 409);
});

test('意甲路由以本地赛程赛季为准，全局配置赛季不一致仍正常返回', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'serieA-match-rankings-'));
  t.after(() => {
    assert.equal(path.dirname(root), os.tmpdir());
    fs.rmSync(root, { recursive: true, force: true });
  });
  const teams = [
    { directory: 'AC_Milan', id: 150, name: 'AC米兰' },
    { directory: 'Inter_Milan', id: 152, name: '国际米兰' },
  ];
  for (const team of teams) {
    const directory = path.join(root, team.directory);
    fs.mkdirSync(directory);
    fs.writeFileSync(path.join(directory, 'config.js'), `module.exports = ${JSON.stringify({ leagueSlug: 'serieA', leagueSerial: '34', season: '2026-2027', teamSerial: String(team.id), teamChineseName: team.name })};\n`);
  }
  const schedulePath = path.join(root, 's34.js');
  fs.writeFileSync(schedulePath, [
    `var arrLeague = [34, '意甲', '', '', '2026-2027'];`,
    `var arrTeam = ${JSON.stringify([[150, 'AC米兰'], [152, '国际米兰']])};`,
    'var jh = {};',
    `jh['R_14'] = ${JSON.stringify([
      [200, 34, -1, '2026-12-01 20:00', 150, 152, '2-1', '1-0'],
      [201, 34, 0, '2026-12-03 20:00', 150, 152, '', ''],
    ])};`,
  ].join('\n'));
  const matchDirectory = path.join(root, 'AC_Milan', 'basicData', '26-27', '200');
  fs.mkdirSync(matchDirectory, { recursive: true });
  const stats = fixturePlayerStats(200);
  stats.homeName = 'AC米兰';
  stats.awayName = '国际米兰';
  stats.home.teamId = 150;
  stats.away.teamId = 152;
  stats.home.teamName = 'AC米兰';
  stats.away.teamName = '国际米兰';
  fs.writeFileSync(path.join(matchDirectory, 'playerStats.json'), JSON.stringify(stats));

  const app = new Koa();
  app.use(async (ctx, next) => {
    try {
      await next();
    } catch (error) {
      ctx.status = error.status || 500;
      ctx.body = { success: false, message: error.message };
    }
  });
  const router = new Router({ prefix: '/api/serieA' });
  // 意甲全局配置 season 仍为旧值（2025-2026），与本地赛程不一致；路由必须按本地赛程校验。
  const teamRouter = createTeamMatchRankingsRouter(root, {
    cupSerial: '34',
    cupName: 'serieA',
    chineseName: '意甲',
    season: '2025-2026',
    paths: { cupScheduleData: schedulePath },
  });
  router.use(teamRouter.routes(), teamRouter.allowedMethods());
  app.use(router.routes());
  app.use(router.allowedMethods());
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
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
  const listResponse = await fetch(`${base}/AC_Milan/matches`);
  assert.equal(listResponse.status, 200);
  const list = await listResponse.json();
  assert.deepEqual(list.data.matches.map((match) => match.matchId), ['200']);
  assert.equal(list.data.matches[0].ownSide, 'home');
  assert.equal(list.data.matches[0].dataStatus, 'available');

  const detailResponse = await fetch(`${base}/AC_Milan/matches/200/player-rankings`);
  assert.equal(detailResponse.status, 200);
  const detail = await detailResponse.json();
  assert.equal(detail.data.match.ownSide, 'home');
  assert.equal(detail.data.players.length, 4);
  assert.equal(detail.data.players[0].values['stat:KeyPass'], 5);

  const interList = await fetch(`${base}/Inter_Milan/matches`);
  assert.equal(interList.status, 200);
  const unknown = await fetch(`${base}/Juventus/matches`);
  assert.equal(unknown.status, 404);
  assert.match((await unknown.json()).message, /意甲/);
});
