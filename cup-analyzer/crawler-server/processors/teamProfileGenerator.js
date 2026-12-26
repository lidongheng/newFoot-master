const path = require('path');
const fs = require('fs');
const profileDataUtil = require('../utils/teamProfileData');
const { readFutureSchedule } = require('../utils/teamScheduleData');
const { fetchDongqiudiLineup } = require('../utils/dongqiudiMatchReport');
const BaseCrawler = require('../crawlers/base');
const config = require('../config');
const { readJSON, readFile, saveMarkdown, fileExists } = require('../utils/fileWriter');
const predLineupUtil = require('../utils/predictedStartingLineup');
const recommendedLineupUtil = require('../utils/recommendedLineup');

/** 英超/澳超/韩K联及欧冠模块：联赛式档位与俱乐部备注 */
function useLeagueStyleAnalysis() {
  const k = config.activeCupKey || '';
  return (
    config.type === 'league' ||
    k === 'faCup' || k === 'eflCup' ||
    k === 'championsLeague' ||
    k === 'afcChampionsLeague' ||
    k === 'afcChampionsLeagueTwo' ||
    k === 'europaLeague' ||
    k === 'uefaConferenceLeague'
  );
}

/** 国家队画像流程需在按位置大名单中保留「所属俱乐部」列。 */
function isWorldCupNationalContext() {
  return config.isNation;
}

/** 俱乐部/联赛画像：名单与预测首发用「球衣号-姓名」；国家队仍只显示姓名 */
function formatClubJerseyLabel(p) {
  if (isWorldCupNationalContext()) return p.name;
  const raw = p.number;
  if (raw == null || raw === '') return p.name;
  const s = String(raw).trim();
  if (s === '' || s === '-') return p.name;
  return `${s}-${p.name}`;
}

/** 球队阵容名单展示：需要稳定输出球衣号，缺失时延续原逻辑只显示姓名 */
function formatSquadJerseyLabel(p) {
  const raw = p.number;
  if (raw == null || raw === '') return p.name;
  const s = String(raw).trim();
  if (s === '' || s === '-') return p.name;
  return `${s}-${p.name}`;
}

/** 身价列（万）或 JSON socialStatus → 展示用，如 6500万 */
function getMarketValueRaw(p) {
  const mv = p.marketValue;
  const s = String(mv ?? '').trim();
  if (s && s !== '-') return mv;
  const ss = p.socialStatus;
  const t = String(ss ?? '').trim();
  return t && t !== '-' ? ss : null;
}

function formatMarketValueForDisplay(p) {
  const raw = getMarketValueRaw(p);
  const s = String(raw ?? '').trim();
  if (!s || s === '-' || /^0+(?:\.0+)?(?:万|亿)?$/.test(s)) return null;
  if (/[万亿]/.test(s)) return s;
  const n = s.replace(/,/g, '');
  if (/^\d+(\.\d+)?$/.test(n)) return `${n}万`;
  return s;
}

/** 例：33岁；无效则省略 */
function formatAgeForDisplay(p) {
  const a = p.age;
  if (a == null || a === '') return null;
  const n = parseInt(String(a), 10);
  if (Number.isNaN(n) || n < 14 || n > 55) return null;
  return `${n}岁`;
}

/** FIFA 综合能力值：手工未填时不展示，保持既有缺省省略逻辑 */
function formatAbilityForDisplay(p) {
  const ability = p.ability;
  const s = String(ability ?? '').trim();
  if (!s || s === '-' || Number(s) === 0) return null;
  return s;
}

/** FIFA 综合能力值转数值；手工未填或非数值时不参与能力优先排序 */
function parseAbilityValue(p) {
  const s = String(p.ability ?? '').trim();
  if (!s || s === '-') return null;
  const n = parseInt(s, 10);
  if (Number.isNaN(n)) return null;
  return n;
}

/** 大名单行展示：统计缺失时附上可用的俱乐部、位置、能力、年龄和身价。 */
function formatPlayerNameWithClub(p, allSameNonEmptyClub, normalizePositionCode) {
  const national = isWorldCupNationalContext();
  const displayName = formatSquadJerseyLabel(p);
  const club = String(p.currentClub || '').trim();
  const missing = !club || club === '-';
  const posCode =
    typeof normalizePositionCode === 'function' ? normalizePositionCode(p.position) : null;
  const ability = formatAbilityForDisplay(p);
  const ageSeg = formatAgeForDisplay(p);
  const mv = formatMarketValueForDisplay(p);

  const parts = [];
  if (national && (missing || !allSameNonEmptyClub)) parts.push(missing ? '-' : club);
  if (!national && !missing && !allSameNonEmptyClub) parts.push(club);
  if (posCode) parts.push(posCode);
  if (ability) parts.push(ability);
  const nationality = String(p.nationality ?? '').trim();
  if (nationality && nationality !== '-' && nationality !== '0') parts.push(nationality);
  if (ageSeg) parts.push(ageSeg);
  if (mv) parts.push(mv);
  if (parts.length === 0) return displayName;
  return `${displayName}(${parts.join('，')})`;
}

function computeAllSameNonEmptyClub(players) {
  const clubs = players
    .map((p) => String(p.currentClub || '').trim())
    .filter((c) => c && c !== '-');
  if (clubs.length === 0) return false;
  return new Set(clubs).size === 1;
}

/** 表格/JSON 单元格转非负整数，无效则 null */
function parseStatIntCell(v) {
  const s = String(v ?? '').trim();
  if (s === '' || s === '-') return null;
  const n = parseInt(s, 10);
  return Number.isNaN(n) ? null : n;
}

/** 画像 TOP5 表格「球衣号」列：无效则为 - */
function formatJerseyForTableCell(p) {
  const raw = p.number;
  if (raw == null || raw === '') return '-';
  const s = String(raw).trim();
  if (s === '' || s === '-') return '-';
  return s;
}

/** 进球/助攻：缺失视为 0（专供 TOP5 表，与 getPlayerSeasonStatsQuad 分离） */
function getStatIntOrZero(p, key) {
  const v = parseStatIntCell(p[key]);
  return v === null ? 0 : v;
}

/**
 * 赛季进球或助攻 TOP5：主键降序，并列用另一项降序，再按姓名稳定排序
 * @param {'goals'|'assists'} primaryKey
 * @returns {{ number: any, name: string, position: string, value: number }[]}
 */
function analyzeStatTop5(players, primaryKey) {
  if (!players || players.length === 0) return [];
  const secondaryKey = primaryKey === 'goals' ? 'assists' : 'goals';
  // 未取得统计的球员不参与该项排名，不能把缺失数据当作零球或零助攻。
  const rows = players.filter((p) => parseStatIntCell(p[primaryKey]) !== null).map((p) => {
    const primary = getStatIntOrZero(p, primaryKey);
    const secondary = getStatIntOrZero(p, secondaryKey);
    const name = String(p.name || '');
    return { p, primary, secondary, name };
  });
  rows.sort((a, b) => {
    if (b.primary !== a.primary) return b.primary - a.primary;
    if (b.secondary !== a.secondary) return b.secondary - a.secondary;
    return a.name.localeCompare(b.name, 'zh-Hans-CN');
  });
  return rows.slice(0, 5).map((r) => ({
    number: r.p.number,
    name: r.p.name,
    position: r.p.position || '-',
    value: r.primary,
  }));
}

/**
 * 赛季统计：联赛 squad-final 为 appearances/starts/goals/assists；player_center 回退 caps/lineups
 * @returns {{ apps: number, starts: number, goals: number, assists: number } | null}
 */
function getPlayerSeasonStatsQuad(p) {
  let apps = p.appearances ?? p.caps;
  let starts = p.starts ?? p.lineups;
  let goals = p.goals;
  let assists = p.assists;
  apps = parseStatIntCell(apps);
  starts = parseStatIntCell(starts);
  goals = parseStatIntCell(goals);
  assists = parseStatIntCell(assists);
  // 各项统计独立展示，缺失某一项不影响其余已有数据。
  if ([apps, starts, goals, assists].every((value) => value === null)) return null;
  return { apps, starts, goals, assists };
}

/** 统计半角括号：零值沿用联赛规则省略，国家队同时保留所属俱乐部。 */
function formatStatsParen(p, positionCode) {
  const q = getPlayerSeasonStatsQuad(p);
  if (!q) return null;
  let core = '';
  if (q.apps > 0) core += `${q.apps}场`;
  if (q.starts > 0) core += `${q.starts}首发`;
  if (q.goals > 0) core += `${q.goals}球`;
  if (q.assists > 0) core += `${q.assists}助`;

  const parts = [];
  if (core) parts.push(core);
  if (isWorldCupNationalContext()) {
    const club = String(p.currentClub || '').trim();
    if (club && club !== '-') parts.push(club);
  }
  if (positionCode) parts.push(positionCode);
  else if (isWorldCupNationalContext() && ['DF', 'MF', 'FW'].includes(p.position)) parts.push(p.position);
  const ability = formatAbilityForDisplay(p);
  if (ability) parts.push(ability);
  const nationality = String(p.nationality ?? '').trim();
  if (nationality && nationality !== '-' && nationality !== '0') parts.push(nationality);
  const ageSeg = formatAgeForDisplay(p);
  if (ageSeg) parts.push(ageSeg);
  const mv = formatMarketValueForDisplay(p);
  if (mv) parts.push(mv);
  if (parts.length === 0) return null;
  return `(${parts.join('，')})`;
}

/**
 * 按位置大名单单行展示：可用赛季统计优先；无统计时展示可用的球员资料。
 * @param {(raw: string) => string|null} normalizePositionCode 与阵型一致的英文位置缩写
 */
function formatPlayerSquadLine(p, allSameNonEmptyClub, normalizePositionCode, showPlayerDetails = true) {
  const base = formatSquadJerseyLabel(p);
  if (!showPlayerDetails) return base;
  const posCode =
    typeof normalizePositionCode === 'function' ? normalizePositionCode(p.position) : null;
  const statParen = formatStatsParen(p, posCode);
  if (statParen) return `${base}${statParen}`;
  return formatPlayerNameWithClub(p, allSameNonEmptyClub, normalizePositionCode);
}

/**
 * 球队画像生成器 - 从大名单数据自动分析球队特征
 *
 * 分析维度：主教练与阵型（元数据）、按位置 26 人名单、预测首发、年龄结构、身高、身价、位置深度、打法推断、球队目标
 * 输入（优先）: cup-analyzer/.../squad-final/group-X/{队名}.md（最终26人，含 **主教练** / **阵型** 元数据）
 * 回退: output/player_center/{teamSerial}.json + c75.js + 冠军赔率.md（无主教练/阵型时相应章节为提示）
 * 输出: cup-analyzer/theWorldCup/teamProfile/group-X/{队名}.md
 *
 * 当数据来源为 squad-final 时，生成画像后会根据当前解析的球员列表**回写**该 md 末尾的「## 统计摘要」（总人数、平均年龄、平均身高、位置分布）。
 * 「五、身价分析」含身价/进球/助攻 TOP5 表（球衣号列；进球助攻缺失按 0，世界杯未开赛时多为 0）。
 *
 * CLI: node processors/teamProfileGenerator.js [--source final|raw] [--team 序号]
 */

