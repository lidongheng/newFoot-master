const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const cheerio = require('cheerio');
const iconv = require('iconv-lite');
const config = require('../config');
const leagueMap = require('../config/jingcaiMap');
const { mainStageSchedule } = require('../utils/cupStages');
const { checkKelly } = require('../utils/jingcaiKelly');

const API_URL = 'https://webapi.sporttery.cn/gateway/uniform/football/getMatchListV1.qry?clientCode=3001';
const OKOOO_URL = 'https://www.okooo.com/jingcai/';
const DAY = 86400000;
const ZONE_OFFSET = 8 * 3600000;

function beijingTime(time) {
  return new Date(time + ZONE_OFFSET).toISOString().slice(0, 19).replace('T', ' ');
}

function parseTime(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(value)) {
    throw new Error(`北京时间格式错误：${value}`);
  }
  const [year, month, day, hour, minute, second] = value.match(/\d+/g).map(Number);
  const seconds = value.length === 16 ? 0 : second;
  const time = Date.UTC(year, month - 1, day, hour, minute, seconds) - ZONE_OFFSET;
  if (beijingTime(time) !== `${value.slice(0, 16)}:${String(seconds).padStart(2, '0')}`) {
    throw new Error(`北京时间无效：${value}`);
  }
  return time;
}

function dateWindow(date) {
  if (typeof date !== 'string' || !/^\d{8}$/.test(date)) {
    throw new Error('--date 必须为 YYYYMMDD');
  }
  const label = `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`;
  const start = parseTime(`${label} 11:00`);
  return { date: label, start, end: start + DAY };
}

function parseOptions(args, now = Date.now()) {
  let date = beijingTime(now - 11 * 3600000).slice(0, 10).replaceAll('-', '');
  let leagues = Object.keys(leagueMap);
  const seen = new Set();
  for (let index = 0; index < args.length; index += 2) {
    const flag = args[index];
    const value = args[index + 1];
    if (!['--date', '--leagues'].includes(flag) || seen.has(flag) || !value || value.startsWith('--')) {
      throw new Error(`参数格式：--date YYYYMMDD --leagues ${Object.keys(leagueMap).join(',')}，参数不可重复`);
    }
    seen.add(flag);
    if (flag === '--date') date = value;
    if (flag === '--leagues') {
      leagues = value.split(',');
      if (new Set(leagues).size !== leagues.length || leagues.some((slug) => !Object.hasOwn(leagueMap, slug))) {
        throw new Error(`--leagues 支持 ${Object.keys(leagueMap).join(',')}，使用英文逗号分隔且不可重复`);
      }
    }
  }
  return { ...dateWindow(date), leagues };
}

function loadLeague(slug) {
  const league = config.cups[slug];
  const file = league.paths.cupScheduleData;
  if (!/^[sc]\d+(?:_\d+)?\.js$/.test(path.basename(file))) throw new Error(`无效赛程路径：${file}`);
  let data = { jh: {} };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), data, { filename: file, timeout: 5000 });
  const metadata = league.type === 'league' ? data.arrLeague : data.arrCup;
  const season = league.type === 'league' ? metadata?.[4] : metadata?.[7];
  if (String(metadata?.[0]) !== league.cupSerial || !/^\d{4}(-\d{4})?$/.test(season) || !Array.isArray(data.arrTeam)) {
    throw new Error(`赛程元数据异常：${file}`);
  }
  if (league.type === 'cup' && league.mainStageOnly) {
    // 正赛映射不包含资格赛球队，先筛选阶段及球队，再执行完整性校验。
    const main = mainStageSchedule({ arrTeam: data.arrTeam, rounds: data.jh, stageKinds: data.arrCupKind }, league.knockoutStart);
    data = { ...data, arrTeam: main.arrTeam, jh: main.rounds };
  }
  const teamConfig = JSON.parse(fs.readFileSync(path.join(path.dirname(file), 'config.json'), 'utf8'));
  const byName = new Map();
  const byId = new Map();
  for (const team of Object.values(teamConfig.team)) {
    if (typeof team.jingcaiName !== 'string' || !team.jingcaiName.trim() ||
        !/^\d+$/.test(team.qiutanSerial) || byName.has(team.jingcaiName) || byId.has(team.qiutanSerial)) {
      throw new Error(`${slug} 球队 jingcaiName 或 qiutanSerial 缺失、重复或无效`);
    }
    byName.set(team.jingcaiName, team.qiutanSerial);
    byId.set(team.qiutanSerial, team);
  }
  if (data.arrTeam.length !== byId.size || data.arrTeam.some((team) => !byId.has(String(team[0])))) {
    throw new Error(`${slug} 球队映射未完整覆盖赛程 arrTeam`);
  }
  return { slug, season, data, byName, byId, type: league.type };
}

