const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

function beijingTime(seconds) {
  return new Date((seconds + 8 * 3600) * 1000).toISOString().slice(0, 19).replace('T', ' ');
}

function renderNews(match, side, window, articles) {
  const { homeTeam, awayTeam, leagueSlug, round } = match.expected;
  const cup = /^G\d+[A-Z]*$/.test(round);
  const label = side === 'home' ? '主队' + homeTeam : '客队' + awayTeam;
  const lines = [
    '# ' + homeTeam + ' vs ' + awayTeam + ' · ' + label + '新闻', '',
    (cup ? '- 杯赛：' : '- 联赛：') + leagueSlug,
    '- 赛季：' + match.scheduleSeason,
    cup ? '- 阶段：' + round : '- 轮次：第' + round + '轮',
    '- 开赛时间（北京时间）：' + match.matchTime,
    '- 抓取时间（北京时间）：' + beijingTime(window.start) + ' 至 ' + beijingTime(window.end),
    '- 新闻数量：' + articles.length + ' 条', '',
  ];
  if (!articles.length) lines.push('该时段无动态。', '');
  for (const { time, content, link, id } of articles) {
    const [title, ...body] = content;
    lines.push('## ' + beijingTime(time) + ' · ' + title, '', '<!-- dynamic-id: ' + id + ' -->', '');
    for (const part of body) lines.push(part, '');
    if (link && URL.canParse(link) && /^https?:\/\//i.test(link)) {
      lines.push('[原文链接](<' + new URL(link).href + '>)', '');
    }
  }
  return lines.join('\n');
}

function writeNews(match, side, window, articles) {
  const file = match.markdownPath.slice(0, -3) + '-' + side + '-news.md';
  const markdown = renderNews(match, side, window, articles);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = file + '.' + randomUUID() + '.tmp';
  // 只有本队完整报告落盘后才替换旧文件。
  try {
    fs.writeFileSync(temp, markdown, { flag: 'wx' });
    fs.renameSync(temp, file);
  } finally {
    fs.rmSync(temp, { force: true });
  }
  return file;
}

module.exports = { writeNews, beijingTime };
