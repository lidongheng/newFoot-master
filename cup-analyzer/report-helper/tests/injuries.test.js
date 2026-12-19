const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { main } = require('../bin/cli');
const { rankInjuries } = require('../src/injuries');
const { renderInjuries, renderInjuriesHtml } = require('../src/renderInjuries');

test('两种报表按字段计算覆盖人数，保留数值排序和明确的零值', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'report-helper-test-'));
  t.after(() => fs.rmSync(root, { recursive: true }));
  const league = fixture(root, 'epl', 36, 16, [[101, 1, 2]]);
  const directory = path.join(root, 'epl', 'teamProfile', 'A');
  fs.mkdirSync(directory, { recursive: true });
  const players = [
    { name: '甲', appearances: 9, starts: 7, goals: 1, assists: 0, ability: '80', marketValue: 12.5 },
    { name: '乙', number: 3, appearances: 2, starts: 0, goals: 0, assists: 2, ability: '-', marketValue: null },
    { name: '乙', number: 4, ability: '99' },
  ];
  fs.writeFileSync(path.join(directory, 'A.json'), JSON.stringify({ teamId: 1, players }));
  const injured = [
    { personId: '11', name: '甲' }, { personId: 11, name: '甲' },
    { personId: '12', name: '乙', number: '3' }, { personId: '13', name: '丙' },
  ];
  league.writeReport('101', { id: 1, name: '球队1', injuries: { injured } },
    { id: 2, name: '球队2', injuries: { injured: [] } });
  const result = rankInjuries([league.target]);
  const markdown = renderInjuries(result);
  assert.ok(markdown.includes('| 3 | 11（2/3） | 7（2/3） | 1（2/3） | 2（2/3） | 80（1/3） | 12.5（1/3） |'));
  const html = renderInjuriesHtml(result);
  const { rows } = JSON.parse(html.match(/const report = (.+);/)[1]);
  assert.equal(rows[0].ability, 80);
  assert.equal(rows[0].display.ability, '80（1/3）');
  assert.equal(rows[1].display.marketValue, '0');
  assert.match(html, /:prop="key"[^>]*\bsortable\b/);
});

function fixture(root, leagueSlug, cupSerial, round, games) {
  const leagueRoot = path.join(root, leagueSlug);
  const cupScheduleData = path.join(leagueRoot, 'schedule.js');
  const reportRoot = path.join(leagueRoot, 'report', '26-27', `round-${round}`);
  fs.mkdirSync(reportRoot, { recursive: true });
  const teams = games.flatMap((game) => game.slice(1)).map((id) => [id, `球队${id}`, '', `Team ${id}`]);
  const matches = games.map(([id, home, away]) => [id, cupSerial, 0, '2026-12-19 21:00', home, away]);
  fs.writeFileSync(cupScheduleData, [
    `var arrLeague = [${cupSerial}, '', '', '', '2026-2027'];`,
    `var arrTeam = ${JSON.stringify(teams)};`,
    `jh.R_${round} = ${JSON.stringify(matches)};`,
  ].join('\n'));
  return {
    target: {
      leagueSlug, round, league: { cupSerial, chineseName: leagueSlug, type: 'league', paths: { cupAnalyzer: leagueRoot, cupScheduleData } },
    },
    writeReport(matchId, homeTeam, awayTeam) {
      const report = { leagueSlug, round, season: '26-27', matchId, homeTeam, awayTeam };
      fs.writeFileSync(path.join(reportRoot, `${homeTeam.name}vs${awayTeam.name}.json`), JSON.stringify(report));
    },
  };
}

test('跨联赛按伤停人数排序，保留明确的零值并列出缺报告、缺数据和旧版报告', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'report-helper-test-'));
  t.after(() => fs.rmSync(root, { recursive: true }));
  const epl = fixture(root, 'epl', 36, 16, [[101, 1, 2], [102, 3, 4]]);
  const laLiga = fixture(root, 'laLiga', 31, 17, [[201, 5, 6], [202, 7, 8]]);
  epl.writeReport('101',
    { id: 1, name: '球队1', injuries: { injured: [], doubtful: [{ personId: '10' }] } },
    { id: 2, name: '球队2' },
  );
  laLiga.writeReport('201',
    { id: 5, name: '球队5', injuries: { injured: [{ personId: '51' }, { personId: '52' }], doubtful: [] } },
    { id: 6, name: '球队6', injuries: { injured: [{ personId: '61' }] } },
  );
  laLiga.writeReport('202', { name: '球队7', sections: { injury: '### 伤停\n旧版文本' } }, { name: '球队8' });

  const result = rankInjuries([epl.target, laLiga.target]);
  assert.deepEqual(result.rounds.map(({ expectedMatches, availableMatches }) => [expectedMatches, availableMatches]), [[2, 1], [2, 2]]);
  assert.deepEqual(result.ranking.map(({ teamId, injuryCount }) => [teamId, injuryCount]), [
    [5, 2], [6, 1], [1, 0],
  ]);
  assert.deepEqual(result.missing.map(({ matchId, teamId, reason }) => [matchId, teamId, reason]), [
    ['101', 2, '缺少有效的结构化伤停数据'],
    ['102', undefined, '缺少比赛报告'],
    ['202', 7, '缺少有效的结构化伤停数据'],
    ['202', 8, '缺少有效的结构化伤停数据'],
  ]);
});

