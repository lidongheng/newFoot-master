'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { readForecast, writeForecast } = require('../processors/updateForecastLineups');

const player = (n) => n + '-球员(3场，CB，法国，24岁)';
const starters = Array.from({ length: 12 }, (_, i) => player(i + 1));
const lineup = '### 预测首发(5-4-1)：\n' + starters.slice(0, 2).join('/') + '，' + starters.slice(2).join('、');
const bench = '### 预测替补（9人）：\n门将：' + player(13) + '\n后卫：' +
  Array.from({ length: 7 }, (_, i) => player(i + 14)).join('，');
const block = [lineup, bench, '### 伤停（1人）：', player(30)].join('\n\n');

for (const [label, id, side] of [['主队', '1', 'homeTeam'], ['客队', '2', 'awayTeam']]) {
  test(label + '人数异常照录，仅更新两个字段，Markdown 保持原样', (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'forecast-'));
    t.after(() => fs.rmSync(dir, { recursive: true }));
    const jsonPath = path.join(dir, 'report.json');
    const markdownPath = path.join(dir, 'report.md');
    const expected = { leagueSlug: 'epl', season: '26-27', round: 1, matchId: '11', homeTeam: '甲', awayTeam: '乙' };
    const context = { expected, jsonPath, markdownPath, homeTeam: [1], awayTeam: [2] };
    const report = { ...expected, actualLineups: { home: { summary: '原结果' } }, lineupMatchups: [] };
    for (const key of ['homeTeam', 'awayTeam']) {
      report[key] = { name: expected[key], sections: { injury: '原伤停', predictedLineup: '旧首发', predictedSubstitutes: '旧替补' } };
    }
    fs.writeFileSync(jsonPath, JSON.stringify(report));
    const md = ('## ' + label + '预测首发\n' + block + '\n## 主队实际首发\n' + block).replaceAll('\n', '\r\n');
    fs.writeFileSync(markdownPath, md);
    const warnings = t.mock.method(console, 'warn', () => {});
    writeForecast(context, id);
    assert.deepEqual(warnings.mock.calls.map((call) => call.arguments[0].match(/实际\d+人/)[0]), ['实际12人', '实际8人']);
    Object.assign(report[side].sections, { predictedLineup: lineup, predictedSubstitutes: bench });
    const saved = fs.readFileSync(jsonPath, 'utf8');
    assert.deepEqual(JSON.parse(saved), report);
    writeForecast(context, id);
    assert.equal(fs.readFileSync(markdownPath, 'utf8'), md);
    assert.equal(fs.readFileSync(jsonPath, 'utf8'), saved);
    fs.writeFileSync(markdownPath, md.replace('预测替补', '其他'));
    assert.throws(() => writeForecast(context, id), /预测替补章节缺失/);
    assert.equal(fs.readFileSync(jsonPath, 'utf8'), saved);
    assert.equal(fs.existsSync(jsonPath + '.lock'), false);
  });
}

test('重复或空白章节拒绝回写', () => {
  const md = '## 主队预测首发\n' + block;
  assert.throws(() => readForecast(md + '\n' + bench, '主队'), /重复/);
  assert.throws(() => readForecast(md.replace(lineup, '### 预测首发'), '主队'), /为空/);
});