function collectMatches(league, options) {
  const matches = new Map();
  function visit(rows) {
    if (!Array.isArray(rows)) throw new Error(`${league.slug} 赛程轮次格式错误`);
    for (const row of rows) {
      if (!Array.isArray(row)) throw new Error(`${league.slug} 赛程记录格式错误`);
      // 杯赛两回合外层不是比赛，递归读取其中真正的比赛数组。
      if (row.length >= 7 && Number.isInteger(row[0]) && Number.isInteger(row[4]) && Number.isInteger(row[5])) {
        if (String(row[1]) !== config.cups[league.slug].cupSerial) throw new Error(`比赛 ${row[0]} 赛事编号不一致`);
        const time = parseTime(row[3]);
        if (time < options.start || time >= options.end) continue;
        const home = league.byId.get(String(row[4]));
        const away = league.byId.get(String(row[5]));
        if (!home || !away || !Number.isInteger(row[2])) throw new Error(`比赛 ${row[0]} 球队或状态异常`);
        const match = { id: row[0], slug: league.slug, time, home: home.qiutanName, away: away.qiutanName,
          homeId: String(row[4]), awayId: String(row[5]), status: row[2], asianHandicap: row[10] };
        if (matches.has(row[0]) && JSON.stringify(matches.get(row[0])) !== JSON.stringify(match)) {
          throw new Error(`比赛 ${row[0]} 重复记录内容冲突`);
        }
        matches.set(row[0], match);
      } else {
        visit(row.filter(Array.isArray));
      }
    }
  }
  for (const [key, rows] of Object.entries(league.data.jh)) {
    if ((league.type === 'league' && /^R_\d+$/.test(key)) || (league.type === 'cup' && key.startsWith('G'))) visit(rows);
  }
  return [...matches.values()];
}

function parseOfficial(payload, options) {
  if (!payload || ![0, '0'].includes(payload.errorCode) || !Array.isArray(payload.value?.matchInfoList)) {
    throw new Error('竞彩接口业务失败或缺少 matchInfoList');
  }
  const value = payload.value;
  parseTime(value.lastUpdateTime);
  const rows = [];
  const businessDates = new Set();
  const ids = new Set();
  for (const group of value.matchInfoList) {
    if (!Array.isArray(group.subMatchList) || !/^\d{4}-\d{2}-\d{2}$/.test(group.businessDate)) {
      throw new Error('竞彩接口日期分组异常');
    }
    businessDates.add(group.businessDate);
    for (const row of group.subMatchList) {
      if (!Number.isInteger(row.matchId) || ids.has(row.matchId)) throw new Error('竞彩比赛编号缺失或重复');
      ids.add(row.matchId);
      rows.push(row);
    }
  }
  if (!Number.isInteger(value.totalCount) || value.totalCount !== rows.length) throw new Error('竞彩接口比赛总数不一致');
  // 当前列表没有目标销售日期时，缺席不能证明当年、当日从未开售。
  if (!businessDates.has(options.date)) throw new Error(`竞彩当前列表未覆盖 ${options.date}，不支持还原历史或尚未公布日期`);
  const selectedIds = new Set(options.leagues.map((slug) => leagueMap[slug].leagueId));
  const endDate = beijingTime(options.end).slice(0, 10);
  const matches = [];
  for (const row of rows) {
    if (!selectedIds.has(String(row.leagueId))) continue;
    if (typeof row.matchDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row.matchDate)) {
      throw new Error(`竞彩比赛 ${row.matchId} 开赛日期异常`);
    }
    if (row.matchDate !== options.date && row.matchDate !== endDate) continue;
    const time = parseTime(`${row.matchDate} ${row.matchTime}`);
    if (time < options.start || time >= options.end) continue;
    if (typeof row.homeTeamAllName !== 'string' || !row.homeTeamAllName.trim() ||
        typeof row.awayTeamAllName !== 'string' || !row.awayTeamAllName.trim() ||
        typeof row.matchNumStr !== 'string' || !row.matchNumStr.trim() || !Array.isArray(row.poolList) ||
        !['0', '1', '2'].includes(String(row.sellStatus))) throw new Error(`竞彩比赛 ${row.matchId} 字段异常`);
    matches.push({ ...row, time });
  }
  return { matches, updated: value.lastUpdateTime };
}

