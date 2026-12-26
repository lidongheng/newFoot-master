#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const { parseArgs } = require('node:util');
const { parseOptions } = require('../src/cli/options');
const { loadContext } = require('../src/sources');
const { indexTeams } = require('../src/reportInputs');
const { markdown, html } = require('../src/renderers');

const title = '球队广实排行榜';
const leagues = ['epl', 'laLiga', 'serieA', 'bundesliga', 'eredivisie'];
const metrics = ['standings', 'totalMarketValue', 'averageXg', 'averageShots', 'goalsMinusXg'];
const columns = ['广实排名', '球队', '广实排名分', '联赛排名', '身价排名', '进攻效率排名', '防守效率排名', '进攻指标平均排名', '场均xG排名', '场均射门排名', '实际进球-xG排名', '积分', '总身价（万）', '场均xG', '场均射门', '实际进球-xG', '失球数'];
const decimalColumns = ['广实排名分', '进攻指标平均排名', '场均xG', '场均射门', '实际进球-xG'];

function value(row, field, integer, minimum) {
  const result = row[field];
  if (typeof result !== 'number' || !Number.isFinite(result) || (integer && !Number.isInteger(result)) || result < minimum) throw new Error(`${row['球队']}缺少有效字段：${field}。`);
  return result;
}

function assignRanks(rows, field, destination) {
  const sorted = [...rows].sort((a, b) => a[field] - b[field] || a['联赛排名'] - b['联赛排名']);
  let previous;
  let position;
  sorted.forEach((row, index) => {
    // 对未舍入的原值排名，同值采用1、1、3；显示精度不参与计算。
    if (row[field] !== previous) position = index + 1;
    row[destination] = position;
    previous = row[field];
  });
}

function buildRows(inputs) {
  const indexes = new Map(metrics.map((metric) => [metric, indexTeams(inputs[metric], metric)]));
  const standings = indexes.get('standings');
  for (const [metric, index] of indexes) {
    if (index.size !== standings.size || [...index.keys()].some((name) => !standings.has(name))) throw new Error(`${metric}球队与积分榜无法完整关联。`);
  }
  const standingRanks = new Set();
  const rows = [...standings.values()].map((standing) => {
    const name = standing['球队'];
    const market = indexes.get('totalMarketValue').get(name);
    const xg = indexes.get('averageXg').get(name);
    const shots = indexes.get('averageShots').get(name);
    const difference = indexes.get('goalsMinusXg').get(name);
    const leagueRank = value(standing, '名次', true, 1);
    if (leagueRank > standings.size || standingRanks.has(leagueRank)) throw new Error('积分榜排名重复或超出球队数。');
    standingRanks.add(leagueRank);
    const ranks = [market, xg, shots, difference].map((row) => value(row, '排名', true, 1));
    if (ranks.some((rank) => rank > standings.size)) throw new Error(`${name}的源排名超出球队数。`);
    // 三个进攻指标先等权平均并重新排名，随后只将进攻名次纳入四项综合分。
    return {
      '球队': name, '联赛排名': leagueRank, '身价排名': ranks[0],
      '进攻指标平均排名': (ranks[1] + ranks[2] + ranks[3]) / 3,
      '场均xG排名': ranks[1], '场均射门排名': ranks[2], '实际进球-xG排名': ranks[3],
      '积分': value(standing, '积分', true, -Infinity), '总身价（万）': value(market, '总身价（万）', false, 0),
      '场均xG': value(xg, '场均 xG', false, 0), '场均射门': value(shots, '场均射门', false, 0),
      '实际进球-xG': value(difference, '实际进球 − xG', false, -Infinity), '失球数': value(standing, '失', true, 0),
    };
  });
  assignRanks(rows, '进攻指标平均排名', '进攻效率排名');
  assignRanks(rows, '失球数', '防守效率排名');
  for (const row of rows) row['广实排名分'] = (row['联赛排名'] + row['身价排名'] + row['进攻效率排名'] + row['防守效率排名']) / 4;
  assignRanks(rows, '广实排名分', '广实排名');
  return rows.sort((a, b) => a['广实排名'] - b['广实排名'] || a['联赛排名'] - b['联赛排名']);
}

