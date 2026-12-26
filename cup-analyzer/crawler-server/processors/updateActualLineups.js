'use strict';

const axios = require('axios');
const cheerio = require('cheerio');
const config = require('../config');
const { resolveMatchInCompetition, reportContext } = require('../utils/reportMatchResolver');
const { FORMATION_MAPPINGS, KNOWN_POSITION_CODES } = require('../utils/predictedStartingLineup');
const { parseArgs, updateReport } = require('./leagueBlackHorseIndex');

function validateNumbers(players, label) {
  const seen = new Set();
  for (const { number } of players) {
    if (number === null) continue;
    if (!Number.isSafeInteger(number) || number <= 0) throw new Error(label + '球衣号缺失或无效');
    if (seen.has(number)) throw new Error(label + '球衣号重复：' + number);
    seen.add(number);
  }
}

function readSide($, side, teamId) {
  const label = side === 'home' ? '主队' : '客队';
  const href = $('.' + side + ' a').first().attr('href');
  if (href?.match(/\/(\d+)\.html/)?.[1] !== String(teamId)) {
    throw new Error(label + '球探球队序号与赛程不符或详情页尚未公布');
  }
  const title = $('.content .title .homeN').length
    ? $('.content .title .' + side + 'N')
    : $('#matchBox2>.teamNames .' + side);
  const formation = title.text().match(/\b\d(?:-\d){2,4}\b/)?.[0];
  const positions = FORMATION_MAPPINGS[formation?.replaceAll('-', '')];
  if (!positions) throw new Error(label + '阵型未公布或无法识别：' + title.text().trim());

  function players(selector, numberSelector) {
    return $('#matchBox2 ' + selector).toArray().map((node) => {
      const raw = $(node).find(numberSelector).first().text().trim();
      const name = $(node).find('.name a').first().text().trim();
      if (!raw && name) return { number: null, name };
      if (!/^\d+$/.test(raw)) throw new Error(label + '球衣号缺失或无效：' + raw);
      return { number: Number(raw), name };
    });
  }

  const starting = players('.plays .' + side + ' .playBox .play', '.headicon .num, span i');
  const subs = players('.backupPlay .' + side + ' .play', '.name i');
  if (starting.length !== 11) throw new Error(label + '首发应为11人，实际' + starting.length + '人');
  if (!subs.length) throw new Error(label + '替补名单未公布');
  validateNumbers([...starting, ...subs], label);
  // 球探客队从前锋排到门将，报告双方统一从门将开始。
  if (side === 'guest') starting.reverse();
  return { formation, positions, starting, subs };
}

async function fetchLineups(match) {
  // 与 analyze:club-domestic 共用详情页地址，一次请求读取同一时刻的双方名单。
  const { data } = await axios.get('http://bf.titan007.com/detail/' + match.matchId + 'cn.htm', {
    timeout: 10000,
    headers: { Referer: 'http://bf.titan007.com/', 'Cache-Control': 'no-cache' },
  });
  const $ = cheerio.load(data);
  // 预计阵容也有 11 个首发节点，且替补区域可能实际列的是伤病球员。
  if (!$('#matchBox2').prev().text().trim().startsWith('首发阵容')) {
    throw new Error('球探尚未公布首发阵容或页面无法识别，未更新报告');
  }
  return { home: readSide($, 'home', match.homeId), away: readSide($, 'guest', match.awayId) };
}

