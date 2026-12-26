'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { cups } = require('../../../crawler-server/config');
const { loadContext, readMatches } = require('../../../analysis-cli/src/sources');
const { normalize } = require('../../../analysis-cli/src/normalizers');

// 安全边际阈值：盘口与合理让球偏差不足 0.25 球时不投
const MARGIN_MIN = 0.25;
const EPS = 1e-9;

// ---------------------------------------------------------------- 通用纯函数

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function round(value, digits = 2) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Number(value.toFixed(digits));
}

/** 亚盘让球拆分为 1-2 个可独立结算的盘口（0.25 → [0, 0.5]）。 */
function quarterLines(line) {
  if (!Number.isFinite(line) || !Number.isSafeInteger(line * 4)) throw new Error(`非法亚盘让球：${line}`);
  if (Number.isInteger(line * 2)) return [line];
  return [Math.floor(line * 2) / 2, Math.ceil(line * 2) / 2];
}

/** 从己方视角结算亚盘：1 赢盘、0 走盘、-1 输盘（半赢归赢、半输归输）。 */
function settleLine(homeGoals, awayGoals, line, side) {
  let results = quarterLines(line).map((item) => Math.sign(homeGoals - awayGoals - item));
  if (side === 'away') results = results.map((item) => -item);
  return Math.sign(results.reduce((sum, item) => sum + item, 0));
}

/** 让球数字 → 中文展示（0 → 平手；0.25 → 让0/0.5）。 */
function formatHandicap(value) {
  if (value === 0) return '平手';
  const sign = value > 0 ? '让' : '受让';
  const abs = Math.abs(value);
  const low = Math.floor(abs * 2) / 2;
  const high = Math.ceil(abs * 2) / 2;
  return low === high ? `${sign}${low}` : `${sign}${low}/${high}`;
}

/** 尾部 n 场均值（含当前场）。 */
function avgAt(list, n, pick) {
  const sample = list.slice(Math.max(0, list.length - Math.max(1, n)));
  const values = sample.map(pick).filter((value) => typeof value === 'number' && Number.isFinite(value));
  if (!values.length) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** 第 index 场之前的 n 场均值（不含当前场，供赛前估值使用）。 */
function avgBefore(list, index, n, pick) {
  const sample = list.slice(Math.max(0, index - Math.max(1, n)), index);
  const values = sample.map(pick).filter((value) => typeof value === 'number' && Number.isFinite(value));
  if (!values.length) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** 尾部 n 场计数（胜负平分类）。 */
function tallyLast(list, n, pick) {
  const sample = list.slice(Math.max(0, list.length - Math.max(1, n)));
  const tally = { w: 0, d: 0, l: 0 };
  for (const item of sample) tally[pick(item)] += 1;
  return tally;
}

/** 每场往前滚动均值序列（窗口内样本不足时使用已有样本）。 */
function rolling(list, n, pick) {
  return list.map((_, index) => {
    const sample = list.slice(Math.max(0, index - n + 1), index + 1);
    const values = sample.map(pick).filter((value) => typeof value === 'number' && Number.isFinite(value));
    if (!values.length) return null;
    return values.reduce((sum, value) => sum + value, 0) / values.length;
  });
}

/** 升序分数排名（同分并列，rank 1..total）。 */
function percentileRank(rank, total) {
  if (!total) return 50;
  return 100 - ((rank - 1) * 100) / total;
}

/**
 * 格雷厄姆数足球版 = sqrt(22.5 × 进攻产出 × 防守底蕴)。
 * 进攻产出（EPS 类比）= 场均进球 + 场均 xG；
 * 防守底蕴（BVPS 类比）= 3.5 - (场均失球 + 场均 xGA)，下限 0.2（对应“净资产极薄”）。
 */
function grahamNumber(attack, defense) {
  if (!Number.isFinite(attack) || !Number.isFinite(defense) || attack <= 0 || defense <= 0) return null;
  return Math.sqrt(22.5 * attack * Math.max(0.2, defense));
}

/** 近 n 场赢盘率（走盘计入分母，不视为赢）。 */
function coverRate(series, n) {
  const sample = series.slice(Math.max(0, series.length - Math.max(1, n)));
  if (!sample.length) return null;
  const wins = sample.filter((item) => item.settle === 1).length;
  return (wins / sample.length) * 100;
}

/** 马克斯“四季”规则分类。 */
function classifyMarksSeason(input) {
  const { rsi10, macdCross, last5, prev5 } = input;
  const wins5 = last5.filter((r) => r === 'W').length;
  const losses5 = last5.filter((r) => r === 'L').length;
  const ppg5 = last5.length ? (wins5 * 3 + last5.filter((r) => r === 'D').length) / last5.length : 0;
  const winsPrev5 = prev5.filter((r) => r === 'W').length;
  const lossesPrev5 = prev5.filter((r) => r === 'L').length;
  const ppgPrev5 = prev5.length ? (winsPrev5 * 3 + prev5.filter((r) => r === 'D').length) / prev5.length : 0;
  const last2Wins = last5.slice(-2).filter((r) => r === 'W').length;
  if ((rsi10 >= 70 && ppg5 >= 2) || wins5 >= 4) {
    return { code: 'summer', name: '夏 · 过热期', tone: 'danger', desc: '连胜且盘路火爆，市场情绪高温，警惕“大热必死”。' };
  }
  if (rsi10 <= 20 || losses5 >= 3) {
    return { code: 'winter', name: '冬 · 过冷期', tone: 'good', desc: '连败或盘路极差，市场情绪冰点，关注均值回归机会。' };
  }
  if (ppgPrev5 >= 2 && ppg5 <= 1) {
    return { code: 'autumn', name: '秋 · 降温期', tone: 'warn', desc: '由热转冷：连胜势头已断，钟摆开始回摆。' };
  }
  if (last2Wins === 0 && winsPrev5 >= 2) {
    return { code: 'autumn', name: '秋 · 降温期', tone: 'warn', desc: '近期连胜中断，市场仍按惯性定价，盘口可能滞后。' };
  }
  if (macdCross === 'golden' || (rsi10 <= 40 && ppg5 >= 1.4)) {
    return { code: 'spring', name: '春 · 复苏期', tone: 'good', desc: '状态回升且市场尚未过热，观察并等待安全边际。' };
  }
  return { code: 'neutral', name: '平稳期', tone: 'neutral', desc: '情绪与状态均处正常区间，按估值与趋势框架判断。' };
}

/** 道氏“量价关系”分类（把场均得分当价格、xG 当成交量）。 */
function classifyDowVolume(ppgUp, xgUp) {
  if (ppgUp && xgUp) return { code: 'healthy', name: '量价齐升（上涨放量）', tone: 'good', desc: '状态真的好，趋势健康，顺势跟随。' };
  if (ppgUp && !xgUp) return { code: 'fake', name: '上涨缩量（状态虚高）', tone: 'warn', desc: '连胜但 xG 不支持，连胜可能撑不住，不追。' };
  if (!ppgUp && !xgUp) return { code: 'bad', name: '下跌放量（真的烂）', tone: 'danger', desc: '结果与过程双差，还没见底，回避上盘。' };
  return { code: 'lucky', name: '下跌缩量（运气差）', tone: 'good', desc: '输球但 xG 不差，只是运气差，状态将要恢复。' };
}

/** 道氏次要趋势分类。 */
function classifyDowSecondary(results8) {
  const last2 = results8.slice(-2);
  const window4 = results8.slice(-6, -2);
  const win = (r) => r === 'W';
  const loss = (r) => r === 'L';
  if (last2.every(win)) return { code: 'streak', name: '连胜期', desc: '处于连胜通道，结合马克斯思维警惕末段过热。' };
  if (window4.filter(win).length >= 2 && !last2.some(win)) return { code: 'pullback', name: '回调期', desc: '连胜后的正常休整，若大趋势未变则关注回调末段机会。' };
  if (last2.every(loss)) return { code: 'slump', name: '连败期', desc: '状态下行，偶尔反弹别当反转。' };
  if (window4.filter(loss).length >= 2 && last2.some(win)) return { code: 'rebound', name: '反弹期', desc: '连败后的回升，需过程数据确认是否真反转。' };
  return { code: 'flat', name: '平稳期', desc: '胜负交错，不确定性较大。' };
}

/**
 * 艾略特波浪规则化计数：以 3 场滚动场均得分为状态曲线，
 * 用趋势拐点（上升转下降=峰、下降转上升=谷）切分为推动浪（1/3/5）与调整浪（A/B/C），
 * 并用滚动 xG 验证。相邻拐点之间至少相隔 2 场，避免单场噪音。
 */
function labelWaves(series, xgSeries, rounds) {
  const s = rolling(series, 3, (item) => item.points);
  const x = rolling(xgSeries, 3, (item) => item.xg);
  const len = s.length;
  if (len < 4) return { waves: [], confidence: '低', current: null, violations: [], hint: '样本不足 4 场，无法进行波浪计数。' };
  const turns = [];
  let trend = 0;
  for (let i = 1; i < len; i += 1) {
    const a = s[i - 1];
    const b = s[i];
    if (a === null || b === null) continue;
    const delta = b - a;
    if (Math.abs(delta) < EPS) continue;
    const dir = delta > 0 ? 1 : -1;
    if (trend === 0) {
      trend = dir;
      continue;
    }
    if (dir !== trend) {
      turns.push({ index: i - 1, type: trend === 1 ? 'peak' : 'trough' });
      trend = dir;
    }
  }
  // 补起始拐点：赛季从高位回落 → 起始段是顶部平台（补峰）；
  // 赛季从低位回升 → 起始段是谷底（补谷），避免首个波段方向判断失真。
  if (turns.length && turns[0].type === 'trough') {
    const end = turns[0].index;
    let maxIndex = 0;
    for (let i = 0; i <= end; i += 1) {
      if (s[i] !== null && (s[maxIndex] === null || s[i] >= s[maxIndex] - EPS)) maxIndex = i;
    }
    if (maxIndex > 0) turns.unshift({ index: maxIndex, type: 'peak' });
  } else if (turns.length && turns[0].type === 'peak') {
    const end = turns[0].index;
    let minIndex = 0;
    for (let i = 0; i <= end; i += 1) {
      if (s[i] !== null && (s[minIndex] === null || s[i] <= s[minIndex] + EPS)) minIndex = i;
    }
    if (minIndex > 0) turns.unshift({ index: minIndex, type: 'trough' });
  }
  const extremes = [];
  for (const turn of turns) {
    const last = extremes[extremes.length - 1];
    if (!last) {
      extremes.push(turn);
      continue;
    }
    if (last.type === turn.type) {
      if ((turn.type === 'peak' && s[turn.index] >= s[last.index] - EPS) || (turn.type === 'trough' && s[turn.index] <= s[last.index] + EPS)) {
        extremes[extremes.length - 1] = turn;
      }
      continue;
    }
    if (turn.index - last.index >= 2) extremes.push(turn);
  }
  const bounds = [0];
  for (const extreme of extremes) {
    if (extreme.index - bounds[bounds.length - 1] >= 2) bounds.push(extreme.index);
  }
  if (len - 1 - bounds[bounds.length - 1] < 2 && bounds.length > 1) bounds.pop();
  if (bounds[bounds.length - 1] !== len - 1) bounds.push(len - 1);
  const waves = [];
  const singleDown = bounds.length === 2 && s[bounds[1]] !== null && s[bounds[0]] !== null && s[bounds[1]] < s[bounds[0]] - EPS;
  // 波浪标注状态机：推动浪（1→2→3→4→5）进行中的回调标 2/4，
  // 浪5 完成后进入 A-B-C 调整，浪C 结束回到新周期浪1。
  let mode = singleDown ? 'correction' : 'impulse';
  let nextUp = 1;
  let downLabel = null;
  let correctionStage = singleDown ? 2 : 0;
  for (let k = 0; k < bounds.length - 1; k += 1) {
    const from = bounds[k];
    const to = bounds[k + 1];
    const start = s[from];
    const end = s[to];
    const direction = end > start - EPS ? 'up' : 'down';
    let label;
    if (direction === 'up') {
      if (mode === 'correction') {
        if (correctionStage === 1) {
          label = '浪B';
          correctionStage = 2;
        } else {
          label = '浪1';
          mode = 'impulse';
          nextUp = 3;
          downLabel = '2';
          correctionStage = 0;
        }
      } else if (nextUp === null) {
        label = '浪1';
        nextUp = 3;
        downLabel = '2';
      } else {
        label = `浪${nextUp}`;
        if (nextUp === 1) {
          nextUp = 3;
          downLabel = '2';
        } else if (nextUp === 3) {
          nextUp = 5;
          downLabel = '4';
        } else {
          nextUp = null;
          downLabel = null;
          mode = 'correction';
          correctionStage = 0;
        }
      }
    } else if (mode === 'impulse') {
      if (downLabel) {
        label = `浪${downLabel}`;
        downLabel = null;
      } else {
        label = '浪A';
        mode = 'correction';
        correctionStage = 1;
      }
    } else if (correctionStage === 2) {
      label = '浪C';
      mode = 'impulse';
      nextUp = 1;
      downLabel = null;
      correctionStage = 0;
    } else if (correctionStage === 0) {
      label = '浪A';
      correctionStage = 1;
    } else {
      label = '浪C';
      mode = 'impulse';
      nextUp = 1;
      downLabel = null;
      correctionStage = 0;
    }
    const seg = series.slice(from, to + 1);
    const wins = seg.filter((item) => item.points === 3).length;
    const draws = seg.filter((item) => item.points === 1).length;
    const losses = seg.filter((item) => item.points === 0).length;
    const xgValues = x.slice(from, to + 1).filter((value) => value !== null);
    const xgAvg = xgValues.length ? xgValues.reduce((a, b) => a + b, 0) / xgValues.length : null;
    waves.push({
      label,
      from: rounds[from],
      to: rounds[to],
      matches: seg.length,
      record: `${wins}胜${draws}平${losses}负`,
      ppg: round((wins * 3 + draws) / seg.length),
      xg: round(xgAvg),
      direction,
    });
  }
  const violations = [];
  const impulseWaves = waves.filter((wave) => ['浪1', '浪3', '浪5'].includes(wave.label) && wave.direction === 'up');
  const wave1 = waves.find((wave) => wave.label === '浪1');
  const wave2 = waves.find((wave) => wave.label === '浪2');
  const wave3 = waves.find((wave) => wave.label === '浪3');
  const wave4 = waves.find((wave) => wave.label === '浪4');
  const wave5 = waves.find((wave) => wave.label === '浪5');
  const boundsFull = bounds;
  if (wave1 && wave2) {
    const wave1Index = waves.indexOf(wave1);
    // 浪1 从赛季开幕起步时没有“上升前”基线，不检验铁律一。
    if (wave1Index > 0) {
      const wave1Start = s[boundsFull[wave1Index]];
      const wave2Index = waves.indexOf(wave2);
      const end2 = s[boundsFull[wave2Index + 1]];
      if (wave1Start !== null && end2 !== null && end2 < wave1Start - EPS) violations.push('铁律一：浪2 回调低点低于浪1 起点，趋势可能已反转。');
    }
  }
  if (wave3 && impulseWaves.length >= 2) {
    const others = impulseWaves.filter((wave) => wave !== wave3);
    if (others.some((wave) => wave.matches > wave3.matches)) violations.push('铁律二：浪3 不是最长的推动浪，计数可信度下降。');
  }
  if (wave1 && wave4) {
    const wave1Index = waves.indexOf(wave1);
    const wave4Index = waves.indexOf(wave4);
    const wave1Max = Math.max(...s.slice(boundsFull[wave1Index], boundsFull[wave1Index + 1] + 1).filter((v) => v !== null));
    const end4 = s[boundsFull[wave4Index + 1]];
    if (end4 !== null && end4 < wave1Max - EPS) violations.push('铁律三：浪4 休整低点落入浪1 区间，可能已进入调整浪。');
  }
  if (wave3 && wave5 && wave3.xg !== null && wave5.xg !== null && wave5.xg < wave3.xg - 0.1) {
    violations.push('量价背离：浪5 场均 xG 低于浪3，末浪特征，不要追。');
  }
  let confidence = '中';
  if (impulseWaves.length >= 2 && waves.length >= 3 && violations.length === 0) confidence = '高';
  if (waves.length <= 1 || violations.length >= 2) confidence = '低';
  const current = waves[waves.length - 1];
  const hints = {
    浪1: '触底反弹初期，市场不信任、盘口浅，是最佳买入点但难识别，需过程数据确认。',
    浪2: '回调段，市场过度恐慌，过程数据支持时是第二好的买入点。',
    浪3: '主升浪：量价齐升，盘口逐步加深，顺势跟随的主战场。',
    浪4: '正常休整，盘口小幅回调，可小仓位顺势，勿重仓。',
    浪5: '末浪：还在赢但过程数据衰退，盘口推到最深，不要追。',
    浪A: '开始输球但市场当意外，盘口未调，上盘性价比已差。',
    浪B: '反弹陷阱：诱多反弹，数据无实质改善，不追。',
    浪C: '真正低谷，盘口大幅调浅，下一周期的浪1 即将到来，开始关注。',
  };
  const nextHints = {
    浪4: '若随后重拾连胜但 xG 不创新高，警惕浪5 末浪（量价背离），不要追。',
    浪5: '警惕浪5→浪A 转折：连续不胜或 xG 骤降即确认进入调整浪。',
    浪C: '关注浪C 末段：xG 回升、射门增多时，新周期的浪1 买入机会出现。',
  };
  return {
    waves,
    confidence,
    current: current ? current.label : null,
    violations,
    hint: current ? (hints[current.label] ?? '按当前波段方向顺势操作，等待明确转折信号。') : '',
    nextHint: current ? (nextHints[current.label] ?? '') : '',
  };
}

/** 简单指数移动平均的末值（EMA，period 期）。 */
function emaLast(values, period) {
  if (!values.length) return null;
  const k = 2 / (period + 1);
  let ema = values[0];
  for (let i = 1; i < values.length; i += 1) ema = values[i] * k + ema * (1 - k);
  return ema;
}

/** 布林带（近 n 场进球）。 */
function bollinger(goals, n) {
  const sample = goals.slice(Math.max(0, goals.length - Math.max(3, n))).filter((v) => Number.isFinite(v));
  if (sample.length < 3) return null;
  const mean = sample.reduce((a, b) => a + b, 0) / sample.length;
  const variance = sample.reduce((sum, v) => sum + (v - mean) ** 2, 0) / sample.length;
  const std = Math.sqrt(variance);
  const last = goals[goals.length - 1];
  let position = '正常';
  if (std > 0) {
    const z = (last - mean) / std;
    if (z > 1) position = '偏高';
    else if (z < -1) position = '偏低';
  }
  let squeeze = '平稳';
  if (sample.length >= 10) {
    const half = Math.floor(sample.length / 2);
    const early = sample.slice(0, half);
    const late = sample.slice(-half);
    const width = (values) => 4 * Math.sqrt(values.reduce((sum, v) => sum + (v - values.reduce((a, b) => a + b, 0) / values.length) ** 2, 0) / values.length || 0);
    const ratio = width(late) / (width(early) || 1);
    if (ratio < 0.6) squeeze = '缩口';
    else if (ratio > 1.5) squeeze = '开口';
  }
  return { mid: round(mean), up: round(mean + 2 * std), down: round(Math.max(0, mean - 2 * std)), last: round(last), position, squeeze };
}

/** ATR（近 n 场 |实际进球差 - 盘口让球| 均值）。 */
function atr(series, n) {
  const sample = series.slice(Math.max(0, series.length - Math.max(1, n))).filter((item) => item.line !== null);
  if (!sample.length) return null;
  return sample.reduce((sum, item) => sum + Math.abs(item.gf - item.ga - item.line), 0) / sample.length;
}

// ---------------------------------------------------------------- 数据装载

function loadScheduleData(league) {
  const file = league.paths.cupScheduleData;
  const data = { jh: {} };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), data, { filename: file, timeout: 5000 });
  // 用阶段顺序表示区间，双回合分别保留比赛 ID。
  const { stageSchedule } = require('../../../crawler-server/utils/englishCup');
  return stageSchedule(league, data);
}