function summaries(rows) {
  return rows.map((row) => `${row['球队']}积${row['积分']}分，联赛排名第${row['联赛排名']}，总身价${row['总身价（万）']}万，场均xG ${row['场均xG'].toFixed(2)}，场均射门 ${row['场均射门'].toFixed(2)}，实际进球与xG差值 ${row['实际进球-xG'].toFixed(2)}，进攻效率排第${row['进攻效率排名']}，失球数 ${row['失球数']}，防守效率排第${row['防守效率排名']}，广实排名分 ${row['广实排名分'].toFixed(2)}。`);
}

function escapeHtml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function writeReport(context, inputs, sources) {
  const rows = context.type === 'cup' ? require('../src/englishCup').domesticRows(context.league, 'broad') : buildRows(inputs);
  const expected = new Set(context.teams.map((team) => team.name));
  if ((context.type !== 'cup' && rows.length !== expected.size) || rows.some((row) => !expected.has(row['球队']))) throw new Error('榜单球队与本赛季赛程球队不一致。');
  const paragraphs = context.type === 'cup' ? ['仅列已有所属联赛广实数据，无跨联赛分档。'] : summaries(rows);
  const description = context.type === 'cup' ? context.league + ' · ' + context.season + '，所属联赛原榜名次。' : `${context.league} · ${context.season}；读取本地 leagueRanking/${context.shortSeason}/teams 的现有JSON，不刷新上游。统计范围及有效场次沿用各源榜单，请先确保五项输入采用相同范围。进攻指标平均排名＝（场均xG排名＋场均射门排名＋实际进球-xG排名）÷3，再按该均值升序生成进攻效率排名；防守效率按积分榜失球数升序排名。广实排名分＝（联赛排名＋身价排名＋进攻效率排名＋防守效率排名）÷4，按分数升序生成广实排名。同值并列（1、1、3），计算不提前舍入，均值和分数显示两位小数。`;
  const destination = path.join(context.directory, 'teamAgent');
  const assets = path.resolve(__dirname, '../../../shared-assets');
  for (const file of ['vue/vue.global.prod.js', 'element-plus/index.full.min.js', 'element-plus/index.css', 'element-plus/zh-cn.min.js', 'ranking-table/useRankingTable.js', 'ranking-table/main.js', 'ranking-table/table.css']) {
    if (!fs.existsSync(path.join(assets, file))) throw new Error(`缺少共享静态资源：${file}`);
  }
  const options = { decimalColumns, description };
  const md = `# ${title}\n\n${description}\n\n` + markdown(rows, columns, options) + '\n## 总结\n\n' + paragraphs.join('\n\n') + '\n';
  const prefix = path.relative(destination, assets).split(path.sep).join('/') + '/';
  const section = '<section aria-label="总结"><h2>总结</h2>' + paragraphs.map((paragraph) => '<p>' + escapeHtml(paragraph) + '</p>').join('') + '</section>';
  const page = html(title, rows, columns, prefix, options).replace('</main>', section + '</main>');
  const data = { league: context.league, season: context.season, title, description, sources, columns, rows, summaries: paragraphs };
  const files = ['md', 'html', 'json'].map((extension) => path.join(destination, title + '.' + extension));
  // 全联赛输入、排名及三种输出均准备完成后才写入，缺项不能缩小榜单后重新排名。
  fs.writeFileSync(files[0], md, 'utf8');
  fs.writeFileSync(files[1], page, 'utf8');
  fs.writeFileSync(files[2], JSON.stringify(data, null, 2) + '\n', 'utf8');
  return { league: context.league, season: context.season, teams: rows.length, files };
}

function main(args) {
  parseArgs({ args, strict: true, allowPositionals: false, options: { league: { type: 'string' }, season: { type: 'string' } } });
  const options = parseOptions(args);
  if (['faCup', 'eflCup'].includes(options.league)) return writeReport(loadContext(options), null, ['所属联赛球队广实排行榜.json']);
  if (!leagues.includes(options.league)) throw new Error('球队广实排行榜仅支持英超、西甲、意甲、德甲、荷甲。');
  const context = loadContext(options);
  const inputs = {};
  const sources = metrics.map((metric) => {
    const file = path.join(context.directory, 'leagueRanking', context.shortSeason, 'teams', metric, metric + '.json');
    inputs[metric] = JSON.parse(fs.readFileSync(file, 'utf8'));
    return { metric, file };
  });
  return writeReport(context, inputs, sources);
}

if (require.main === module) {
  try {
    console.log(JSON.stringify(main(process.argv.slice(2)), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { columns, buildRows, summaries, writeReport, main };