function poolState(row, code) {
  const pools = row.poolList.filter((pool) => pool.poolCode === code);
  if (pools.length > 1) throw new Error(`竞彩 ${row.matchId} ${code} 重复`);
  if (String(row.sellStatus) === '2') return { label: '暂停销售', unavailable: true, single: false };
  if (String(row.sellStatus) === '0') return { label: '待开售', unavailable: true, single: false };
  if (pools.length === 0) return { label: '未开售（无此玩法）', unavailable: true, single: false };
  const pool = pools[0];
  for (const field of ['cbtValue', 'cbtSingle', 'cbtAllUp']) {
    if (![0, 1, 2, '0', '1', '2'].includes(pool[field])) throw new Error(`竞彩 ${row.matchId} ${code}.${field} 异常`);
  }
  if (Number(pool.cbtValue) !== 1) return { label: '未开售（玩法未开放）', unavailable: true, single: false };
  if (Number(pool.cbtSingle) === 1) return { label: '单关开售', unavailable: false, single: true };
  if (Number(pool.cbtAllUp) === 1) return { label: '仅过关开售', unavailable: false, single: false };
  return { label: '未开售（单关、过关均未开放）', unavailable: true, single: false };
}

function compare(loaded, official, options, now) {
  const results = [];
  const issues = [];
  for (const league of loaded) {
    const local = collectMatches(league, options);
    const candidates = official.matches.filter((row) => String(row.leagueId) === leagueMap[league.slug].leagueId);
    const mapped = [];
    for (const row of candidates) {
      const homeId = league.byName.get(row.homeTeamAllName);
      const awayId = league.byName.get(row.awayTeamAllName);
      if (!homeId || !awayId) {
        if (row.time >= options.start && row.time < options.end) {
          issues.push(`${leagueMap[league.slug].name} ${beijingTime(row.time)} ${row.homeTeamAllName} vs ${row.awayTeamAllName}：缺少 jingcaiName 映射`);
        }
        continue;
      }
      mapped.push({ row, homeId, awayId });
    }
    const used = new Set();
    for (const match of local) {
      const pair = mapped.filter((entry) => entry.homeId === match.homeId && entry.awayId === match.awayId);
      const exact = pair.filter((entry) => entry.row.time === match.time);
      if (match.status !== 0) {
        issues.push(`${match.home} vs ${match.away}：本地状态 ${match.status}，非正常待开赛记录（取消、延期、进行中或已结束须核对）`);
        continue;
      }
      if (exact.length > 1 || (!exact.length && pair.length)) {
        issues.push(`${match.home} vs ${match.away}：匹配歧义或开球时间不一致`);
        continue;
      }
      if (exact.length === 1) {
        const row = exact[0].row;
        used.add(row.matchId);
        results.push({ ...match, number: row.matchNumStr, had: poolState(row, 'HAD'), hhad: poolState(row, 'HHAD'), unlisted: false });
        continue;
      }
      // 无法映射的官方队名可能就是本地比赛，不能据此断言该场未开售。
      const unknownAtTime = candidates.some((row) => row.time === match.time &&
        (!league.byName.has(row.homeTeamAllName) || !league.byName.has(row.awayTeamAllName)));
      if (unknownAtTime || match.time <= now) {
        issues.push(`${match.home} vs ${match.away}：映射未完成或已经开球，当前列表无法确认开售情况`);
        continue;
      }
      const state = { label: '未开售（竞彩未列出）', unavailable: true, single: false };
      results.push({ ...match, number: '无竞彩编号', had: state, hhad: state, unlisted: true });
    }
    for (const entry of mapped) {
      const row = entry.row;
      if (row.time >= options.start && row.time < options.end && !used.has(row.matchId)) {
        issues.push(`${row.matchNumStr} ${row.homeTeamAllName} vs ${row.awayTeamAllName}：官方记录未与正常本地比赛匹配，请检查本地赛程`);
      }
    }
  }
  results.sort((a, b) => a.time - b.time || a.id - b.id);
  return { results, issues: [...new Set(issues)] };
}