function rowsById(schedule) {
  const rows = new Map();
  for (const [key, list] of Object.entries(schedule.jh)) {
    if (!/^R_\d+$/.test(key) || !Array.isArray(list)) continue;
    for (const row of list) {
      if (Array.isArray(row) && Number.isInteger(row[0]) && row.length >= 13) rows.set(String(row[0]), row);
    }
  }
  return rows;
}

function loadBroadStrength() {
  const file = path.join(__dirname, '..', '球队广实排行榜.json');
  if (!fs.existsSync(file)) return null;
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const rows = new Map();
  for (const row of data.rows ?? []) {
    if (typeof row['球队'] === 'string' && Number.isFinite(row['广实排名分'])) rows.set(row['球队'], row);
  }
  return { rows };
}

const TIER_NAMES = ['第一档次', '第二档次', '第三档次', '第四档次', '第五档次'];

/**
 * 广实排名分自动分档：与 src/composables/useStrengthTiers.mjs 的算法一致。
 * 按未舍入分数升序，枚举四档、五档的连续方案，每档 3-7 队，同分不拆档；
 * 方案评分 = 边界分差之和÷正分差中位数 − 0.5×各档人数偏离平均的平方和 − 2×(档数−4)。
 */
function buildTiers(rows) {
  for (const row of rows) {
    const score = row['广实排名分'];
    if (typeof score !== 'number' || !Number.isFinite(score) || score < 1) {
      throw new Error(`${row['球队']}的广实排名分无效，无法自动分档。`);
    }
  }
  const sorted = [...rows].sort((a, b) => a['广实排名分'] - b['广实排名分'] || a['联赛排名'] - b['联赛排名']);
  const gaps = sorted.slice(1).map((row, index) => row['广实排名分'] - sorted[index]['广实排名分']);
  const positiveGaps = gaps.filter((gap) => gap > 0).sort((a, b) => a - b);
  if (!positiveGaps.length) return [];
  const middle = Math.floor(positiveGaps.length / 2);
  let median = positiveGaps[middle];
  if (positiveGaps.length % 2 === 0) median = (positiveGaps[middle - 1] + positiveGaps[middle]) / 2;
  let best = null;

  function consider(count, sizes, cuts) {
    const boundaryScore = cuts.reduce((sum, cut) => sum + gaps[cut - 1], 0) / median;
    const imbalance = sizes.reduce((sum, size) => sum + (size - sorted.length / count) ** 2, 0);
    const score = boundaryScore - 0.5 * imbalance - 2 * (count - 4);
    const candidate = { count, sizes, cuts, score };
    if (best === null || score - best.score >= EPS) {
      best = candidate;
      return;
    }
    if (Math.abs(score - best.score) >= EPS) return;
    if (count < best.count) {
      best = candidate;
      return;
    }
    if (count !== best.count) return;
    const different = cuts.findIndex((cut, index) => cut !== best.cuts[index]);
    if (different !== -1 && cuts[different] < best.cuts[different]) best = candidate;
  }

  function enumerate(count, start, sizes, cuts) {
    const remainingGroups = count - sizes.length;
    const remainingTeams = sorted.length - start;
    if (remainingTeams < remainingGroups * 3 || remainingTeams > remainingGroups * 7) return;
    if (remainingGroups === 1) {
      consider(count, [...sizes, remainingTeams], cuts);
      return;
    }
    for (let size = 3; size <= 7; size += 1) {
      const cut = start + size;
      if (cut >= sorted.length || gaps[cut - 1] === 0) continue;
      enumerate(count, cut, [...sizes, size], [...cuts, cut]);
    }
  }

  for (const count of [4, 5]) enumerate(count, 0, [], []);
  if (best === null) return [];
  let start = 0;
  return best.sizes.map((size) => {
    const teams = sorted.slice(start, start + size);
    start += size;
    return teams;
  });
}

