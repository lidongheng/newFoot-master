const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { parseRoster, parseStatistics, parseAbility, parseProfile } = require('../utils/teamPlayersParser');
const { columns, replacePlayers } = require('../utils/teamPlayersRepository');
const { initializeTeamDatabase, openTeamDatabase } = require('../utils/teamDatabase');
const { selectTargets, syncTargets } = require('../processors/teamPlayersSync');

function roster() {
  return {
    code: 0, message: 'ok', data: { list: [
      { type: 'coach', data: [{ type: '助理教练' }, { type: '主教练', person_id: '1', person_name: '教练', age: '45岁' }] },
      { type: 'manager', data: [{ person_id: '999' }] },
      { type: 'goalkeeper', title: '门将', data: [{ person_id: '2', person_name: '门将', person_en_name: 'Keeper', age: '25岁', shirtnumber: '01', statistic: [{ '身价(欧)': '500万' }] }] },
    ] },
  };
}

function statsRow(id, season, league, appearances) {
  return { id, season: { name: season }, competition: { short_name: league }, base_info: { appearances, starts: '1', goals: '0', assists: '0' }, statistic: { saves: '3' } };
}

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'epl-players-test-'));
  t.after(() => {
    assert.equal(path.dirname(root), os.tmpdir());
    fs.rmSync(root, { recursive: true, force: true });
  });
  for (const name of ['Arsenal', 'Liverpool']) {
    const directory = path.join(root, name);
    fs.mkdirSync(directory);
    fs.writeFileSync(path.join(directory, 'config.js'), "module.exports = { leagueSlug: 'epl', leagueSerial: '36', season: '2026-2027' };\n");
    initializeTeamDatabase(directory);
  }
  return root;
}

function record(id, name) {
  const row = Object.fromEntries(columns.map((column) => [column, null]));
  Object.assign(row, { person_id: id, person_name: name, attr: '前锋', age: '25岁' });
  return row;
}

test('名单保留主教练与球员，排除管理人员，保留字符串含义并校验重复冲突', () => {
  const body = roster();
  const members = parseRoster(body);
  assert.equal(members.length, 2);
  assert.equal(members[0].attr, '主教练');
  assert.equal(members[0].shirt_number, null);
  assert.equal(members[1].shirt_number, '01');
  assert.equal(members[1].social_status, '500万');
  body.data.list[2].data.push(structuredClone(body.data.list[2].data[0]));
  assert.equal(parseRoster(body).length, 2);
  body.data.list[2].data[1].person_name = '冲突';
  assert.throws(() => parseRoster(body), /冲突/);
  assert.throws(() => parseRoster({ code: 9 }), /业务状态/);
  const invalid = roster();
  delete invalid.data.list[2].data[0].age;
  assert.throws(() => parseRoster(invalid), /age/);
});

test('临时主教练归入主教练岗位，缺失不补，出现多名仍拒绝采集', () => {
  const body = roster();
  body.data.list[0].data[1].type = '临时主教练';
  assert.equal(parseRoster(body)[0].attr, '主教练');
  body.data.list[0].data.push({ type: '主教练', person_id: '3', person_name: '另一教练', age: '40岁' });
  assert.throws(() => parseRoster(body), /最多包含一名主教练/);
  body.data.list[0].data = [{ type: '战术教练' }, { type: '体能教练' }];
  const members = parseRoster(body);
  assert.equal(members.length, 1);
  assert.equal(members[0].attr, '门将');
});

