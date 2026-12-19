'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { buildComparison, readAppearances } = require('../processors/leaguePlayerComparison');

test('按阵型行取并集，按累计、未舍入场均、大名单顺序排列，零值在缺失之前', () => {
  const roster = '### 阵型：4-2-3-1\n门将(GK)：1-门将\n前腰(CAM、CM)：8-甲、9-乙、7-丙、6-丁、5-戊、4-己';
  const record = (value) => ({ stats: { Steal: value }, events: [] });
  const rows = buildComparison(roster, new Map([
    [8, [record(1), record(1)]], [9, [record(2)]], [7, [record(2)]],
    [5, [record(0)]], [4, [record(6), record(undefined)]],
  ]));
  assert.deepEqual(rows.map((item) => item.title), ['助攻', '进球', '抢断', '拦截', '传球次数'].map((name) => 'CAM、CM' + name));
  assert.deepEqual(rows[2].players.map((p) => p.detail), ['9-乙', '7-丙', '8-甲', '5-戊', '6-丁', '4-己']);
  assert.deepEqual(rows[2].players.map((p) => p.total), [2, 2, 2, 0, null, null]);
});

test('联赛按球衣号跨译名关联，限本队赛前已完赛场次，冬窗加盟后按实际出场计算', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'player-comparison-'));
  t.after(() => fs.rmSync(root, { recursive: true }));
  const rounds = { R_1: [
    [11, 36, -1, '2026-12-01 12:00', 19, 27, '', ''],
    [12, 36, -1, '2027-01-01 12:00', 27, 19, '', ''],
    [13, 36, -1, '2027-01-02 12:00', 19, 27, '', ''],
    [14, 36, 0, '2026-12-30 12:00', 19, 27, '', ''],
  ] };
  const match = { league: { paths: { cupAnalyzer: root } }, season: '26-27', schedule: { rounds }, matchTime: '2027-01-02 12:00:00' };
  const player = { playerNum: 14, playerName: '不同译名', playerId: 88, stats: { PlayingTime: '12' },
    events: ['Goal', 'Penalty', 'OwnGoal', 'Assist'].map((kind) => ({ kind })) };
  for (const matchId of [11, 12]) {
    const dir = path.join(root, 'teamAgent', 'Club', 'basicData', match.season, String(matchId));
    fs.mkdirSync(dir, { recursive: true });
    const team = { teamId: 19, players: [player] };
    const other = { teamId: 27, players: [player] };
    const data = matchId === 11 ? { home: { teamId: 19, players: [{ ...player, playerNum: 7 }] }, away: other } : { home: other, away: team };
    fs.writeFileSync(path.join(dir, 'playerStats.json'), JSON.stringify({ matchId, ...data }));
  }
  const records = readAppearances(match, [19, '球队', null, 'Club']);
  const rows = buildComparison('### 阵型\n中锋(ST、CF)：14-球员(1场，ST)', records);
  assert.deepEqual(rows.map((r) => [r.players[0].total, r.players[0].appearances]), [[2, 1], [1, 1]]);
});

test('跨场同号不同 ID 合并事件和技术统计，场均按号码实际出场计算', () => {
  const records = new Map([[2, [
    { playerId: 1, events: [{ kind: 'Assist' }], stats: { Steal: '3' } },
    { playerId: 2, events: [], stats: { Steal: '2' } },
  ]]]);
  const rows = buildComparison('### 阵型\n前腰(CAM)：2-甲(1场，CAM)', records);
  assert.deepEqual(rows.map(({ players }) => players[0].total), [1, 0, 5]);
  assert.deepEqual(rows[2].players[0], { detail: '2-甲(1场，CAM)', total: 5, appearances: 2 });
});

test('同号记录中缺失事件时保留缺失，不补零', () => {
  const records = new Map([[3, [{ playerId: 1, events: [] }, { playerId: 2 }]]]);
  const rows = buildComparison('### 阵型\n中锋(ST、CF)：3-乙', records);
  assert.deepEqual(rows.map(({ players }) => players[0].total), [null, null]);
});
