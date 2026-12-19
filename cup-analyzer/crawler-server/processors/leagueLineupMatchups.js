'use strict';

const config = require('../config');
const { resolveMatchInLeague, resolveMatchInCompetition, reportContext } = require('../utils/reportMatchResolver');
const { supportsCupPlayerReports } = require('../utils/cupDomesticLeagueReport');
const { parseArgs, getReportContext, updateReport } = require('./leagueBlackHorseIndex');

const striker = ['ST', 'CF'];
const centreBack = ['CB', 'RCB', 'LCB'];
const leftWing = ['LW', 'LM'];
const rightWing = ['RW', 'RM'];
const leftBack = ['LB', 'LWB'];
const rightBack = ['RB', 'RWB'];
const attack = ['CAM', 'RAM', 'LAM'];
const holding = ['CDM', 'LDM', 'RDM', 'CM'];
const midfield = [...holding, ...attack];

function starters(team, cup) {
  const { roster, predictedLineup } = team.sections;
  const details = new Map();
  // 杯赛只从已生成的国内联赛对比中取资料，同一人会出现在多个指标中。
  const source = cup
    ? [...new Set(team.playerComparison.flatMap((group) => group.players.map((p) => p.detail)))].join('\n')
    : roster;
  for (const [detail, number] of source.matchAll(/(\d+)-[^()\n]+\([^()\n]*\)/g)) {
    if (details.has(number)) throw new Error(team.name + '大名单号码重复：' + number);
    details.set(number, detail);
  }
  // 按队内号码补全资料，位置和顺序来自预测首发，不按阵型分隔符推断。
  const players = [];
  const seen = new Set();
  for (const [, number, info] of predictedLineup.matchAll(/(\d+)-[^()\n]+\(([^()\n]*)\)/g)) {
    const position = info.split('，').find((part) => /^[A-Z]{2,3}$/.test(part));
    if (cup && position === 'GK') continue;
    if (cup && !details.has(number)) {
      console.warn(team.name + '国内联赛大名单缺少号码：' + number);
      continue;
    }
    if (!position || seen.has(number) || !details.has(number)) {
      throw new Error(team.name + '预测首发位置或球衣号异常：' + number);
    }
    seen.add(number);
    if (position !== 'GK') players.push({ position, detail: details.get(number) });
  }
  if (!seen.size && !cup) throw new Error(team.name + '缺少预测首发');
  return players;
}

function buildMatchups(report) {
  const cup = supportsCupPlayerReports(report.leagueSlug);
  if (cup && [report.homeTeam, report.awayTeam].some((team) =>
    !team.playerComparisonSource || !team.playerComparison?.length || !team.sections.predictedLineup)) return [];
  const home = starters(report.homeTeam, cup);
  const away = starters(report.awayTeam, cup);
  const select = (players, codes) => players.filter((p) => codes.includes(p.position)).map((p) => p.detail);
  const pair = (a, b) => ({
    title: '主队' + a.join('、') + '对客队' + b.join('、'),
    home: select(home, a),
    away: select(away, b),
  });
  const complete = (group) => group.home.length > 0 && group.away.length > 0;

  // 每侧独立判断，合并组占原进攻组的位置，防守组不再重复输出。
  function flank(wing, back, oppositeWing, oppositeBack) {
    const forward = pair(wing, oppositeBack);
    const reverse = pair(back, oppositeWing);
    if (complete(forward) && complete(reverse)) return { forward, reverse };
    return { forward: pair([...wing, ...back], [...oppositeWing, ...oppositeBack]) };
  }

  const left = flank(leftWing, leftBack, rightWing, rightBack);
  const right = flank(rightWing, rightBack, leftWing, leftBack);
  const bothHaveAttack = select(home, attack).length && select(away, attack).length;
  const middle = bothHaveAttack ? [pair(attack, holding), pair(holding, attack)] : [pair(midfield, midfield)];
  return [
    pair(striker, centreBack), left.forward, right.forward, ...middle,
    left.reverse, right.reverse, pair(centreBack, striker),
  ].filter((group) => group && complete(group));
}

function updateMatchups(report) {
  const groups = buildMatchups(report);
  if (groups.length) report.lineupMatchups = groups;
  else delete report.lineupMatchups;
}

function main(args) {
  const options = parseArgs(args);
  const cup = supportsCupPlayerReports(config.activeCupKey);
  const resolve = cup ? resolveMatchInCompetition : resolveMatchInLeague;
  const match = resolve(config.activeCupKey, options.team, options['match-time']);
  const context = cup ? reportContext(match) : getReportContext(match);
  updateReport(context, updateMatchups);
  console.log('已更新双方预测首发对位：' + context.markdownPath);
}

if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { buildMatchups, updateMatchups, main };
