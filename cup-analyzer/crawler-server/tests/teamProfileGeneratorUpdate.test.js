const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Generator = require('../processors/teamProfileGenerator');

const currentMatch = { matchId: '1234', homeTeamId: '10', awayTeamId: '20' };

test('同场两队只请求一次，按主客分别合并伤停和伤疑', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'profile-test-'));
  const previous = process.env.CUP_PROFILE_LINEUP_DIR;
  process.env.CUP_PROFILE_LINEUP_DIR = dir;
  t.after(() => {
    if (previous === undefined) delete process.env.CUP_PROFILE_LINEUP_DIR;
    else process.env.CUP_PROFILE_LINEUP_DIR = previous;
    fs.rmSync(dir, { recursive: true });
  });
  const request = t.mock.method(global, 'fetch', async () => Response.json({
    sideline: {
      team_A: [{ name: '甲', shirtnumber: '7', reason: '受伤' }],
      team_B: [{ name: '乙', shirtnumber: '8', reason: '待定' }],
    },
  }));
  const generator = new Generator();
  const home = await generator.mergeDongqiudiInjuries({}, ['9-丙'], [], [], {
    schedule: { currentMatch, sourceTeamId: '10' },
  });
  const away = await generator.mergeDongqiudiInjuries({}, [], [], [], {
    schedule: { currentMatch, sourceTeamId: '20' },
  });
  assert.equal(request.mock.callCount(), 1);
  assert.match(request.mock.calls[0].arguments[0], /lineup\/1234\?/);
  assert.deepEqual(home.injured, ['9-丙', '7-甲（受伤）']);
  assert.deepEqual(away.injured, []);
  assert.deepEqual(away.doubtful, ['8-乙（待定）']);
});

test('接口失败时终止刷新，不写画像和最终名单', async (t) => {
  const generator = new Generator();
  t.mock.method(generator, 'parseScheduleData', () => ({ arrTeam: [] }));
  t.mock.method(generator, 'buildTeamMap', () => ({ 1: { id: 1 } }));
  t.mock.method(generator, 'resolvePlayers', () => ({
    players: [{}], dataSource: 'final', injured: [], doubtful: [], manualSections: [],
  }));
  t.mock.method(generator, 'readProfileMatch', () => ({ schedule: { currentMatch, sourceTeamId: '10' } }));
  t.mock.method(generator, 'fetchProfileLineup', async () => { throw new Error('网络失败'); });
  const error = t.mock.method(generator, 'error', () => {});
  const write = t.mock.method(generator, 'writeProfile', () => {});
  const sync = t.mock.method(generator, 'syncSquadFinalStatsAfterProfile', () => {});
  assert.equal(await generator.generateOne('1', { update: true }), null);
  assert.match(error.mock.calls[0].arguments[0], /网络失败/);
  assert.equal(write.mock.callCount(), 0);
  assert.equal(sync.mock.callCount(), 0);
});
