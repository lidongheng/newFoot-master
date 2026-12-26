'use strict';

const fs = require('fs');
const path = require('path');
const { indexTeams } = require('./reportInputs');

const hour = 60 * 60 * 1000;

const metricLabels = new Map([
  ['进球（Goal＋Penalty，不含乌龙）', '进球'],
  ['助攻事件', '助攻'],
  ['抢断', '抢断'],
  ['解围次数', '解围'],
  ['传球成功次数', '传球'],
  ['争顶成功', '争顶'],
  ['拦截', '拦截'],
  ['封堵', '封堵'],
]);
const metricOrder = [...metricLabels.values()];

function decodeHtml(value) {
  return value.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

function escapeHtml(value) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function readReport(file, title, league, season) {
  const content = fs.readFileSync(file, 'utf8');
  const embedded = [...content.matchAll(/<script id="ranking-data" type="application\/json">([\s\S]*?)<\/script>/g)];
  if (embedded.length !== 1) throw new Error(`报告缺少唯一的内嵌数据：${file}`);
  const data = JSON.parse(embedded[0][1]);
  if (data.title !== title || !Array.isArray(data.rows) || !Array.isArray(data.columns)) throw new Error(`报告结构或标题不匹配：${file}`);
  const note = content.match(/<p class="ranking-note">([^<]*)<\/p>/);
  if (!note) throw new Error(`报告缺少来源及范围说明：${file}`);
  const description = decodeHtml(note[1]);
  if (!description.includes(league) || !description.includes(season)) throw new Error(`报告赛事或赛季不匹配：${file}`);
  return { ...data, source: { file, description } };
}

function numberField(row, field, integer = false, minimum = -Infinity, maximum = Infinity) {
  const value = row[field];
  if (typeof value !== 'number' || !Number.isFinite(value) || (integer && !Number.isInteger(value)) || value < minimum || value > maximum) throw new Error(`缺少有效数值：${field}`);
  return value;
}

function rank(row, field) {
  return numberField(row, field, true, 1);
}

function readOdds(file, league, season, market, teams) {
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const [start, end] = season.split('-');
  if (data.league !== league || data.season !== `${start}/${end.slice(2)}` || data.market !== market || data.oddsFormat !== 'decimal') throw new Error(`赔率赛事、赛季或市场不匹配：${file}`);
  if (!data.odds || typeof data.odds !== 'object' || Array.isArray(data.odds) || !Object.keys(data.odds).length) throw new Error(`赔率表无效：${file}`);
  const names = new Set(teams.map((team) => team.name));
  for (const [name, value] of Object.entries(data.odds)) {
    if (!names.has(name) || typeof value !== 'number' || !Number.isFinite(value) || value <= 1) throw new Error(`赔率球队或数值无效：${file}，${name}`);
  }
  const { odds, ...metadata } = data;
  return { odds, source: { file, ...metadata } };
}

function readOptionalOdds(file, league, season, market, teams, allowMissing) {
  // Only an explicitly allowed, absent file is unavailable; malformed files still fail validation.
  if (allowMissing && !fs.existsSync(file)) return null;
  return readOdds(file, league, season, market, teams);
}

function oddsLine(label, odds, teamName, allowUnquotedTeam = false) {
  if (odds === null) return `${label}：暂无数据`;
  if (!Object.hasOwn(odds, teamName)) {
    if (allowUnquotedTeam) return `${label}：暂无报价`;
    throw new Error(`缺少${teamName}的${label}。`);
  }
  const value = odds[teamName];
  const values = Object.values(odds);
  if (values.some((item) => typeof item !== 'number' || !Number.isFinite(item) || item <= 1)) throw new Error(`${label}包含无效赔率。`);
  // 两项市场分别按完整赔率表排名，同值使用1、1、3的并列名次。
  const position = values.filter((item) => item < value).length + 1;
  const tied = values.filter((item) => item === value).length > 1;
  let text = `第${position}`;
  if (tied) text = `并列第${position}`;
  else if (position === values.length) text = '倒数第一';
  return `${label}：${value}，${text}`;
}

function scheduleParagraph(teamName, row) {
  if (!row || row['球队'] !== teamName) throw new Error('赛程难度排行榜缺少该队或球队不匹配。');
  if (numberField(row, '比赛数', true) !== 5) throw new Error('赛程难度排行榜必须包含该队未来5场联赛比赛。');
  const average = numberField(row, '对手平均排名', false, 1);
  const position = rank(row, '排名');
  const detail = row['未来赛程（对手/积分排名/时间/主客）'];
  if (typeof detail !== 'string') throw new Error('赛程难度排行榜缺少未来赛程明细。');
  const fixtures = detail.split('；');
  if (fixtures.length !== 5) throw new Error('未来赛程明细必须为5场。');
  const opponents = fixtures.map((fixture) => {
    const match = fixture.match(/^(.+)（第[1-9]\d*名 \/ \d{4}-\d{2}-\d{2} \d{2}:\d{2}(?::\d{2})? \/ (主|客)）$/);
    if (!match || !match[1].trim() || match[1] === teamName) throw new Error('未来赛程明细格式或对手无效。');
    return `${match[1]}（${match[2]}）`;
  });
  // 沿用第四步的顺序、平均排名和排行榜名次，不重新统计。
  return `未来5轮将对阵${opponents.join('、')}，对手平均排名第${average.toFixed(2)}，位列排行榜第${position}。`;
}

function parseBeijingTimestamp(value, label) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)) throw new Error(`${label}不是有效的北京时间。`);
  const [date, time] = value.split(' ');
  const [year, month, day] = date.split('-').map(Number);
  const [hours, minutes, seconds] = time.split(':').map(Number);
  const timestamp = Date.UTC(year, month - 1, day, hours - 8, minutes, seconds);
  const canonical = new Date(timestamp + 8 * hour).toISOString().slice(0, 19).replace('T', ' ');
  if (canonical !== value) throw new Error(`${label}不是有效的北京时间。`);
  return timestamp;
}

