'use strict';

const { collectRound } = require('./reportRounds');

const lines = new Map([[0, '平手'], [1, '主让一球'], [-1, '主受让一球']]);
const rules = [
  ['①', 0, '不胜', '不胜'],
  ['②', 1, '不胜', '连胜'],
  ['③', -1, '不败', '不胜'],
  ['④', 0, '连胜', '连胜'],
  ['⑤', 1, '连胜', '不胜'],
  ['⑥', -1, '连败', '连胜'],
];
const outcomes = { 不胜: '平负', 不败: '胜平', 连胜: '胜', 连败: '负' };

function recent(matches, isHome) {
  const results = [];
  if (!Array.isArray(matches)) return results;
  // 球探按时间倒序提供各项赛事。无法判断场地或比分时不能跨过断点拼接纪录。
  for (const match of matches) {
    if (typeof match?.isHome !== 'boolean') break;
    if (match.isHome !== isHome) continue;
    const score = /^(\d+)-(\d+)$/.exec(match.score);
    if (!score) break;
    const difference = (Number(score[1]) - Number(score[2])) * (isHome ? 1 : -1);
    if (difference === 0) results.push('平');
    else results.push(difference > 0 ? '胜' : '负');
  }
  return results;
}

function streak(results, type) {
  const stop = results.findIndex((result) => !outcomes[type].includes(result));
  const length = stop === -1 ? results.length : stop;
  if (length < 3) return;
  const prefix = stop === -1 ? '至少' : '';
  return `${prefix}${length} 场${type}`;
}

function recordMatch(report, context, matches, missing) {
  const companies = report.asianOdds?.companies;
  const crown = Array.isArray(companies) ? companies.filter((item) => item?.name === 'Crown' && item.companyId === '3') : undefined;
  if (crown?.length !== 1 || !Number.isFinite(crown[0].initial?.line)) {
    missing.push({ ...context, reason: '缺少唯一有效的 Crown 亚盘初盘' });
    return;
  }
  const line = crown[0].initial.line;
  if (!lines.has(line)) return;
  const home = recent(report.matchStatistics?.homeTeamMatches, true);
  const away = recent(report.matchStatistics?.awayTeamMatches, false);
  const hits = [];
  const directions = new Set();
  const homeRuns = [];
  const awayRuns = [];
  for (const [id, handicap, homeType, awayType] of rules) {
    if (handicap !== line) continue;
    const homeRun = streak(home, homeType);
    const awayRun = streak(away, awayType);
    // 反向策略：支持战绩弱的一方，看淡连胜或不败的一方。两侧独立判断，避免覆盖冲突信号。
    if (homeRun) {
      homeRuns.push(homeRun);
      directions.add(['连胜', '不败'].includes(homeType) ? 'away' : 'home');
    }
    if (awayRun) {
      awayRuns.push(awayRun);
      directions.add(['连胜', '不败'].includes(awayType) ? 'home' : 'away');
    }
    if (homeRun || awayRun) hits.push(id);
  }
  // 任意一方满足即可入选，另一方资料不足仍单独注明。
  for (const [side, results] of [['主队主场', home], ['客队客场', away]]) {
    if (results.length < 3) missing.push({ ...context, reason: `${side}可核实的连续战绩不足 3 场` });
  }
  if (hits.length) {
    matches.push({ ...context, line, hits, directions: [...directions], homeForm: describe(home, homeRuns), awayForm: describe(away, awayRuns) });
  }
}

function describe(results, runs) {
  if (results.length < 3) return '资料不足';
  return [results.slice(0, 3).join(''), ...runs].join(' · ');
}

function specificPlate(targets) {
  const matches = [];
  const missing = [];
  const rounds = targets.map((target) => collectRound(target, matches, missing, { recordMatch }));
  return { rounds, matches, missing };
}

function label(item) {
  const round = item.stage === undefined ? `第 ${item.round} 轮` : item.stage;
  return `${item.leagueName} ${round}`;
}

function renderPlate({ rounds, matches, missing }) {
  const output = ['# Crown 亚盘初盘与主客场战绩筛选', '', `共命中 **${matches.length}** 场。各项赛事按场地分别统计，近三场从近到远排列。`, ''];
  for (const item of rounds) {
    const expected = item.expectedMatches === null ? '未知' : item.expectedMatches;
    output.push(`- ${label(item)} · 已读取 ${item.availableMatches}/${expected} 场`);
  }
  output.push('', '## 命中比赛', '');
  if (!matches.length) output.push('没有符合条件的比赛。');
  else {
    output.push('| 赛事与轮次 | 对阵 | Crown 初盘 | 主队主场 | 客队客场 | 命中规则 | 反向投注 |', '| --- | --- | --- | --- | --- | --- | --- |');
    for (const item of matches) {
      const [side] = item.directions;
      const handicap = side === 'home' ? -item.line : item.line;
      const pick = item.directions.length > 1 ? '方向冲突，跳过' : `${item[side]} ${handicap > 0 ? '+' : ''}${handicap}`;
      output.push(`| ${label(item)} | ${item.home} vs ${item.away} | ${lines.get(item.line)} | ${item.homeForm} | ${item.awayForm} | ${item.hits.join('、')} | **${pick}** |`);
    }
  }
  output.push('', '## 筛选规则', '', '「大热必死」反向策略适用于全部六条规则。连胜或不败选对手，不胜或连败选本队。方向冲突则跳过。盘口按 Crown 初盘标注，战绩仅用于推测热度。', '', '以下战绩均要求最近连续至少 3 场。', '');
  for (const [id, line, home, away] of rules) {
    output.push(`- ${id} ${lines.get(line)}，主队主场${home}或客队客场${away}`);
  }
  output.push('', '## 缺失项', '');
  if (!missing.length) output.push('无缺失项。');
  for (const item of missing) {
    const fixture = item.home ? `${item.home} vs ${item.away}` : item.matchId;
    output.push('- ' + [label(item), fixture, item.file, item.reason].filter(Boolean).join(' · '));
  }
  return output.join('\n') + '\n';
}

module.exports = { specificPlate, renderPlate, recordMatch };
