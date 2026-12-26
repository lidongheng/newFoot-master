const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parseOverview, loadTeamOverview, createTeamOverviewData } = require('../scripts/teamOverviewData.cjs');

const sampleFile = path.resolve(__dirname, '../../../epl/teamAgent/Arsenal/球队概览.html');
const sample = fs.readFileSync(sampleFile, 'utf8');
const team = { id: '19', name: '阿森纳', aliases: [] };

test('六段正文拆分保留小数、单位、负值、并列赔率、球员及赛程原文', () => {
  const result = parseOverview(sample, team);
  assert.equal(result.performance.find((item) => item.label === '场均xG').value, '1.72');
  assert.equal(result.performance.find((item) => item.label === '实际进球 − xG').value, '-2.32');
  assert.equal(result.power.find((item) => item.label === '球队总身价').value, '137000万');
  assert.equal(result.odds[1].text, '1501，并列第19');
  assert.equal(result.future.opponents.length, 5);
  assert.equal('关键球员：\n' + result.players.map((player) => player.text).join('\n'), result.paragraphs[4]);
  assert.equal('球队未来一个月赛程：\n' + result.monthly.map((match) => match.text).join('\n'), result.paragraphs[5]);
});

test('球队身份或正文结构不符时明确失败，原HTML脚本不执行', () => {
  assert.throws(() => parseOverview(sample, { ...team, name: '其他队' }), /身份不匹配/);
  assert.throws(() => parseOverview(sample.replace('场均xG 1.72', '场均xG 缺失'), team), /球队表现格式/);
  assert.throws(() => parseOverview(sample.replace('<p>关键球员：', '<div>关键球员：'), team), /六段正文/);
  const injected = sample.replace('</body>', '<script>throw new Error("不应执行");</script></body>');
  assert.deepEqual(parseOverview(injected, team), parseOverview(sample, team));
  const alias = { ...team, name: '阿森纳标准名', aliases: ['阿森纳'] };
  assert.equal(parseOverview(sample, alias).rank, '1');
});

test('单队文件缺失保留上游失败原因，其他有效球队仍可正常加载', () => {
  const directory = path.resolve(__dirname, '../__missing_overview_fixture__');
  const missing = loadTeamOverview(team, directory, '关键球员缺少有效球衣号');
  assert.equal(missing.status, 'error');
  assert.equal(missing.error, '关键球员缺少有效球衣号');
  assert.equal(loadTeamOverview(team, path.dirname(sampleFile)).status, 'ready');
});

test('真实联赛：每支成功球队均与原MD逐字一致，失败球队有原因且不补指标', () => {
  const league = path.basename(path.resolve(__dirname, '../..'));
  const data = createTeamOverviewData(league);
  assert.equal(data.teams.length, league === 'bundesliga' ? 18 : 20);
  for (const entry of data.teams) {
    if (entry.status === 'error') {
      assert.ok(entry.error.length > 0);
      assert.equal(entry.sections, undefined);
      continue;
    }
    const markdown = fs.readFileSync(entry.source.replace(/\.html$/, '.md'), 'utf8').replace(/\r\n/g, '\n');
    assert.equal(entry.sections.paragraphs.join('\n\n') + '\n', markdown);
    assert.equal(entry.sections.performance.length, 6);
    assert.equal(entry.sections.power.length, 4);
  }
});
