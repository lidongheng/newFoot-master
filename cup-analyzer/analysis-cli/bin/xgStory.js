#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { cups } = require('../../crawler-server/config');
const { indexTeams, parseReportOptions, loadReportInputs, writeStory } = require('../src/reportInputs');

const columns = ['名次', '球队', '场均xG排名', '场均射门排名', '实际进球-xG排名', '总亚盘排名', '总大小盘排名', '场均xG', '场均射门', '实际进球-xG', '总亚盘赢盘率（%）', '大球率（%）'];
const metrics = [
  ['averageXg', '场均 xG', '场均xG'],
  ['averageShots', '场均射门', '场均射门'],
  ['goalsMinusXg', '实际进球 − xG', '实际进球-xG'],
];

function loadMarketInputs(options) {
  const league = cups[options.league];
  const inputs = { knockout: Boolean(league.knockoutStart) };
  for (const [prefix, key] of [['l', 'TotalPanLu'], ['bs', 'TotalBs']]) {
    const file = path.join(league.paths.cupAnalyzer, 'data', prefix + league.cupSerial + '.js');
    const data = {};
    try {
      vm.runInNewContext(fs.readFileSync(file, 'utf8'), data, { filename: file, timeout: 5000 });
    } catch (error) {
      throw new Error(`盘口文件读取失败：${file}；${error.message}`);
    }
    if (!Array.isArray(data.arrLeague) || String(data.arrLeague[0]) !== String(league.cupSerial) || data.arrLeague[4] !== options.season) throw new Error(`盘口文件赛事或赛季不匹配：${file}。`);
    inputs[key] = data[key];
  }
  return inputs;
}

function indexMarket(rows, source, rateIndex) {
  if (!Array.isArray(rows) || !rows.length) throw new Error(`${source} 必须为非空数组。`);
  const index = new Map();
  for (const row of rows) {
    if (!Array.isArray(row) || !Number.isInteger(row[1]) || row[1] < 1) throw new Error(`${source} 缺少有效球队ID。`);
    const id = String(row[1]);
    if (index.has(id)) throw new Error(`${source} 球队ID重复：${id}。`);
    if (!Number.isInteger(row[0]) || row[0] < 1) throw new Error(`${source} ${id} 缺少有效排名。`);
    const rate = row[rateIndex];
    if (typeof rate !== 'number' || !Number.isFinite(rate) || rate < 0 || rate > 100) throw new Error(`${source} ${id} 缺少有效比率。`);
    index.set(id, row);
  }
  return index;
}

function buildRows(inputs) {
  const standings = indexTeams(inputs.standings, 'standings');
  const ranks = new Set();
  for (const row of standings.values()) {
    if (!Number.isInteger(row['名次']) || row['名次'] < 1 || ranks.has(row['名次'])) throw new Error('standings 名次缺失、无效或重复。');
    ranks.add(row['名次']);
  }
  const indexes = metrics.map(([id, field]) => {
    const index = indexTeams(inputs[id], id);
    if (index.size !== standings.size || [...index.keys()].some((name) => !standings.has(name))) throw new Error(`${id} 球队与积分榜无法完整关联。`);
    for (const [name, row] of index) {
      if (!Object.hasOwn(row, '排名') || (row['排名'] !== null && (!Number.isInteger(row['排名']) || row['排名'] < 1))) throw new Error(`${id} ${name} 缺少有效字段：排名。`);
      if (!Object.hasOwn(row, field) || (row[field] !== null && (typeof row[field] !== 'number' || !Number.isFinite(row[field])))) throw new Error(`${id} ${name} 缺少有效字段：${field}。`);
    }
    return index;
  });
  const panLu = indexMarket(inputs.TotalPanLu, 'TotalPanLu', 10);
  const bigSmall = indexMarket(inputs.TotalBs, 'TotalBs', 6);
  const teamIds = new Set();
  for (const [name, row] of indexes[0]) {
    const id = row['球队ID'];
    if (typeof id !== 'string' || !/^[1-9]\d*$/.test(id) || teamIds.has(id)) throw new Error(`averageXg ${name} 球队ID缺失、无效或重复。`);
    teamIds.add(id);
    if (!inputs.knockout && (!panLu.has(id) || !bigSmall.has(id))) throw new Error(`${name}（${id}）无法关联 TotalPanLu 或 TotalBs。`);
  }
  // 行顺序沿用总积分榜，各指标排名直接引用源榜单，不重新计算。
  return [...standings.values()].sort((a, b) => a['名次'] - b['名次']).map((standing) => {
    const row = { '名次': standing['名次'], '球队': standing['球队'] };
    metrics.forEach(([, , column], index) => {
      row[column + '排名'] = indexes[index].get(standing['球队'])['排名'];
    });
    // 通过源榜单球队ID关联总盘数组；保留源排名，不按比率或正赛子集重新排名。
    const id = indexes[0].get(standing['球队'])['球队ID'];
    row['总亚盘排名'] = panLu.has(id) ? panLu.get(id)[0] : null;
    row['总大小盘排名'] = bigSmall.has(id) ? bigSmall.get(id)[0] : null;
    metrics.forEach(([, field, column], index) => {
      row[column] = indexes[index].get(standing['球队'])[field];
    });
    row['总亚盘赢盘率（%）'] = panLu.has(id) ? panLu.get(id)[10] : null;
    row['大球率（%）'] = bigSmall.has(id) ? bigSmall.get(id)[6] : null;
    return row;
  });
}

function main(args) {
  const { options } = parseReportOptions(args);
  const marketInputs = loadMarketInputs(options);
  const report = loadReportInputs(args, ['standings', ...metrics.map(([id]) => id)]);
  const rows = buildRows({ ...report.inputs, ...marketInputs });
  const serial = cups[options.league].cupSerial;
  return writeStory(report, 'xG告诉我们的故事', rows, columns, metrics.map(([, , column]) => column), `总亚盘排名、总亚盘赢盘率（%）直接读取 data/l${serial}.js 的 TotalPanLu 下标 0、10；总大小盘排名、大球率（%）直接读取 data/bs${serial}.js 的 TotalBs 下标 0、6，通过下标 1 的球队ID关联。四列沿用本地源文件的总盘统计范围，不随轮次、日期或阶段筛选重算；杯赛源总盘可能包含资格赛，不代表仅正赛范围。`);
}

if (require.main === module) {
  try {
    console.log(JSON.stringify(main(process.argv.slice(2)), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { buildRows, loadMarketInputs, main };
