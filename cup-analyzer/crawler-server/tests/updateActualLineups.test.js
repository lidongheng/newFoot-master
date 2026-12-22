'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const axios = require('axios');
const config = require('../config');
const { main, buildSide } = require('../processors/updateActualLineups');
const { renderMarkdown } = require('../processors/preMatchReportGenerator');

const eleven = Array.from({ length: 11 }, (_, i) => i + 1);

function team(name) {
  const player = (n) => n + '-' + name + n + '(2场，CM，80，法国，24岁，500万)';
  return { name, sections: {
    roster: [...eleven, 12, 13].map(player).join('、'),
    predictedLineup: '### 预测首发(4-4-2)：\n' + eleven.map(player).join('/'),
    predictedSubstitutes: '### 预测替补（2人）：\n中场：' + [12, 13].map(player).join('、'),
  } };
}

test('预测替补标题9人、正文10人时包含最后一人，空名单仍拒绝', (t) => {
  const club = team('乙');
  const warnings = t.mock.method(console, 'warn', () => {});
  const subs = Array.from({ length: 10 }, (_, i) => ({ number: i + 12, name: '球员' }));
  const actual = {
    formation: '4-4-2', positions: Array(11).fill('CM'),
    starting: eleven.map((number) => ({ number })), subs,
  };
  club.sections.predictedSubstitutes = '### 预测替补（9人）：\n中场：' +
    subs.slice(0, 9).map((p) => p.number + '-乙(CM，80)').join('、') + '，21-乙(CM，80)';
  assert.match(buildSide(club, actual).summary, /共涉及 0 名球员/);
  assert.match(warnings.mock.calls[0].arguments[0], /标题为9人，实际10人/);
  club.sections.predictedSubstitutes = '### 预测替补（9人）：';
  assert.throws(() => buildSide(club, actual), /名单不完整/);
});

test('无号球员分别计入名单，只有号码的球员仍按号比对', (t) => {
  const club = team('甲');
  const warnings = t.mock.method(console, 'warn', () => {});
  club.sections.predictedSubstitutes = '### 预测替补（3人）：\n前锋：27-甲(ST)、德托马斯(ST，74)、乙(ST)';
  const result = buildSide(club, {
    formation: '4-4-2', positions: Array(11).fill('CM'),
    starting: eleven.map((number) => ({ number })),
    subs: [{ number: 27, name: '' }, { number: null, name: '丙' }],
  });
  assert.equal(warnings.mock.callCount(), 0);
  assert.match(result.substitutes, /实际替补（2人）：\n其他：27号、丙/);
  assert.match(result.summary, /预测无球衣号，无法按号比对：德托马斯\(ST，74\)、乙\(ST\)/);
  assert.match(result.summary, /实际无球衣号，无法按号比对：丙/);
  assert.match(result.summary, /替补替换 0 处\*\*[\s\S]*共涉及 0 名球员/);
});

function page(home, bench) {
  function side(label, numbers, starter) {
    const items = numbers.map((n) => {
      const number = starter ? '<div class="headicon"><em class="num">' + n + '</em></div>' : '';
      const sub = starter ? '' : '<i>' + n + '</i>';
      return '<div class="play">' + number + '<div class="name">' + sub + '<a>球探' + n + '</a></div></div>';
    });
    return '<div class="' + label + '"><div class="playBox">' + items.join('') + '</div></div>';
  }
  return '<div class="home"><a href="/1.html"></a></div><div class="guest"><a href="/2.html"></a></div>' +
    '<div class="content"><div class="title">首发阵容<span class="homeN">甲 4-4-2</span>' +
    '<span class="guestN">乙 4-3-3</span></div><div id="matchBox2"><div class="plays">' +
    side('home', home, true) + side('guest', [...eleven].reverse(), true) + '</div><div class="backupPlay">' +
    side('home', bench, false) + side('guest', [13], false) + '</div></div></div>';
}

