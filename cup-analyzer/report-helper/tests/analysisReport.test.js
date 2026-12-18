const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { renderInjuries } = require('../src/renderInjuries');
const { writeAnalysisReport } = require('../src/writeAnalysisReport');

test('伤病报告保留零伤停和缺失比赛，不统计伤疑', () => {
  const scope = { leagueName: '欧会杯', season: '26-27', stage: 'G29095A' };
  const markdown = renderInjuries({
    rounds: [{ ...scope, expectedMatches: 2, availableMatches: 1 }],
    ranking: [{ ...scope, team: '甲|队', injuryCount: 0 }],
    missing: [{ ...scope, matchId: '42', home: '乙队', away: '丙队', reason: '缺少比赛报告' }],
  });
  assert.match(markdown, /^# 球队伤病排名\n/);
  assert.ok(markdown.includes('| 欧会杯 | 26-27 | G29095A | 2 | 1 |'));
  assert.ok(markdown.includes('| 1 | 甲\\|队 | 欧会杯 | G29095A | 0 |'));
  assert.doesNotMatch(markdown, /伤疑/);
  assert.ok(markdown.includes('| 欧会杯 | G29095A | 乙队 vs 丙队 | 42 | 缺少比赛报告 |'));
});

test('按北京时间跨日命名，同一脚本和日期更新同一个 Markdown 文件', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'report-helper-output-'));
  t.after(() => fs.rmSync(root, { recursive: true }));
  const directory = path.join(root, 'analyzers');
  const generatedAt = new Date('2026-12-16T16:01:00Z');
  const file = writeAnalysisReport(directory, 'injuries', '# 初稿\n', generatedAt);
  assert.equal(file, path.join(directory, 'injuries-2026-12-17.md'));
  assert.equal(writeAnalysisReport(directory, 'injuries', '# 更新\n', generatedAt), file);
  assert.equal(fs.readFileSync(file, 'utf8'), '# 更新\n');
  assert.equal(path.basename(writeAnalysisReport(directory, 'another-script', '# 报告\n', generatedAt)), 'another-script-2026-12-17.md');
  assert.deepEqual(fs.readdirSync(directory).sort(), ['another-script-2026-12-17.md', 'injuries-2026-12-17.md']);
});
