const fs = require('fs');
const { mergeOneXTwoOdds } = require('../utils/reportOddsHistory');
const config = require('../config');
const { reportContext, resolveMatchInCompetition } = require('../utils/reportMatchResolver');
const { readCookie, requestTitan, dataUrl } = require('../utils/jingcaiKelly');
const { requestOdds } = require('../utils/oddsRequest');
const { setTimeout: sleep } = require('node:timers/promises');
const { validateExistingReport, writeOneXTwoOddsReport } = require('./preMatchReportGenerator');

const COMPANY_IDS = ['1129', '281', '80', '432', '115', '82', '81', '545'];
const TIME_PATTERN = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})(?::(\d{2}))?$/;

function parseTime(value, label) {
  const match = typeof value === 'string' ? value.match(TIME_PATTERN) : null;
  if (!match) throw new Error(`${label}须为北京时间 YYYY-MM-DD HH:mm 或 YYYY-MM-DD HH:mm:ss`);
  const [, yearText, monthText, dayText, hourText, minuteText, secondText = '00'] = match;
  const time = {
    year: Number(yearText),
    month: Number(monthText),
    day: Number(dayText),
    hour: Number(hourText),
    minute: Number(minuteText),
    second: Number(secondText),
  };
  const date = new Date(Date.UTC(time.year, time.month - 1, time.day, time.hour, time.minute, time.second));
  if (date.getUTCFullYear() !== time.year || date.getUTCMonth() !== time.month - 1 ||
      date.getUTCDate() !== time.day || date.getUTCHours() !== time.hour ||
      date.getUTCMinutes() !== time.minute || date.getUTCSeconds() !== time.second) {
    throw new Error(`${label}不是有效的北京时间`);
  }
  return time;
}

function formatTime(time) {
  return `${String(time.year).padStart(4, '0')}-${String(time.month).padStart(2, '0')}-${String(time.day).padStart(2, '0')} ` +
    `${String(time.hour).padStart(2, '0')}:${String(time.minute).padStart(2, '0')}:${String(time.second).padStart(2, '0')}`;
}

function toUtcEpoch(time) {
  return Date.UTC(time.year, time.month - 1, time.day, time.hour, time.minute, time.second) - 8 * 60 * 60 * 1000;
}