/** 画像「按位置大名单」固定逻辑分组（合并相近位置），顺序从后到前 */
const POSITION_GROUPS_FOR_PROFILE = [
  { label: '门将', codes: ['GK'] },
  { label: '右后卫', codes: ['RB', 'RWB'] },
  { label: '中后卫', codes: ['CB', 'LCB', 'RCB'] },
  { label: '左后卫', codes: ['LB', 'LWB'] },
  { label: '后卫（未细分）', codes: ['DF'] },
  { label: '后腰', codes: ['CDM', 'RDM', 'LDM'] },
  { label: '前腰', codes: ['CAM', 'CM'] },
  { label: '中场（未细分）', codes: ['MF'] },
  { label: '右边锋', codes: ['RM', 'RW'] },
  { label: '左边锋', codes: ['LM', 'LW'] },
  { label: '中锋', codes: ['ST', 'CF'] },
  { label: '前锋（未细分）', codes: ['FW'] },
];

const POSITION_GROUP_CODES = {
  GK: ['GK'],
  DF: ['CB', 'LB', 'RB', 'LCB', 'RCB', 'LWB', 'RWB'],
  MF: ['CDM', 'CM', 'LM', 'RM', 'CAM', 'LDM', 'RDM', 'LCM', 'RCM', 'LAM', 'RAM'],
  FW: ['CF', 'ST', 'LW', 'RW'],
};

const SUBSTITUTE_GROUP_ORDER = ['GK', 'DF', 'MF', 'FW'];
const SUBSTITUTE_GROUP_LABELS = { GK: '门将', DF: '后卫', MF: '中场', FW: '前锋' };
const SUBSTITUTE_GROUP_QUOTAS = { GK: 1, DF: 3, MF: 3, FW: 2 };

class TeamProfileGenerator extends BaseCrawler {
  constructor() {
    super('TeamProfileGenerator');
    this.championOdds = this.loadChampionOdds();
  }

  /**
   * 加载冠军赔率数据
   */
  loadChampionOdds() {
    const oddsPath = path.join(config.paths.cupAnalyzer, 'data', '冠军赔率.md');
    const content = readFile(oddsPath);
    if (!content) return {};

    const odds = {};
    content.split('\n').forEach((line) => {
      const parts = line.trim().split(/\s+/);
      if (parts.length >= 2 && !isNaN(parseFloat(parts[parts.length - 1]))) {
        const teamName = parts.slice(0, -1).join('');
        odds[teamName] = parseFloat(parts[parts.length - 1]);
      }
    });
    return odds;
  }

  /**
   * 查找球队所在小组字母（与 SquadProcessor 一致）
   */
  findGroupLetterForTeam(teamId, scheduleData) {
    const groupMap = this.buildGroupMap(scheduleData);
    const id = Number(teamId);
    for (const [letter, group] of Object.entries(groupMap)) {
      if (group.teams.some((t) => Number(t.teamId) === id)) return letter;
    }
    return null;
  }

  /**
   * 世界杯球队画像按小组分目录；其他赛事沿用平铺输出。
   */
  getTeamProfilePath(teamInfo, scheduleData) {
    const profileRoot = path.join(config.paths.cupAnalyzer, 'teamProfile');
    const directory = profileDataUtil.teamDirectory(config.paths.cupAnalyzer, teamInfo);
    if (isWorldCupNationalContext()) {
      const letter = this.findGroupLetterForTeam(teamInfo.id, scheduleData);
      if (letter) return path.join(profileRoot, `group-${letter}`, directory, `${teamInfo.chineseName}.md`);
    }
    return path.join(profileRoot, directory, `${teamInfo.chineseName}.md`);
  }

  /**
   * 世界杯球队描述按小组分目录维护；其他赛事沿用平铺读取。
   */
  getDescriptionPath(teamInfo, scheduleData) {
    const descriptionRoot = path.join(config.paths.cupAnalyzer, 'description');
    if (isWorldCupNationalContext()) {
      const letter = this.findGroupLetterForTeam(teamInfo.id, scheduleData);
      if (letter) return path.join(descriptionRoot, `group-${letter}`, `${teamInfo.chineseName}.md`);
    }
    return path.join(descriptionRoot, `${teamInfo.chineseName}.md`);
  }

  /**
   * 将「位置」列标准化为与阵型、POSITION_GROUPS 一致的英文缩写（与 squadProcessor 对齐并扩展）
   * @returns {string|null}
   */
  normalizePositionCode(raw) {
    // 国家队只有懂球帝位置大类时保留原粒度，不推测具体场上位置。
    if (config.isNation && ['DF', 'MF', 'FW'].includes(raw)) return raw;
    return predLineupUtil.normalizePositionCode(raw);
  }

  /**
   * 阵型对应 11 人位置列表（与 clubMatchAnalyzer.getPositionsForFormation 一致）
   * @param {string} formation 如 4-2-3-1 或 4231
   * @returns {string[]}
   */
  getPositionsForFormation(formation) {
    return predLineupUtil.getPositionsForFormation(formation);
  }

  /**
   * 按固定逻辑位置分组生成大名单行（球员名（俱乐部）以顿号连接）
   * @param {any[]} players
   * @returns {string}
   */
  buildPositionSquadList(players, showPlayerDetails = true) {
    if (!players || players.length === 0) return '';
    const formatSquadPlayer = this.createSquadPlayerLineFormatter(players, showPlayerDetails);
    const normPos = (raw) => this.normalizePositionCode(raw);
    const codeToPlayers = new Map();
    for (const p of players) {
      const code = this.normalizePositionCode(p.position);
      if (!code) continue;
      if (!codeToPlayers.has(code)) codeToPlayers.set(code, []);
      codeToPlayers.get(code).push(p);
    }
    const lines = [];
    const usedNames = new Set();
    for (const g of POSITION_GROUPS_FOR_PROFILE) {
      const bucket = [];
      for (const c of g.codes) {
        const list = codeToPlayers.get(c);
        if (list) bucket.push(...list);
      }
      const seen = new Set();
      const uniq = bucket.filter((p) => {
        if (seen.has(p.name)) return false;
        seen.add(p.name);
        return true;
      });
      uniq.forEach((p) => usedNames.add(p.name));
      if (uniq.length === 0) continue;
      const codesStr = g.codes.join('、');
      const playersStr = uniq.map((p) => formatSquadPlayer(p)).join('、');
      lines.push(`${g.label}(${codesStr})：${playersStr}`);
    }
    const rest = players.filter((p) => !usedNames.has(p.name));
    if (rest.length > 0) {
      lines.push(
        `其他：${rest.map((p) => formatSquadPlayer(p)).join('、')}`
      );
    }
    return lines.join('\n');
  }

  createSquadPlayerLineFormatter(players, showPlayerDetails = true) {
    const allSameNonEmptyClub = computeAllSameNonEmptyClub(players || []);
    const normPos = (raw) => this.normalizePositionCode(raw);
    return (player) => formatPlayerSquadLine(player, allSameNonEmptyClub, normPos, showPlayerDetails);
  }

  /**
   * 预测首发：按阵型分层，组内逗号、组间斜杠；每组内位置从右到左（与 getPositionsForFormation 切片反转一致）
   * @param {any[]} players
   * @param {string} formation 如 4-2-3-1
   * @returns {string}
   */
  buildPredictedStartingLineup(players, formation, showPlayerDetails = true) {
    const formatSquadPlayer = this.createSquadPlayerLineFormatter(players, showPlayerDetails);
    // 预测首发的球员展示与「球队阵容」保持同一套括号明细规则。
    return predLineupUtil.buildPredictedStartingLineupString(players, formation, (p) => formatSquadPlayer(p));
  }

  /**
   * 无出场统计且无伤停时，按手工能力值优先选择同位置首发。
   */
  sortPlayersByAbilityForLineup(players) {
    return (players || [])
      .map((player, index) => ({ player, index, ability: parseAbilityValue(player) }))
      .sort((a, b) => {
        const aHasAbility = a.ability !== null;
        const bHasAbility = b.ability !== null;
        if (aHasAbility && bHasAbility && b.ability !== a.ability) return b.ability - a.ability;
        if (aHasAbility !== bHasAbility) return aHasAbility ? -1 : 1;
        return a.index - b.index;
      })
      .map((row) => row.player);
  }

  /**
   * historyMatch 画像用：预测首发优先按真实出场数排序，缺失统计的球员保持原顺序靠后。
   */
  sortPlayersByAppearancesForLineup(players) {
    return (players || [])
      .map((player, index) => {
        const apps = parseStatIntCell(player.historyAppearances ?? player.appearances ?? player.caps);
        const starts = parseStatIntCell(player.historyStarts ?? player.starts ?? player.lineups);
        return { player, index, apps, starts };
      })
      .sort((a, b) => {
        const aHasApps = a.apps !== null;
        const bHasApps = b.apps !== null;
        if (aHasApps !== bHasApps) return aHasApps ? -1 : 1;
        if (aHasApps && bHasApps && b.apps !== a.apps) return b.apps - a.apps;

        const aHasStarts = a.starts !== null;
        const bHasStarts = b.starts !== null;
        if (aHasStarts !== bHasStarts) return aHasStarts ? -1 : 1;
        if (aHasStarts && bHasStarts && b.starts !== a.starts) return b.starts - a.starts;

        return a.index - b.index;
      })
      .map((row) => row.player);
  }

  /**
   * squad-final 国家队名单通常没有出场统计；有统计时保留原有按出场逻辑。
   */
  shouldPreferAbilityForLineup(players, injuredLines) {
    if (injuredLines && injuredLines.length > 0) return false;
    const hasSeasonStats = (players || []).some((p) => getPlayerSeasonStatsQuad(p));
    if (hasSeasonStats) return false;
    return (players || []).some((p) => parseAbilityValue(p) !== null);
  }

  /**
   * 联赛表：球衣号|姓名|年龄|身高|位置|身价|国籍|出场|首发|进球|助攻[|转会记录]（无俱乐部列）
   * 旧版 11 列数据 → split 后 length 13；含转会列时 12 列数据 → length 14。
   */
  isLeagueSquadTableRow(parts) {
    if (parts.length < 13) return false;
    const ageCol = parts[3];
    const heightCol = parts[4] || '';
    const n = parseInt(String(ageCol).trim(), 10);
    if (Number.isNaN(n) || n < 15 || n > 50) return false;
    return /cm/i.test(heightCol) || /^\d+$/.test(String(heightCol).replace(/cm/gi, '').trim());
  }

  /**
   * 按表头读列位置，兼容 squad-final 中已加/未加「能力」列的 Markdown 表。
   */
  buildMarkdownTableColumnMap(parts) {
    const map = {};
    parts.forEach((name, index) => {
      const key = String(name || '').trim();
      if (key) map[key] = index;
    });
    return map;
  }

  /**
   * 伤停/伤疑行与球员匹配：`球衣号-姓名` 或纯姓名
   * @param {any[]} players
   * @param {string} line
   * @returns {any|null}
   */
  findPlayerByInjuryLine(players, line) {
    const s = String(line || '').trim();
    if (!s || !players || players.length === 0) return null;
    const m = s.match(/^(\d+)\s*[-－]\s*(.+)$/);
    if (m) {
      const num = parseInt(m[1], 10);
      const namePart = m[2].trim();
      const byNum = players.filter((p) => Number(p.number) === num);
      if (byNum.length === 1) return byNum[0];
      const byBoth = players.find(
        (p) => Number(p.number) === num && (p.name || '').trim() === namePart
      );
      if (byBoth) return byBoth;
      return byNum[0] || null;
    }
    const exact = players.find((p) => (p.name || '').trim() === s);
    if (exact) return exact;
    return players.find((p) => (p.name || '').includes(s) || s.includes((p.name || '').trim())) || null;
  }

