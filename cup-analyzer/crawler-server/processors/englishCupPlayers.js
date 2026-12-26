'use strict';

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { cups } = require('../config');
const { selectTargets } = require('./teamPlayersSync');
const { columns, replacePlayers } = require('../utils/teamPlayersRepository');
const { futureScheduleData } = require('../utils/teamScheduleData');
const { parseMatch, isPlayed, isUpcoming, fmtTime, makeSection } = require('./teamScheduleProcessor').scheduleTools;
const { loadContext } = require('../../analysis-cli/src/sources');

function create(file, content) {
  if (fs.existsSync(file)) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content, { flag: 'wx' });
}

function read(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

// 不向杯赛表导入联赛出场、进球等统计。
function player(row) {
  const result = Object.fromEntries(columns.map(key => [key, null]));
  if (row.person_name) return { ...result, ...row };
  assert.match(String(row.person_id), /^\d+$/);
  Object.assign(result, { person_id: Number(row.person_id), person_name: row.name, attr: row.attr });
  for (const [key, field] of Object.entries({ nationality: 'nation', height: 'height', weight: 'weight', ability: 'ability', position: 'staff', age: 'age', shirt_number: 'number' })) {
    if (row[field] != null) result[key] = row[field];
  }
  if (row.socialStatus != null && /^\d+(\.\d+)?$/.test(row.socialStatus)) result.social_status = row.socialStatus + '万';
  return result;
}

function importTeam(league, context, target, ids) {
  const root = league.paths.cupAnalyzer;
  const { team, directory, qiutanTeamId: id, dqdTeamId: dqd } = target;
  const config = require(path.join(directory, 'config.js'));
  const name = config.teamChineseName;
  const cache = path.join(__dirname, '../output/englishCup', context.season);
  const local = path.join(__dirname, '../output/player_center', id + '.json');
  const domestic = ['epl', 'eflChampionship'].filter(key => {
    const mapping = read(path.join(cups[key].paths.cupAnalyzer, 'data/config.json'));
    return mapping.team[dqd]?.qiutanSerial === id;
  });
  let rows;
  let source;
  if (domestic.length === 1 && fs.existsSync(local)) {
    const folder = cups[domestic[0]].paths.cupAnalyzer;
    source = domestic[0];
    for (const sub of ['squad', 'squad-final']) {
      const file = path.join(folder, sub, name + '.md');
      const text = fs.readFileSync(file, 'utf8');
      assert.ok(text.includes(context.season) && text.includes('球队ID: ' + id + ' |'), file);
      create(path.join(root, sub, name + '.md'), text.replace(/<!-- TEAM_SCHEDULE_START -->[\s\S]*?<!-- TEAM_SCHEDULE_END -->/g, ''));
    }
    rows = read(local);
  } else {
    source = 'dongqiudi';
    rows = read(path.join(cache, dqd + '.json'));
    const list = rows.map(p => [p.shirt_number, p.person_name, p.attr, p.age, p.social_status].join(' | ')).join('\n');
    const text = '# ' + name + '（' + config.teamEnglishName + '）赛季大名单（待审核）\n\n> 球队ID: ' + id + ' | 数据来源: 懂球帝 ' + dqd + '\n> 赛季: ' + context.season + '\n\n球衣号 | 姓名 | 位置 | 年龄 | 身价\n---|---|---|---|---\n' + list + '\n';
    for (const sub of ['squad', 'squad-final']) create(path.join(root, sub, name + '.md'), text);
  }
  // 部分来源只给空教练行，不创建没有身份的人员。
  const records = rows.filter(row => !(row.attr === '主教练' && !row.person_id && !row.name)).map(player);
  const fixtures = read(path.join(cache, dqd + '-schedule.json')).map((row, i) => parseMatch(row, i, dqd));
  const games = [...context.matches.values()].filter(m => m.homeId === id || m.awayId === id).sort((a, b) => a.timestamp - b.timestamp);
  const game = games[0];
  const anchors = fixtures.filter(m => m.raw.team_A_id === ids.get(game.homeId) && m.raw.team_B_id === ids.get(game.awayId) && m.competitionName === league.chineseName.replace('英足总杯','足总杯'));
  assert.equal(anchors.length, 1, name + ' 比赛身份不唯一');
  const anchor = anchors[0];
  assert.ok(Number.isFinite(anchor.startTime));
  const time = anchor.startTime;
  const window = 30 * 86400000;
  const recent = fixtures.filter(m => isPlayed(m.raw) && m.startTime >= time - window && m.startTime < time).sort((a,b) => a.startTime - b.startTime);
  const upcoming = fixtures.filter(m => isUpcoming(m.raw) && m.startTime > time && m.startTime <= time + window).sort((a,b) => a.startTime - b.startTime);
  const anchorTime = fmtTime(anchor.startPlay);
  const futureSchedule = futureScheduleData(id, dqd, anchorTime, upcoming, fmtTime, recent, anchor);
  const section = makeSection(time, recent, upcoming, name, futureSchedule);
  const profile = { teamId: id, chineseName: name, englishName: config.teamEnglishName, season: context.season, dataSource: source, players: [], futureSchedule };
  for (const p of records.filter(item => item.attr !== '主教练')) {
    profile.players.push({ number: p.shirt_number, name: p.person_name, age: p.age, position: p.position, positionGroup: p.attr, height: p.height, nationality: p.nationality, ability: p.ability, socialStatus: p.social_status });
  }
  const roster = records.map(p => '- ' + [p.shirt_number, p.person_name, p.attr, p.ability, p.nationality, p.age, p.social_status].filter(x => x != null).join(' · ')).join('\n');
  const profileDir = path.join(root, 'teamProfile', team);
  create(path.join(profileDir, team + '.json'), JSON.stringify(profile, null, 2) + '\n');
  create(path.join(profileDir, name + '.md'), '# ' + name + '（' + config.teamEnglishName + '）球队画像\n\n> 名单来源 ' + source + '，待审核。\n\n## 二、球队阵容\n\n### 阵型：未设置\n\n' + roster + '\n\n' + section + '\n');
  replacePlayers(directory, records);
  return { id, name, source, count: records.length, matchId: game.id, dqdMatchId: anchor.matchId, titanTime: game.time, anchorTime };
}

for (const league of ['faCup', 'eflCup']) {
  const context = loadContext({ league, season: cups[league].season });
  const targets = selectTargets(['--league', league]);
  const ids = new Map(targets.map(t => [t.qiutanTeamId, t.dqdTeamId]));
  const results = [];
  for (const target of targets) {
    try {
      results.push(importTeam(cups[league], context, target, ids));
    } catch (error) {
      console.error(target.team, error.message);
      process.exitCode = 1;
    }
  }
  console.log(league, results.length);
  fs.writeFileSync(path.join(cups[league].paths.cupAnalyzer, 'data/playerSources.json'), JSON.stringify(results, null, 2) + '\n');
}