test('统计只累计指定赛季与联赛的不同记录，门将扑救单独处理，不以零代替缺失', () => {
  const rows = [statsRow('a', '2026/2027', '英超', '2'), statsRow('b', '2026/2027', '英超', '3'), statsRow('c', '2025/2026', '英超', '100'), statsRow('d', '2026/2027', '足总杯', '100')];
  assert.deepEqual(parseStatistics({ league: rows }, '2026/2027', true), { caps: 5, lineups: 2, goals: 0, assists: 0, rescues: 6 });
  assert.equal(parseStatistics({ league: rows }, '2026/2027', false).rescues, null);
  // 其他联赛传入各自的赛事短名，同样只累计目标联赛记录。
  const italian = [statsRow('a', '2026/2027', '意甲', '2'), statsRow('b', '2026/2027', '意甲', '3'), statsRow('c', '2026/2027', '英超', '100')];
  assert.deepEqual(parseStatistics({ league: italian }, '2026/2027', true, '意甲'), { caps: 5, lineups: 2, goals: 0, assists: 0, rescues: 6 });
  assert.deepEqual(parseStatistics({ league: [] }, '2026/2027', true), { caps: null, lineups: null, goals: null, assists: null, rescues: null });
  assert.throws(() => parseStatistics({ league: [rows[0], rows[0]] }, '2026/2027', false), /重复/);
  rows[0].base_info.goals = undefined;
  assert.throws(() => parseStatistics({ league: rows }, '2026/2027', false), /goals/);
});

test('球衣号码缺失保留 NULL，纪念分组排除，未知分组仍报错', () => {
  const body = roster();
  delete body.data.list[2].data[0].shirtnumber;
  body.data.list.push({ type: 'no_regis', title: '永不独行', data: [{ person_id: '3', type: 'no_regis' }] });
  const members = parseRoster(body);
  assert.equal(members.length, 2);
  assert.equal(members[1].shirt_number, null);
  body.data.list.push({ type: 'unknown', data: [] });
  assert.throws(() => parseRoster(body), /未识别/);
});

test('能力仅比较 _f，最高分同分保留首项；资料缺失时明确失败', () => {
  const body = { errno: 0, data: { fields: [
    { lv: 'other', val: 100, name: '其他' },
    { lv: 'a_f', val: '80', name: '中锋' },
    { lv: 'b_f', val: 80, name: '右边锋' },
  ] } };
  assert.deepEqual(parseAbility(body, { 中锋: 'ST', 右边锋: 'RW' }), { ability: 80, position: 'ST' });
  assert.throws(() => parseAbility({ errno: 1 }, {}), /能力接口/);
  assert.throws(() => parseAbility(body, {}), /映射/);
  assert.deepEqual(parseProfile({ base_info: { nationality: '英格兰', height: '180', weight: 75 } }), { nationality: '英格兰', height: 180, weight: 75 });
  assert.equal(parseProfile({ base_info: { nationality: '英格兰', height: 180 } }).weight, null);
  assert.equal(parseProfile({ base_info: { nationality: '英格兰', height: 180, weight: '--' } }).weight, null);
  assert.equal(parseProfile({ base_info: { nationality: '英格兰', weight: 75 } }).height, null);
  assert.throws(() => parseProfile({ base_info: { nationality: '', height: 180, weight: 75 } }), /国籍/);
});

test('19 列表结构，重复同步替换离队人员，保留其他表并隔离球队', (t) => {
  const root = fixture(t);
  const arsenal = path.join(root, 'Arsenal');
  const liverpool = path.join(root, 'Liverpool');
  let database = openTeamDatabase(arsenal);
  database.exec("CREATE TABLE notes (content TEXT); INSERT INTO notes VALUES ('preserve')");
  database.close();
  replacePlayers(arsenal, [record(1, 'A'), record(2, 'B')]);
  replacePlayers(liverpool, [record(9, 'L')]);
  replacePlayers(arsenal, [record(1, 'updated')]);
  database = openTeamDatabase(arsenal);
  try {
    const schema = database.pragma('table_info(players)');
    assert.equal(schema.length, 19);
    assert.equal(schema[0].name, 'person_id');
    assert.equal(schema[0].pk, 1);
    assert(schema.every((column) => column.notnull === 0 && column.dflt_value === null));
    assert.deepEqual(database.prepare('SELECT person_id, person_name FROM players').all(), [{ person_id: 1, person_name: 'updated' }]);
    assert.equal(database.prepare('SELECT content FROM notes').get().content, 'preserve');
  } finally {
    database.close();
  }
  database = openTeamDatabase(liverpool);
  assert.equal(database.prepare('SELECT person_id FROM players').get().person_id, 9);
  database.close();
});