function parseOkooo(buffer, options) {
  const $ = cheerio.load(iconv.decode(buffer, 'gb18030'));
  const containers = $('.touzhu_1[data-mid]');
  if (!containers.length) throw new Error('澳客页面缺少比赛容器');
  const matches = [];
  containers.each((index, element) => {
    const row = $(element);
    const link = row.find('.liansai a.saiming').attr('href');
    const leagueId = link?.match(/\/soccer\/league\/(\d+)\//)?.[1];
    if (!leagueId) throw new Error('澳客比赛缺少赛事编号');
    const slug = options.leagues.find((key) => leagueMap[key].okoooLeagueId === leagueId);
    if (!slug) return;
    // 显示文本是停售时间，开球时间必须读取 title 中的完整北京时间。
    const title = row.find('.shijian').attr('title');
    const time = parseTime(title?.replace(/^比赛时间[:：]/, '').trim());
    if (time < options.start || time >= options.end) return;
    const number = row.attr('data-ordercn');
    const rawHandicap = row.attr('data-rq');
    if (!/^周[一二三四五六日]\d{3}$/.test(number) || !/^[+-]?\d+$/.test(rawHandicap)) {
      throw new Error(`澳客比赛 ${row.attr('data-mid')} 编号或让球数缺失、无效`);
    }
    const handicap = Number(rawHandicap);
    if (!Number.isSafeInteger(handicap)) throw new Error(`澳客 ${number} 让球数无效`);
    matches.push({ slug, number, time, handicap });
  });
  return matches;
}

function checkHandicaps(results, okoooMatches) {
  const anomalies = [];
  const issues = [];
  let checked = 0;
  const listed = results.filter((row) => !row.unlisted);
  for (const match of listed) {
    const localMatches = listed.filter((row) => row.slug === match.slug && row.number === match.number && row.time === match.time);
    const rows = okoooMatches.filter((row) => row.slug === match.slug && row.number === match.number && row.time === match.time);
    if (rows.length !== 1 || localMatches.length !== 1) {
      issues.push(`澳客让球检查 ${match.number} ${match.home} vs ${match.away}：澳客记录缺失或重复，无法唯一匹配`);
      continue;
    }
    const row = rows[0];
    if (Math.abs(row.handicap) <= 1) continue;
    if (typeof match.asianHandicap !== 'number' || !Number.isFinite(match.asianHandicap)) {
      issues.push(`澳客让球检查 ${match.number} ${match.home} vs ${match.away}：本地赛程下标10缺失或不是有效数字`);
      continue;
    }
    checked += 1;
    // 本地正数为主让，竞彩负数为主让；统一方向后直接比较，不交换主客队。
    const difference = -row.handicap - match.asianHandicap;
    if (difference !== 0) anomalies.push({ ...match, okoooHandicap: row.handicap, difference });
  }
  for (const row of okoooMatches.filter((match) => Math.abs(match.handicap) > 1)) {
    const matches = listed.filter((match) => row.slug === match.slug && row.number === match.number && row.time === match.time);
    if (matches.length !== 1) issues.push(`澳客让球检查 ${row.number} ${beijingTime(row.time)}：未与本地比赛唯一对应`);
  }
  return { anomalies, issues: [...new Set(issues)], checked, complete: issues.length === 0 };
}

function cell(value) {
  return String(value).replaceAll('|', '\\|').replace(/[\r\n]/g, ' ');
}

function renderReport(options, loaded, official, comparison, now, handicap, kelly) {
  const { results, issues } = comparison;
  const lines = [`# ${options.date} 竞彩开售比对`, '',
    `- 统计窗口：北京时间 ${beijingTime(options.start)} ≤ 开球时间 < ${beijingTime(options.end)}`,
    `- 抓取时间：北京时间 ${beijingTime(now)}`,
    `- 官方更新时间：${official.updated}`,
    `- 赛事及本地赛程赛季：${loaded.map((league) => `${leagueMap[league.slug].name}（${league.slug}，${league.season}）`).join('、')}`,
    `- 结果状态：${issues.length ? '存在待核对记录，结果不完整' : '所选本地赛程比对完成'}`,
    `- 正常比赛已分类 ${results.length} 场；竞彩未列出 ${results.filter((row) => row.unlisted).length} 场；单关赛事 ${results.filter((row) => row.had.single || row.hhad.single).length} 场。`,
    '- 来源：[中国竞彩网受注赛程](https://www.sporttery.cn/jc/zqszsc/)', '',
    '仅反映抓取时官方已公布的销售状态，不代表历史销售情况；本地赛程未经本脚本刷新。', ''];
  const sections = [
    ['竞彩未列出的比赛', (row) => row.unlisted],
    ['胜平负未开售比赛', (row) => row.had.unavailable],
    ['让球胜平负未开售比赛', (row) => row.hhad.unavailable],
    ['单关比赛', (row) => row.had.single || row.hhad.single],
  ];
  for (const [title, predicate] of sections) {
    lines.push(`## ${title}`, '');
    const rows = results.filter(predicate);
    if (!rows.length) {
      lines.push('无', '');
      continue;
    }
    lines.push('| 联赛 | 北京时间开球 | 主队 | 客队 | 竞彩编号 | 胜平负 | 让球胜平负 |',
      '| --- | --- | --- | --- | --- | --- | --- |');
    for (const row of rows) {
      lines.push(`| ${[leagueMap[row.slug].name, beijingTime(row.time), row.home, row.away, row.number, row.had.label, row.hhad.label].map(cell).join(' | ')} |`);
    }
    lines.push('');
  }
  if (handicap !== undefined) {
    lines.push('## 异常让球胜平负', '',
      '- 来源：[澳客竞彩](https://www.okooo.com/jingcai/)',
      `- 澳客抓取时间：北京时间 ${beijingTime(handicap.fetchedAt)}`,
      `- 检查状态：${handicap.complete ? '完成' : '未完成，详见待核对记录'}`,
      '- 仅检查竞彩让球绝对值大于1的比赛；本地正数表示主让，竞彩负数表示主让。',
      '- 差值 = -澳客竞彩让球数 - 本地亚盘让球数。', '');
    if (handicap.anomalies.length) {
      lines.push('| 联赛 | 北京时间开球 | 主队 | 客队 | 竞彩编号 | 本地亚盘让球 | 澳客竞彩让球 | 差值 |',
        '| --- | --- | --- | --- | --- | --- | --- | --- |');
      for (const row of handicap.anomalies) {
        lines.push(`| ${[leagueMap[row.slug].name, beijingTime(row.time), row.home, row.away, row.number,
          row.asianHandicap, row.okoooHandicap, row.difference].map(cell).join(' | ')} |`);
      }
    } else if (handicap.complete) {
      lines.push(`无异常（已检查 ${handicap.checked} 场竞彩让球绝对值大于1的比赛）。`);
    } else {
      lines.push('检查未完成，无法确认是否存在异常让球。');
    }
    lines.push('');
  }
  if (kelly !== undefined) {
    lines.push('## 竞彩官方初盘凯利 ≤ 0.83', '',
      `- 检查时间：北京时间 ${beijingTime(kelly.fetchedAt)}`,
      `- 检查状态：${kelly.complete ? '完成' : '未完成，详见待核对记录'}`,
      `- 目标 ${kelly.target} 场；成功 ${kelly.checked} 场；失败 ${kelly.failed} 场。`,
      '- 来源：球探胜平负“竞彩官方”详细页；只检查明确标注“初盘”的胜、平、负凯利，任一项 ≤ 0.83 即列出；初盘时间按源页显示。', '');
    if (kelly.anomalies.length) {
      lines.push('| 联赛 | 北京时间开球 | 主队 | 客队 | 竞彩编号 | 球探比赛 ID | 初盘时间 | 主胜凯利 | 平局凯利 | 客胜凯利 | 命中项 | 来源 |',
        '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
      for (const row of kelly.anomalies) {
        lines.push(`| ${[leagueMap[row.slug].name, beijingTime(row.time), row.home, row.away, row.number,
          row.id, row.initialTime, row.win, row.draw, row.lose, row.hits.join('、'), `[详情](${row.url})`].map(cell).join(' | ')} |`);
      }
    } else if (kelly.complete) {
      lines.push('无');
    } else {
      lines.push('检查未完成，无法确认是否存在初盘凯利命中。');
    }
    lines.push('');
  }
  lines.push('## 待核对及非正常待开赛记录', '');
  if (!issues.length) lines.push('无');
  for (const issue of issues) lines.push(`- ${cell(issue)}`);
  return `${lines.join('\n')}\n`;
}

async function requestOfficial(url, { timeout }) {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeout) });
  if (!response.ok) throw new Error(`竞彩接口 HTTP ${response.status}`);
  return { data: await response.json() };
}

