'use strict';

const fs = require('node:fs');
const config = require('../config');
const { resolveMatchInCompetition, reportContext } = require('../utils/reportMatchResolver');
const { parseArgs, resolveReportTeam, validateReport } = require('./leagueBlackHorseIndex');

function section(lines, heading, boundary, label) {
  const matches = [];
  lines.forEach((line, index) => {
    if (heading.test(line.trim())) matches.push(index);
  });
  if (matches.length !== 1) throw new Error(label + '章节缺失或重复');
  const start = matches[0];
  let end = start + 1;
  while (end < lines.length && !boundary.test(lines[end].trim())) end += 1;
  return lines.slice(start, end);
}

function readForecast(markdown, label) {
  const team = section(markdown.split(/\r?\n/), new RegExp('^##\\s*' + label + '预测首发$'), /^#{1,2}\s/, label + '预测首发');
  const starter = section(team, /^###\s*预测首发/, /^#{1,3}\s/, '预测首发');
  const bench = section(team, /^###\s*预测替补/, /^#{1,3}\s/, '预测替补');

  // 只识别球员条目起点，不拆分括号内资料，也不改写手工分隔符。
  function count(block, title) {
    const body = block.slice(1).join('\n');
    const total = [...body.matchAll(/(?:^|[：:、，,\/])\s*\d+-[^\s、，,\/()]/gm)].length;
    if (!total) throw new Error(label + title + '为空或无法识别球员');
    return total;
  }
  const starters = count(starter, '预测首发');
  const subs = count(bench, '预测替补');
  const expected = bench[0].match(/[（(]\s*(\d+)\s*人\s*[）)]/)?.[1];
  if (starters !== 11) console.warn('警告：' + label + '预测首发应为11人，实际' + starters + '人，按原文回写');
  if (expected === undefined) console.warn('警告：预测替补标题未标明人数，按原文回写');
  else if (subs !== Number(expected)) console.warn('警告：' + label + '预测替补标题为' + expected + '人，实际' + subs + '人，按原文回写');
  return {
    predictedLineup: starter.join('\n').trimEnd(),
    predictedSubstitutes: bench.join('\n').trimEnd(),
  };
}

function writeForecast(context, team) {
  const side = resolveReportTeam(context, team);
  const { jsonPath, markdownPath } = context;
  // 共用赛前报告锁，但不能调用会覆盖人工编辑 Markdown 的 updateReport。
  const lock = jsonPath + '.lock';
  const temp = jsonPath + '.' + process.pid + '.tmp';
  const fd = fs.openSync(lock, 'wx');
  try {
    const report = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    validateReport(report, context.expected);
    const forecast = readForecast(fs.readFileSync(markdownPath, 'utf8'), side === 'homeTeam' ? '主队' : '客队');
    Object.assign(report[side].sections, forecast);
    fs.writeFileSync(temp, JSON.stringify(report, null, 2) + '\n', 'utf8');
    fs.renameSync(temp, jsonPath);
  } finally {
    fs.closeSync(fd);
    fs.unlinkSync(lock);
  }
}

function main(args) {
  const options = parseArgs(args);
  const match = resolveMatchInCompetition(config.activeCupKey, options.team, options['match-time']);
  const context = reportContext(match);
  writeForecast(context, options.team);
  console.log('已回写球队 ' + options.team + ' 的预测首发和替补：' + context.jsonPath);
}

if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { main, writeForecast, readForecast };
