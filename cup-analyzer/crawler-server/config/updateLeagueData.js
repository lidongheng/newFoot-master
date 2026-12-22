'use strict';

// 在项目根目录运行 node crawler-server/config/updateLeagueData.js
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { setTimeout: wait } = require('node:timers/promises');
const { fetchZqBuffer } = require('../utils/http');

const season = '2026-2027';
// 意甲按阶段发布赛程，项目内仍保存为 s34.js。
const leagues = [
  ['epl', 36, 's36'],
  ['serieA', 34, 's34_2948'],
  ['laLiga', 31, 's31'],
  ['bundesliga', 8, 's8'],
];
const folders = { s: 'matchResult', l: 'letGoal', bs: 'bigSmall' };

function parseData(source) {
  // 代理可能返回 HTML。只接受球探的变量声明和轮次赋值，右侧仅允许数据字面量。
  for (const line of source.trim().split(/\r?\n/)) {
    const match = line.match(/^(?:var \w+|jh\["R_\d+"\]|isConference)\s*=\s*(.+);$/);
    assert(match, '返回内容不符合球探数据格式');
    const values = match[1].replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"/g, '0');
    assert(/^(?:true|false|[\d.,\s[\]-]+)$/.test(values), '存在非数据表达式');
  }
  const data = { jh: {} };
  vm.runInNewContext(source, data, { timeout: 500, contextCodeGeneration: { strings: false, wasm: false } });
  assert(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(data.lastUpdateTime), '更新时间无效');
  return data;
}

function validate(data, previous, id, prefix) {
  assert.equal(data.arrLeague[0], id, '联赛编号不符');
  assert.equal(data.arrLeague[4], season, '赛季不符');
  assert(data.lastUpdateTime >= previous.lastUpdateTime, '远端数据早于本地');
  const teams = new Set(previous.arrTeam.map(row => row[0]));
  assert.equal(teams.size, id === 8 ? 18 : 20, '本地球队数量异常');
  assert.equal(data.arrTeam.length, teams.size);
  assert.deepEqual(new Set(data.arrTeam.map(row => row[0])), teams, '球队列表不符');
  if (prefix === 's') {
    const matches = Object.values(data.jh).flat();
    assert.equal(matches.length, teams.size * (teams.size - 1), '赛程不完整');
    assert.equal(new Set(matches.map(row => row[0])).size, matches.length, '比赛编号重复');
    assert(matches.every(row => teams.has(row[4]) && teams.has(row[5])), '主客队编号异常');
    return;
  }
  const table = prefix === 'l' ? data.TotalPanLu : data.TotalBs;
  assert.equal(table.length, teams.size, '盘路记录数不符');
  assert.deepEqual(new Set(table.map(row => row[1])), teams, '盘路球队不符');
}

async function update(dir, id, schedule, prefix) {
  const name = prefix + id + '.js';
  const file = path.resolve(__dirname, '../..', dir, 'data', name);
  const current = fs.readFileSync(file, 'utf8');
  const previous = parseData(current);
  const remote = prefix === 's' ? schedule + '.js' : name;
  const url = 'https://zq-titan007-com.translate.goog/jsData/' + folders[prefix] + '/' + season
    + '/' + remote + '?_x_tr_sl=zh-CN&_x_tr_tl=en&_x_tr_hl=en';
  const response = await fetchZqBuffer(url, { retry: 2, retryDelay: 10000 });
  const source = new TextDecoder('utf-8', { fatal: true }).decode(response.data).trimStart();
  const data = parseData(source);
  validate(data, previous, id, prefix);
  if (source === current) {
    console.log(name, '无变化', data.lastUpdateTime);
    return;
  }

  // 同目录临时文件写完再替换，避免写入中断损坏原文件。
  const temp = file + '.' + process.pid + '.tmp';
  try {
    fs.writeFileSync(temp, source, { flag: 'wx' });
    fs.renameSync(temp, file);
  } finally {
    fs.rmSync(temp, { force: true });
  }
  console.log(name, '已更新', previous.lastUpdateTime, '→', data.lastUpdateTime);
}

async function main() {
  let failed = 0;
  let total = 0;
  for (const [dir, id, schedule] of leagues) {
    for (const prefix of Object.keys(folders)) {
      // 串行限速，单个文件失败仍继续处理其他文件。
      if (total > 0) await wait(3200);
      total += 1;
      try {
        await update(dir, id, schedule, prefix);
      } catch (error) {
        failed += 1;
        console.error(prefix + id + '.js', '失败', error.message);
      }
    }
  }
  console.log('成功', total - failed, '失败', failed);
  if (failed > 0) process.exitCode = 1;
}

main();