function parseMonthlyDateTime(value, year) {
  const match = typeof value === 'string' && value.match(/^([1-9]|1[0-2])月([1-9]|[12]\d|3[01])日 ([01]\d|2[0-3]):([0-5]\d)$/);
  if (!match) throw new Error('第六步赛程日期时间格式无效。');
  const [, month, day, hours, minutes] = match.map(Number);
  const timestamp = Date.UTC(year, month - 1, day, hours - 8, minutes);
  const canonical = new Date(timestamp + 8 * hour).toISOString().slice(0, 16);
  const expected = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  if (canonical !== expected) throw new Error('第六步赛程日期无效。');
  return timestamp;
}

function monthlyScheduleParagraph(teamName, report, league, season, aliases = []) {
  const prefix = `${teamName} · ${league} · ${season}；来源：`;
  if (!report || !report.source || !report.source.description.startsWith(prefix)) throw new Error('第六步未来一个月赛程报告球队、联赛或赛季不匹配。');
  if (!Array.isArray(report.columns) || !Array.isArray(report.rows) || !report.columns.includes('类型') || !report.columns.includes('日期时间') || !report.columns.includes('赛事') || !report.columns.includes('对阵') || !report.columns.includes('间隔')) {
    throw new Error('第六步未来一个月赛程报告缺少必要字段。');
  }
  const range = report.source.description.match(/基准比赛时间（matchTime）：(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})；截止时间：(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})，均为北京时间。/);
  if (!range || !report.source.description.includes('展示最近3场已完赛、本场及之后30天内（含截止时刻）的全部赛事')) {
    throw new Error('第六步报告未明确采用本场及之后30天的赛程范围。');
  }
  const anchor = parseBeijingTimestamp(range[1], '基准比赛时间');
  const end = parseBeijingTimestamp(range[2], '截止时间');
  if (end - anchor !== 30 * 24 * hour) throw new Error('第六步赛程报告范围不是30天。');
  if (!Array.isArray(report.rows) || !report.rows.length) throw new Error('第六步赛程报告没有比赛数据。');
  const phases = report.rows.map((row) => row && row['类型']);
  if (phases.some((phase) => !['已完赛', '本场', '未来'].includes(phase)) || phases.filter((phase) => phase === '本场').length !== 1) {
    throw new Error('第六步赛程报告缺少唯一的本场比赛或包含无效阶段。');
  }
  const year = Number(range[1].slice(0, 4));
  const [anchorMonth, anchorDay] = range[1].slice(0, 10).split('-').slice(1).map(Number);
  let currentSeen = false;
  let previous = anchor;
  const fixtures = [];
  for (const row of report.rows) {
    if (row['类型'] === '已完赛') continue;
    const dateParts = typeof row['日期时间'] === 'string' && row['日期时间'].match(/^([1-9]|1[0-2])月([1-9]|[12]\d|3[01])日 /);
    if (!dateParts) throw new Error('第六步赛程日期时间格式无效。');
    const month = Number(dateParts[1]);
    const day = Number(dateParts[2]);
    // 第六步日期不含年份；只在30天窗口跨年时将较早的月日映射到下一年。
    const fixtureYear = row['类型'] === '未来' && (month < anchorMonth || (month === anchorMonth && day <= anchorDay)) ? year + 1 : year;
    const timestamp = parseMonthlyDateTime(row['日期时间'], fixtureYear);
    if (row['类型'] === '本场') {
      if (currentSeen || timestamp !== anchor) throw new Error('第六步本场日期与基准比赛时间不一致。');
      currentSeen = true;
    } else if (!currentSeen || timestamp <= anchor || timestamp > end) {
      throw new Error('第六步未来比赛不在基准时间之后的30天范围内或顺序无效。');
    }
    if (timestamp < previous) throw new Error('第六步未来一个月赛程未按开球时间排序。');
    previous = timestamp;
    if (typeof row['赛事'] !== 'string' || !row['赛事'].trim() || typeof row['对阵'] !== 'string' || !row['对阵'].trim()) {
      throw new Error('第六步未来赛程缺少赛事或对阵信息。');
    }
    const sides = row['对阵'].split('vs');
    // 来源站译名仅接受球队配置中已明确登记的别名，不模糊匹配或改写源对阵。
    const ownNames = [teamName, ...aliases];
    if (sides.length !== 2 || !sides[0].trim() || !sides[1].trim() || sides.filter((name) => ownNames.includes(name)).length !== 1) {
      throw new Error('第六步未来赛程对阵与球队不匹配。');
    }
    if (typeof row['间隔'] !== 'string' || !/^\d+(?:\.\d+)?小时$/.test(row['间隔']) || Number.parseFloat(row['间隔']) <= 0) {
      throw new Error('第六步未来赛程缺少有效比赛间隔。');
    }
    const shanghaiDate = new Date(timestamp + 8 * hour);
    const weekday = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][shanghaiDate.getUTCDay()];
    const date = `${shanghaiDate.getUTCMonth() + 1}月${shanghaiDate.getUTCDate()}日`;
    const time = shanghaiDate.toISOString().slice(11, 16);
    fixtures.push(`${date} ${weekday} ${time} ${row['赛事']} ${row['对阵']} ${row['间隔']}`);
  }
  if (!currentSeen || !fixtures.length) throw new Error('第六步未来一个月赛程没有可展示的本场及后续比赛。');
  return `球队未来一个月赛程：\n${fixtures.join('\n')}`;
}