test('拒绝重复的联赛和多个 --rounds 参数', () => {
  assert.throws(() => main(['injuries', '--rounds', 'epl:16,epl:17']), /每个赛事仅可指定一次/);
  assert.throws(() => main(['injuries', '--rounds', 'epl:16', '--rounds', 'laLiga:17']), /请提供一个 --rounds 参数/);
  assert.throws(() => main(['injuries', '--rounds', 'epl:G29095A']), /只有杯赛接受 G 阶段键/);
});

test('从杯赛阶段目录读取指定数字轮次，只统计该轮报告并标记赛程覆盖未知', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'report-helper-cup-test-'));
  t.after(() => fs.rmSync(root, { recursive: true }));
  const cupRoot = path.join(root, 'testCup');
  const cupScheduleData = path.join(cupRoot, 'schedule.js');
  const stageRoot = path.join(cupRoot, 'report', '2026-2027', 'league-phase');
  const target = {
    leagueSlug: 'testCup', round: 6,
    league: { cupSerial: 103, chineseName: '测试杯赛', type: 'cup', season: '2026-2027', paths: { cupAnalyzer: cupRoot, cupScheduleData } },
  };
  const write = (round, matchId, homeId, awayId) => {
    const directory = path.join(stageRoot, `round-${round}`);
    fs.mkdirSync(directory, { recursive: true });
    const team = (id) => ({ id, name: `球队${id}`, injuries: { injured: [{ personId: String(id) }], doubtful: [] } });
    fs.writeFileSync(path.join(directory, `${matchId}.json`), JSON.stringify({
      leagueSlug: 'testCup', season: '2026-2027', round, matchId,
      homeTeam: team(homeId), awayTeam: team(awayId),
    }));
  };
  write(6, '101', 1, 2);
  write(6, '102', 1, 3);
  write(7, '103', 4, 5);
  fs.writeFileSync(cupScheduleData, [
    "var arrCup = [103, '', '', '', '', '', '', '2026-2027'];",
    "var arrTeam = [[1, '球队1', '', 'Team 1'], [2, '球队2', '', 'Team 2'], [3, '球队3', '', 'Team 3'], [4, '球队4', '', 'Team 4'], [5, '球队5', '', 'Team 5']];",
    "jh.G29090A = [[1, 2, 0, 0, [101, 103, 0, '2026-12-19 21:00', 1, 2, '', ''], [104, 103, 0, '2026-12-26 21:00', 2, 1, '', '']]];",
    "jh.G29090B = [[102, 103, 0, '2026-12-20 21:00', 1, 3, '', '']];",
    "jh.S29090A = [[103, 103, 0, '2026-12-20 21:00', 4, 5, '', '']];",
  ].join('\n'));

  const result = rankInjuries([target]);
  assert.equal(result.rounds[0].expectedMatches, null);
  assert.equal(result.rounds[0].availableMatches, 2);
  assert.deepEqual(result.ranking.map(({ teamId }) => teamId), [2, 3]);
  assert.match(result.missing[0].reason, /杯赛赛程未提供/);
  assert.deepEqual(result.missing[1].matchIds, ['101', '102']);

  const { round, ...cup } = target;
  const stageDirectory = path.join(cupRoot, 'report', '2026-2027', 'G29090A');
  const numericReport = path.join(stageRoot, `round-${round}`, '101.json');
  const stageReport = JSON.parse(fs.readFileSync(numericReport, 'utf8'));
  fs.mkdirSync(stageDirectory);
  fs.writeFileSync(path.join(stageDirectory, '101.json'), JSON.stringify({ ...stageReport, round: 'G29090A' }));
  fs.unlinkSync(numericReport);
  const stageResult = rankInjuries([{ ...cup, stage: 'G29090A' }]);
  assert.deepEqual(stageResult.rounds.map(({ stage, expectedMatches, availableMatches }) => [stage, expectedMatches, availableMatches]), [['G29090A', 2, 1]]);
  assert.deepEqual(stageResult.ranking.map(({ teamId, matchId }) => [teamId, matchId]), [[1, '101'], [2, '101']]);
  assert.deepEqual(stageResult.missing.map(({ matchId, reason }) => [matchId, reason]), [['104', '缺少比赛报告']]);

  fs.writeFileSync(numericReport, JSON.stringify(stageReport));
  fs.unlinkSync(cupScheduleData);
  const withoutSchedule = rankInjuries([target]);
  assert.deepEqual(withoutSchedule.ranking, result.ranking);
  assert.match(withoutSchedule.missing[0].reason, /缺少本地赛程/);
});