function loadSquadAbility(context) {
  // 球队文件夹 database/team.sqlite 的球员能力快照；无法读取时不影响其他章节。
  const ability = new Map();
  let sqlite = null;
  try {
    sqlite = require('better-sqlite3');
  } catch {
    return ability;
  }
  for (const team of context.teams) {
    const directory = context.directories.get(team.id);
    if (!directory) continue;
    const file = path.join(directory, 'database', 'team.sqlite');
    if (!fs.existsSync(file)) continue;
    try {
      const db = sqlite(file, { readonly: true });
      const rows = db.prepare('SELECT person_name, ability, position FROM players').all();
      db.close();
      const values = rows.map((row) => row.ability).filter((value) => Number.isFinite(value));
      if (values.length) {
        const sorted = [...values].sort((a, b) => b - a);
        ability.set(team.id, {
          players: rows.filter((row) => Number.isFinite(row.ability)),
          avg: values.reduce((a, b) => a + b, 0) / values.length,
          top11: sorted.slice(0, 11).reduce((a, b) => a + b, 0) / Math.min(11, sorted.length),
          rest: sorted.slice(11).reduce((a, b) => a + b, 0) / Math.max(1, sorted.length - 11),
          max: sorted[0],
        });
      }
    } catch {
      // 单个球队的数据库损坏不影响整体分析。
    }
  }
  return ability;
}

// ---------------------------------------------------------------- 球队数据行

function buildTeamsData({ context, dataset, normalized, schedule, rows, broad, ability }) {
  const byMatch = new Map();
  for (const row of normalized.teamMatches) {
    if (!byMatch.has(row.matchId)) byMatch.set(row.matchId, {});
    byMatch.get(row.matchId)[row.side] = row;
  }
  const displayNames = new Map([['曼彻斯特城', '曼城'], ['曼彻斯特联', '曼联']]);
  const teams = [];
  for (const team of context.teams) {
    const list = normalized.teamMatches
      .filter((row) => row.teamId === team.id)
      .sort((a, b) => a.timestamp - b.timestamp);
    if (!list.length) continue;
    const series = list.map((row, index) => {
      const raw = rows.get(row.matchId);
      const lineup = dataset.matches.find((match) => match.id === row.matchId)?.files['lineup.json'];
      const pair = byMatch.get(row.matchId) ?? {};
      const opponent = pair[row.side === 'home' ? 'away' : 'home'];
      const gf = row.metrics.goals;
      const ga = row.metrics.goalsAgainst;
      const score = `${gf}-${ga}`;
      let line = null;
      let settle = null;
      if (raw && Number.isFinite(raw[10])) {
        line = row.side === 'home' ? raw[10] : -raw[10];
        settle = settleLine(gf, ga, line, 'home');
      }
      const starters = lineup && lineup[row.side === 'home' ? 'homeStarting' : 'guestStarting'];
      const injuries = lineup && lineup[row.side === 'home' ? 'homeInjury' : 'guestInjury'];
      const subs = lineup && lineup[row.side === 'home' ? 'homeSubs' : 'guestSubs'];
      const previous = list[index - 1];
      const restDays = previous ? Math.round((row.timestamp - previous.timestamp) / 86400000) : null;
      return {
        matchId: row.matchId,
        round: row.round,
        date: row.time.slice(0, 16),
        side: row.side,
        venue: row.side === 'home' ? '主' : '客',
        opponentId: row.opponentId,
        opponent: displayNames.get(opponent?.name) ?? opponent?.name ?? '',
        score,
        gf,
        ga,
        result: gf > ga ? 'W' : gf === ga ? 'D' : 'L',
        points: gf > ga ? 3 : gf === ga ? 1 : 0,
        xg: row.metrics.xg ?? null,
        xga: opponent?.metrics.xg ?? null,
        shots: row.metrics.shots ?? null,
        shotsAgainst: opponent?.metrics.shots ?? null,
        poss: row.metrics.averagePossession ?? null,
        corners: row.metrics.corners ?? null,
        formation: row.side === 'home' ? lineup?.homeFormation : lineup?.guestFormation,
        starters: Array.isArray(starters) ? starters.map((player) => player.id) : [],
        starterNames: Array.isArray(starters) ? starters.map((player) => player.name) : [],
        injuries: Array.isArray(injuries) ? injuries.map((player) => player) : [],
        subs: Array.isArray(subs) ? subs.map((player) => player.id) : [],
        line,
        lineText: line === null ? null : formatHandicap(line),
        settle,
        restDays,
      };
    });
    const broadRow = broad?.rows.get(team.name);
    teams.push({ team, series, broadRow, squad: ability.get(team.id) ?? null });
  }
  // 积分榜排名（赛季进行时按积分、净胜球排序）。
  const standings = [...teams]
    .map(({ team, series }) => {
      const points = series.reduce((sum, item) => sum + item.points, 0);
      const gd = series.reduce((sum, item) => sum + (item.gf - item.ga), 0);
      return { team, series, points, gd };
    })
    .sort((a, b) => b.points - a.points || b.gd - a.gd || a.team.name.localeCompare(b.team.name, 'zh-CN'));
  let rank = 0;
  let previous;
  standings.forEach((entry, index) => {
    if (index === 0 || entry.points !== previous.points || entry.gd !== previous.gd) rank = index + 1;
    previous = { points: entry.points, gd: entry.gd };
    entry.rank = rank;
  });
  const rankById = new Map(standings.map((entry) => [entry.team.id, entry.rank]));
  for (const entry of teams) entry.rank = rankById.get(entry.team.id) ?? null;
  return teams;
}

// ---------------------------------------------------------------- 各理论章节

function buildOverview(teamData) {
  const { series } = teamData;
  const tally = tallyLast(series, series.length, (item) => item.result.toLowerCase());
  const points = series.reduce((sum, item) => sum + item.points, 0);
  const played = series.length;
  const venueSplit = (side) => {
    const sample = series.filter((item) => item.side === side);
    if (!sample.length) return null;
    const wins = sample.filter((item) => item.result === 'W').length;
    const draws = sample.filter((item) => item.result === 'D').length;
    return {
      played: sample.length,
      w: wins,
      d: draws,
      l: sample.length - wins - draws,
      ppg: round((wins * 3 + draws) / sample.length),
      gfAvg: round(avgAt(sample, sample.length, (item) => item.gf)),
      gaAvg: round(avgAt(sample, sample.length, (item) => item.ga)),
      xgAvg: round(avgAt(sample, sample.length, (item) => item.xg)),
      coverRate: round(coverRate(sample, sample.length), 1),
    };
  };
  const last10 = series.slice(-10);
  const last5 = series.slice(-5);
  return {
    played,
    w: tally.w,
    d: tally.d,
    l: tally.l,
    points,
    ppg: round(points / played),
    rank: teamData.rank,
    gfAvg: round(avgAt(series, played, (item) => item.gf)),
    gaAvg: round(avgAt(series, played, (item) => item.ga)),
    xgAvg: round(avgAt(series, played, (item) => item.xg)),
    xgaAvg: round(avgAt(series, played, (item) => item.xga)),
    shotsAvg: round(avgAt(series, played, (item) => item.shots)),
    possAvg: round(avgAt(series, played, (item) => item.poss), 1),
    coverRate: round(coverRate(series, 10), 1),
    coverRateAll: round(coverRate(series, played), 1),
    winRate: round((tally.w / played) * 100, 1),
    last10: {
      w: last10.filter((item) => item.result === 'W').length,
      d: last10.filter((item) => item.result === 'D').length,
      l: last10.filter((item) => item.result === 'L').length,
      gfAvg: round(avgAt(last10, 10, (item) => item.gf)),
      gaAvg: round(avgAt(last10, 10, (item) => item.ga)),
      xgAvg: round(avgAt(last10, 10, (item) => item.xg)),
      ppg: round(last10.reduce((sum, item) => sum + item.points, 0) / last10.length),
      coverRate: round(coverRate(last10, 10), 1),
    },
    last5: {
      w: last5.filter((item) => item.result === 'W').length,
      d: last5.filter((item) => item.result === 'D').length,
      l: last5.filter((item) => item.result === 'L').length,
      gfAvg: round(avgAt(last5, 5, (item) => item.gf)),
      gaAvg: round(avgAt(last5, 5, (item) => item.ga)),
      xgAvg: round(avgAt(last5, 5, (item) => item.xg)),
      ppg: round(last5.reduce((sum, item) => sum + item.points, 0) / last5.length),
      coverRate: round(coverRate(last5, 5), 1),
    },
    home: venueSplit('home'),
    away: venueSplit('away'),
  };
}

/** 同主客、同档次对手的历史初盘均值；按开赛时间过滤，不能取入目标场或之后的比赛。 */
function comparableFairLine(series, side, opponentId, beforeDate, n, byId, tierByName) {
  const opponent = byId.get(opponentId);
  const tier = opponent && tierByName.get(opponent.team.name);
  if (tier === undefined) return { fair: null, samples: [] };
  const samples = series.filter((item) => {
    const historicalOpponent = byId.get(item.opponentId);
    return item.side === side && item.date < beforeDate && Number.isFinite(item.line)
      && historicalOpponent && tierByName.get(historicalOpponent.team.name) === tier;
  }).slice(-n);
  if (!samples.length) return { fair: null, samples };
  return { fair: samples.reduce((sum, item) => sum + item.line, 0) / samples.length, samples };
}

/** 均值是连续估值，保留小数，不把它强行显示成四分之一球盘口。 */
function formatFairHandicap(value) {
  if (value === null) return '—';
  const rounded = round(value);
  if (rounded === 0) return '平手';
  const direction = rounded > 0 ? '让' : '受让';
  return `${direction}${Math.abs(rounded)}`;
}