function rosterLines(markdown) {
  const lines = markdown.split(/\r?\n/);
  const start = lines.findIndex((line) => /^##\s+.*球队阵容\s*$/.test(line));
  if (start === -1) throw new Error('画像缺少球队阵容段落。');
  const entries = [];
  for (const line of lines.slice(start + 1)) {
    // 仅截取位置分组大名单，不能混入预测首发、替补的简略球员文案。
    if (/^##\s/.test(line) || /^###\s*预测/.test(line)) break;
    if (!line.includes('：') || /^#/.test(line)) continue;
    entries.push(line.slice(line.indexOf('：') + 1).trim());
  }
  return entries;
}

function profilePlayers(markdown) {
  const players = new Map();
  for (const roster of rosterLines(markdown)) {
    for (const match of roster.matchAll(/(?:^|、)(\d+)-[^()\r\n]+\([^()\r\n]+\)(?=、|$)/g)) {
      const number = String(Number(match[1]));
      if (players.has(number)) throw new Error(`画像阵容球衣号重复：${number}`);
      players.set(number, match[0].replace(/^、/, ''));
    }
  }
  if (!players.size) throw new Error('画像阵容缺少带半角括号的球员文案。');
  return players;
}

function explicitProfilePlayer(link, profile, markdown) {
  const matches = profile.players.filter((player) => player.name === link.name);
  if (matches.length !== 1 || !/^\d+$/.test(link.number)) throw new Error(`无法唯一核对已登记球员：${link.name}`);
  const { number } = matches[0];
  if (number !== null && String(number) !== link.number) throw new Error(`已登记球衣号与画像冲突：${link.name}`);
  const prefix = number === null ? link.name : `${number}-${link.name}`;
  const entries = rosterLines(markdown).flatMap((line) => line.split('、')).filter((entry) =>
    entry.startsWith(prefix + '(') && entry.endsWith(')'));
  if (entries.length !== 1) throw new Error(`画像阵容无法唯一关联已登记球员：${link.name}`);
  return link.number + '-' + entries[0].slice(number === null ? 0 : String(number).length + 1);
}

function keyPlayers(rows, profile, markdown, links = {}) {
  if (!Array.isArray(rows) || !rows.length) throw new Error('关键球员报告无有效球员数据。');
  if (!Array.isArray(profile.players)) throw new Error('画像JSON缺少球员名单。');
  const roster = profilePlayers(markdown);
  const selected = new Map();
  const numbers = new Map();
  for (const row of rows) {
    const id = row['球员ID'];
    // 按已核对的球探 ID 使用当前阵容号码，原始逐场号码与首发对比报告仍各自保留。
    const link = links[id];
    const rawNumber = link ? link.number : row['球衣号'];
    if (typeof id !== 'string' || !/^[1-9]\d*$/.test(id)) throw new Error('关键球员ID无效。');
    if (typeof row['关键指标'] !== 'string' || !row['关键指标']) throw new Error(`球员${id}缺少关键指标。`);
    const metrics = row['关键指标'].split('；').map((item) => {
      const match = item.match(/^(.+)：([\d.]+)$/);
      if (!match || !metricLabels.has(match[1]) || !Number.isFinite(Number(match[2]))) throw new Error(`球员${id}的关键指标无法识别：${item}`);
      return { label: metricLabels.get(match[1]), value: Number(match[2]) };
    }).filter((metric) => metric.value > 0).map((metric) => metric.label);
    if (!['首发', '不首发'].includes(row['首发情况'])) throw new Error(`球员${id}的首发情况无效。`);
    // 旧第三步报告可能把全队0值并列全取；仅正数贡献需要关联号码和画像。
    if (!metrics.length) continue;
    if (!['string', 'number'].includes(typeof rawNumber) || !/^\d+$/.test(String(rawNumber))) throw new Error(`球员${id}缺少有效球衣号。`);
    const number = String(Number(rawNumber));
    if (numbers.has(number) && numbers.get(number) !== id) throw new Error(`多个关键球员使用相同球衣号：${number}`);
    numbers.set(number, id);
    if (selected.has(id)) {
      const previous = selected.get(id);
      if (previous.number !== number || previous.metricsText !== row['关键指标'] || previous.statuses.has(row['首发情况'])) throw new Error(`球员${id}的首发两行数据冲突。`);
      previous.statuses.add(row['首发情况']);
    } else {
      selected.set(id, { number, metrics, metricsText: row['关键指标'], statuses: new Set([row['首发情况']]) });
    }
  }
  if (!selected.size) throw new Error('关键球员报告没有正数关键指标。');
  return [...selected].map(([id, player]) => {
    if (player.statuses.size !== 2) throw new Error(`球衣号${player.number}缺少首发或不首发行。`);
    const labels = metricOrder.filter((label) => player.metrics.includes(label));
    if (Object.hasOwn(links, id)) return explicitProfilePlayer(links[id], profile, markdown) + '，' + labels.join('，');
    const matches = profile.players.filter((item) => item.number !== null && item.number !== undefined && String(item.number) === player.number);
    if (matches.length !== 1 || !roster.has(player.number)) throw new Error(`球衣号${player.number}无法唯一关联画像。`);
    return roster.get(player.number) + '，' + labels.join('，');
  });
}

function buildOverview(team, season, xg, strength, keys, profile, profileMarkdown, winnerOdds, relegationOdds, schedule, monthlySchedule, league, playerLinks) {
  if (xg['球队'] !== team.name || strength['球队'] !== team.name) throw new Error('报告球队与配置不匹配。');
  if (profile.teamId !== team.id || profile.season !== season || profile.chineseName !== team.name) throw new Error('画像球队或赛季与配置不匹配。');
  if (rank(xg, '名次') !== rank(strength, '积分排名')) throw new Error('两份报告的球队积分排名不一致，请核对统计范围。');
  const first = `${team.name}，联赛排名第${rank(xg, '名次')}，场均xG ${numberField(xg, '场均xG', false, 0).toFixed(2)}，排名第${rank(xg, '场均xG排名')}，场均射门${numberField(xg, '场均射门', false, 0).toFixed(2)}，排名第${rank(xg, '场均射门排名')}，实际进球与预期进球差值${numberField(xg, '实际进球-xG').toFixed(2)}，排名第${rank(xg, '实际进球-xG排名')}，总亚盘赢率${numberField(xg, '总亚盘赢盘率（%）', false, 0, 100)}%，排名第${rank(xg, '总亚盘排名')}，大球率${numberField(xg, '大球率（%）', false, 0, 100)}%，排名第${rank(xg, '总大小盘排名')}`;
  const second = `球队战力方面，球队积${numberField(strength, '积分', true)}分排名第${rank(strength, '积分排名')}，胜场数${numberField(strength, '胜场', true, 0)}场，排名第${rank(strength, '胜场排名')}，主场胜场数${numberField(strength, '主场胜场', true, 0)}场，排名第${rank(strength, '主场胜场排名')}，球队总身价${numberField(strength, '球队总身价（万）', false, 0)}万，排名第${rank(strength, '球队总身价排名')}`;
  const third = '关键球员：\n' + keyPlayers(keys, profile, profileMarkdown, playerLinks).join('\n');
  // 荷甲降级市场只对部分球队报价，未报价的球队仍可生成其他概览内容。
  const odds = [
    oddsLine('争冠赔率', winnerOdds, team.name),
    oddsLine('降级赔率', relegationOdds, team.name, league === 'eredivisie'),
  ].join('\n');
  return [first, second, odds, scheduleParagraph(team.name, schedule), third, monthlyScheduleParagraph(team.name, monthlySchedule, league, season, team.aliases)];
}

function renderOverview(paragraphs) {
  const markdown = paragraphs.join('\n\n') + '\n';
  const html = `<!doctype html>\n<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>球队概览</title><style>body{margin:0;background:#f5f7fa;color:#202830;font:16px/1.9 system-ui,sans-serif;}main{max-width:960px;margin:32px auto;padding:24px;background:white;}p{margin:0 0 24px;white-space:pre-line;overflow-wrap:anywhere;}@media(max-width:600px){main{margin:0;padding:20px;}}</style></head><body><main>${paragraphs.map((text) => '<p>' + escapeHtml(text) + '</p>').join('')}</main></body></html>\n`;
  return { markdown, html };
}

function generateLeague(context, season) {
  const knockout = ['faCup', 'eflCup'].includes(context.league);
  const results = [];
  const sources = [];
  let xg;
  let strength;
  let schedule;
  let winnerOdds;
  let relegationOdds;
  let playerLinks;
  let inputError;
  try {
    const root = path.join(context.directory, 'teamAgent');
    const playerLinksFile = path.join(context.directory, 'data', '球队概览球员关联.json');
    if (['eredivisie', 'bundesliga'].includes(context.league) && fs.existsSync(playerLinksFile)) {
      const data = JSON.parse(fs.readFileSync(playerLinksFile, 'utf8'));
      if (data.season === season) {
        playerLinks = data.teams;
        sources.push({ file: playerLinksFile, sources: data.sources });
      }
    }
    const story = readReport(path.join(root, 'xG告诉我们的故事.html'), 'xG告诉我们的故事', context.league, season);
    const power = readReport(path.join(root, '球队战力.html'), '球队战力', context.league, season);
    const difficulty = readReport(path.join(root, '赛程难度排行榜.html'), '赛程难度排行榜', context.league, season);
    if (!knockout && !difficulty.source.description.includes('每队取状态为0、开赛时间晚于统计时刻的最近5场联赛比赛。')) throw new Error('第四步报告范围不是按开球时间选择的未来5场联赛比赛。');
    const winnerFile = path.join(context.directory, 'data', '冠军赔率.json');
    const relegationFile = path.join(context.directory, 'data', '降级赔率.json');
    const allowMissingOdds = context.league === 'eredivisie';
    const winner = knockout ? null : readOptionalOdds(winnerFile, context.league, season, 'winner', context.teams, allowMissingOdds);
    const relegation = knockout ? null : readOptionalOdds(relegationFile, context.league, season, 'relegation', context.teams, allowMissingOdds);
    xg = indexTeams(story.rows, 'xG告诉我们的故事');
    strength = indexTeams(power.rows, '球队战力');
    schedule = indexTeams(difficulty.rows, '赛程难度排行榜');
    winnerOdds = winner === null ? null : winner.odds;
    relegationOdds = relegation === null ? null : relegation.odds;
    sources.push(
      story.source,
      power.source,
      difficulty.source,
      winner === null ? { file: winnerFile, status: 'missing' } : winner.source,
      relegation === null ? { file: relegationFile, status: 'missing' } : relegation.source,
    );
  } catch (error) {
    inputError = error;
  }
  for (const team of context.teams) {
    const teamSources = [];
    try {
      if (inputError) throw inputError;
      const directory = context.directories.get(team.id);
      if (!directory) throw new Error('缺少球队配置目录。');
      if (!xg.has(team.name) || !strength.has(team.name)) throw new Error('前两项报告缺少该队。');
      const keyReport = readReport(path.join(directory, '关键球员不首发时球队的表现.html'), '关键球员不首发时球队的表现', context.league, season);
      if (!keyReport.source.description.startsWith(team.name + ' · ')) throw new Error('关键球员报告球队不匹配。');
      const monthlyReport = readReport(path.join(directory, '球队未来一个月赛程.html'), '球队未来一个月赛程', context.league, season);
      teamSources.push(keyReport.source, monthlyReport.source);
      const profileRoot = path.join(context.directory, 'teamProfile', path.basename(directory));
      const profileFile = path.join(profileRoot, path.basename(directory) + '.json');
      const profileMarkdownFile = path.join(profileRoot, team.name + '.md');
      teamSources.push({ file: profileFile }, { file: profileMarkdownFile });
      const profile = JSON.parse(fs.readFileSync(profileFile, 'utf8'));
      let sections;
      if (knockout) {
        sections = require('./englishCup').cupOverview(context, team, xg.get(team.name), strength.get(team.name), keyReport.rows, schedule.get(team.name), monthlyReport.rows);
        fs.writeFileSync(path.join(directory, '球队概览.json'), JSON.stringify(sections, null, 2) + '\n');
      }
      const paragraphs = knockout ? sections.paragraphs : buildOverview(team, season, xg.get(team.name), strength.get(team.name), keyReport.rows, profile, fs.readFileSync(profileMarkdownFile, 'utf8'), winnerOdds, relegationOdds, schedule.get(team.name), monthlyReport, context.league, playerLinks?.[team.id]);
      const rendered = renderOverview(paragraphs);
      const files = [path.join(directory, '球队概览.md'), path.join(directory, '球队概览.html')];
      // 关联、数值校验和两种格式渲染全部完成后，才覆盖该队报告。
      fs.writeFileSync(files[0], rendered.markdown, 'utf8');
      fs.writeFileSync(files[1], rendered.html, 'utf8');
      results.push({ team: team.name, teamId: team.id, status: 'generated', files, sources: teamSources });
    } catch (error) {
      results.push({ team: team.name, teamId: team.id, status: 'failed', reason: error.message, sources: teamSources });
    }
  }
  return { league: context.league, season, scope: '沿用现有报告；画像文案与关键指标可能来自不同统计范围，均不重算。', sources, results };
}

module.exports = { readReport, readOdds, oddsLine, scheduleParagraph, monthlyScheduleParagraph, profilePlayers, keyPlayers, buildOverview, renderOverview, generateLeague };