function readPlayers(section, label) {
  if (!section) throw new Error('缺少' + label);
  const players = [];
  // 号码可缺省，排除阵型标题和位置分组，避免将它们计为球员。
  const pattern = /(?:^|[：、，/])[ \t]*((?:(\d+)-)?([^#()：、，/\r\n]+)\(([^()\n]*)\))(?!：)/gm;
  for (const [, detail, number, name, info] of section.matchAll(pattern)) {
    players.push({ number: number === undefined ? null : Number(number), name, detail, fields: info.split('，') });
  }
  validateNumbers(players, label);
  return players;
}

function formatPlayer(player, roster, position) {
  if (player.number === null) return { number: null, detail: player.name };
  const profile = roster.get(player.number);
  if (!profile) {
    if (!player.name) return { number: player.number, detail: player.number + '号' };
    return { number: player.number, detail: player.number + '-' + player.name };
  }
  if (!position) return profile;

  // 首发显示实际阵型位置，和预测首发一样省略国籍，只取已有的统计、评分、年龄及身价。
  const stats = profile.fields.filter((field) => /^\d+(?:场|首发|球|助)/.test(field));
  const details = profile.fields.filter((field) => /^\d+(?:\.\d+)?(?:岁|万|亿)?$/.test(field));
  const info = [...stats, position, ...details].join('，');
  return { number: player.number, detail: player.number + '-' + profile.name + '(' + info + ')' };
}

function formatBench(subs) {
  const groups = new Map(['门将', '后卫', '中场', '前锋', '其他'].map((key) => [key, []]));
  for (const player of subs) {
    const code = player.fields?.find((field) => KNOWN_POSITION_CODES.has(field));
    let group = '其他';
    if (code === 'GK') group = '门将';
    else if (code?.endsWith('B')) group = '后卫';
    else if (code?.endsWith('M')) group = '中场';
    else if (['ST', 'CF', 'LW', 'RW'].includes(code)) group = '前锋';
    groups.get(group).push(player.detail);
  }
  const lines = ['### 实际替补（' + subs.length + '人）：'];
  for (const [label, players] of groups) {
    if (players.length) lines.push(label + '：' + players.join('、'));
  }
  return lines.join('\n');
}

function compare(label, predicted, actual, involved) {
  // 无号球员保留在名单中，不参与号码匹配或替换统计。
  const only = (left, right) => left.filter((p) => p.number !== null && !right.some((q) => q.number === p.number));
  const missing = only(predicted, actual);
  const added = only(actual, predicted);
  // 不根据名单顺序推断谁替换了谁，跨首发和替补的同一号码只计一人。
  const count = Math.min(missing.length, added.length);
  const delta = added.length - missing.length;
  let title = label + '替换 ' + count + ' 处';
  if (delta > 0) title += '，额外新增 ' + delta + ' 人';
  if (delta < 0) title += '，额外减少 ' + -delta + ' 人';
  const lines = ['**' + title + '**'];
  for (const [source, players] of [['预测', predicted], ['实际', actual]]) {
    const unnumbered = players.filter((p) => p.number === null);
    if (unnumbered.length) lines.push('- ' + source + '无球衣号，无法按号比对：' + unnumbered.map((p) => p.detail).join('、'));
  }
  for (const [prefix, players] of [['预测有、实际无', missing], ['实际有、预测无', added]]) {
    if (!players.length) continue;
    players.forEach((player) => involved.add(player.number));
    lines.push('- ' + prefix + '：' + players.map((p) => p.detail).join('、'));
  }
  return lines.join('\n');
}

function buildSide(team, actual) {
  const { sections, name } = team;
  const profiles = readPlayers(sections.roster, name + '大名单');
  const roster = new Map(profiles.filter((p) => p.number !== null).map((p) => [p.number, p]));
  const predicted = readPlayers(sections.predictedLineup, name + '预测首发');
  const bench = readPlayers(sections.predictedSubstitutes, name + '预测替补');
  if (!predicted.length || !bench.length) {
    throw new Error(name + '预测首发或替补名单不完整');
  }
  validateNumbers([...predicted, ...bench], name + '预测名单');
  // 手工回写允许人数与标题不符，按正文中的球衣号比对。
  const expected = sections.predictedSubstitutes.match(/[（(]\s*(\d+)\s*人\s*[）)]/)?.[1];
  if (predicted.length !== 11) console.warn(`警告：${name}预测首发有${predicted.length}人，按正文比对`);
  if (expected !== undefined && bench.length !== Number(expected)) {
    console.warn(`警告：${name}预测替补标题为${expected}人，实际${bench.length}人，按正文比对`);
  }

  const { formation, positions } = actual;
  const starters = actual.starting.map((p, i) => formatPlayer(p, roster, positions[i]));
  const subs = actual.subs.map((p) => formatPlayer(p, roster));
  const rows = [];
  let index = 0;
  for (const size of [1, ...formation.split('-').map(Number)]) {
    rows.push(starters.slice(index, index + size).map((p) => p.detail).join('，'));
    index += size;
  }
  const involved = new Set();
  const summary = [
    compare('首发', predicted, starters, involved),
    compare('替补', bench, subs, involved),
    '**共涉及 ' + involved.size + ' 名球员。**',
  ].join('\n\n');
  return { lineup: '### 实际首发(' + formation + ')：\n' + rows.join('/'), substitutes: formatBench(subs), summary };
}

async function main(args) {
  const options = parseArgs(args);
  const match = resolveMatchInCompetition(config.activeCupKey, options.team, options['match-time']);
  const context = reportContext(match);
  const actual = await fetchLineups(match);
  updateReport(context, (report) => {
    report.actualLineups = {
      home: buildSide(report.homeTeam, actual.home),
      away: buildSide(report.awayTeam, actual.away),
    };
  });
  console.log('已更新双方实际阵容与预测对比：' + context.markdownPath);
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { main, fetchLineups, buildSide };