function buildGraham(teamData, byId, scheduleRows, roundById, tierByName) {
  const { series } = teamData;
  // 下一场未赛比赛（含初盘）。
  const upcoming = [];
  for (const row of scheduleRows.values()) {
    if (row[2] === -1) continue;
    if (String(row[4]) !== teamData.team.id && String(row[5]) !== teamData.team.id) continue;
    upcoming.push(row);
  }
  upcoming.sort((a, b) => String(a[3]).localeCompare(String(b[3])));
  const next = upcoming[0] ?? null;
  const nextInfo = next ? {
    matchId: String(next[0]),
    round: roundById.get(String(next[0])) ?? null,
    date: typeof next[3] === 'string' ? next[3].slice(0, 16) : '',
    venue: String(next[4]) === teamData.team.id ? '主' : '客',
    opponentId: String(next[4]) === teamData.team.id ? String(next[5]) : String(next[4]),
    lineHome: Number.isFinite(next[10]) ? next[10] : null,
  } : null;
  if (nextInfo) nextInfo.lineText = nextInfo.lineHome === null ? '暂无' : formatHandicap(nextInfo.lineHome);
  const scenarios = [];
  let conclusion = null;
  if (nextInfo) {
    const opponentEntry = byId.get(nextInfo.opponentId);
    nextInfo.opponent = opponentEntry?.team.name ?? '';
    const fairOwn = nextInfo.lineHome === null ? null : (nextInfo.venue === '主' ? nextInfo.lineHome : -nextInfo.lineHome);
    for (const n of [5, 10, 20]) {
      const side = nextInfo.venue === '主' ? 'home' : 'away';
      const { fair, samples } = comparableFairLine(series, side, nextInfo.opponentId, nextInfo.date, n, byId, tierByName);
      const margin = fair !== null && fairOwn !== null ? round(fair - fairOwn) : null;
      let verdict = '数据不足';
      let tone = 'neutral';
      if (margin !== null) {
        if (margin >= MARGIN_MIN) {
          verdict = '本队被低估，可考虑本队方向';
          tone = 'good';
        } else if (margin <= -MARGIN_MIN) {
          verdict = '本队被高估，可考虑对手方向';
          tone = 'danger';
        } else {
          verdict = '无足够安全边际，观望';
          tone = 'warn';
        }
      }
      scenarios.push({
        n,
        fair: round(fair),
        fairText: formatFairHandicap(fair),
        sampleCount: samples.length,
        sampleSource: samples.map((item) => `${item.date} ${item.venue}场 vs ${item.opponent}：初盘${formatHandicap(item.line)}`).join('；'),
        line: fairOwn === null ? null : round(fairOwn),
        lineText: fairOwn === null ? '—' : formatHandicap(fairOwn),
        margin,
        verdict,
        tone,
      });
    }
    const primary = scenarios.find((item) => item.n === 10) ?? scenarios[0];
    if (primary && primary.verdict !== '数据不足') {
      if (primary.margin >= MARGIN_MIN) conclusion = { text: '值得投（考虑本队方向）', tone: 'good' };
      else if (primary.margin <= -MARGIN_MIN) conclusion = { text: '反向投（考虑对手方向）', tone: 'danger' };
      else conclusion = { text: '观望（安全边际不足 0.25）', tone: 'warn' };
    }
  }
  // 历史验证：仅使用该场之前同主客、同档次对手的历史初盘。
  const backtest = { rows: [], byN: {} };
  for (const n of [5, 10, 20]) backtest.byN[n] = { hits: 0, trials: 0, rate: null };
  for (let i = Math.max(1, series.length - 10); i < series.length; i += 1) {
    const item = series[i];
    if (item.line === null) continue;
    const opponent = byId.get(item.opponentId);
    if (!opponent) continue;
    const row = { round: item.round, opponent: item.opponent, venue: item.venue, fair5: null, fair10: null, fair20: null, sampleCounts: [], line: round(item.line), settle: item.settle };
    let prediction = null;
    for (const n of [5, 10, 20]) {
      const { fair, samples } = comparableFairLine(series, item.side, item.opponentId, item.date, n, byId, tierByName);
      row.sampleCounts.push(samples.length);
      if (fair === null) continue;
      row[`fair${n}`] = round(fair);
      const margin = fair - item.line;
      // 每个样本窗口独立验证自己的信号，不能共用近10个样本的预测结果。
      let signal = null;
      if (margin >= MARGIN_MIN) signal = 'own';
      else if (margin <= -MARGIN_MIN) signal = 'opp';
      if (signal) {
        const outcome = signal === 'own' ? item.settle : -item.settle;
        backtest.byN[n].trials += 1;
        if (outcome === 1) backtest.byN[n].hits += 1;
        else if (outcome === 0) backtest.byN[n].hits += 0.5;
      }
      if (n === 10 && prediction === null) {
        if (margin >= MARGIN_MIN) prediction = 'own';
        else if (margin <= -MARGIN_MIN) prediction = 'opp';
      }
    }
    row.prediction = prediction;
    row.verdict = '无边际';
    if (row.fair10 === null) row.verdict = '数据不足';
    else if (prediction === 'own') row.verdict = '低估本队';
    else if (prediction === 'opp') row.verdict = '高估本队';
    row.lineText = formatHandicap(row.line);
    row.fairTexts = [5, 10, 20].map((n, index) => `${formatFairHandicap(row[`fair${n}`])}（${row.sampleCounts[index]}场）`);
    if (prediction) {
      const outcome = prediction === 'own' ? item.settle : -item.settle;
      row.hit = outcome === 1;
      row.push = outcome === 0;
    }
    backtest.rows.push(row);
  }
  for (const n of [5, 10, 20]) {
    const entry = backtest.byN[n];
    entry.rate = entry.trials ? round((entry.hits / entry.trials) * 100, 1) : null;
    entry.hits = round(entry.hits);
  }
  return { next: nextInfo, scenarios, conclusion, backtest };
}

function buildGrahamNumber(teamData, allTeams) {
  const { series } = teamData;
  const attack = round((avgAt(series, series.length, (item) => item.gf) ?? 0) + (avgAt(series, series.length, (item) => item.xg) ?? 0));
  const defense = round(3.5 - ((avgAt(series, series.length, (item) => item.ga) ?? 0) + (avgAt(series, series.length, (item) => item.xga) ?? 0)));
  const number = grahamNumber(attack, defense);
  const league = allTeams.map((entry) => {
    const s = entry.series;
    const atk = (avgAt(s, s.length, (item) => item.gf) ?? 0) + (avgAt(s, s.length, (item) => item.xg) ?? 0);
    const def = 3.5 - ((avgAt(s, s.length, (item) => item.ga) ?? 0) + (avgAt(s, s.length, (item) => item.xga) ?? 0));
    return { name: entry.team.name, number: round(grahamNumber(atk, def)), marketScore: entry.broadRow?.['广实排名分'] ?? null };
  })
    .filter((row) => row.number !== null)
    .sort((a, b) => b.number - a.number);
  let numberRank = null;
  league.forEach((row, index) => {
    if (row.name === teamData.team.name) numberRank = index + 1;
  });
  const marketRanked = allTeams
    .filter((entry) => entry.broadRow && Number.isFinite(entry.broadRow['广实排名分']))
    .map((entry) => ({ name: entry.team.name, score: entry.broadRow['广实排名分'] }))
    .sort((a, b) => a.score - b.score);
  const marketRank = marketRanked.findIndex((row) => row.name === teamData.team.name) + 1 || null;
  const diff = numberRank !== null && marketRank !== null ? marketRank - numberRank : null;
  let verdict = '无法比较';
  let tone = 'neutral';
  if (diff !== null) {
    if (diff >= 3) {
      verdict = '格雷厄姆排名优于广实排名，可能被低估';
      tone = 'good';
    } else if (diff <= -3) {
      verdict = '格雷厄姆排名落后于广实排名，可能被高估';
      tone = 'danger';
    } else {
      verdict = '两套估值基本一致';
      tone = 'neutral';
    }
  }
  return {
    attack,
    defense,
    number: round(number),
    numberRank,
    marketScore: teamData.broadRow?.['广实排名分'] ?? null,
    marketRank,
    diff,
    verdict,
    tone,
    league: league.slice(0, 20).map((row) => ({ name: row.name, number: row.number, marketScore: row.marketScore })),
  };
}

/** 护城河原始指标：仅使用已观测数据，不用阵型、休息天数或盘口代替球队能力。 */
function moatMetrics(teamData) {
  const { series, squad } = teamData;
  const points = series.filter((item) => Number.isFinite(item.points));
  const away = points.filter((item) => item.side === 'away');
  const xgMatches = series.filter((item) => Number.isFinite(item.xg) && Number.isFinite(item.xga));
  const windows = [];
  // 必须是连续五场都有 xG 的窗口，不能把缺失场次删掉后拼成连续比赛。
  for (let i = 4; i < series.length; i += 1) {
    const sample = series.slice(i - 4, i + 1);
    if (sample.every((item) => Number.isFinite(item.xg) && Number.isFinite(item.xga))) {
      windows.push(sample.reduce((sum, item) => sum + item.xg - item.xga, 0) / 5);
    }
  }
  windows.sort((a, b) => a - b);
  let floor = null;
  if (windows.length) {
    // 下四分位采用线性插值，描述连续表现较差的那部分窗口。
    const index = (windows.length - 1) * 0.25;
    const lower = Math.floor(index);
    const upper = Math.ceil(index);
    floor = windows[lower] + (windows[upper] - windows[lower]) * (index - lower);
  }
  const abilities = [];
  if (squad) {
    for (const player of squad.players) {
      if (Number.isFinite(player.ability)) abilities.push(player.ability);
    }
  }
  abilities.sort((a, b) => b - a);
  let first11 = null;
  let reserve7 = null;
  let depth = null;
  if (abilities.length >= 18) {
    first11 = abilities.slice(0, 11).reduce((sum, value) => sum + value, 0) / 11;
    reserve7 = abilities.slice(11, 18).reduce((sum, value) => sum + value, 0) / 7;
    depth = first11 * 0.4 + reserve7 * 0.6;
  }
  return {
    played: series.length,
    pointsCount: points.length,
    awayCount: away.length,
    xgCount: xgMatches.length,
    windowCount: windows.length,
    abilityCount: abilities.length,
    pressure: xgMatches.length ? xgMatches.reduce((sum, item) => sum + item.xg - item.xga, 0) / xgMatches.length : null,
    results: points.length ? points.reduce((sum, item) => sum + item.points, 0) / points.length : null,
    away: away.length ? away.reduce((sum, item) => sum + item.points, 0) / away.length : null,
    persistence: floor,
    depth,
    first11,
    reserve7,
  };
}

/** 并列取平均名次映射到 0-100；全相同为50，少于两队则无法做联赛比较。 */
function moatPercentile(value, values) {
  if (value === null || values.length < 2) return null;
  const lower = values.filter((item) => item < value).length;
  const equal = values.filter((item) => item === value).length;
  return 100 * (lower + (equal - 1) / 2) / (values.length - 1);
}

function moatRating(score, metrics) {
  if (score === null) return '未知';
  if (score >= 75 && metrics.pressure > 0 && metrics.results >= 1.6 && metrics.away >= 1.2) return '宽';
  if (score >= 55 && metrics.pressure > 0 && metrics.results >= 1.3) return '窄';
  return '无';
}