test('单场命令按队内号码比对，重复执行和失败时保护报告', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'actual-lineups-'));
  const paths = config.cups.epl.paths;
  const active = config.activeCupKey;
  const original = { ...paths };
  t.after(() => {
    config.activeCupKey = active;
    Object.assign(paths, original);
    fs.rmSync(root, { recursive: true });
  });
  config.activeCupKey = 'epl';
  paths.cupAnalyzer = root;
  paths.cupScheduleData = path.join(root, 's36.js');
  fs.writeFileSync(paths.cupScheduleData, [
    "var arrLeague = [36,0,0,0,'2026-2027'];",
    "var arrTeam = [[1,'甲',0,'A'],[2,'乙',0,'B']];",
    "jh.R_1 = [[123,36,0,'2026-12-19 20:30',1,2]];",
  ].join('\n'));
  const dir = path.join(root, 'report', '26-27', 'round-1');
  fs.mkdirSync(dir, { recursive: true });
  const json = path.join(dir, '甲vs乙.json');
  const md = path.join(dir, '甲vs乙.md');
  const report = { leagueSlug: 'epl', season: '26-27', round: 1, matchId: 123, homeTeam: team('甲'), awayTeam: team('乙') };
  fs.writeFileSync(json, JSON.stringify(report));
  assert.doesNotMatch(renderMarkdown(report), /实际首发/);
  const swapped = eleven.map((n) => n === 7 ? 12 : n);
  let data = page(swapped, [7, 13, 56]);
  const request = t.mock.method(axios, 'get', async (url) => {
    assert.equal(url, 'http://bf.titan007.com/detail/123cn.htm');
    return { data };
  });
  const run = (id) => main(['--team', id, '--match-time', '2026-12-19 20:30:00']);
  await run('1');
  assert.equal(request.mock.callCount(), 1);
  const saved = JSON.parse(fs.readFileSync(json, 'utf8'));
  assert.deepEqual(saved.homeTeam, report.homeTeam);
  const { home, away } = saved.actualLineups;
  assert.match(home.lineup, /1-甲1\(2场，GK，80，24岁，500万\)\/2-甲2/);
  assert.match(home.substitutes, /中场：7-甲7\(2场，CM，80，法国，24岁，500万\)/);
  assert.match(home.substitutes, /其他：56-球探56$/);
  assert.match(home.summary, /首发替换 1 处[\s\S]*替补替换 1 处，额外新增 1 人[\s\S]*共涉及 3 名/);
  assert.match(away.lineup, /4-3-3\)：\n1-乙1/);
  assert.match(away.summary, /首发替换 0 处[\s\S]*额外减少 1 人/);
  data = page(eleven, ['', 27]).replace('<a>球探27</a>', '');
  await run('1');
  assert.match(JSON.parse(fs.readFileSync(json, 'utf8')).actualLineups.home.substitutes, /其他：球探、27号/);
  data = page([...eleven].reverse(), [13, 12]);
  await run('2');
  const before = [json, md].map((file) => fs.readFileSync(file, 'utf8'));
  assert.equal(before[1], renderMarkdown(JSON.parse(before[0])));
  assert.match(before[1], /## 客队预测首发[\s\S]*## 主队实际首发[\s\S]*## 客队实际首发[\s\S]*## 实际阵容与预测阵容对比/);
  assert.equal(before[1].match(/^## 主队实际首发$/gm).length, 1);
  assert.match(before[1], /共涉及 0 名球员/);
  for (const [html, error] of [
    [data.replace('首发阵容', '预计阵容'), /尚未公布/],
    [page(eleven.slice(1), [12]), /首发应为11人/],
    [page(eleven, []), /替补名单未公布/],
    [page(eleven, [1]), /号码重复|球衣号重复/],
    [page(eleven, ['']).replace('<a>球探</a>', ''), /球衣号缺失/],
    [page(eleven, ['x']), /球衣号缺失或无效/],
    [data.replace('/2.html', '/3.html'), /客队球探球队序号/],
  ]) {
    data = html;
    await assert.rejects(run('1'), error);
    assert.deepEqual([json, md].map((file) => fs.readFileSync(file, 'utf8')), before);
  }
});