function safeTeamName(name) {
  if (typeof name !== 'string' || !name.trim() || /[<>:"\/\\|?*\x00-\x1f]/.test(name) || /[ .]$/.test(name)) {
    throw new Error(`球队名称不能用于报告文件名：${name}`);
  }
  return name;
}

function resolveMatch(teamSerial, matchTime) {
  if (!/^[1-9]\d*$/.test(teamSerial)) throw new Error(`球队序号无效：${teamSerial}`);
  const requestedTime = formatTime(parseTime(matchTime, '比赛开始时间'));
  const match = resolveMatchInCompetition(config.activeCupKey, teamSerial, requestedTime);
  const { homeTeam, awayTeam, jsonPath } = reportContext(match);
  const parsedTime = parseTime(requestedTime, '赛程开球时间');
  return {
    jsonPath,
    leagueSlug: config.activeCupKey,
    season: match.season,
    round: match.roundSerial,
    reportFileMatchId: match.reportFileMatchId,
    matchId: String(match.matchId),
    homeId: String(match.homeId),
    awayId: String(match.awayId),
    home: safeTeamName(homeTeam[1]),
    away: safeTeamName(awayTeam[1]),
    startTime: requestedTime,
    time: toUtcEpoch(parsedTime),
    localTime: Date.UTC(parsedTime.year, parsedTime.month - 1, parsedTime.day,
      parsedTime.hour, parsedTime.minute, parsedTime.second),
  };
}

function readNumberVariable(script, name) {
  const values = [...script.matchAll(new RegExp(`\\bvar\\s+${name}\\s*=\\s*(\\d+)\\s*;`, 'g'))];
  if (values.length !== 1) throw new Error(`球探比赛身份字段 ${name} 缺失或重复`);
  return values[0][1];
}

function parseGameRows(script, match) {
  if (readNumberVariable(script, 'ScheduleID') !== match.matchId ||
      readNumberVariable(script, 'hometeamID') !== match.homeId ||
      readNumberVariable(script, 'guestteamID') !== match.awayId) {
    throw new Error('球探比赛或主客队 ID 与本地赛程不一致');
  }
  const matchTimes = [...script.matchAll(/\bvar\s+MatchTime\s*=\s*"(\d{4}),(\d{1,2})-1,(\d{1,2}),(\d{1,2}),(\d{1,2}),(\d{1,2})"\s*;/g)];
  if (matchTimes.length !== 1) throw new Error('球探开球时间缺失或重复');
  const [, year, month, day, hour, minute, second] = matchTimes[0].map((value, index) => index === 0 ? value : Number(value));
  if (Date.UTC(year, month - 1, day, hour, minute, second) !== match.time) {
    throw new Error('球探开球时间与本地赛程不一致');
  }

  const arrays = [...script.matchAll(/\bvar\s+game\s*=\s*Array\(([\s\S]*?)\)\s*;/g)];
  if (arrays.length !== 1) throw new Error('球探 game 数据缺失或重复');
  // 只按 JSON 字符串语法解析远程 game 数组，不执行球探脚本。
  const rows = JSON.parse(`[${arrays[0][1]}]`);
  if (!Array.isArray(rows) || rows.some((row) => typeof row !== 'string')) {
    throw new Error('球探 game 数据格式异常');
  }
  return rows.map((row) => row.split('|'));
}

function parseHistoryTime(value, match) {
  const display = value.replace(/\s*\(初盘\)\s*$/, '').trim();
  const fullDate = display.match(/^(\d{4})-(\d{1,2})-(\d{1,2})\s+(\d{2}):(\d{2})(?::(\d{2}))?$/);
  const monthDate = display.match(/^(\d{1,2})-(\d{1,2})\s+(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!fullDate && !monthDate) throw new Error(`赔率变化时间格式无效：${display}`);

  let time;
  if (fullDate) {
    time = {
      year: Number(fullDate[1]), month: Number(fullDate[2]), day: Number(fullDate[3]),
      hour: Number(fullDate[4]), minute: Number(fullDate[5]), second: Number(fullDate[6] || '0'),
    };
  } else {
    const kickoff = parseTime(match.startTime, '赛程开球时间');
    time = {
      year: kickoff.year, month: Number(monthDate[1]), day: Number(monthDate[2]),
      hour: Number(monthDate[3]), minute: Number(monthDate[4]), second: Number(monthDate[5] || '0'),
    };
    const candidate = Date.UTC(time.year, time.month - 1, time.day, time.hour, time.minute, time.second);
    // 历史页只显示月日时，将晚于开球时间的日期归到上一年，覆盖跨年赛程。
    if (candidate > match.localTime) time.year -= 1;
  }
  const parsed = parseTime(formatTime(time), '赔率变化时间');
  return { display, timestamp: Date.UTC(parsed.year, parsed.month - 1, parsed.day, parsed.hour, parsed.minute, parsed.second) };
}

function parseHistory(html, match) {
  const cheerio = require('cheerio');
  const $ = cheerio.load(html);
  if ($('title').text().trim() !== `${match.home}VS${match.away}`) {
    throw new Error('胜平负历史页主客队与本地赛程不一致');
  }
  const table = $('#odds');
  const header = table.find('tr').first().children('td, th').toArray().map((cell) => $(cell).text().trim());
  if (!table.length || header.length !== 9 || header[0] !== match.home || header[1] !== '和局' ||
      header[2] !== match.away || header[8] !== '变化时间' || !header[7].includes('凯利指数')) {
    throw new Error('胜平负历史表格缺失或结构无法识别');
  }

  const rows = table.find('tr').toArray().slice(1).map((row) =>
    $(row).children('td').toArray().map((cell) => $(cell).text().trim()));
  if (rows.length === 0) throw new Error('胜平负历史表格没有变化记录');
  const records = rows.map((cells, sourceIndex) => {
    if (cells.length !== 11) throw new Error(`胜平负历史记录列数异常：${cells.length}`);
    const values = [cells[0], cells[1], cells[2], cells[7], cells[8], cells[9]];
    if (values.some((value) => !/^\d+\.\d{2}$/.test(value) || Number(value) <= 0)) {
      throw new Error('胜平负赔率或凯利值无效');
    }
    const time = parseHistoryTime(cells[10], match);
    return {
      sourceIndex,
      timestamp: time.timestamp,
      time: time.display,
      homeOdds: values[0],
      drawOdds: values[1],
      awayOdds: values[2],
      homeKelly: values[3],
      drawKelly: values[4],
      awayKelly: values[5],
    };
  }).sort((left, right) => {
    if (left.timestamp !== right.timestamp) return left.timestamp - right.timestamp;
    // 同一变化时间按页面顺序判定：末行作初盘，首行作即时盘。
    return right.sourceIndex - left.sourceIndex;
  });
  const initial = { ...records[0] };
  const current = { ...records[records.length - 1] };
  delete initial.sourceIndex;
  delete current.sourceIndex;
  return { initial, current };
}

function companyIssues(message) {
  return COMPANY_IDS.map((companyId) => ({ companyId, message }));
}

async function fetchOneXTwoOdds(match) {
  let cookie;
  try {
    cookie = readCookie();
  } catch (error) {
    return { companies: [], issues: companyIssues(error.message) };
  }

  const listUrl = `https://1x2.titan007.com/oddslist/${match.matchId}.htm`;
  let records;
  try {
    const html = await requestTitan(listUrl, { cookie, referer: listUrl, timeout: 20000 }, requestOdds);
    const scriptUrl = dataUrl(html, { id: match.matchId });
    const script = await requestTitan(scriptUrl, { cookie, referer: listUrl, timeout: 20000 }, requestOdds);
    records = parseGameRows(script, match);
  } catch (error) {
    // 比赛列表和 game 脚本由所有公司共用，共用数据失败时逐家公司记录问题。
    return { companies: [], issues: companyIssues(`胜平负列表数据未完成：${error.message}`) };
  }

  const companies = [];
  const issues = [];
  for (const companyId of COMPANY_IDS) {
    try {
      const rows = records.filter((row) => row[0] === companyId);
      if (rows.length !== 1) throw new Error(`公司记录数量为 ${rows.length}，要求唯一`);
      const [recordId, companyName] = [rows[0][1], rows[0][2]];
      if (rows[0].length !== 27 || !/^\d+$/.test(recordId) || !companyName) {
        throw new Error('公司记录格式异常');
      }
      const url = `https://1x2.titan007.com/OddsHistory.aspx?id=${recordId}&sid=${match.matchId}&cid=${companyId}&l=0`;
      // 历史页同一场最多连续请求八家公司，串行时也要拉开间隔。
      await sleep(500);
      const html = await requestTitan(url, { cookie, referer: listUrl, timeout: 20000 }, requestOdds);
      companies.push({ companyId, name: companyName, ...parseHistory(html, match) });
    } catch (error) {
      issues.push({ companyId, message: error.message });
    }
  }
  return { companies, issues };
}

function parseArgs(argv) {
  const options = {};
  const allowed = new Set(['team', 'time']);
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--help' || argument === '-h') {
      options.help = true;
      continue;
    }
    if (!argument.startsWith('--') && argument !== '-t') throw new Error(`不支持的参数：${argument}`);
    const name = argument === '-t' ? 'team' : argument.slice(2);
    if (!allowed.has(name)) throw new Error(`不支持的参数：${argument}`);
    if (options[name] !== undefined) throw new Error(`参数重复：${argument}`);
    const value = argv[index + 1];
    if (!value || value.startsWith('--')) throw new Error(`参数 ${argument} 缺少值`);
    options[name] = value;
    index += 1;
  }
  return options;
}