function moatCore(teamData, allTeams) {
  const metrics = moatMetrics(teamData);
  const leagueMetrics = allTeams.map(moatMetrics);
  const display = (value) => value === null ? '缺失' : round(value);
  const definitions = [
    { key: 'pressure', name: '场面压制力', weight: 30, eligible: (item) => item.played >= 10 && item.xgCount >= 8,
      evidence: [`场均净xG ${display(metrics.pressure)}；有效xG ${metrics.xgCount}/${metrics.played}场（至少8场，联赛至少10场）`] },
    { key: 'results', name: '成绩兑现能力', weight: 25, eligible: (item) => item.pointsCount >= 10,
      evidence: [`场均积分 ${display(metrics.results)}；有效积分记录 ${metrics.pointsCount}/${metrics.played}场（至少10场）`] },
    { key: 'away', name: '客场竞争力', weight: 20, eligible: (item) => item.played >= 10 && item.awayCount >= 4,
      evidence: [`客场场均积分 ${display(metrics.away)}；有效客场 ${metrics.awayCount}场（至少4场，联赛至少10场）`] },
    { key: 'persistence', name: '优势持续性', weight: 15, eligible: (item) => item.played >= 10 && item.xgCount >= 8 && item.windowCount > 0,
      evidence: [`连续5场场均净xG的下四分位数 ${display(metrics.persistence)}；有效窗口 ${metrics.windowCount}个`, '窗口内五场均需有效xG，不跨缺失场次拼接；联赛至少10场、有效xG至少8场'] },
    { key: 'depth', name: '阵容厚度', weight: 10, eligible: (item) => item.abilityCount >= 18,
      evidence: [`前11人能力均值 ${display(metrics.first11)} × 40% + 第12—18人能力均值 ${display(metrics.reserve7)} × 60% = ${display(metrics.depth)}`, `有效球员能力 ${metrics.abilityCount}人（至少18人）；按能力降序选取，不使用替补/主力比值`] },
  ];
  const reasons = [];
  const dims = definitions.map((definition) => {
    const { key, name, weight, eligible, evidence } = definition;
    const values = leagueMetrics.filter(eligible).map((item) => item[key]);
    let score = null;
    if (!eligible(metrics)) reasons.push(`${name}样本不足`);
    else if (values.length < 2) reasons.push(`${name}可比较球队不足2队`);
    else score = moatPercentile(metrics[key], values);
    return { key, name, weight, score, raw: metrics[key], comparisonCount: values.length, evidence };
  });
  // 五项必须完整，缺失时既不补值，也不把剩余权重放大到100%。
  const total = dims.every((dim) => dim.score !== null)
    ? dims.reduce((sum, dim) => sum + dim.score * dim.weight / 100, 0) : null;
  const rating = moatRating(total, metrics);
  if (total !== null && rating !== '宽') {
    if (total < 75) reasons.push('未达宽护城河：总分不足75');
    if (metrics.pressure <= 0) reasons.push('未达宽护城河：场均净xG须大于0');
    if (metrics.results < 1.6) reasons.push('未达宽护城河：场均积分不足1.6');
    if (metrics.away < 1.2) reasons.push('未达宽护城河：客场场均积分不足1.2');
    if (rating === '无') {
      if (total < 55) reasons.push('未达窄护城河：总分不足55');
      if (metrics.pressure <= 0) reasons.push('未达窄护城河：场均净xG须大于0');
      if (metrics.results < 1.3) reasons.push('未达窄护城河：场均积分不足1.3');
    }
  }
  let tone = 'warn';
  if (rating === '宽') tone = 'good';
  else if (rating === '无') tone = 'danger';
  else if (rating === '未知') tone = 'neutral';
  // 评级用未舍入分数，避免显示四舍五入越过阈值；页面显示两位小数。
  return { rating, tone, score: total === null ? null : round(total), dims: dims.map((dim) => ({ ...dim, score: round(dim.score) })), metrics, reasons };
}

function buildMoat(teamData, allTeams, peers = []) {
  const core = moatCore(teamData, allTeams);
  const compare = peers.map((entry) => {
    const other = moatCore(entry, allTeams);
    return { name: entry.team.name, score: other.score, rating: other.rating };
  });
  return { ...core, compare };
}

function buildMarks(teamData, allTeams) {
  const { series } = teamData;
  const rsi10 = coverRate(series, 10);
  const rsi5 = coverRate(series, 5);
  const prev5 = series.slice(-10, -5);
  const rsiPrev5 = prev5.length ? coverRate(prev5, 5) : null;
  let rsiStatus = '正常';
  let rsiTone = 'neutral';
  if (rsi10 !== null && rsi10 >= 80) {
    rsiStatus = '超买';
    rsiTone = 'danger';
  } else if (rsi10 !== null && rsi10 <= 20) {
    rsiStatus = '超卖';
    rsiTone = 'good';
  }
  let rsiDivergence = '';
  if (rsi5 !== null && rsiPrev5 !== null) {
    const ppg5 = avgAt(series, 5, (item) => item.points) ?? 0;
    const ppgPrev5 = avgAt(prev5, 5, (item) => item.points) ?? 0;
    if (ppg5 >= ppgPrev5 && rsi5 < rsiPrev5 - 10) rsiDivergence = '顶背离：还在赢但赢盘力度衰减，含金量下降。';
    else if (ppg5 <= ppgPrev5 && rsi5 > rsiPrev5 + 10) rsiDivergence = '底背离：结果一般但赢盘力度回升，关注反弹。';
  }
  // MACD（足球版）：DIF = 近5场均分 - 近15场均分，DEA = DIF 的 3 期 EMA
  const difSeries = series.map((_, index) => {
    const short = avgAt(series.slice(0, index + 1), 5, (item) => item.points);
    const long = avgAt(series.slice(0, index + 1), 15, (item) => item.points);
    if (short === null || long === null) return null;
    return short - long;
  });
  const validDifs = difSeries.filter((value) => value !== null);
  const dif = validDifs.length ? round(validDifs[validDifs.length - 1]) : null;
  const dea = validDifs.length ? round(emaLast(validDifs, 3)) : null;
  const hist = dif !== null && dea !== null ? round(dif - dea) : null;
  const prevValid = validDifs.slice(0, -1);
  const prevDea = prevValid.length ? emaLast(prevValid, 3) : null;
  const prevHist = prevValid.length ? round(prevValid[prevValid.length - 1] - prevDea) : null;
  let macdCross = '中性';
  let macdTone = 'neutral';
  if (hist !== null && prevHist !== null) {
    if (prevHist <= 0 && hist > 0) {
      macdCross = '金叉';
      macdTone = 'good';
    } else if (prevHist >= 0 && hist < 0) {
      macdCross = '死叉';
      macdTone = 'danger';
    } else if (hist > 0) {
      macdCross = '多头';
      macdTone = 'good';
    } else {
      macdCross = '空头';
      macdTone = 'danger';
    }
  }
  const histTrend = hist !== null && prevHist !== null ? (Math.abs(hist) > Math.abs(prevHist) ? '柱状图放大（加速）' : '柱状图缩小（减速）') : '';
  // 盘口趋势：近5场 vs 前8场（含受让方向）
  const lines5 = series.slice(-5).map((item) => item.line).filter((value) => value !== null);
  const lines8 = series.slice(-13, -5).map((item) => item.line).filter((value) => value !== null);
  const meanAbs = (values) => values.length ? values.reduce((a, b) => a + Math.abs(b), 0) / values.length : null;
  const abs5 = meanAbs(lines5);
  const abs8 = meanAbs(lines8);
  let lineTrend = '平稳';
  let lineTone = 'neutral';
  if (abs5 !== null && abs8 !== null) {
    if (abs5 >= abs8 + 0.25) {
      lineTrend = '盘口持续加深';
      lineTone = 'danger';
    } else if (abs5 <= abs8 - 0.25) {
      lineTrend = '盘口持续调浅';
      lineTone = 'good';
    }
  }
  const results5 = series.slice(-5).map((item) => item.result);
  const resultsPrev5 = series.slice(-10, -5).map((item) => item.result);
  const season = classifyMarksSeason({ rsi10: rsi10 ?? 50, macdCross: macdCross === '金叉' ? 'golden' : macdCross === '死叉' ? 'death' : '', last5: results5, prev5: resultsPrev5 });
  const hotWarning = season.code === 'summer' || (rsi10 !== null && rsi10 >= 80)
    ? '“大热必死”警示：市场情绪摆到极端，上盘赢盘概率被情绪推低，不追上盘。'
    : '';
  // 赛程周期信号
  const nextRest = series[series.length - 1].restDays;
  const rests = series.slice(1).map((item) => item.restDays).filter((value) => value !== null);
  const avgRest = rests.length ? rests.reduce((a, b) => a + b, 0) / rests.length : null;
  const churn3 = (() => {
    const recent = series.slice(-3);
    let sum = 0;
    let count = 0;
    for (let i = 1; i < recent.length; i += 1) {
      if (!recent[i - 1].starters.length || !recent[i].starters.length) continue;
      const prev = new Set(recent[i - 1].starters);
      sum += recent[i].starters.filter((id) => prev.has(id)).length / recent[i].starters.length;
      count += 1;
    }
    return count ? round((1 - sum / count) * 100, 1) : null;
  })();
  const injuriesLast = series[series.length - 1].injuries.filter((player) => String(player.injuryReason ?? '').includes('伤')).length;
  const risk = {
    verdict: season.code === 'summer' ? '市场过度乐观，警惕追高' : season.code === 'winter' ? '市场过度悲观，可能存在错杀' : '市场情绪中性，按估值行事',
    tone: season.code === 'summer' ? 'danger' : season.code === 'winter' ? 'good' : 'neutral',
  };
  return {
    rsi10: rsi10 === null ? null : round(rsi10, 1),
    rsi5: rsi5 === null ? null : round(rsi5, 1),
    rsiStatus,
    rsiTone,
    rsiDivergence,
    macd: { dif, dea, hist, cross: macdCross, tone: macdTone, trend: histTrend },
    lineTrend: { abs5: abs5 === null ? null : round(abs5), abs8: abs8 === null ? null : round(abs8), direction: lineTrend, tone: lineTone },
    season,
    hotWarning,
    schedule: { nextRest: nextRest === null ? null : round(nextRest, 1), avgRest: avgRest === null ? null : round(avgRest, 1), churn3, injuriesLast, note: '双线作战压力、投注比例、水位变化等市场数据未接入，需人工补充。' },
    risk,
  };
}

function buildDow(teamData, allTeams) {
  const { series } = teamData;
  const rank = teamData.rank;
  const ppg = series.reduce((sum, item) => sum + item.points, 0) / Math.max(1, series.length);
  let primary;
  if (rank !== null && rank <= 2) primary = { code: 'title', name: '争冠', desc: `当前第 ${rank} 名，场均 ${round(ppg)} 分，处于争冠集团。` };
  else if (rank !== null && rank <= 4) primary = { code: 'top4', name: '争四/欧冠区', desc: `当前第 ${rank} 名，场均 ${round(ppg)} 分，目标欧冠席位。` };
  else if (rank !== null && rank >= 18) primary = { code: 'relegation', name: '保级', desc: `当前第 ${rank} 名，场均 ${round(ppg)} 分，处于保级区边缘。` };
  else primary = { code: 'mid', name: '中游', desc: `当前第 ${rank ?? '?'} 名，场均 ${round(ppg)} 分，中游徘徊，不确定性较大。` };
  const results8 = series.slice(-8).map((item) => item.result);
  const secondary = classifyDowSecondary(results8);
  const ppg5 = avgAt(series, 5, (item) => item.points);
  const ppg15 = avgAt(series, 15, (item) => item.points);
  const xg5 = avgAt(series, 5, (item) => item.xg);
  const xg15 = avgAt(series, 15, (item) => item.xg);
  const volume = classifyDowVolume(ppg5 !== null && ppg15 !== null && ppg5 >= ppg15, xg5 !== null && xg15 !== null && xg5 >= xg15);
  const rollingPpg = rolling(series, 3, (item) => item.points).filter((value) => value !== null);
  const rollingXg = rolling(series, 3, (item) => item.xg).filter((value) => value !== null);
  const support = { ppg: rollingPpg.length ? round(Math.min(...rollingPpg)) : null, xg: rollingXg.length ? round(Math.min(...rollingXg)) : null };
  const resistance = { ppg: rollingPpg.length ? round(Math.max(...rollingPpg)) : null, xg: rollingXg.length ? round(Math.max(...rollingXg)) : null };
  // 反转信号：核心球员缺阵检测
  const firstHalf = series.slice(0, Math.ceil(series.length / 2));
  const startCounts = new Map();
  for (const item of firstHalf) for (const id of item.starters) startCounts.set(id, (startCounts.get(id) ?? 0) + 1);
  const keyPlayers = [...startCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id]) => id);
  const idNames = new Map();
  for (const item of series) item.starterNames.forEach((name, index) => idNames.set(item.starters[index], name));
  const signals = [];
  const recent = series.slice(-4);
  let missingCount = 0;
  const missingNames = [];
  for (const item of recent) {
    const missing = keyPlayers.filter((id) => !item.starters.includes(id));
    missingCount += missing.length;
    for (const id of missing) {
      const name = idNames.get(id);
      if (name && !missingNames.includes(name)) missingNames.push(name);
    }
  }
  if (missingCount >= 6) signals.push(`由强转弱风险：核心球员近 4 场累计未首发 ${missingCount} 人次（${missingNames.slice(0, 5).join('、')}${missingNames.length > 5 ? '等' : ''}）。`);
  const last3 = series.slice(-3);
  const seasonXg = avgAt(series, series.length, (item) => item.xg);
  const xgLast3 = avgAt(last3, 3, (item) => item.xg);
  const ppgLast3 = avgAt(last3, 3, (item) => item.points);
  if (seasonXg !== null && xgLast3 !== null && xgLast3 >= seasonXg + 0.3 && ppgLast3 !== null && ppgLast3 <= 1.2) {
    signals.push('由弱转强潜力：近 3 场 xG 明显高于赛季均值但积分偏低，属于“下跌缩量”，状态可能恢复。');
  }
  const last = series[series.length - 1];
  if (last && last.result === 'W' && last.xg !== null && last.xg < 1 && rank !== null) {
    const oppRank = allTeams.find((entry) => entry.team.id === last.opponentId)?.rank ?? 11;
    if (oppRank > 14) signals.push('假反转警告：最近一场胜利 xG 低于 1 且对手为榜尾球队，靠软柿子取胜，不宜当反转。');
  }
  return { primary, secondary, volume, support, resistance, reversal: { hasSignal: signals.length > 0, signals } };
}

