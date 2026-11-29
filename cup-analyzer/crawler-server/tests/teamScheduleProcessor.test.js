const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');

function fixture(t, failRefresh) {
  const root = fs.mkdtempSync(path.join(__dirname, '.team-schedule-'));
  t.after(() => {
    assert.equal(path.dirname(path.resolve(root)), __dirname);
    fs.rmSync(root, { recursive: true });
  });
  const leagueRoot = path.join(root, 'league');
  const squad = path.join(leagueRoot, 'squad', '赛程名.md');
  const final = path.join(leagueRoot, 'squad-final', '赛程名.md');
  const profile = path.join(leagueRoot, 'teamProfile', 'Team', '赛程名.md');
  for (const file of [squad, final, profile]) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '# 原有人工内容\n');
  }
  const profileJson = path.join(path.dirname(profile), 'Team.json');
  fs.writeFileSync(profileJson, JSON.stringify({ teamId: '51' }));
  const mappingFile = path.join(root, 'mapping.json');
  fs.writeFileSync(mappingFile, JSON.stringify({ team: { 5001: { qiutanSerial: '51', qiutanName: '映射旧名', dqdName: '懂球帝名' } } }));
  const match = {};
  for (const key of ['competition_id', 'competition_name', 'gameweek', 'team_A_name', 'team_B_name', 'team_A_logo', 'team_B_logo', 'fs_A', 'fs_B', 'ps_A', 'ps_B', 'start_play', 'suretime', 'status', 'playing_time', 'scheme', 'round_name', 'minute', 'minute_extra', 'score_color', 'match_title']) {
    match[key] = '';
  }
  Object.assign(match, { match_id: '101', competition_id: '1', team_A_id: '5001', team_B_id: '5002', team_A_name: '懂球帝名', team_B_name: '对手', start_play: '2026-11-28 12:00:00', status: 'Fixture' });
  const scheduleFile = path.join(root, 'schedule.json');
  fs.writeFileSync(scheduleFile, JSON.stringify([match]));
  const file = path.resolve(__dirname, '../processors/teamScheduleProcessor.js');
  const localRequire = createRequire(file);
  class Profiles {
    parseScheduleData() { return { arrTeam: [[51, '赛程名', '', 'Team']] }; }
    getTeamProfilePath() { return profile; }
  }
  const context = {
    module: { exports: {} }, __dirname: path.dirname(file), console,
    require: (id) => {
      if (id === '../config') return { paths: { cupAnalyzer: leagueRoot, squadFinal: path.dirname(final) } };
      if (id === '../config/squadTarget') return { leagueSlug: 'fixture', teamSerial: '51', matchTime: '2026-11-28 20:00:00' };
      if (id === './teamProfileGenerator') return Profiles;
      if (id === '../crawlers/playerListCrawler') return { refreshTeamSchedule: async () => {
        if (failRefresh) throw new Error('刷新失败');
        return scheduleFile;
      } };
      if (id === '../utils/fileWriter') return {
        ...localRequire(id),
        fileExists: (name) => path.basename(name) === 'config.json' || fs.existsSync(name),
        readJSON: (name) => JSON.parse(fs.readFileSync(path.basename(name) === 'config.json' ? mappingFile : name, 'utf8')),
      };
      return localRequire(id);
    },
  };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), context, { filename: file });
  return { root, squad, final, profile, profileJson, processor: new context.module.exports() };
}

test('三种名称不一致时，仅更新赛程名对应的名单、终选和画像，重跑不重复插入', async (t) => {
  const f = fixture(t, false);
  await f.processor.run();
  await f.processor.run();
  for (const file of [f.squad, f.final, f.profile]) {
    const content = fs.readFileSync(file, 'utf8');
    assert.match(content, /原有人工内容/);
    assert.equal(content.split('<!-- TEAM_SCHEDULE_START -->').length - 1, 1);
    assert.deepEqual(fs.readdirSync(path.dirname(file)).filter((name) => name.endsWith('.md')), ['赛程名.md']);
  }
  assert.equal(JSON.parse(fs.readFileSync(f.profileJson, 'utf8')).futureSchedule.teamId, '51');
});

test('联网刷新失败时不改写名单或画像', async (t) => {
  const f = fixture(t, true);
  const before = [f.squad, f.final, f.profile, f.profileJson].map((file) => fs.readFileSync(file, 'utf8'));
  await assert.rejects(f.processor.run(), /刷新失败/);
  assert.deepEqual([f.squad, f.final, f.profile, f.profileJson].map((file) => fs.readFileSync(file, 'utf8')), before);
});