  /** 国家队按姓名合并统计；俱乐部保留原有球衣号匹配规则。 */
  overlayAnalyzerStatsOnSquadPlayers(squadPlayers, analyzerPlayersMap) {
    const analyzerPlayersByNumber = new Map();
    const analyzerPlayersByName = new Map();
    for (const analyzerPlayer of Object.values(analyzerPlayersMap || {})) {
      const number = Number(analyzerPlayer.number);
      if (Number.isFinite(number)) analyzerPlayersByNumber.set(number, analyzerPlayer);
      const name = String(analyzerPlayer.name || '').trim();
      if (name) analyzerPlayersByName.set(name, analyzerPlayer);
    }

    return (squadPlayers || []).map((player) => {
      const number = this.getPlayerJerseyNumber(player);
      const name = String(player.name || '').trim();
      let analyzerPlayer;
      if (config.isNation) {
        analyzerPlayer = analyzerPlayersByName.get(name);
      } else {
        analyzerPlayer = (number !== null ? analyzerPlayersByNumber.get(number) : null) ||
          analyzerPlayersByName.get(name);
      }
      if (!analyzerPlayer) return player;

      const stats = {};
      if (analyzerPlayer.caps != null) stats.caps = analyzerPlayer.caps;
      if (analyzerPlayer.lineups != null) stats.lineups = analyzerPlayer.lineups;
      if (analyzerPlayer.goals != null) stats.goals = analyzerPlayer.goals;
      if (analyzerPlayer.assists != null) stats.assists = analyzerPlayer.assists;
      return { ...player, ...stats };
    });
  }

  /**
   * 伤停/伤疑与阵容名单共用完整统计和资料格式，国家队保留所属俱乐部。
   */
  formatInjuryDoubtfulDisplayLine(p, national, showPlayerDetails = true) {
    const label = formatClubJerseyLabel(p);
    if (!showPlayerDetails) return label;
    if (national) {
      return formatPlayerSquadLine(p, false, predLineupUtil.normalizePositionCode, showPlayerDetails);
    }
    const positionCode = predLineupUtil.normalizePositionCode(p.position);
    const statParen = formatStatsParen(p, positionCode);
    if (statParen) return `${label}${statParen}`;
    return formatPlayerNameWithClub(p, true, predLineupUtil.normalizePositionCode);
  }

  parseInjuryLine(line) {
    const text = String(line || '').trim();
    const match = text.match(/^(\d+)\s*[-－]\s*(.+)$/);
    const number = match ? match[1] : null;
    let name = match ? match[2].trim() : text;
    name = name.replace(/[（(][^（）()]*[）)]\s*$/, '').trim();
    return { number, name };
  }

  isSameInjuryRecord(first, second) {
    if (first.number != null && second.number != null) return Number(first.number) === Number(second.number);
    const firstName = String(first.name || '').trim();
    const secondName = String(second.name || '').trim();
    return firstName !== '' && firstName === secondName;
  }

  // 单次批处理内，主客队和两次画像命令共用同一场的伤停列表。
  async fetchProfileLineup(matchId) {
    const dir = process.env.CUP_PROFILE_LINEUP_DIR;
    if (!dir) return fetchDongqiudiLineup(matchId);
    if (!/^\d+$/.test(matchId)) throw new Error('比赛 ID 无效');
    const file = path.join(dir, `${matchId}.json`);
    if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
    const { sideline } = await fetchDongqiudiLineup(matchId);
    if (!Array.isArray(sideline?.team_A) || !Array.isArray(sideline?.team_B)) {
      throw new Error('阵容接口缺少主客队伤停列表');
    }
    fs.writeFileSync(file, JSON.stringify({ sideline }));
    this.log(`已请求懂球帝阵容 ${matchId}`);
    return { sideline };
  }

  async mergeDongqiudiInjuries(teamInfo, injured, doubtful, manualSections, update) {
    const records = {
      injured: injured.map((raw) => ({ ...this.parseInjuryLine(raw), status: 'injured', source: 'manual', raw })),
      doubtful: doubtful.map((raw) => ({ ...this.parseInjuryLine(raw), status: 'doubtful', source: 'manual', raw })),
    };
    const lines = { injured: injured.slice(), doubtful: doubtful.slice() };

    try {
      const futureSchedule = update ? update.schedule : readFutureSchedule(manualSections.join('\n'), teamInfo.id);
      if (!futureSchedule || !futureSchedule.currentMatch || !futureSchedule.currentMatch.matchId) {
        throw new Error('赛程缺少当前比赛 ID');
      }
      const currentMatch = futureSchedule.currentMatch;
      if (futureSchedule.sourceTeamId == null || currentMatch.homeTeamId == null || currentMatch.awayTeamId == null) {
        throw new Error('当前比赛缺少懂球帝球队 ID');
      }
      let side = null;
      if (String(futureSchedule.sourceTeamId) === String(currentMatch.homeTeamId)) side = 'team_A';
      if (String(futureSchedule.sourceTeamId) === String(currentMatch.awayTeamId)) side = 'team_B';
      if (!side) throw new Error('当前球队 ID 与本场主客队 ID 不匹配');

      const lineupData = await this.fetchProfileLineup(currentMatch.matchId);
      const sideline = lineupData.sideline;
      if (!sideline || !Array.isArray(sideline[side])) throw new Error(`响应缺少 ${side} 伤停列表`);

      const apiRecords = [];
      for (const entry of sideline[side]) {
        const name = String(entry.name || '').trim();
        const reason = String(entry.reason || '').trim();
        if (!name || !reason) throw new Error('伤停列表中的球员名称或原因缺失');
        apiRecords.push({
          number: entry.shirtnumber,
          name,
          reason,
          reasonClass: entry.reason_class,
          personId: entry.person_id == null ? undefined : String(entry.person_id),
          status: reason === '待定' ? 'doubtful' : 'injured',
          source: 'dongqiudi',
        });
      }

      for (const record of apiRecords) {
        const category = record.status;
        const duplicate =
          records.injured.some((manual) => this.isSameInjuryRecord(manual, record)) ||
          records.doubtful.some((manual) => this.isSameInjuryRecord(manual, record));
        if (duplicate) continue;
        records[category].push(record);
        const label = record.number === null ? record.name : `${record.number}-${record.name}`;
        lines[category].push(`${label}（${record.reason}）`);
      }
    } catch (error) {
      // 局部更新失败时保留原画像，禁止用人工名单覆盖接口数据。
      if (update) throw error;
      this.log(`${teamInfo.chineseName} 懂球帝伤停伤疑未获取，沿用人工名单: ${error.message}`);
    }

    return { ...lines, records };
  }

  formatInjuryMarkdownLine(players, raw, national, showPlayerDetails) {
    const text = String(raw || '').trim();
    const parsed = this.parseInjuryLine(text);
    const suffix = text.match(/[（(]([^（）()]*)[）)]\s*$/);
    const base = suffix ? text.slice(0, suffix.index).trim() : text;
    const player = this.findPlayerByInjuryLine(players, base);
    const label = player
      ? this.formatInjuryDoubtfulDisplayLine(player, national, showPlayerDetails)
      : (parsed.number === null ? parsed.name : `${parsed.number}-${parsed.name}`);
    return suffix ? `${label}（${suffix[1]}）` : label;
  }