function buildElliott(teamData) {
  const { series } = teamData;
  const result = labelWaves(series, series, series.map((item) => item.round));
  return {
    confidence: result.confidence,
    current: result.current,
    currentDesc: result.hint,
    nextHint: result.nextHint,
    violations: result.violations,
    waves: result.waves,
    note: '波浪计数为主观规则化方法（“千人千浪”），此处按 3 场滚动场均得分的峰谷自动切分，仅作状态定位参考。',
  };
}

function buildCanslim(teamData, allTeams) {
  const { series } = teamData;
  const score = (value) => round(clamp(value, 1, 10), 1);
  const dims = [];
  // C — Current 近期表现
  const last5 = series.slice(-5);
  const winRate5 = last5.filter((item) => item.result === 'W').length / Math.max(1, last5.length);
  const cover5 = coverRate(last5, 5) ?? 50;
  const goals5 = avgAt(last5, 5, (item) => item.gf);
  const goalsAll = avgAt(series, series.length, (item) => item.gf);
  dims.push({
    key: 'C',
    name: '近期表现（Current）',
    score: score(3 + 3 * (winRate5 - 0.4) + 2 * (cover5 / 100 - 0.5) + (goals5 !== null && goalsAll !== null ? goals5 - goalsAll : 0)),
    evidence: [`近5场 ${last5.filter((item) => item.result === 'W').length}胜${last5.filter((item) => item.result === 'D').length}平${last5.filter((item) => item.result === 'L').length}负，赢盘率 ${round(cover5, 1)}%`, `近5场场均进球 ${round(goals5)}（赛季均值 ${round(goalsAll)}）`],
  });
  // A — Annual 中长期趋势
  const ppg15 = avgAt(series, 15, (item) => item.points);
  const firstN = series.slice(0, Math.max(1, series.length - 5));
  const ppgEarlier = avgAt(firstN, firstN.length, (item) => item.points);
  const slope = ppg15 !== null && ppgEarlier !== null ? ppg15 - ppgEarlier : 0;
  dims.push({
    key: 'A',
    name: '中长期趋势（Annual）',
    score: score(5 + 8 * slope),
    evidence: [`近15场场均 ${round(ppg15)} 分，此前场均 ${round(ppgEarlier)} 分，趋势 ${slope > 0.05 ? '上行' : slope < -0.05 ? '下行' : '平稳'}`, '跨赛季排名走势需人工补充（本目录仅含本赛季数据）'],
  });
  // N — New 新驱动力
  const firstSquads = new Set(series.slice(0, 8).flatMap((item) => [...item.starters, ...item.subs]));
  const recentSquads = series.slice(-5).flatMap((item) => [...item.starters, ...item.subs]);
  const newcomers = [...new Set(recentSquads.filter((id) => !firstSquads.has(id)))];
  const returners = series.slice(-3).flatMap((item) => item.injuries.filter((player) => String(player.injuryReason ?? '').includes('复出')).map((player) => player.name));
  const formationChanges = new Set(series.slice(-5).map((item) => item.formation).filter(Boolean)).size;
  dims.push({
    key: 'N',
    name: '新驱动力（New）',
    score: score(2 + 2 * Math.min(3, newcomers.length) + (formationChanges >= 2 ? 1 : 0) + Math.min(2, returners.length)),
    evidence: [`近5场新面孔 ${newcomers.length} 人${newcomers.length ? `（${newcomers.slice(0, 4).map((id) => series.flatMap((item) => item.starterNames.filter((_, index) => item.starters[index] === id))[0]).filter(Boolean).join('、')}）` : ''}`, `近5场使用 ${formationChanges} 种阵型；伤愈回归 ${returners.length} 人${returners.length ? `（${[...new Set(returners)].slice(0, 4).join('、')}）` : ''}`, '新教练、新资本、关键引援等新闻类变量未接入，需人工核实'],
  });
  // S — Supply & Demand 盘口供需
  const lines5 = series.slice(-5).map((item) => item.line).filter((value) => value !== null);
  const linesPrev = series.slice(-10, -5).map((item) => item.line).filter((value) => value !== null);
  const meanAbs = (values) => values.length ? values.reduce((a, b) => a + Math.abs(b), 0) / values.length : null;
  const abs5 = meanAbs(lines5);
  const absPrev = meanAbs(linesPrev);
  const lineChange = abs5 !== null && absPrev !== null ? abs5 - absPrev : 0;
  dims.push({
    key: 'S',
    name: '盘口供需（Supply）',
    score: score(5 + 6 * (cover5 / 100 - 0.5) + 2 * Math.sign(lineChange) * Math.min(1, Math.abs(lineChange))),
    evidence: [`近5场赢盘率 ${round(cover5, 1)}%`, `盘口深度：近5场平均 ${round(abs5)} 球 vs 前5场平均 ${round(absPrev)} 球（${lineChange > 0.1 ? '加深' : lineChange < -0.1 ? '调浅' : '平稳'}）`, '投注比例、水位变化未接入，需人工补充'],
  });
  // L — Leader 龙头地位
  const leagueCovers = allTeams.map((entry) => ({ name: entry.team.name, rate: coverRate(entry.series, 10) ?? 0 })).sort((a, b) => b.rate - a.rate);
  const coverRank = leagueCovers.findIndex((row) => row.name === teamData.team.name) + 1 || 10;
  const ptsRank = teamData.rank ?? 10;
  dims.push({
    key: 'L',
    name: '龙头地位（Leader）',
    score: score(11 - (coverRank + ptsRank) / 2 * 0.5),
    evidence: [`近10场赢盘率联赛第 ${coverRank} 名（${round(coverRate(series, 10) ?? 0, 1)}%），积分榜第 ${ptsRank} 名`],
  });
  // I — Institutional 庄家认可
  const depthRanks = allTeams
    .map((entry) => ({ name: entry.team.name, depth: meanAbs(entry.series.slice(-5).map((item) => item.line).filter((value) => value !== null)) ?? 0 }))
    .sort((a, b) => b.depth - a.depth);
  const depthRank = depthRanks.findIndex((row) => row.name === teamData.team.name) + 1 || 10;
  dims.push({
    key: 'I',
    name: '庄家认可（Institutional）',
    score: score(6 + 2 * Math.sign(lineChange) * Math.min(1, Math.abs(lineChange)) + (depthRank <= 5 ? 1 : 0)),
    evidence: [`初盘让球深度联赛第 ${depthRank} 名；盘口趋势${lineChange > 0.1 ? '加深（庄家逐步认可）' : lineChange < -0.1 ? '调浅（庄家降温）' : '平稳'}`, '多庄家同步变动、Opta/FiveThirtyEight 评级未接入'],
  });
  // M — Market 大环境
  const next = teamData.next ?? null;
  const restLast = series[series.length - 1].restDays;
  const oppRank = next ? (allTeams.find((entry) => entry.team.id === next.opponentId)?.rank ?? 10) : 10;
  let mScore = 5;
  if (next) {
    if (next.venue === '主') mScore += 2;
    if (oppRank >= 12) mScore += 1.5;
    if (restLast !== null && restLast >= 5) mScore += 1.5;
    if (restLast !== null && restLast <= 3) mScore -= 1;
  }
  dims.push({
    key: 'M',
    name: '大环境（Market）',
    score: score(mScore),
    evidence: [
      next ? `下一场：${next.venue === '主' ? '主场' : '客场'}对 ${next.opponent}（第 ${oppRank} 名），休息 ${restLast === null ? '缺失' : `${round(restLast, 1)} 天`}` : '暂无下一场赛程数据',
      '赛程密集度、欧战压力等需人工补充',
    ],
  });
  const total = round(dims.reduce((sum, dim) => sum + dim.score, 0), 1);
  const avg = total / 7;
  const rating = avg >= 8.5 ? 'S' : avg >= 7.5 ? 'A' : avg >= 6 ? 'B' : avg >= 4.5 ? 'C' : 'D';
  const lights = dims.filter((dim) => dim.score >= 7).length;
  const verdict = rating === 'S' || rating === 'A'
    ? '正在变强的学霸：可顺趋势跟踪'
    : rating === 'B'
      ? '中等水准：部分维度亮灯但不全面，继续观察'
      : rating === 'C'
        ? '偏弱：亮灯太少，等待更多维度'
        : '七维度大面积失分：回避';
  return { dims, total, rating, lights, verdict };
}