async function requestOkooo(url, { timeout }) {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeout) });
  if (!response.ok) throw new Error(`澳客页面 HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

async function run(args, dependencies = {}) {
  const clock = dependencies.clock === undefined ? Date.now : dependencies.clock;
  const request = dependencies.request === undefined ? requestOfficial : dependencies.request;
  const okoooRequest = dependencies.requestOkooo === undefined ? requestOkooo : dependencies.requestOkooo;
  const outputDir = dependencies.outputDir === undefined ? path.resolve(__dirname, '../analyzers') : dependencies.outputDir;
  const load = dependencies.load === undefined ? loadLeague : dependencies.load;
  const options = parseOptions(args, clock());
  const loaded = options.leagues.map(load);
  const response = await request(API_URL, { timeout: 20000 });
  const now = clock();
  const official = parseOfficial(response.data, options);
  const comparison = compare(loaded, official, options, now);
  let handicap;
  try {
    const buffer = await okoooRequest(OKOOO_URL, { timeout: 20000 });
    handicap = { ...checkHandicaps(comparison.results, parseOkooo(buffer, options)), fetchedAt: clock() };
  } catch (error) {
    // 澳客失败只令新增检查未完成，不阻断已有开售、单关报告。
    handicap = { anomalies: [], checked: 0, complete: false, fetchedAt: clock(),
      issues: [`澳客让球检查未完成：${error.message}`] };
  }
  comparison.issues.push(...handicap.issues);
  const kelly = { ...await checkKelly(comparison.results, {
    request: dependencies.requestTitan, readCookie: dependencies.readTitanCookie,
  }), fetchedAt: clock() };
  comparison.issues.push(...kelly.issues);
  const report = renderReport(options, loaded, official, comparison, now, handicap, kelly);
  const file = path.join(outputDir, `${options.date}-jingcai.md`);
  const temporary = `${file}.${process.pid}.tmp`;
  // 请求、解析和比对均成功后才落盘，避免失败时覆盖上一次报告。
  try {
    fs.writeFileSync(temporary, report, { encoding: 'utf8', flag: 'wx' });
    fs.renameSync(temporary, file);
  } finally {
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
  }
  return { file, ...comparison, handicap, kelly };
}

if (require.main === module) {
  run(process.argv.slice(2)).then(({ file, issues }) => {
    console.log(`报告已生成：${file}`);
    if (issues.length) console.error(`存在 ${issues.length} 条待核对记录，详见报告。`);
  }).catch((error) => {
    console.error(`竞彩比对失败：${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { API_URL, OKOOO_URL, beijingTime, parseTime, dateWindow, parseOptions, loadLeague, collectMatches,
  parseOfficial, poolState, compare, parseOkooo, checkHandicaps, renderReport, run };