  /**
   * 解析 squad-final 下 Markdown：元数据（主教练、阵型）+ 大名单表格 + 伤停/伤疑
   * @returns {{ players: any[], coach: string|null, formation: string|null, injured: string[], doubtful: string[], manualSections: string[] }}
   */
  parseFinalSquadMarkdown(content) {
    const empty = {
      players: [],
      coach: null,
      formation: null,
      injured: [],
      doubtful: [],
      manualSections: [],
    };
    if (!content || !content.trim()) return empty;

    let coach = null;
    let formation = null;
    const sectionRe = /^##\s+(门将|后卫|中场|前锋)/;
    const labelToGroup = { 门将: 'GK', 后卫: 'DF', 中场: 'MF', 前锋: 'FW' };
    let currentGroup = null;
    const players = [];
    const injured = [];
    const doubtful = [];
    let lineMode = 'normal';
    let tableColumnMap = null;
    let inTeamSchedule = false;

    for (const line of content.split('\n')) {
      const trimmed = line.trim();
      if (trimmed === '<!-- TEAM_SCHEDULE_START -->') {
        inTeamSchedule = true;
        continue;
      }
      if (trimmed === '<!-- TEAM_SCHEDULE_END -->') {
        inTeamSchedule = false;
        continue;
      }
      if (inTeamSchedule) continue;

      if (trimmed.match(/^##\s+/)) {
        const m = trimmed.match(/^##\s+([^\n]+)/);
        const rawTitle = m ? m[1].trim() : '';
        const first = rawTitle.split(/[（(]/)[0].trim();
        if (first === '伤停' || first.startsWith('伤停')) {
          lineMode = 'injury';
          continue;
        }
        if (first === '伤疑' || first.startsWith('伤疑')) {
          lineMode = 'doubtful';
          continue;
        }
        lineMode = 'normal';
      }

      if (lineMode === 'injury') {
        if (!trimmed) continue;
        if (trimmed.startsWith('<!--')) continue;
        injured.push(trimmed);
        continue;
      }
      if (lineMode === 'doubtful') {
        if (!trimmed) continue;
        if (trimmed.startsWith('<!--')) continue;
        doubtful.push(trimmed);
        continue;
      }

      if (!trimmed) continue;

      const coachMatch = trimmed.match(/\*\*主教练\*\*[:：]\s*(.+)/);
      if (coachMatch) {
        coach = coachMatch[1].trim();
        continue;
      }
      const formationMatch = trimmed.match(/\*\*阵型\*\*[:：]\s*(.+)/);
      if (formationMatch) {
        formation = formationMatch[1].trim();
        continue;
      }

      const sec = trimmed.match(sectionRe);
      if (sec) {
        currentGroup = labelToGroup[sec[1]] || 'MF';
        continue;
      }
      if (!currentGroup || !trimmed.startsWith('|')) continue;
      const parts = trimmed.split('|').map((s) => s.trim());
      if (trimmed.includes('球衣号') && trimmed.includes('姓名')) {
        tableColumnMap = this.buildMarkdownTableColumnMap(parts);
        continue;
      }
      if (parts.length < 10) continue;
      const jersey = parts[1];
      const name = parts[2];
      if (!name || name.includes('---') || name === '姓名') continue;
      if (jersey && /^[\-:|]+$/.test(jersey.replace(/\s/g, '')) && name.includes('---')) continue;

      if (this.isLeagueSquadTableRow(parts)) {
        const ageL = parseInt(parts[3], 10);
        const heightL = parseInt(String(parts[4] || '').replace(/cm/gi, '').trim(), 10);
        let numL = null;
        if (jersey && jersey !== '-') {
          numL = /^[0-9]+$/.test(jersey) ? parseInt(jersey, 10) : jersey;
        }
        const leagueRow = {
          number: numL,
          name,
          currentClub: '-',
          age: Number.isNaN(ageL) ? null : ageL,
          height: Number.isNaN(heightL) ? null : heightL,
          position: parts[5] || '-',
          nationality: parts[7] || '-',
          marketValue: parts[6] || '-',
          ability: tableColumnMap && tableColumnMap['能力'] != null ? parts[tableColumnMap['能力']] || '-' : '-',
          positionGroup: currentGroup,
          appearances: parseStatIntCell(parts[8]),
          starts: parseStatIntCell(parts[9]),
          goals: parseStatIntCell(parts[10]),
          assists: parseStatIntCell(parts[11]),
        };
        if (parts.length >= 14) {
          const transferCol = parts[12];
          if (transferCol != null && String(transferCol).trim() !== '') {
            leagueRow.transferSummary = String(transferCol).trim();
          }
        }
        players.push(leagueRow);
        continue;
      }

      if (parts.length < 10) continue;
      const ageW = parseInt(parts[4], 10);
      const heightW = parseInt(String(parts[5] || '').replace(/cm/gi, '').trim(), 10);
      const abilityIndex = tableColumnMap && tableColumnMap['能力'] != null ? tableColumnMap['能力'] : null;
      const nationalityIndex =
        tableColumnMap && tableColumnMap['国籍'] != null ? tableColumnMap['国籍'] : 8;
      let numW = null;
      if (jersey && jersey !== '-') {
        numW = /^[0-9]+$/.test(jersey) ? parseInt(jersey, 10) : jersey;
      }

      const squadPlayer = {
        number: numW,
        name,
        currentClub: parts[3] || '-',
        age: Number.isNaN(ageW) ? null : ageW,
        height: Number.isNaN(heightW) ? null : heightW,
        position: parts[6] || '-',
        nationality: parts[nationalityIndex] || '-',
        marketValue: parts[7] || '-',
        ability: abilityIndex === null ? '-' : parts[abilityIndex] || '-',
        transferSummary: tableColumnMap && tableColumnMap['转会记录'] != null ? parts[tableColumnMap['转会记录']] : null,
        positionGroup: currentGroup,
      };
      // 国家队名单按表头读取分析器统计，避免新增列影响俱乐部、号码和位置字段。
      if (tableColumnMap && tableColumnMap['出场'] != null && tableColumnMap['首发'] != null) {
        squadPlayer.appearances = parseStatIntCell(parts[tableColumnMap['出场']]);
        squadPlayer.starts = parseStatIntCell(parts[tableColumnMap['首发']]);
      }
      if (tableColumnMap && tableColumnMap['进球'] != null && tableColumnMap['助攻'] != null) {
        squadPlayer.goals = parseStatIntCell(parts[tableColumnMap['进球']]);
        squadPlayer.assists = parseStatIntCell(parts[tableColumnMap['助攻']]);
      }
      players.push(squadPlayer);
    }
    return { players, coach, formation, injured, doubtful, manualSections: [] };
  }

  /**
   * description 中手工维护的画像段落，按标题在文件里的出现顺序原样透传。
   */
  extractManualProfileSections(content) {
    const sections = [
      { title: '参考球队', prefix: true },
      { title: '第一场赛后复盘' },
      { title: '球队打法' },
      { title: '球员简介' },
      { title: '其他信息' },
    ];
    return sections
      .map((section) => this.extractMarkdownSection(content, section.title, { prefix: section.prefix }))
      .filter((section) => section);
  }

  /**
   * 原样截取指定二级标题段落，供人工内容透传到球队画像。
   */
  extractMarkdownSection(content, title, options = {}) {
    const lines = String(content || '').split('\n');
    let start = -1;
    for (let i = 0; i < lines.length; i += 1) {
      const heading = lines[i].trim();
      const matched = options.prefix ? heading.startsWith(`## ${title}`) : heading === `## ${title}`;
      if (matched) {
        start = i;
        break;
      }
    }
    if (start === -1) return null;

    let end = lines.length;
    for (let i = start + 1; i < lines.length; i += 1) {
      if (/^##\s+/.test(lines[i].trim())) {
        end = i;
        break;
      }
    }
    const section = lines.slice(start, end).join('\n').trimEnd();
    return section.trim() ? section : null;
  }

  loadManualProfileSections(teamInfo, scheduleData) {
    const descriptionPath = this.getDescriptionPath(teamInfo, scheduleData);
    const manualSections = fileExists(descriptionPath)
      ? this.extractManualProfileSections(readFile(descriptionPath))
      : [];
    const squadFinalRoot = config.paths.squadFinal || path.join(config.paths.cupAnalyzer, 'squad-final');
    const flatPath = path.join(squadFinalRoot, `${teamInfo.chineseName}.md`);
    const letter = this.findGroupLetterForTeam(teamInfo.id, scheduleData);
    const groupPath = path.join(squadFinalRoot, letter ? `group-${letter}` : 'misc', `${teamInfo.chineseName}.md`);
    const finalPath = fileExists(flatPath) ? flatPath : groupPath;
    if (fileExists(finalPath)) {
      const content = readFile(finalPath);
      const start = content.indexOf('<!-- TEAM_SCHEDULE_START -->');
      const end = content.indexOf('<!-- TEAM_SCHEDULE_END -->');
      if (start >= 0 && end > start) {
        manualSections.push(content.slice(start, end + '<!-- TEAM_SCHEDULE_END -->'.length));
      }
    }
    return manualSections;
  }

  /**
   * 与 squadProcessor 一致：根据球员数组生成「## 统计摘要」Markdown 块（不含前文）
   */
  buildSquadFinalStatsMarkdown(players) {
    const gk = players.filter((p) => p.positionGroup === 'GK').length;
    const df = players.filter((p) => p.positionGroup === 'DF').length;
    const mf = players.filter((p) => p.positionGroup === 'MF').length;
    const fw = players.filter((p) => p.positionGroup === 'FW').length;
    const validAges = players.filter((p) => p.age).map((p) => p.age);
    const validHeights = players.filter((p) => p.height).map((p) => p.height);
    const avgAge = validAges.length
      ? (validAges.reduce((a, b) => a + b, 0) / validAges.length).toFixed(1)
      : '-';
    const avgHeight = validHeights.length
      ? (validHeights.reduce((a, b) => a + b, 0) / validHeights.length).toFixed(1)
      : '-';

    const lines = [];
    lines.push('## 统计摘要\n');
    lines.push(`- **总人数**: ${players.length}`);
    lines.push(`- **平均年龄**: ${avgAge}岁`);
    lines.push(`- **平均身高**: ${avgHeight}cm`);
    lines.push(`- **位置分布**: 门将${gk} / 后卫${df} / 中场${mf} / 前锋${fw}`);
    return lines.join('\n');
  }

  /**
   * 将 squad-final 文件中「## 统计摘要」及之后替换为根据 players 重算的内容；若无该标题则追加到文末
   */
  updateSquadFinalStatsFile(finalPath, players) {
    const content = readFile(finalPath);
    if (!content) return false;
    const statsBlock = this.buildSquadFinalStatsMarkdown(players);
    const marker = '## 统计摘要';
    const idx = content.indexOf(marker);
    const newContent =
      idx !== -1
        ? `${content.slice(0, idx).trimEnd()}\n\n${statsBlock}\n`
        : `${content.trimEnd()}\n\n${statsBlock}\n`;
    saveMarkdown(finalPath, newContent);
    return true;
  }

  /**
   * 若画像数据来自 squad-final，则回写该文件的统计摘要
   */
  syncSquadFinalStatsAfterProfile(finalPath, players, dataSource) {
    if (dataSource !== 'final' || !finalPath || !players || players.length === 0) return;
    this.updateSquadFinalStatsFile(finalPath, players);
    this.log(`已同步 squad-final 统计摘要: ${finalPath}`);
  }

  /**
   * 按 --source 解析球员列表：final 优先读 squad-final，否则读 player_center JSON；raw 仅 JSON
   * @returns {{ players: any[]|null, dataSource: 'final'|'raw'|null, finalPath: string|null, coach: string|null, formation: string|null }}
   */
  resolvePlayers(teamInfo, scheduleData, source = 'final') {
    const squadFinalRoot =
      config.paths.squadFinal || path.join(config.paths.cupAnalyzer, 'squad-final');
    const flatPath = path.join(squadFinalRoot, `${teamInfo.chineseName}.md`);
    const manualSections = this.loadManualProfileSections(teamInfo, scheduleData);

    if (source !== 'raw') {
      if (fileExists(flatPath)) {
        const mdContent = readFile(flatPath);
        const parsed = this.parseFinalSquadMarkdown(mdContent);
        if (parsed && parsed.players && parsed.players.length > 0) {
          return {
            players: parsed.players,
            dataSource: 'final',
            finalPath: flatPath,
            coach: parsed.coach,
            formation: parsed.formation,
            injured: parsed.injured || [],
            doubtful: parsed.doubtful || [],
            manualSections,
          };
        }
      }

      const letter = this.findGroupLetterForTeam(teamInfo.id, scheduleData);
      const groupFolder = letter ? `group-${letter}` : 'misc';
      const finalPath = path.join(squadFinalRoot, groupFolder, `${teamInfo.chineseName}.md`);

      if (fileExists(finalPath)) {
        const mdContent = readFile(finalPath);
        const parsed = this.parseFinalSquadMarkdown(mdContent);
        if (parsed && parsed.players && parsed.players.length > 0) {
          return {
            players: parsed.players,
            dataSource: 'final',
            finalPath,
            coach: parsed.coach,
            formation: parsed.formation,
            injured: parsed.injured || [],
            doubtful: parsed.doubtful || [],
            manualSections,
          };
        }
      }
    }

    const jsonPath = path.join(config.paths.playerCenter, `${teamInfo.id}.json`);
    if (source === 'raw') {
      const letter = this.findGroupLetterForTeam(teamInfo.id, scheduleData);
      const groupPath = path.join(squadFinalRoot, letter ? `group-${letter}` : 'misc', `${teamInfo.chineseName}.md`);
      const manualPath = fileExists(flatPath) ? flatPath : groupPath;
      const manual = fileExists(manualPath) ? this.parseFinalSquadMarkdown(readFile(manualPath)) : null;
      if (fileExists(jsonPath)) {
        return {
          players: readJSON(jsonPath),
          dataSource: 'raw',
          finalPath: null,
          coach: null,
          formation: null,
          injured: manual ? manual.injured : [],
          doubtful: manual ? manual.doubtful : [],
          manualSections,
        };
      }
      return {
        players: null,
        dataSource: null,
        finalPath: null,
        coach: null,
        formation: null,
        injured: manual ? manual.injured : [],
        doubtful: manual ? manual.doubtful : [],
        manualSections,
      };
    }

    if (fileExists(jsonPath)) {
      return {
        players: readJSON(jsonPath),
        dataSource: 'raw',
        finalPath: null,
        coach: null,
        formation: null,
        injured: [],
        doubtful: [],
        manualSections,
      };
    }
    return {
      players: null,
      dataSource: null,
      finalPath: null,
      coach: null,
      formation: null,
      injured: [],
      doubtful: [],
      manualSections,
    };
  }

  /**
   * 读取 clubMatchAnalyzer 报告（与 `npm run analyze:club-domestic` 输出一致），用于预测首发与联赛大名单对齐
   * @param {number} teamId
   * @returns {{ recommendedLineup: object[], mostUsedFormation: string, players: Record<string, object>|null } | null}
   */
  loadAnalyzerReport(teamId) {
    const p = path.join(config.paths.playerCenter, `${teamId}-new.json`);
    if (!fileExists(p)) return null;
    try {
      const data = readJSON(p);
      if (!data) return null;
      const players =
        data.players && typeof data.players === 'object' ? data.players : null;
      const hasPlayers = players && Object.keys(players).length > 0;
      const hasRec = Array.isArray(data.recommendedLineup) && data.recommendedLineup.length > 0;
      if (!hasPlayers && !hasRec) return null;
      return {
        recommendedLineup: Array.isArray(data.recommendedLineup) ? data.recommendedLineup : [],
        mostUsedFormation: data.mostUsedFormation || '',
        players: hasPlayers ? players : null,
      };
    } catch {
      return null;
    }
  }

  /**
   * analyzer 的 players 字典 ∩ squad-final 当前名单，并剔除伤停（伤疑保留）
   * @param {Record<string, object>} analyzerPlayersMap
   * @param {any[]} squadFinalPlayers
   * @param {string[]} injuredLines
   * @returns {Record<string, object>}
   */
  buildCandidatePool(analyzerPlayersMap, squadFinalPlayers, injuredLines) {
    const injuredResolved = (injuredLines || [])
      .map((line) => {
        const parsed = this.parseInjuryLine(line);
        const playerLine = parsed.number === null ? parsed.name : `${parsed.number}-${parsed.name}`;
        return this.findPlayerByInjuryLine(squadFinalPlayers, playerLine);
      })
      .filter(Boolean);
    const injuredNums = new Set(
      injuredResolved.map((p) => this.getPlayerJerseyNumber(p)).filter((n) => n !== null)
    );
    const injuredNames = new Set(
      injuredResolved.map((p) => String(p.name || '').trim()).filter(Boolean)
    );

    const squadNums = new Set();
    const squadNames = new Set();
    for (const sp of squadFinalPlayers || []) {
      if (sp.number != null && sp.number !== '') {
        const n = Number(sp.number);
        if (!Number.isNaN(n)) squadNums.add(n);
      }
      const nm = String(sp.name || '').trim();
      if (nm) squadNames.add(nm);
    }

    const out = {};
    for (const [key, ap] of Object.entries(analyzerPlayersMap || {})) {
      const num = ap.number != null ? Number(ap.number) : NaN;
      const nm = String(ap.name || '').trim();
      const inSquad =
        (Number.isFinite(num) && squadNums.has(num)) || (nm && squadNames.has(nm));
      if (!inSquad) continue;
      if (Number.isFinite(num) && injuredNums.has(num)) continue;
      if (nm && injuredNames.has(nm)) continue;
      out[key] = ap;
    }
    return out;
  }

  /**
   * 从 squad-final 球员列表中剔除伤停行解析到的球员（用于无 analyzer 或 analyzer 重算失败时的 fallback）
   * @param {any[]} squadPlayers
   * @param {string[]} injuredLines
   * @returns {any[]}
   */
  filterSquadPlayersExcludingInjured(squadPlayers, injuredLines) {
    const injuredResolved = (injuredLines || [])
      .map((line) => {
        const parsed = this.parseInjuryLine(line);
        const playerLine = parsed.number === null ? parsed.name : `${parsed.number}-${parsed.name}`;
        return this.findPlayerByInjuryLine(squadPlayers, playerLine);
      })
      .filter(Boolean);
    const injuredNums = new Set(
      injuredResolved.map((p) => this.getPlayerJerseyNumber(p)).filter((n) => n !== null)
    );
    const injuredNames = new Set(
      injuredResolved.map((p) => String(p.name || '').trim()).filter(Boolean)
    );
    return (squadPlayers || []).filter((p) => {
      const n = this.getPlayerJerseyNumber(p);
      const name = String(p.name || '').trim();
      return !(n !== null && injuredNums.has(n)) && !(name && injuredNames.has(name));
    });
  }

  /** 球衣号只接受完整数字，缺号时返回 null，供门将排序和球员去重使用。 */
  getPlayerJerseyNumber(player) {
    if (!player || player.number == null) return null;
    const raw = String(player.number).trim();
    if (!/^\d+$/.test(raw)) return null;
    return Number(raw);
  }

  /** 读取球员已知的位置代码；原始数据缺少位置列时按 positions 频次排列。 */
  getPlayerPositionCodes(player) {
    if (!player) return [];
    const rawPositions = Array.isArray(player.position) ? player.position : [player.position];
    const positionCodes = rawPositions
      .map((position) => this.normalizePositionCode(position))
      .filter(Boolean);
    if (positionCodes.length > 0) return [...new Set(positionCodes)];

    if (!player.positions || typeof player.positions !== 'object') return [];
    const rows = Object.entries(player.positions)
      .map(([position, count], index) => ({
        code: this.normalizePositionCode(position),
        count: parseStatIntCell(count),
        index,
      }))
      .filter((row) => row.code);
    rows.sort((a, b) => {
      if (a.count === null && b.count !== null) return 1;
      if (a.count !== null && b.count === null) return -1;
      if (a.count !== null && b.count !== null && b.count !== a.count) return b.count - a.count;
      return a.index - b.index;
    });
    return [...new Set(rows.map((row) => row.code))];
  }

  /** 优先使用人工名单的位置分组，原始数据则由标准位置代码推导。 */
  getPlayerPositionGroup(player, positionCodes = this.getPlayerPositionCodes(player)) {
    const declaredGroup = String(player && player.positionGroup || '').trim().toUpperCase();
    if (Object.prototype.hasOwnProperty.call(POSITION_GROUP_CODES, declaredGroup)) {
      return declaredGroup;
    }
    for (const code of positionCodes) {
      for (const [group, codes] of Object.entries(POSITION_GROUP_CODES)) {
        if (codes.includes(code)) return group;
      }
    }
    return null;
  }

  /** 球衣号或姓名匹配同一球员，兼容两条数据源之间缺少号码的情况。 */
  isSamePlayer(first, second) {
    const firstNumber = this.getPlayerJerseyNumber(first);
    const secondNumber = this.getPlayerJerseyNumber(second);
    if (firstNumber !== null && secondNumber !== null && firstNumber === secondNumber) return true;
    const firstName = String(first && first.name || '').trim();
    const secondName = String(second && second.name || '').trim();
    return firstName !== '' && firstName === secondName;
  }

  /** 首发数降序；数据缺失时保持原名单顺序。 */
  sortSubstituteRowsByStarts(rows) {
    return rows.slice().sort((a, b) => {
      if (a.starts === null && b.starts !== null) return 1;
      if (a.starts !== null && b.starts === null) return -1;
      if (a.starts !== null && b.starts !== null && b.starts !== a.starts) {
        return b.starts - a.starts;
      }
      return a.index - b.index;
    });
  }

  /** 按组内名额、首发位置优先级和赛季首发数生成最多 9 名替补。 */
  selectPredictedSubstitutes(players, starters, injuredLines) {
    const availablePlayers = this.filterSquadPlayersExcludingInjured(players, injuredLines);
    const starterPlayers = (starters || []).filter(Boolean);
    const candidateRows = [];

    availablePlayers.forEach((player, index) => {
      if (starterPlayers.some((starter) => this.isSamePlayer(player, starter))) return;
      if (candidateRows.some((row) => this.isSamePlayer(player, row.player))) return;
      const positionCodes = this.getPlayerPositionCodes(player);
      const group = this.getPlayerPositionGroup(player, positionCodes);
      if (!group) return;
      candidateRows.push({
        player,
        index,
        group,
        positionCodes,
        starts: parseStatIntCell(player.starts ?? player.lineups),
        jerseyNumber: this.getPlayerJerseyNumber(player),
      });
    });

    const selectedRows = [];
    for (const group of SUBSTITUTE_GROUP_ORDER) {
      const groupRows = candidateRows.filter((row) => row.group === group);
      const quota = SUBSTITUTE_GROUP_QUOTAS[group];
      let orderedRows = [];

      if (group === 'GK') {
        orderedRows = groupRows.sort((a, b) => {
          if (a.jerseyNumber === null && b.jerseyNumber !== null) return 1;
          if (a.jerseyNumber !== null && b.jerseyNumber === null) return -1;
          if (a.jerseyNumber !== null && b.jerseyNumber !== null && a.jerseyNumber !== b.jerseyNumber) {
            return a.jerseyNumber - b.jerseyNumber;
          }
          return a.index - b.index;
        });
      } else {
        const starterCodes = new Set();
        starterPlayers.forEach((starter) => {
          const starterCodesForPlayer = this.getPlayerPositionCodes(starter);
          if (this.getPlayerPositionGroup(starter, starterCodesForPlayer) !== group) return;
          starterCodesForPlayer.forEach((code) => starterCodes.add(code));
        });
        const samePositionRows = groupRows.filter((row) =>
          row.positionCodes.some((code) => starterCodes.has(code))
        );
        const otherRows = groupRows.filter((row) =>
          !row.positionCodes.some((code) => starterCodes.has(code))
        );
        orderedRows = [
          ...this.sortSubstituteRowsByStarts(samePositionRows),
          ...this.sortSubstituteRowsByStarts(otherRows),
        ];
      }

      selectedRows.push(...orderedRows.slice(0, quota));
    }

    // A short position group can be filled from unused players in the other groups.
    const remainingRows = candidateRows.filter((row) =>
      !selectedRows.some((selected) => this.isSamePlayer(row.player, selected.player))
    );
    const remainingSlots = 9 - selectedRows.length;
    if (remainingSlots > 0) {
      selectedRows.push(...this.sortSubstituteRowsByStarts(remainingRows).slice(0, remainingSlots));
    }
    return selectedRows.map((row) => row.player);
  }

  /** 替补沿用画像名单的球员格式，按实际位置组展示。 */
  buildPredictedSubstitutesList(players, substitutes, showPlayerDetails = true) {
    const formatSquadPlayer = this.createSquadPlayerLineFormatter(players, showPlayerDetails);
    const lines = [];
    for (const group of SUBSTITUTE_GROUP_ORDER) {
      const groupPlayers = substitutes.filter((player) =>
        this.getPlayerPositionGroup(player) === group
      );
      if (groupPlayers.length === 0) continue;
      lines.push(`${SUBSTITUTE_GROUP_LABELS[group]}：${groupPlayers.map(formatSquadPlayer).join('、')}`);
    }
    return lines.join('\n');
  }

  /**
   * 用最终名单覆盖首发资料：国家队按姓名匹配，俱乐部按球衣号匹配。
   * @param {object[]} lineupPlayers determineStartingLineup 返回的数组
   * @param {any[]} squadFinalPlayers parseFinalSquadMarkdown 的 players
   * @returns {object[]}
   */
  overlaySquadFinalOnLineupPlayers(lineupPlayers, squadFinalPlayers) {
    if (!lineupPlayers || lineupPlayers.length === 0) return lineupPlayers || [];
    if (!squadFinalPlayers || squadFinalPlayers.length === 0) return lineupPlayers;
    const byNum = new Map();
    const byName = new Map();
    for (const sp of squadFinalPlayers) {
      byName.set(sp.name, sp);
      const n = Number(sp.number);
      if (!Number.isNaN(n)) byNum.set(n, sp);
    }
    return lineupPlayers.map((p) => {
      const n = p.number != null ? Number(p.number) : NaN;
      let sq;
      if (config.isNation) {
        sq = byName.get(p.name);
      } else {
        sq = Number.isFinite(n) ? byNum.get(n) : null;
      }
      if (!sq) return p;
      const name =
        sq.name != null && String(sq.name).trim() !== '' ? String(sq.name).trim() : p.name;
      const pos =
        sq.position != null &&
        String(sq.position).trim() !== '' &&
        String(sq.position).trim() !== '-'
          ? String(sq.position).trim()
          : p.position;
      return { ...p, name, position: pos, ability: sq.ability };
    });
  }

  /**
   * 预测首发：与画像 / matchSquadGenerator 共用（阵型 squad-final 优先、analyzer 选人、伤停剔除）
   * @param {{ players: any[], formation: string|null, analyzerReport: object|null, injured: string[] }} opts
   * @returns {{ predLine: string, predFormationLabel: string|null, starters: object[] }}
   */
  computePredictedStartingLineup(opts) {
    const players = opts.players || [];
    const formation = opts.formation || null;
    const ar = opts.analyzerReport || null;
    const injuredLines = opts.injured || [];
    const formatSquadPlayer = this.createSquadPlayerLineFormatter(
      players,
      opts.showPlayerDetails !== false
    );
    const leagueStyle = useLeagueStyleAnalysis();

    let predLine = '';
    let predFormationLabel = formation;
    let starters = [];

    if (
      leagueStyle &&
      ar &&
      ar.players &&
      typeof ar.players === 'object' &&
      Object.keys(ar.players).length > 0
    ) {
      const effectiveFormation = formation || ar.mostUsedFormation;
      if (effectiveFormation) {
        const pool = this.buildCandidatePool(ar.players, players, injuredLines);
        const elevens = recommendedLineupUtil.determineStartingLineup(pool, effectiveFormation);
        if (elevens && elevens.length === 11) {
          starters = this.overlaySquadFinalOnLineupPlayers(elevens, players);
          predLine = predLineupUtil.formatAnalyzerRecommendedLineup(
            starters,
            effectiveFormation,
            (p) => formatSquadPlayer(p)
          );
          const fd = predLineupUtil.formationDigitsToDisplay(effectiveFormation);
          predFormationLabel = fd || String(effectiveFormation).trim();
        }
      }
    }

    if (!predLine && formation) {
      const filtered = this.filterSquadPlayersExcludingInjured(players, injuredLines);
      let lineupPool = filtered;
      if (opts.preferAppearancesForLineup) {
        lineupPool = this.sortPlayersByAppearancesForLineup(filtered);
      } else if (this.shouldPreferAbilityForLineup(filtered, injuredLines)) {
        lineupPool = this.sortPlayersByAbilityForLineup(filtered);
      }
      starters = predLineupUtil
        .selectPredictedStartingLineupPlayers(lineupPool, formation)
        .filter(Boolean);
      predLine = this.buildPredictedStartingLineup(
        lineupPool,
        formation,
        opts.showPlayerDetails !== false
      );
      predFormationLabel = formation;
    } else if (!predLine && leagueStyle && ar && ar.mostUsedFormation) {
      const filtered = this.filterSquadPlayersExcludingInjured(players, injuredLines);
      let lineupPool = filtered;
      if (opts.preferAppearancesForLineup) {
        lineupPool = this.sortPlayersByAppearancesForLineup(filtered);
      } else if (this.shouldPreferAbilityForLineup(filtered, injuredLines)) {
        lineupPool = this.sortPlayersByAbilityForLineup(filtered);
      }
      starters = predLineupUtil
        .selectPredictedStartingLineupPlayers(lineupPool, ar.mostUsedFormation)
        .filter(Boolean);
      predLine = this.buildPredictedStartingLineup(
        lineupPool,
        ar.mostUsedFormation,
        opts.showPlayerDetails !== false
      );
      const fd = predLineupUtil.formationDigitsToDisplay(ar.mostUsedFormation);
      predFormationLabel = fd || ar.mostUsedFormation;
    }

    return { predLine, predFormationLabel, starters };
  }

  /**
   * 分析年龄结构
   */
  analyzeAge(players) {
    const ages = players.filter((p) => p.age).map((p) => p.age);
    if (ages.length === 0) return { avg: 0, min: 0, max: 0, young: 0, prime: 0, veteran: 0 };

    const avg = (ages.reduce((a, b) => a + b, 0) / ages.length).toFixed(1);
    const young = ages.filter((a) => a <= 23).length;
    const prime = ages.filter((a) => a >= 24 && a <= 29).length;
    const veteran = ages.filter((a) => a >= 30).length;

    return {
      avg: parseFloat(avg),
      min: Math.min(...ages),
      max: Math.max(...ages),
      young,
      prime,
      veteran,
      distribution: { '≤23岁': young, '24-29岁': prime, '≥30岁': veteran },
    };
  }

  /**
   * 分析身高
   */
  analyzeHeight(players) {
    const heights = players.filter((p) => p.height && p.height > 0).map((p) => p.height);
    if (heights.length === 0) return { avg: 0, tallCount: 0 };

    return {
      avg: parseFloat((heights.reduce((a, b) => a + b, 0) / heights.length).toFixed(1)),
      min: Math.min(...heights),
      max: Math.max(...heights),
      tallCount: heights.filter((h) => h >= 185).length,
      shortCount: heights.filter((h) => h < 175).length,
    };
  }

  /**
   * 分析身价
   */
  analyzeMarketValue(players) {
    const values = players
      .map((p) => {
        if (!p.marketValue) return 0;
        const str = String(p.marketValue).replace(/,/g, '');
        const match = str.match(/([\d.]+)/);
        if (!match) return 0;
        const num = parseFloat(match[1]);
        if (str.includes('亿')) return num * 10000;
        return num;
      })
      .filter((v) => v > 0);

    if (values.length === 0) return { total: 0, avg: 0, top5: [] };

    const sorted = [...values].sort((a, b) => b - a);
    const total = values.reduce((a, b) => a + b, 0);

    const top5Players = players
      .map((p) => {
        let val = 0;
        if (p.marketValue) {
          const str = String(p.marketValue).replace(/,/g, '');
          const match = str.match(/([\d.]+)/);
          if (match) {
            val = parseFloat(match[1]);
            if (str.includes('亿')) val *= 10000;
          }
        }
        return { name: p.name, value: val, position: p.position, number: p.number };
      })
      .sort((a, b) => b.value - a.value)
      .slice(0, 5);

    return {
      total: Math.round(total),
      avg: Math.round(total / values.length),
      max: sorted[0],
      top5: top5Players,
    };
  }

  /**
   * 分析位置深度
   */
  analyzePositionDepth(players) {
    const depth = { GK: [], DF: [], MF: [], FW: [] };
    players.forEach((p) => {
      const group = depth[p.positionGroup] || depth.MF;
      group.push(p.name);
    });

    const warnings = [];
    if (depth.GK.length < 2) warnings.push('门将深度不足');
    if (depth.DF.length < 6) warnings.push('后卫深度偏薄');
    if (depth.MF.length < 6) warnings.push('中场深度偏薄');
    if (depth.FW.length < 4) warnings.push('前锋深度偏薄');

    return {
      GK: depth.GK.length,
      DF: depth.DF.length,
      MF: depth.MF.length,
      FW: depth.FW.length,
      warnings,
    };
  }

  /**
   * 推断打法风格
   */
  inferTacticalStyle(players, ageAnalysis, heightAnalysis, valueAnalysis) {
    const styles = [];

    if (heightAnalysis.avg >= 182 && heightAnalysis.tallCount >= 8) {
      styles.push('身体对抗型，定位球有空中优势');
    }
    if (heightAnalysis.avg < 178) {
      styles.push('技术型，地面配合为主');
    }
    if (ageAnalysis.avg >= 28) {
      styles.push('经验丰富，比赛阅读能力强，体能可能是隐患');
    }
    if (ageAnalysis.avg <= 25) {
      styles.push('年轻有冲劲，体能充沛，但经验不足');
    }
    if (ageAnalysis.prime >= 15) {
      styles.push('当打之年球员占主体，整体实力最强区间');
    }

    const fwCount = players.filter((p) => p.positionGroup === 'FW').length;
    const mfCount = players.filter((p) => p.positionGroup === 'MF').length;
    if (fwCount >= 8) styles.push('进攻配置充足，可能偏重攻势足球');
    if (mfCount >= 10) styles.push('中场配置厚实，可能偏重控球体系');

    return styles.length > 0 ? styles : ['需要更多比赛数据确认打法'];
  }

  /**
   * 推断球队目标
   */
  inferTeamGoal(teamName, valueAnalysis) {
    const odds = this.championOdds[teamName];

    if (useLeagueStyleAnalysis()) {
      let oddsGoal = '中游';
      if (odds) {
        if (odds <= 10) oddsGoal = '争冠热门';
        else if (odds <= 20) oddsGoal = '争四/争冠';
        else if (odds <= 40) oddsGoal = '欧战区';
        else if (odds <= 80) oddsGoal = '中游';
        else oddsGoal = '保级区';
      }

      let valueGoal = '中游';
      if (valueAnalysis.total >= 80000) valueGoal = '争冠热门';
      else if (valueAnalysis.total >= 50000) valueGoal = '争四/争冠';
      else if (valueAnalysis.total >= 25000) valueGoal = '欧战区';
      else if (valueAnalysis.total >= 10000) valueGoal = '中游';
      else valueGoal = '保级/陪跑';

      return { oddsGoal, valueGoal, odds: odds || '未知' };
    }

    let oddsGoal = '小组出线';

    if (odds) {
      if (odds <= 10) oddsGoal = '夺冠热门';
      else if (odds <= 20) oddsGoal = '四强候选';
      else if (odds <= 40) oddsGoal = '八强目标';
      else if (odds <= 80) oddsGoal = '小组出线';
      else oddsGoal = '陪跑/黑马';
    }

    let valueGoal = '小组出线';
    if (valueAnalysis.total >= 80000) valueGoal = '夺冠热门';
    else if (valueAnalysis.total >= 50000) valueGoal = '四强候选';
    else if (valueAnalysis.total >= 25000) valueGoal = '八强目标';
    else if (valueAnalysis.total >= 10000) valueGoal = '小组出线';
    else valueGoal = '陪跑/黑马';

    return { oddsGoal, valueGoal, odds: odds || '未知' };
  }

  /**
   * 生成单个球队画像 Markdown
   */
  generateProfileMarkdown(teamInfo, players, meta = {}) {
    const profilePlayers = this.overlayAnalyzerStatsOnSquadPlayers(
      players,
      meta.analyzerReport && meta.analyzerReport.players
    );
    const ageAnalysis = this.analyzeAge(players);
    const heightAnalysis = this.analyzeHeight(players);
    const valueAnalysis = this.analyzeMarketValue(players);
    // 进球、助攻排名使用已合并的赛季统计，squad-final 可能只包含球员资料。
    const goalsTop5 = analyzeStatTop5(profilePlayers, 'goals');
    const assistsTop5 = analyzeStatTop5(profilePlayers, 'assists');
    const positionDepth = this.analyzePositionDepth(players);
    const tacticalStyle = this.inferTacticalStyle(players, ageAnalysis, heightAnalysis, valueAnalysis);
    const teamGoal = this.inferTeamGoal(teamInfo.chineseName, valueAnalysis);
    const leagueStyle = useLeagueStyleAnalysis();
    const showPlayerDetails = meta.showPlayerDetails !== false;

    const dataTag =
      meta.dataSource === 'final' ? 'squad-final 确认名单' : 'player_center 数据（全量或回退）';
    const coach = meta.coach || null;
    const formation = meta.formation || null;

    const lines = [];
    lines.push(`# ${teamInfo.chineseName}（${teamInfo.englishName}）球队画像\n`);
    lines.push(`> 自动生成 | 基于${dataTag}分析`);
    if (coach) lines.push(`> **主教练**：${coach}`);
    lines.push('');

    // 球队目标
    lines.push(`## 一、球队定位\n`);
    if (config.activeCupKey === 'InternationalFriendship') {
      // 友谊赛不存在冠军或小组出线目标，不能套用国家队大赛的身价战意推断。
      lines.push('- **赛事性质**: 国家队友谊赛，无晋级、升降级或出线积分规则');
      lines.push('- **排名影响**: 符合 FIFA 认定条件的成年国家队 A 级赛影响排名积分');
      lines.push('- **本场目标**: 按实际征召和发布会核实备战、试阵及出场时间安排\n');
    } else {
      lines.push(`- **冠军赔率**: ${teamGoal.odds}`);
      lines.push(`- **赔率定位**: ${teamGoal.oddsGoal}`);
      lines.push(`- **身价定位**: ${teamGoal.valueGoal}`);
      lines.push(`- **综合目标**: ${teamGoal.oddsGoal}\n`);
    }

    // 球队阵容（按位置大名单 + 预测首发）
    lines.push(`## 二、球队阵容\n`);
    if (formation) {
      lines.push(`### 阵型：${formation}\n`);
    } else {
      lines.push(`### 阵型：未设置\n`);
      lines.push(
        `> 请在 \`squad-final\` 对应文件中于表头增加 \`- **阵型**: 如 4-2-3-1\`，并将球员「位置」列规范为英文缩写（与阵型一致）。\n`
      );
    }
    // 阵型下的大名单复用 analyzer 的赛季统计，与预测首发、替补保持一致。
    const squadList = this.buildPositionSquadList(profilePlayers, showPlayerDetails);
    if (squadList) {
      lines.push(squadList);
      lines.push('');
    }

    const { predLine, predFormationLabel, starters } = this.computePredictedStartingLineup({
      players: profilePlayers,
      formation,
      analyzerReport: meta.analyzerReport,
      injured: meta.injured || [],
      preferAppearancesForLineup: meta.preferAppearancesForLineup,
      showPlayerDetails,
    });

    if (predLine) {
      lines.push(`### 预测首发(${predFormationLabel || formation || '-'})：`);
      lines.push(predLine);
      lines.push('');
      if (starters.length > 0) {
        const substitutes = this.selectPredictedSubstitutes(
          profilePlayers,
          starters,
          meta.injured || []
        );
        const substitutesList = this.buildPredictedSubstitutesList(
          profilePlayers,
          substitutes,
          showPlayerDetails
        );
        lines.push(`### 预测替补（${substitutes.length}人）：`);
        if (substitutesList) lines.push(substitutesList);
        lines.push('');
      }
    } else {
      lines.push(`### 预测首发`);
      lines.push(
        `> 需先填写 **阵型** 元数据后方可自动生成；联赛球队也可先运行 \`npm run analyze:club-domestic\` 生成带 \`recommendedLineup\` 的 \`${teamInfo.id}-new.json\`。\n`
      );
    }

    if (meta.afterPredictedLineupSections && meta.afterPredictedLineupSections.length > 0) {
      for (const section of meta.afterPredictedLineupSections) {
        const text = String(section || '').trimEnd();
        if (!text) continue;
        lines.push(text);
        lines.push('');
      }
    }

    const injuredList = meta.injured || [];
    const doubtfulList = meta.doubtful || [];
    if (meta.dataSource === 'final' && (injuredList.length > 0 || doubtfulList.length > 0)) {
      const nationalWC = isWorldCupNationalContext();
      if (injuredList.length > 0) {
        lines.push('### 伤停');
        for (const raw of injuredList) {
          lines.push(this.formatInjuryMarkdownLine(profilePlayers, raw, nationalWC, showPlayerDetails));
        }
        lines.push('');
      }
      if (doubtfulList.length > 0) {
        lines.push('### 伤疑');
        for (const raw of doubtfulList) {
          lines.push(this.formatInjuryMarkdownLine(profilePlayers, raw, nationalWC, showPlayerDetails));
        }
        lines.push('');
      }
    }

    if (meta.manualSections && meta.manualSections.length > 0) {
      for (const section of meta.manualSections) {
        lines.push(String(section).trimEnd());
        lines.push('');
      }
    }

    // 年龄结构
    lines.push(`## 三、年龄结构\n`);
    lines.push(`- **平均年龄**: ${ageAnalysis.avg}岁`);
    lines.push(`- **年龄范围**: ${ageAnalysis.min} - ${ageAnalysis.max}岁`);
    lines.push(`- **年轻球员(≤23岁)**: ${ageAnalysis.young}人`);
    lines.push(`- **当打之年(24-29岁)**: ${ageAnalysis.prime}人`);
    lines.push(`- **老将(≥30岁)**: ${ageAnalysis.veteran}人`);
    if (ageAnalysis.avg >= 28) lines.push(`- **⚠️ 平均年龄偏大，体能和连续作战能力需关注**`);
    if (ageAnalysis.young >= 10) lines.push(`- **⚠️ 年轻球员多，大赛经验可能不足**`);
    lines.push('');

    // 身高分析
    lines.push(`## 四、身高分析\n`);
    lines.push(`- **平均身高**: ${heightAnalysis.avg}cm`);
    lines.push(`- **身高范围**: ${heightAnalysis.min} - ${heightAnalysis.max}cm`);
    lines.push(`- **高点(≥185cm)**: ${heightAnalysis.tallCount}人`);
    lines.push(`- **矮个(< 175cm)**: ${heightAnalysis.shortCount}人`);
    if (heightAnalysis.tallCount >= 8) lines.push(`- **定位球空中优势明显**`);
    if (heightAnalysis.avg < 178) lines.push(`- **球队偏矮，定位球防守需注意**`);
    lines.push('');

    // 身价分析
    lines.push(`## 五、身价分析\n`);
    lines.push(`- **总身价**: ${valueAnalysis.total}万`);
    lines.push(`- **平均身价**: ${valueAnalysis.avg}万`);
    lines.push(`- **最高身价**: ${valueAnalysis.max}万`);
    lines.push(`\n**身价TOP 5**:\n`);
    lines.push('| 排名 | 球衣号 | 球员 | 位置 | 身价(万) |');
    lines.push('|------|--------|------|------|----------|');
    valueAnalysis.top5.forEach((p, i) => {
      const jersey = formatJerseyForTableCell(p);
      lines.push(`| ${i + 1} | ${jersey} | ${p.name} | ${p.position || '-'} | ${p.value} |`);
    });
    lines.push('');
    lines.push('**进球TOP 5**:\n');
    if (goalsTop5.length === 0) {
      lines.push('暂无可用的球员进球统计。');
    } else {
      lines.push('| 排名 | 球衣号 | 球员 | 位置 | 进球 |');
      lines.push('|------|--------|------|------|------|');
      goalsTop5.forEach((p, i) => {
        const jersey = formatJerseyForTableCell(p);
        lines.push(`| ${i + 1} | ${jersey} | ${p.name} | ${p.position || '-'} | ${p.value} |`);
      });
    }
    lines.push('');
    lines.push('**助攻TOP 5**:\n');
    if (assistsTop5.length === 0) {
      lines.push('暂无可用的球员助攻统计。');
    } else {
      lines.push('| 排名 | 球衣号 | 球员 | 位置 | 助攻 |');
      lines.push('|------|--------|------|------|------|');
      assistsTop5.forEach((p, i) => {
        const jersey = formatJerseyForTableCell(p);
        lines.push(`| ${i + 1} | ${jersey} | ${p.name} | ${p.position || '-'} | ${p.value} |`);
      });
    }
    lines.push('');

    // 位置深度
    lines.push(`## 六、位置深度\n`);
    lines.push(`- **门将**: ${positionDepth.GK}人`);
    lines.push(`- **后卫**: ${positionDepth.DF}人`);
    lines.push(`- **中场**: ${positionDepth.MF}人`);
    lines.push(`- **前锋**: ${positionDepth.FW}人`);
    if (positionDepth.warnings.length > 0) {
      lines.push(`\n**⚠️ 警告**:`);
      positionDepth.warnings.forEach((w) => lines.push(`- ${w}`));
    }
    lines.push('');

    // 打法推断
    lines.push(`## 七、打法推断\n`);
    tacticalStyle.forEach((s) => lines.push(`- ${s}`));
    lines.push('');

    // AI分析备注
    lines.push(`## 八、AI分析备注\n`);
    lines.push(`> 以上为基于大名单数据的自动分析，实际打法需结合：`);
    if (leagueStyle) {
      lines.push(`> 1. 主教练战术偏好`);
      lines.push(`> 2. 转会窗引援效果`);
      lines.push(`> 3. 多线作战（欧冠/欧联 + 联赛 + 国内杯赛）能力`);
      lines.push(`> 4. 联赛赛程与战意（争冠/保级/欧战资格）`);
    } else {
      lines.push(`> 1. 主教练战术偏好`);
      lines.push(`> 2. 预选赛/友谊赛的阵型和比赛方式`);
      lines.push(`> 3. 核心球员的俱乐部赛季表现`);
      lines.push(`> 4. 球队历史大赛表现`);
    }

    return lines.join('\n');
  }

  /**
   * 获取单个球队画像
   */
  async getProfile(teamName) {
    const root = path.join(config.paths.cupAnalyzer, 'teamProfile');
    const matches = [];
    function visit(directory) {
      if (!fs.existsSync(directory)) return;
      for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        const file = path.join(directory, entry.name);
        if (entry.isDirectory()) visit(file);
        else if (entry.name === `${teamName}.md`) matches.push(file);
      }
    }
    visit(root);
    if (matches.length > 1) throw new Error(`球队画像不唯一：${teamName}`);
    if (matches.length === 1) return readFile(matches[0]);
    return null;
  }

  /** MD 与 JSON 使用相同的名单和统计；缺失项单独列出供人工补充。 */
  writeProfile(team, scheduleData, players, meta, md) {
    const mdPath = this.getTeamProfilePath(team, scheduleData);
    if (fileExists(mdPath)) {
      const sections = readFile(mdPath).split(/(?=^##\s)/m).filter((section) => /^##\s/.test(section));
      for (const section of sections) {
        const title = section.split('\n')[0].trim();
        if (/^##\s+[一二三四五六七八九十]+、/.test(title) || title === '## 待补数据') continue;
        if (!md.includes(title)) md += '\n\n' + section.trimEnd();
      }
    }
    const profilePlayers = this.overlayAnalyzerStatsOnSquadPlayers(players, meta.analyzerReport && meta.analyzerReport.players);
    const season = profileDataUtil.profileSeason(meta.finalPath, config.paths.cupScheduleData);
    const rawPath = path.join(config.paths.playerCenter, `${team.id}.json`);
    const exported = profileDataUtil.profileData(team, season, profilePlayers, meta.dataSource, meta.finalPath, rawPath);
    const futureSchedule = readFutureSchedule(md, team.id);
    if (futureSchedule !== undefined) exported.data.futureSchedule = futureSchedule;
    else if (md.includes('<!-- TEAM_SCHEDULE_START -->')) {
      // 旧版区块只有展示文字，不伪造空赛程；提示刷新后再生成画像。
      exported.issues.push({ teamId: String(team.id), team: team.chineseName, field: 'futureSchedule', file: meta.finalPath, reason: '赛程区块缺少结构化数据，请先运行 teamScheduleProcessor.js，再重新生成画像' });
    }
    if (meta.injuryRecords) {
      exported.data.injured = meta.injuryRecords.injured;
      exported.data.doubtful = meta.injuryRecords.doubtful;
    }
    const statsPath = path.join(config.paths.playerCenter, `${team.id}-new.json`);
    exported.data.sourceFiles = { squad: meta.finalPath, rawPlayers: rawPath, seasonStats: statsPath };
    for (const issue of exported.issues) {
      if (['appearances', 'starts', 'goals', 'assists'].includes(issue.field)) issue.files = [issue.file, statsPath];
    }
    const directory = path.dirname(mdPath);
    const jsonPath = path.join(directory, `${path.basename(directory)}.json`);
    saveMarkdown(mdPath, `${md.replace(/\n## 待补数据[\s\S]*$/, '').trimEnd()}\n\n${profileDataUtil.missingMarkdown(exported.issues)}`);
    fs.writeFileSync(jsonPath, JSON.stringify(exported.data, null, 2) + '\n', 'utf8');
    if (exported.issues.length) this.log(`待补数据 ${exported.issues.length} 项：见 ${mdPath} 末尾；补齐后重新运行画像命令。`);
    else this.log('无待补数据。');
    return { mdPath, jsonPath, missingData: exported.issues };
  }

  /**
   * 批量生成所有球队画像
   * @param {{ source?: 'final'|'raw' }} options source 默认 final（优先 squad-final，否则 JSON）
   */
  async generateAll(options = {}) {
    const source = options.source || 'final';
    const scheduleData = this.parseScheduleData();
    if (!scheduleData) {
      this.error('无法读取赛程数据');
      return null;
    }

    const teamMap = this.buildTeamMap(scheduleData.arrTeam);
    const realTeams = Object.values(teamMap).filter((t) => t.id < 36185);
    const results = { success: [], noData: [], failed: [], missingData: [] };

    for (const team of realTeams) {
      const { players, dataSource, finalPath, coach, formation, injured, doubtful, manualSections } =
        this.resolvePlayers(team, scheduleData, source);
      if (!players || players.length === 0) {
        results.noData.push(team.chineseName);
        results.missingData.push({ teamId: String(team.id), team: team.chineseName, file: path.join(config.paths.squadFinal, `${team.chineseName}.md`), reason: '缺少可用名单，请补充后重新生成' });
        continue;
      }

      try {
        const injuries = await this.mergeDongqiudiInjuries(team, injured, doubtful, manualSections);
        const analyzerReport = useLeagueStyleAnalysis() ? this.loadAnalyzerReport(team.id) : null;
        const md = this.generateProfileMarkdown(team, players, {
          dataSource,
          coach,
          formation,
          analyzerReport,
          injured: injuries.injured,
          doubtful: injuries.doubtful,
          manualSections,
          showPlayerDetails: options.showPlayerDetails,
        });
        const mdPath = this.getTeamProfilePath(team, scheduleData);
        const output = this.writeProfile(team, scheduleData, players, { dataSource, finalPath, analyzerReport, injuryRecords: injuries.records }, md);
        results.missingData.push(...output.missingData);
        this.syncSquadFinalStatsAfterProfile(finalPath, players, dataSource);
        results.success.push(team.chineseName);
      } catch (err) {
        this.error(`${team.chineseName} 画像生成失败: ${err.message}`);
        results.failed.push(team.chineseName);
      }
    }

    this.log(`\n画像生成完成: 成功${results.success.length} 无数据${results.noData.length} 失败${results.failed.length}`);
    const missingFile = path.join(config.paths.cupAnalyzer, 'teamProfile', 'README.md');
    let index = '';
    if (fileExists(missingFile)) index = readFile(missingFile).replace(/\n## 待补数据[\s\S]*$/, '');
    saveMarkdown(missingFile, `${index.trimEnd()}\n\n${profileDataUtil.missingMarkdown(results.missingData)}`);
    if (results.missingData.length || results.noData.length) this.log(`请补充 ${results.missingData.length} 项数据，含 ${results.noData.length} 队名单；详情见 ${missingFile}。`);
    else this.log('无待补数据。');
    return results;
  }

  // 确保所请求的场次与即将写回画像的赛程一致，避免跨场次合并伤停。
  readProfileMatch(team, scheduleData, manualSections) {
    const dir = path.dirname(this.getTeamProfilePath(team, scheduleData));
    const profile = JSON.parse(fs.readFileSync(path.join(dir, `${path.basename(dir)}.json`), 'utf8'));
    const schedule = profile.futureSchedule;
    const squadSchedule = readFutureSchedule(manualSections.join('\n'), team.id);
    if (String(profile.teamId) !== String(team.id) || !schedule?.currentMatch?.matchId ||
        schedule.currentMatch.matchId !== squadSchedule?.currentMatch?.matchId) {
      throw new Error('画像与 squad-final 当前比赛缺失或不一致');
    }
    return { schedule };
  }

  /**
   * 生成单支球队画像
   * @param {string|number} teamSerial 球队序号
   * @param {{ source?: 'final'|'raw', update?: boolean }} options
   */
  async generateOne(teamSerial, options = {}) {
    const source = options.source || 'final';
    const scheduleData = this.parseScheduleData();
    if (!scheduleData) {
      this.error('无法读取赛程数据');
      return null;
    }

    const id = Number(teamSerial);
    if (Number.isNaN(id)) {
      this.error(`无效的球队序号: ${teamSerial}`);
      return null;
    }

    const teamMap = this.buildTeamMap(scheduleData.arrTeam);
    const team = teamMap[id];
    if (!team) {
      this.error(
        `球队序号 ${id} 不在当前赛程 arrTeam 中。请确认已设置正确的 CUP_ANALYZER_CUP，且 cupScheduleData 与球队一致。`
      );
      return null;
    }

    const { players, dataSource, finalPath, coach, formation, injured, doubtful, manualSections } = this.resolvePlayers(
      team,
      scheduleData,
      source
    );
    if (options.update && dataSource !== 'final') {
      throw new Error('刷新画像必须使用已有 squad-final 名单');
    }
    if (!players || players.length === 0) {
      this.error(
        `无可用球员数据（序号 ${id}）。请确认存在 squad-final 名单或 output/player_center/${id}.json`
      );
      return null;
    }

    try {
      const update = options.update ? this.readProfileMatch(team, scheduleData, manualSections) : undefined;
      const injuries = await this.mergeDongqiudiInjuries(team, injured, doubtful, manualSections, update);
      const analyzerReport = useLeagueStyleAnalysis() ? this.loadAnalyzerReport(id) : null;
      const md = this.generateProfileMarkdown(team, players, {
        dataSource,
        coach,
        formation,
        analyzerReport,
        injured: injuries.injured,
        doubtful: injuries.doubtful,
        manualSections,
          showPlayerDetails: options.showPlayerDetails,
      });
      const mdPath = this.getTeamProfilePath(team, scheduleData);
      const { jsonPath, missingData } = this.writeProfile(team, scheduleData, players, { dataSource, finalPath, analyzerReport, injuryRecords: injuries.records }, md);
      if (!options.update) this.syncSquadFinalStatsAfterProfile(finalPath, players, dataSource);
      this.log(`单队画像完成: ${team.chineseName} → ${mdPath}（来源: ${dataSource}）`);
      if (missingData.length) this.log(`请补充 ${missingData.length} 项数据：见 ${mdPath} 末尾，然后重新生成。`);
      else this.log('无待补数据。');
      return { team, mdPath, jsonPath, dataSource };
    } catch (err) {
      this.error(`画像生成失败: ${err.message}`);
      return null;
    }
  }
}

function printTeamProfileUsage() {
  console.log(`
球队画像生成器

用法:
  node processors/teamProfileGenerator.js [选项]

选项:
  （无参数）              批量生成全部球队（--source 默认 final）
  --source final|raw     final：优先 squad-final，否则 player_center JSON；raw：仅 JSON（final 成功时同步 squad-final 统计摘要）
  --team <序号>           只生成一队
  -t <序号>               同 --team
  --help, -h              显示本说明

示例:
  node processors/teamProfileGenerator.js
  node processors/teamProfileGenerator.js --source raw
  node processors/teamProfileGenerator.js --team 744
`);
}

function parseTeamProfileCliArgs(argv) {
  const out = { mode: 'all', teamSerial: null, source: 'final', showPlayerDetails: true };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    // 隐藏开关：需要简洁画像时关闭球员括号明细。
    if (a === '--hide-player-details') {
      out.showPlayerDetails = false;
      continue;
    }
    if (a === '--help' || a === '-h') {
      out.mode = 'help';
      return out;
    }
    if (a === '--source') {
      const next = argv[i + 1];
      if (next && (next === 'final' || next === 'raw')) {
        out.source = next;
        i++;
      }
      continue;
    }
    if (a.startsWith('--source=')) {
      const v = a.slice('--source='.length).trim();
      if (v === 'final' || v === 'raw') out.source = v;
      continue;
    }
    if (a === '--team' || a === '-t') {
      const next = argv[i + 1];
      if (next && !next.startsWith('-')) {
        out.mode = 'one';
        out.teamSerial = String(next).trim();
        i++;
      } else {
        out.mode = 'missing_team';
      }
      continue;
    }
    if (a.startsWith('--team=')) {
      const v = a.slice('--team='.length).trim();
      if (v) {
        out.mode = 'one';
        out.teamSerial = v;
      } else {
        out.mode = 'missing_team';
      }
      continue;
    }
  }
  return out;
}

// CLI 模式
if (require.main === module) {
  const argv = process.argv.slice(2);
  const opts = parseTeamProfileCliArgs(argv);
  const generator = new TeamProfileGenerator();

  if (opts.mode === 'help') {
    printTeamProfileUsage();
    process.exit(0);
  }
  if (opts.mode === 'missing_team') {
    console.error('错误: 请提供球队序号，例如: node processors/teamProfileGenerator.js --team 744\n');
    printTeamProfileUsage();
    process.exit(1);
  }

  const runOpts = { source: opts.source, showPlayerDetails: opts.showPlayerDetails };
  if (opts.mode === 'one' && opts.teamSerial) {
    generator.generateOne(opts.teamSerial, runOpts).catch(console.error);
  } else {
    generator.generateAll(runOpts).catch(console.error);
  }
}

module.exports = TeamProfileGenerator;