function buildIndicators(teamData, allTeams, peers = []) {
  const { series } = teamData;
  const rsi = coverRate(series, 10);
  let rsiText = '正常区间';
  let rsiTone = 'neutral';
  if (rsi !== null && rsi >= 80) {
    rsiText = '超买：赢盘太多，不追上盘，等回调';
    rsiTone = 'danger';
  } else if (rsi !== null && rsi <= 20) {
    rsiText = '超卖：输盘太多，盘口被压低，关注上盘反弹';
    rsiTone = 'good';
  }
  const difSeries = series.map((_, index) => {
    const short = avgAt(series.slice(0, index + 1), 5, (item) => item.points);
    const long = avgAt(series.slice(0, index + 1), 15, (item) => item.points);
    if (short === null || long === null) return null;
    return short - long;
  }).filter((value) => value !== null);
  const dif = difSeries.length ? round(difSeries[difSeries.length - 1]) : null;
  const dea = difSeries.length ? round(emaLast(difSeries, 3)) : null;
  const hist = dif !== null && dea !== null ? round(dif - dea) : null;
  const prevSeries = difSeries.slice(0, -1);
  const prevDea = prevSeries.length ? emaLast(prevSeries, 3) : null;
  const prevHist = prevSeries.length ? round(prevSeries[prevSeries.length - 1] - prevDea) : null;
  let macdText = '信号不足';
  let macdTone = 'neutral';
  if (hist !== null && prevHist !== null) {
    if (prevHist <= 0 && hist > 0) {
      macdText = '金叉：近期表现超过中期平均，状态加速变好';
      macdTone = 'good';
    } else if (prevHist >= 0 && hist < 0) {
      macdText = '死叉：近期表现落后中期平均，状态减速';
      macdTone = 'danger';
    } else if (hist > 0) {
      macdText = '多头：状态仍在加速区间';
      macdTone = 'good';
    } else {
      macdText = '空头：状态仍在减速区间';
      macdTone = 'danger';
    }
  }
  const goals = series.map((item) => item.gf);
  const boll = bollinger(goals, 20);
  const shortMa = avgAt(series, 10, (item) => item.points);
  const longMa = avgAt(series, Math.min(30, series.length), (item) => item.points);
  const ma10 = rolling(series, 10, (item) => item.points);
  const ma30 = rolling(series, Math.min(30, series.length), (item) => item.points);
  let crossText = '样本不足';
  let crossTone = 'neutral';
  let crossAgo = null;
  for (let i = ma10.length - 1; i >= 1; i -= 1) {
    const a = ma10[i];
    const b = ma10[i - 1];
    const c = ma30[i];
    const d = ma30[i - 1];
    if (a === null || b === null || c === null || d === null) continue;
    const prev = b - d;
    const curr = a - c;
    if (prev <= 0 && curr > 0) {
      crossText = '黄金交叉：中期状态上穿长期底蕴，球队在升温';
      crossTone = 'good';
      crossAgo = series.length - i;
      break;
    }
    if (prev >= 0 && curr < 0) {
      crossText = '死亡交叉：中期状态下穿长期底蕴，球队在降温';
      crossTone = 'danger';
      crossAgo = series.length - i;
      break;
    }
  }
  if (crossAgo === null && shortMa !== null && longMa !== null) {
    crossText = shortMa >= longMa ? '均线多头排列：中期状态在长期底蕴之上' : '均线空头排列：中期状态在长期底蕴之下';
    crossTone = shortMa >= longMa ? 'good' : 'danger';
  }
  const atrValue = atr(series, 10);
  let atrText = '波动适中，正常仓位';
  let atrTone = 'neutral';
  if (atrValue !== null) {
    if (atrValue >= 1.75) {
      atrText = '波动大：大起大落，小注或不投';
      atrTone = 'danger';
    } else if (atrValue <= 1) {
      atrText = '波动小：结果稳定，可正常或加注';
      atrTone = 'good';
    }
  }
  const compare = peers.map((entry) => ({ name: entry.team.name, atr: round(atr(entry.series, 10)) }));
  return {
    rsi: { value: rsi === null ? null : round(rsi, 1), text: rsiText, tone: rsiTone },
    macd: { dif, dea, hist, text: macdText, tone: macdTone },
    bollinger: boll,
    ma: { short: shortMa === null ? null : round(shortMa), long: longMa === null ? null : round(longMa), text: crossText, tone: crossTone, ago: crossAgo },
    atr: { value: atrValue === null ? null : round(atrValue), text: atrText, tone: atrTone, compare },
  };
}

function buildMemo(teamData, sections) {
  const rows = [];
  let vote = 0;
  function signed(value) {
    if (value > 0) return `+${value}`;
    if (value < 0) return `−${Math.abs(value)}`;
    return '0';
  }
  function add(name, verdict, detail, weight, rule) {
    vote += weight;
    let tone = 'neutral';
    if (weight > 0) tone = 'good';
    else if (weight < 0) tone = 'danger';
    // 每项保留实际贡献与累计分，页面的计算过程直接来自参与投票的数据。
    rows.push({ name, verdict, detail, points: weight, pointsText: signed(weight), runningText: signed(vote), rule, tone });
  }
  const graham = sections.graham;
  if (graham.conclusion) {
    add('格雷厄姆（估值）', graham.conclusion.text, `下一场${graham.next ? `对 ${graham.next.opponent}（${graham.next.venue === '主' ? '主' : '客'}）` : ''}：${graham.scenarios.map((item) => `最近${item.n}个同类样本（实际${item.sampleCount}场） 合理让球 ${item.fair ?? '—'}，初盘 ${item.line ?? '—'}，偏差 ${item.margin ?? '—'}`).join('；')}`, graham.conclusion.tone === 'good' ? 2 : graham.conclusion.tone === 'danger' ? -2 : 0, '最近10个同类样本：偏差≥0.25加2分，≤−0.25减2分，其余或数据不足计0分。');
  } else {
    add('格雷厄姆（估值）', '数据不足', '下一场赛程、初盘或同类历史样本不足，本项不加减分。', 0, '最近10个同类样本：偏差≥0.25加2分，≤−0.25减2分，其余或数据不足计0分。');
  }
  const moat = sections.moat;
  add('巴菲特（护城河）', `护城河评级：${moat.rating}`, moat.dims.filter((dim) => dim.score !== null).map((dim) => `${dim.name} ${dim.score}`).join('、'), moat.rating === '宽' ? 1 : moat.rating === '无' ? -1 : 0, '宽护城河加1分，无护城河减1分；窄或未知计0分。');
  const marks = sections.marks;
  add('马克斯（周期）', marks.season.name, `RSI(赢盘率) ${marks.rsi10 ?? '—'}%；${marks.macd.cross}；${marks.lineTrend.direction}`, marks.season.code === 'summer' ? -1 : marks.season.code === 'winter' ? 1 : 0, '冬季（过冷）加1分，夏季（过热）减1分；春、秋及无法定位计0分。');
  const dow = sections.dow;
  add('道氏（趋势）', dow.volume.name, `${dow.primary.name} + ${dow.secondary.name}；支撑 ${dow.support.ppg ?? '—'} 分，阻力 ${dow.resistance.ppg ?? '—'} 分`, dow.volume.code === 'healthy' || dow.volume.code === 'lucky' ? 1 : dow.volume.code === 'bad' || dow.volume.code === 'fake' ? -1 : 0, '上涨放量或下跌缩量加1分，下跌放量或上涨缩量减1分；其余计0分。仅量价分类参与投票。');
  const elliott = sections.elliott;
  const waveWeight = elliott.current === '浪1' || elliott.current === '浪2' || elliott.current === '浪3' ? 1 : elliott.current === '浪5' || elliott.current === '浪B' ? -1 : elliott.current === '浪C' ? 0.5 : 0;
  add('艾略特（波浪）', `当前定位：${elliott.current ?? '无法定位'}（置信度 ${elliott.confidence}）`, elliott.currentDesc, waveWeight, '浪1、浪2、浪3加1分；浪5、浪B减1分；浪C加0.5分；其余计0分。置信度单列为风险，不改变分值。');
  const canslim = sections.canslim;
  add('欧奈尔（CAN SLIM）', `综合评级 ${canslim.rating}（${canslim.total}/70，亮灯 ${canslim.lights}/7）`, canslim.verdict, canslim.rating === 'S' || canslim.rating === 'A' ? 1 : canslim.rating === 'B' ? 0.5 : canslim.rating === 'D' ? -1 : 0, 'S、A评级加1分，B加0.5分，D减1分；C计0分。');
  const ind = sections.indicators;
  add('技术指标', `${ind.macd.text}；${ind.ma.text}`, `RSI ${ind.rsi.value ?? '—'}%；ATR ${ind.atr.value ?? '—'}；布林带 ${ind.bollinger ? `[${ind.bollinger.down}, ${ind.bollinger.up}]（当前${ind.bollinger.position}）` : '—'}`, ind.macd.tone === 'good' ? 0.5 : ind.macd.tone === 'danger' ? -0.5 : 0, 'MACD为正向加0.5分、负向减0.5分；其余计0分。RSI、均线和布林带展示为依据，不额外加分。');
  // 综合评分表示对本队的支持方向，与本队让球或受让无关。
  let action = { text: '观望（不投）', tone: 'warn' };
  if (vote >= 1.5) action = { text: '支持本队', tone: 'good' };
  else if (vote <= -1.5) action = { text: '反对本队', tone: 'danger' };
  else if (vote > 0.3) action = { text: '倾向支持本队（轻仓观察）', tone: 'good' };
  else if (vote < -0.3) action = { text: '倾向反对本队（轻仓观察）', tone: 'danger' };
  let size = '不碰';
  const atrValue = ind.atr.value;
  const grahamMargin = graham.scenarios.find((item) => item.n === 10)?.margin ?? null;
  let sizeReason;
  // 仓位按优先级判断，ATR和安全边际不再重复加入综合分。
  if (Math.abs(vote) < 0.5) {
    size = '不碰';
    sizeReason = '|综合分| < 0.5，方向信号不足。';
  } else if (atrValue !== null && atrValue >= 1.75) {
    size = '轻仓（波动大）';
    sizeReason = 'ATR ≥ 1.75，高波动优先限制仓位。';
  } else if (Math.abs(vote) >= 2.5 && atrValue !== null && atrValue <= 1 && grahamMargin !== null && Math.abs(grahamMargin) >= 0.5) {
    size = '重仓';
    sizeReason = '|综合分| ≥ 2.5、ATR ≤ 1、|安全边际| ≥ 0.5，同时满足。';
  } else if (Math.abs(vote) >= 1.5) {
    size = '正常';
    sizeReason = '|综合分| ≥ 1.5，且未触发高波动限制或重仓条件。';
  } else {
    size = '轻仓';
    sizeReason = '未命中更高优先级规则，0.5 ≤ |综合分| < 1.5。';
  }
  const actionRules = [
    { label: '反对本队', range: '综合分 ≤ −1.5', active: vote <= -1.5, tone: 'danger' },
    { label: '倾向反对', range: '−1.5 < 综合分 < −0.3', active: vote > -1.5 && vote < -0.3, tone: 'danger' },
    { label: '观望', range: '−0.3 ≤ 综合分 ≤ 0.3', active: vote >= -0.3 && vote <= 0.3, tone: 'warn' },
    { label: '倾向支持', range: '0.3 < 综合分 < 1.5', active: vote > 0.3 && vote < 1.5, tone: 'good' },
    { label: '支持本队', range: '综合分 ≥ 1.5', active: vote >= 1.5, tone: 'good' },
  ];
  const support = rows.filter((row) => row.points > 0).reduce((sum, row) => sum + row.points, 0);
  const opposition = rows.filter((row) => row.points < 0).reduce((sum, row) => sum + row.points, 0);
  const scoring = {
    totalText: signed(vote), supportText: signed(support), oppositionText: signed(opposition),
    neutralCount: rows.filter((row) => row.points === 0).length,
    equation: `${rows.map((row) => `(${signed(row.points)})`).join(' + ')} = ${signed(vote)}`,
    actionRules, sizeReason,
    sizeInputs: `|综合分| = ${Math.abs(vote)}；ATR = ${atrValue ?? '缺失'}；|近10个同类样本安全边际| = ${grahamMargin === null ? '缺失' : Math.abs(grahamMargin)}`,
    sizeRules: [
      '|综合分| < 0.5 → 不碰。',
      '否则，ATR ≥ 1.75 → 轻仓（波动大）。',
      '否则，|综合分| ≥ 2.5、ATR ≤ 1、|安全边际| ≥ 0.5 → 重仓。',
      '否则，|综合分| ≥ 1.5 → 正常。',
      '其余 → 轻仓。',
    ],
  };
  const risks = [];
  if (marks.hotWarning) risks.push(marks.hotWarning);
  if (dow.reversal.signals.length) risks.push(...dow.reversal.signals);
  if (atrValue !== null && atrValue >= 1.75) risks.push(`ATR ${round(atrValue)}：结果波动大，模型信号本身不确定性高。`);
  if (!graham.next) risks.push('没有下一场赛程/初盘数据，综合判断仅基于历史状态。');
  if (graham.next && graham.next.lineHome === null) risks.push('下一场暂无初盘让球，安全边际无法计算。');
  if (elliott.confidence === '低') risks.push('波浪计数置信度低，主观性强，勿单独依赖浪位做决策。');
  if (marks.schedule.injuriesLast > 0) risks.push(`上一场伤病名单 ${marks.schedule.injuriesLast} 人，注意阵容残缺风险。`);
  if (teamData.rank !== null && teamData.rank <= 4 && dow.primary.code === 'title') risks.push('争冠球队一旦关键战失分，市场情绪可能快速反转（周期风险）。');
  if (!risks.length) risks.push('当前未触发显著风险信号，但仍需人工核实新闻类变量（伤病、换帅、引援）。');
  const stops = [
    '核心球员重伤或长期缺阵（“N”消失）：立即放弃跟注。',
    `连续 2 场 xG 低于 1.0 且输盘：状态反转信号，止损离场。`,
    atrValue !== null && atrValue <= 1 ? '低波动球队连续 2 场输盘即属异常，触发止损。' : '高波动球队连续 4 场输盘仍可能属正常波动，放宽止损。',
    '安全边际消失：初盘向不利方向移动超过 0.5 球时放弃本场。',
    '换帅或战术体系剧变：重新评估护城河与 CAN SLIM 的 N 维度。',
  ];
  return { rows, vote: round(vote, 1), action, size, scoring, risks, stops };
}