test('写入中途失败回滚；结构不一致不迁移、不删除旧数据', (t) => {
  const root = fixture(t);
  const arsenal = path.join(root, 'Arsenal');
  replacePlayers(arsenal, [record(1, 'original')]);
  let database = openTeamDatabase(arsenal);
  database.exec("CREATE TRIGGER reject_player BEFORE INSERT ON players WHEN NEW.person_id = 3 BEGIN SELECT RAISE(ABORT, 'fixture failure'); END");
  database.close();
  assert.throws(() => replacePlayers(arsenal, [record(2, 'new'), record(3, 'rejected')]), /fixture failure/);
  database = openTeamDatabase(arsenal);
  assert.deepEqual(database.prepare('SELECT person_id, person_name FROM players').all(), [{ person_id: 1, person_name: 'original' }]);
  database.close();
  const liverpool = path.join(root, 'Liverpool');
  database = openTeamDatabase(liverpool);
  database.exec('CREATE TABLE players (person_id INTEGER PRIMARY KEY); INSERT INTO players VALUES (99)');
  database.close();
  assert.throws(() => replacePlayers(liverpool, [record(1, 'A')]), /结构/);
  database = openTeamDatabase(liverpool);
  assert.equal(database.prepare('SELECT person_id FROM players').get().person_id, 99);
  database.close();
  assert.throws(() => replacePlayers(arsenal, []), /为空/);
});

test('20 队映射及单队选择，单队失败继续其他球队并汇总', async () => {
  const targets = selectTargets(['--league', 'epl']);
  assert.equal(targets.length, 20);
  assert.equal(new Set(targets.map((target) => target.dqdTeamId)).size, 20);
  assert.equal(selectTargets(['--league', 'epl', '--team', 'Arsenal'])[0].dqdTeamId, '50000513');
  assert.throws(() => selectTargets(['--league', 'epl', '--team', '../Arsenal']), /未找到/);
  const writes = [];
  const results = await syncTargets(targets.slice(0, 2), async (target) => {
    if (target === targets[0]) {
      throw new Error('请求失败');
    }
    return { records: [record(1, 'A')], missingAbilities: [], missingStatistics: [], missingWeights: [], missingHeights: [] };
  }, (directory) => { writes.push(directory); }, () => {});
  assert.equal(results[0].success, false);
  assert.equal(results[1].success, true);
  assert.deepEqual(writes, [targets[1].directory]);
});

test('意甲、西甲、德甲按各自配置映射球队与懂球帝 ID', () => {
  const leagueProfiles = {
    serieA: { count: 20, serial: '34', competitionName: '意甲', sampleTeam: 'AC_Milan', sampleDqd: '50001038' },
    laLiga: { count: 20, serial: '31', competitionName: '西甲', sampleTeam: 'Barcelona', sampleDqd: '50001756' },
    bundesliga: { count: 18, serial: '8', competitionName: '德甲', sampleTeam: 'Bayern_Munchen', sampleDqd: '50000804' },
  };
  for (const [leagueSlug, profile] of Object.entries(leagueProfiles)) {
    const targets = selectTargets(['--league', leagueSlug]);
    assert.equal(targets.length, profile.count, leagueSlug);
    assert.equal(new Set(targets.map((target) => target.dqdTeamId)).size, profile.count, leagueSlug);
    assert.equal(new Set(targets.map((target) => target.qiutanTeamId)).size, profile.count, leagueSlug);
    for (const target of targets) {
      assert.equal(target.competitionName, profile.competitionName, leagueSlug);
      assert.equal(target.leagueSerial, profile.serial, leagueSlug);
      assert.match(target.season, /^\d{4}\/\d{4}$/, leagueSlug);
    }
    assert.equal(selectTargets(['--league', leagueSlug, '--team', profile.sampleTeam])[0].dqdTeamId, profile.sampleDqd, leagueSlug);
    assert.throws(() => selectTargets(['--league', leagueSlug, '--team', `../${profile.sampleTeam}`]), /未找到/, leagueSlug);
  }
  assert.throws(() => selectTargets(['--league', 'jLeague']), /用法/);
  assert.throws(() => selectTargets(['--league', 'epl', '--team']), /用法/);
});
