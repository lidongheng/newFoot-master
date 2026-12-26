'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const cheerio = require('cheerio');
const { cups } = require('../../../crawler-server/config');
const { loadContext } = require('../../../analysis-cli/src/sources');

function requireMatch(text, expression, label) {
  const match = text.match(expression);
  if (!match) throw new Error(`球队概览${label}格式不符合约定`);
  return match;
}

function parseOverview(html, team) {
  // 只提取生成器的六段正文，不注入或执行原报告的HTML和脚本。
  const $ = cheerio.load(html);
  const paragraphs = $('body > main > p').map((_, element) => $(element).text().replace(/\r\n/g, '\n').trim()).get();
  if (paragraphs.length !== 6) throw new Error('球队概览必须包含六段正文');
  const first = requireMatch(paragraphs[0], /^(.+)，联赛排名第(\d+)，场均xG (\d+(?:\.\d+)?)，排名第(\d+)，场均射门(\d+(?:\.\d+)?)，排名第(\d+)，实际进球与预期进球差值(-?\d+(?:\.\d+)?)，排名第(\d+)，总亚盘赢率(\d+(?:\.\d+)?)%，排名第(\d+)，大球率(\d+(?:\.\d+)?)%，排名第(\d+)$/, '球队表现');
  if (first[1] !== team.name && !team.aliases.includes(first[1])) throw new Error('球队概览正文与配置球队身份不匹配');
  const power = requireMatch(paragraphs[1], /^球队战力方面，球队积(-?\d+)分排名第(\d+)，胜场数(\d+)场，排名第(\d+)，主场胜场数(\d+)场，排名第(\d+)，球队总身价(\d+(?:\.\d+)?)万，排名第(\d+)$/, '球队战力');
  if (first[2] !== power[2]) throw new Error('球队概览表现与战力积分排名不一致');
  const odds = paragraphs[2].split('\n');
  if (odds.length !== 2 || !odds[0].startsWith('争冠赔率：') || !odds[1].startsWith('降级赔率：')) throw new Error('球队概览赔率段落格式不符合约定');
  const future = requireMatch(paragraphs[3], /^未来5轮将对阵(.+)，对手平均排名第(\d+(?:\.\d+)?)，位列排行榜第(\d+)。$/, '未来5轮');
  const opponents = future[1].split('、').map((text) => {
    const match = requireMatch(text, /^(.+)（(主|客)）$/, '未来对手');
    return { name: match[1], venue: match[2] };
  });
  if (opponents.length !== 5) throw new Error('球队概览未来联赛对手不是5队');
  const playerLines = paragraphs[4].split('\n');
  if (playerLines.shift() !== '关键球员：' || !playerLines.length) throw new Error('球队概览关键球员段落无有效名单');
  const players = playerLines.map((text) => {
    const match = requireMatch(text, /^(\d+)-([^()]+)\(([^()]+)\)，(.+)$/, '关键球员');
    return { number: match[1], name: match[2], profile: match[3], metrics: match[4], text };
  });
  const matchLines = paragraphs[5].split('\n');
  if (matchLines.shift() !== '球队未来一个月赛程：' || !matchLines.length) throw new Error('球队概览未来一个月赛程为空');
  const monthly = matchLines.map((text) => {
    const match = requireMatch(text, /^(\d{1,2}月\d{1,2}日) (周[一二三四五六日]) (\d{2}:\d{2}) (\S+) (.+vs.+) (\d+(?:\.\d+)?小时)$/, '月度赛程');
    return { date: `${match[1]} ${match[2]}`, time: match[3], competition: match[4], fixture: match[5], interval: match[6], text };
  });
  // 展示值使用原文字符串，保留原报告的小数位、百分比及身价单位。
  return {
    rank: first[2], paragraphs,
    performance: [
      { label: '联赛排名', value: `第${first[2]}名`, rank: null },
      { label: '场均xG', value: first[3], rank: first[4] },
      { label: '场均射门', value: first[5], rank: first[6] },
      { label: '实际进球 − xG', value: first[7], rank: first[8] },
      { label: '总亚盘赢率', value: `${first[9]}%`, rank: first[10] },
      { label: '大球率', value: `${first[11]}%`, rank: first[12] },
    ],
    power: [
      { label: '积分', value: `${power[1]}分`, rank: power[2] },
      { label: '胜场', value: `${power[3]}场`, rank: power[4] },
      { label: '主场胜场', value: `${power[5]}场`, rank: power[6] },
      { label: '球队总身价', value: `${power[7]}万`, rank: power[8] },
    ],
    odds: [{ label: '争冠赔率', text: odds[0].slice(5) }, { label: '降级赔率', text: odds[1].slice(5) }],
    future: { opponents, averageRank: future[2], difficultyRank: future[3], text: paragraphs[3] },
    players, monthly,
  };
}

function loadTeamOverview(team, directory, generationError, leagueKey, season) {
  const file = path.join(directory, '球队概览.html');
  try {
    if (!fs.existsSync(file) && generationError) throw new Error(generationError);
    const sections = JSON.parse(fs.readFileSync(path.join(directory, '球队概览.json'), 'utf8'));
    if (sections.teamId !== team.id || sections.league !== leagueKey || sections.season !== season) throw new Error('概览身份不符');
    return { id: team.id, name: team.name, status: 'ready', source: file, sections };
  } catch (error) {
    // 单队缺项只影响该队，保持下拉入口可见以便直接查看失败原因。
    return { id: team.id, name: team.name, status: 'error', source: file, error: error.message };
  }
}

function createTeamOverviewData(leagueKey) {
  const league = cups[leagueKey];
  if (!league || !league.knockoutStart) throw new Error(`未配置的联赛：${leagueKey}`);
  const schedule = { jh: {} };
  vm.runInNewContext(fs.readFileSync(league.paths.cupScheduleData, 'utf8'), schedule, { timeout: 5000 });
  const season = schedule.arrCup[7];
  const context = loadContext({ league: leagueKey, season });
  const failures = new Map();
  const summaryFile = path.resolve(__dirname, '../../../analysis-cli/output/team-overview-integration-summary.json');
  if (fs.existsSync(summaryFile)) {
    const summary = JSON.parse(fs.readFileSync(summaryFile, 'utf8'));
    for (const result of summary.generation) {
      if (result.league !== leagueKey) continue;
      for (const row of result.results) if (row.status === 'failed') failures.set(row.teamId, row.reason);
    }
  }
  const teams = context.teams.map((team) => loadTeamOverview(team, context.directories.get(team.id), failures.get(team.id), leagueKey, season));
  return { league: leagueKey, season, teams };
}

module.exports = { parseOverview, loadTeamOverview, createTeamOverviewData };