// ---------------------------------------------------------------- 主入口

function createMasterTheoryData(options = {}) {
  const leagueKey = options.league ?? 'eflCup';
  const league = cups[leagueKey];
  if (!league || !league.knockoutStart) throw new Error(`未配置的联赛：${leagueKey}`);
  const schedule = loadScheduleData(league);
  // 赛季以本地赛程文件自身的 arrLeague[4] 为准（与 xgStoryData 一致），
  // 避免 crawler-server 配置里的旧赛季值与已更新的赛程不一致。
  const scheduleSeason = Array.isArray(schedule.arrCup) && typeof schedule.arrCup[7] === 'string' ? schedule.arrCup[7] : league.season;
  const loadOptions = { league: leagueKey, season: options.season ?? scheduleSeason };
  const context = loadContext(loadOptions);
  const dataset = readMatches(context);
  const normalized = normalize(context, dataset);
  const rows = rowsById(schedule);
  const roundById = new Map();
  for (const [key, list] of Object.entries(schedule.jh)) {
    if (!/^R_\d+$/.test(key) || !Array.isArray(list)) continue;
    const round = Number(key.slice(2));
    for (const row of list) {
      if (Array.isArray(row) && Number.isInteger(row[0])) roundById.set(String(row[0]), round);
    }
  }
  const broad = loadBroadStrength();
  const ability = loadSquadAbility(context);
  const teamDataList = buildTeamsData({ context, dataset, normalized, schedule, rows, broad, ability });
  const byId = new Map(teamDataList.map((entry) => [entry.team.id, entry]));
  const byName = new Map(teamDataList.map((entry) => [entry.team.name, entry]));
  // 广实分档（与「球队广实排行榜」页同一算法）→ 每队的同档次对手。
  const broadRows = broad ? [...broad.rows.values()] : [];
  let tiers = [];
  if (broadRows.length >= 8) {
    try {
      tiers = buildTiers(broadRows);
    } catch {
      tiers = [];
    }
  }
  const tierByName = new Map();
  tiers.forEach((group, index) => {
    for (const row of group) tierByName.set(row['球队'], index);
  });
  const displayNames = new Map([['曼彻斯特城', '曼城'], ['曼彻斯特联', '曼联']]);
  const scheduleName = path.basename(league.paths.cupScheduleData);
  const sources = {
    score: `各球队文件夹 basicData/${context.shortSeason}/{matchId}/matchEvents.json 的 FullTime 比分，并与本地赛程 ${scheduleName} 核对一致。`,
    xg: `各球队文件夹 basicData/${context.shortSeason}/{matchId}/techStats.json 的「预期进球(xG)」字段。`,
    xga: `对手球队文件夹同场 techStats.json 的「预期进球(xG)」（即本队被预期进球）。`,
    shots: `各球队文件夹 basicData/${context.shortSeason}/{matchId}/techStats.json 的「射门」字段。`,
    poss: `各球队文件夹 basicData/${context.shortSeason}/{matchId}/techStats.json 的「控球率」字段。`,
    corners: `各球队文件夹 basicData/${context.shortSeason}/{matchId}/techStats.json 的「角球」字段。`,
    lineup: `各球队文件夹 basicData/${context.shortSeason}/{matchId}/lineup.json 的首发、替补与阵型。`,
    injuries: `各球队文件夹 basicData/${context.shortSeason}/{matchId}/lineup.json 的伤停名单（homeInjury/guestInjury）。`,
    ability: `各球队文件夹 database/team.sqlite players 表的能力值（无法读取时该维度改用首发/替补阵容近似）。`,
    line: `本地赛程 ${scheduleName} 的初盘全场让球（下标 10），按本队视角换算。`,
    cover: `初盘让球 + FullTime 比分按亚盘规则结算：半赢归赢、半输归输、走盘计入分母。`,
    standings: `本地赛程 ${scheduleName} 的已完赛比分，按胜3平1负0累计积分与排名。`,
    rest: `本地赛程 ${scheduleName} 的开赛时间（北京时间）计算两场间隔休息天数。`,
    oppRank: `本地赛程 ${scheduleName} 的完赛比分计算对手当前排名。`,
    broad: `本目录 球队广实排行榜.json（联赛排名、身价、进攻效率、防守效率四项平均分）。`,
    tier: `球队广实排行榜.json 的广实排名分按分档算法自动切分，与「球队广实排行榜」页面一致。`,
    atr: `ATR（平均真实波幅）在这里指「近10场比赛 (实际进球差 − 盘口让球) 的平均绝对值」，衡量这支队的结果稳不稳。举例：每场都按盘口赢 1 球以内 → 偏差小、ATR 低；今天 4-0、明天 0-3 交替 → 偏差大、ATR 高。ATR 低 = 结果可预测，正常或加重仓位；ATR 高 = 大起大落，即使看好也建议小注。数据来源：本地赛程的初盘让球（下标 10）＋ 每场 FullTime 终场比分。`,
    moat: `护城河衡量本赛季持续且可迁移的竞争优势：场均净xG（30%）、场均积分（25%）、客场场均积分（20%）、连续5场场均净xG的下四分位数（15%）、阵容绝对能力厚度（10%）。球员按能力降序，前11人均值占40%、第12—18人均值占60%。各项以有效球队的联赛百分位评分，同分取平均名次、全相同为50分。最低样本：联赛10场、有效xG8场、客场4场、球员能力18人，持续性至少1个完整窗口；缺失不补值、不重新分配权重，标注未知。宽：总分≥75且净xG>0、场均积分≥1.6、客场场均积分≥1.2；窄：总分≥55且净xG>0、场均积分≥1.3；其余为无。评级按未舍入分数判断。数据来自本地比赛xG/xGA、积分、主客场及team.sqlite球员能力快照。此为初始规则设计，未做历史校准；不使用盘口、赢盘率、阵型固定率或休息天数作为评分。`,
    canslim: `CAN SLIM 是欧奈尔的「找正在变强的球队」七维度打分法，每项 1-10 分，七项加起来满分 70：C 近期表现（近 5 场赢球与赢盘）、A 中长期趋势（近 15 场积分是否在涨）、N 新驱动力（新援、伤愈复出、阵型变化等「变强的原因」）、S 盘口供需（盘口在加深还是调浅、赢盘率）、L 龙头地位（赢盘率/积分在同档球队里排第几）、I 庄家认可（盘口深度是否被庄家持续加深）、M 大环境（主客场、休息天数、对手强弱）。综合评级按七项总分折算：S≥59.5、A≥52.5、B≥42、C≥31.5、D<31.5；单项 ≥7 分算「亮灯」。B 是「中等」档：有 1-2 个维度亮灯（比如赢盘率或新援不错），但整体及格、不全面，属于继续观察档；按欧奈尔原标准七维度全亮才值得跟踪，所以 B/C 都不算买入信号。数据来源：比分、赢盘结算、xG、首发/伤停名单、赛程。`,
    formula: `格雷厄姆合理让球取本赛季本队同主客、对手与目标对手同广实档次的历史初盘均值，按本队视角计算；5/10/20指筛选后最近的同类样本数，实际不足时展示实际场数，无样本不估值。历史验证仅取该场之前的记录，分档使用当前广实分档，并非历史时点分档。安全边际阈值 ${MARGIN_MIN}。其他理论沿用《股票中常用的理论方法.md》与《分析球队prompt.md》。`,
    market: `投注比例、水位变化、终盘、跨赛季往绩、教练/引援新闻等数据未接入，标注为缺失或近似。`,
  };
  const teams = teamDataList.map((entry) => {
    const overview = buildOverview(entry);
    const graham = buildGraham(entry, byId, rows, roundById, tierByName);
    entry.next = graham.next;
    const tierIndex = tierByName.get(entry.team.name);
    const tierRows = tierIndex === undefined ? [] : (tiers[tierIndex] ?? []);
    const peerEntries = tierRows
      .filter((row) => row['球队'] !== entry.team.name)
      .map((row) => byName.get(row['球队']))
      .filter(Boolean)
      .slice(0, 6);
    const peerInfo = tierRows
      .filter((row) => row['球队'] !== entry.team.name)
      .map((row) => ({ name: row['球队'], displayName: displayNames.get(row['球队']) ?? row['球队'], broadScore: row['广实排名分'] }))
      .slice(0, 6);
    const sections = {
      overview,
      graham,
      grahamNumber: buildGrahamNumber(entry, teamDataList),
      moat: buildMoat(entry, teamDataList, peerEntries),
      marks: buildMarks(entry, teamDataList),
      dow: buildDow(entry, teamDataList),
      elliott: buildElliott(entry),
      canslim: buildCanslim(entry, teamDataList),
      indicators: buildIndicators(entry, teamDataList, peerEntries),
    };
    sections.memo = buildMemo(entry, sections);
    return {
      id: entry.team.id,
      name: entry.team.name,
      displayName: displayNames.get(entry.team.name) ?? entry.team.name,
      rank: entry.rank,
      peers: {
        tier: tierIndex === undefined ? null : tierIndex + 1,
        tierName: tierIndex === undefined ? '未分档' : (TIER_NAMES[tierIndex] ?? `第${tierIndex + 1}档次`),
        list: peerInfo,
      },
      matches: entry.series.map((item) => ({
        round: item.round,
        date: item.date,
        venue: item.venue,
        opponent: item.opponent,
        score: item.score,
        result: item.result,
        points: item.points,
        xg: item.xg,
        xga: item.xga,
        shots: item.shots,
        poss: item.poss,
        line: item.lineText,
        settle: item.settle === 1 ? '赢盘' : item.settle === -1 ? '输盘' : '走盘',
        rest: item.restDays,
      })),
      sections,
    };
  });
  return {
    league: loadOptions.league,
    season: loadOptions.season,
    marginMin: MARGIN_MIN,
    sources,
    teams,
    notes: [
      `数据来源：各球队文件夹 basicData/${context.shortSeason}/{matchId} 的赛果、xG、射门、控球与阵容文件，盘口为本地赛程 ${scheduleName} 的初盘让球（下标 10）。`,
      '投注比例、水位变化、终盘、跨赛季往绩、教练/引援新闻等数据未接入，相关维度明确标注为缺失或近似。',
      '本页输出为数据驱动的模型信号，仅供研究参考，不构成投注建议。',
    ],
  };
}

module.exports = {
  MARGIN_MIN,
  clamp,
  round,
  quarterLines,
  settleLine,
  formatHandicap,
  formatFairHandicap,
  comparableFairLine,
  buildGraham,
  avgAt,
  avgBefore,
  tallyLast,
  rolling,
  percentileRank,
  grahamNumber,
  emaLast,
  coverRate,
  classifyMarksSeason,
  classifyDowVolume,
  classifyDowSecondary,
  labelWaves,
  bollinger,
  atr,
  moatMetrics,
  moatPercentile,
  moatRating,
  moatCore,
  buildMemo,
  buildTiers,
  TIER_NAMES,
  createMasterTheoryData,
};