function printUsage() {
  console.log(
    '用法：node processors/oneXTwoOddsReportGenerator.js --team <球队序号> --time "YYYY-MM-DD HH:mm:ss"\n' +
      '运行前设置 CUP_ANALYZER_CUP 为目标联赛；开球时间按北京时间输入。'
  );
}

async function main(argv) {
  const options = parseArgs(argv);
  if (options.help) {
    printUsage();
    return;
  }
  for (const name of ['team', 'time']) {
    if (!options[name]) throw new Error(`缺少必需参数：--${name}`);
  }
  const match = resolveMatch(options.team, options.time);
  let previous;
  if (fs.existsSync(match.jsonPath)) {
    const report = JSON.parse(fs.readFileSync(match.jsonPath, 'utf8'));
    validateExistingReport(report, {
      ...match,
      round: config.cups[match.leagueSlug].type === 'cup' ? match.round : Number(match.round),
      homeTeam: { name: match.home },
      awayTeam: { name: match.away },
    });
    if (report.matchId === match.matchId) previous = report.oneXTwoOdds;
  }
  const oneXTwoOdds = mergeOneXTwoOdds(await fetchOneXTwoOdds(match), previous, COMPANY_IDS);
  writeOneXTwoOddsReport({
    leagueSlug: match.leagueSlug,
    season: match.season,
    round: match.round,
    reportFileMatchId: match.reportFileMatchId,
    matchId: match.matchId,
    home: match.home,
    away: match.away,
    oneXTwoOdds,
  });
  const limited = oneXTwoOdds.issues.find((issue) => issue.message.includes('HTTP 429') &&
    !oneXTwoOdds.companies.some((company) => company.companyId === issue.companyId));
  if (limited) throw new Error(limited.message);
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(`生成胜平负报告失败：${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { COMPANY_IDS, fetchOneXTwoOdds, parseArgs, parseGameRows, parseHistory, resolveMatch };
