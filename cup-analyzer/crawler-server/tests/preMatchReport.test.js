const assert = require('node:assert/strict');
const test = require('node:test');
const { parseAsianOdds } = require('../utils/asianOdds');
const { parseOverUnder } = require('../processors/overUnderReportGenerator');
const { renderMarkdown } = require('../processors/preMatchReportGenerator');

test('只有玩法导航时保留缺盘状态，异常页仍报错', () => {
  const company = { name: '香港马会', companyId: '48' };
  const html = '<table><tr><td>亚让 胜平负 进球数 半场亚让 半场进球数</td></tr></table>';
  assert.equal(parseAsianOdds(html, '3073862', company), null);
  assert.equal(parseOverUnder(html, '3073862', company).rowFound, false);
  for (const parse of [parseAsianOdds, parseOverUnder]) {
    assert.throws(() => parse('<table>请登录</table>', '3073862', company), /详情表格/);
  }
});

test('伤病标题后直接输出画像中的球员明细，主客队间空一行', () => {
  const homeTeam = { sections: { injury: '### 伤停\n5-甲(CB，75)（受伤）' } };
  const awayTeam = { sections: { injury: '### 伤停\n10-乙（停赛）', doubtful: '### 伤疑\n6-丙（待定）' } };
  const md = renderMarkdown({ round: 'G29095A', homeTeam, awayTeam });
  assert.ok(md.includes('### 伤停（1人）：\n10-乙（停赛）\n\n### 伤疑（1人）：\n6-丙（待定）'));
  assert.equal(md.slice(md.indexOf('## 主队伤病'), md.indexOf('## 主队预测首发')),
    '## 主队伤病\n5-甲(CB，75)（受伤）\n\n## 客队伤病\n10-乙（停赛）\n6-丙（待定）\n\n');
});
