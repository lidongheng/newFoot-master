const fs = require('fs');
const path = require('path');

const cheerio = require('cheerio');
const iconv = require('iconv-lite');
const config = require('../config');
const targets = require('../config/targets');
const { readCookie } = require('../utils/jingcaiKelly');
const { renderMarkdown } = require('./preMatchReportGenerator');
const { readSchedule, seasonFolder } = require('../utils/teamAgent');

const COMPANY_RULES = [
  { name: '澳彩', pattern: /^澳\*$/ },
  { name: 'Crown', pattern: /^Crow\*$/ },
  { name: 'bet365', pattern: /^36\*$/ },
  { name: '香港马会', pattern: /^香港马\*$/ },
];

const QUOTE_FIELDS = [
  ['bigWater', '大球水位'],
  ['handicap', '盘口'],
  ['smallWater', '小球水位'],
];

function parseArgs(argv) {
  const options = {};
  const allowed = new Set(['team', 'match-time']);

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--help' || argument === '-h') {
      options.help = true;
      continue;
    }
    if (!argument.startsWith('--')) throw new Error(`不支持的参数：${argument}`);

    const name = argument.slice(2);
    if (!allowed.has(name)) throw new Error(`不支持的参数：${argument}`);
    if (options[name] !== undefined) throw new Error(`参数重复：${argument}`);

    const value = argv[index + 1];
    if (!value || value.startsWith('--')) throw new Error(`参数 ${argument} 缺少值`);
    options[name] = value;
    index += 1;
  }

  return options;
}

function normalizeMatchTime(value, label) {
  const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) throw new Error(`${label}必须是北京时间 YYYY-MM-DD HH:mm:ss：${value}`);

  const [year, month, day, hour, minute, second] = match.slice(1).map((part) => Number(part || 0));
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    throw new Error(`${label}不是有效日期：${value}`);
  }

  const parsed = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) {
    throw new Error(`${label}不是有效日期：${value}`);
  }

  return `${match[1]}-${match[2]}-${match[3]} ${match[4]}:${match[5]}:${String(second).padStart(2, '0')}`;
}

function findMatch(schedule, teamSerial, matchTime) {
  const normalizedTime = normalizeMatchTime(matchTime, '开球时间');
  const matches = [];

  for (const [roundKey, rows] of Object.entries(schedule.rounds)) {
    const roundMatch = roundKey.match(/^R_(\d+)$/);
    if (!roundMatch) continue;
    if (!Array.isArray(rows)) throw new Error(`赛程轮次数据无效：${roundKey}`);

    for (const row of rows) {
      if (!Array.isArray(row) || row.length < 6) continue;
      if (String(row[4]) !== teamSerial && String(row[5]) !== teamSerial) continue;
      if (normalizeMatchTime(row[3], `${roundKey} 开球时间`) !== normalizedTime) continue;
      if (!/^[1-9]\d*$/.test(String(row[0]))) throw new Error(`${roundKey} 的比赛 ID 无效`);

      matches.push({ row, round: Number(roundMatch[1]) });
    }
  }

  if (matches.length !== 1) {
    throw new Error(`球队 ${teamSerial} 在北京时间 ${normalizedTime} 匹配到 ${matches.length} 场比赛，要求唯一`);
  }

  const [{ row, round }] = matches;
  const home = schedule.arrTeam.find((team) => String(team[0]) === String(row[4]));
  const away = schedule.arrTeam.find((team) => String(team[0]) === String(row[5]));
  if (!home || !away) throw new Error('赛程比赛的主队或客队不在 arrTeam 中');
  if (/[\\/\0]/.test(home[1]) || /[\\/\0]/.test(away[1])) throw new Error('球队名称不能用于报告文件名');

  return {
    matchId: String(row[0]),
    round,
    homeTeam: home[1],
    awayTeam: away[1],
  };
}

function reportPaths(league, schedule, match) {
  const directory = path.join(
    league.paths.cupAnalyzer,
    'report',
    seasonFolder(schedule.season),
    `round-${match.round}`
  );
  const baseName = `${match.homeTeam}vs${match.awayTeam}`;

  return {
    jsonPath: path.join(directory, `${baseName}.json`),
    markdownPath: path.join(directory, `${baseName}.md`),
  };
}

function validateReport(report, expected) {
  if (!report || typeof report !== 'object' || !report.homeTeam || !report.awayTeam) {
    throw new Error('已有 JSON 不是有效的赛前报告');
  }
  if (
    report.leagueSlug !== expected.leagueSlug ||
    report.season !== expected.season ||
    report.round !== expected.round ||
    (report.matchId !== undefined && String(report.matchId) !== expected.matchId) ||
    report.homeTeam.name !== expected.homeTeam ||
    report.awayTeam.name !== expected.awayTeam
  ) {
    throw new Error('已有 JSON 的赛事、轮次、比赛 ID 或球队与赛程不一致');
  }
}

function readReport(jsonPath, expected) {
  if (!fs.existsSync(jsonPath)) throw new Error(`缺少现有赛前报告 JSON：${jsonPath}`);
  const report = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  validateReport(report, expected);
  return report;
}

function waterLevel(water) {
  const value = Number(water);
  if (value >= 0.8 && value < 0.85) return '低水';
  if (value >= 0.85 && value < 0.9) return '中低水';
  if (value >= 0.9 && value < 0.95) return '中水';
  if (value >= 0.95 && value < 1) return '中高水';
  if (value >= 1 && value < 1.05) return '高水';
  if (value >= 1.05 && value < 1.1) return '中高水';
  if (value >= 1.1) return '超高水';
  return null;
}

function readWater(cell, $) {
  const value = $(cell).text().trim();
  if (!/^\d+\.\d{2}$/.test(value) || Number(value) <= 0) return null;
  return value;
}

function readLine(cell, $) {
  const handicap = $(cell).text().trim();
  if (!/^\d+(?:\.\d+)?(?:\/\d+(?:\.\d+)?)?$/.test(handicap)) return null;

  const parts = handicap.split('/').map((part) => Number(part));
  const line = parts.reduce((total, part) => total + part, 0) / parts.length;
  return { handicap, line };
}

function readQuote(cells, start, $) {
  if (cells.length < start + 3) return null;
  const line = readLine(cells.eq(start + 1), $);

  return {
    bigWater: readWater(cells.eq(start), $),
    handicap: line ? line.handicap : null,
    line: line ? line.line : null,
    smallWater: readWater(cells.eq(start + 2), $),
  };
}

function companyRule(sourceName) {
  return COMPANY_RULES.find((company) => company.pattern.test(sourceName));
}

function verifyMatchLink(row, $, matchId) {
  const links = $(row).find('a[href*="/changeDetail/overunder.aspx"]');
  if (links.length !== 1) throw new Error('球探大小球公司行缺少唯一的盘口详情链接');

  const link = new URL($(links[0]).attr('href'), 'https://vip.titan007.com');
  if (
    link.protocol !== 'https:' ||
    link.hostname !== 'vip.titan007.com' ||
    link.pathname !== '/changeDetail/overunder.aspx' ||
    link.searchParams.get('id') !== String(matchId)
  ) {
    throw new Error('球探大小球页面的比赛 ID 与请求 ID 不一致');
  }
}

function missingFields(quote, period) {
  if (!quote) return [`${period}盘口组`];
  return QUOTE_FIELDS
    .filter(([key]) => quote[key] === null)
    .map(([, label]) => `${period}${label}`);
}

function parseOverUnder(html, matchId) {
  if (!/^[1-9]\d*$/.test(String(matchId))) throw new Error(`球探比赛 ID 无效：${matchId}`);
  const $ = cheerio.load(html);
  const table = $('#odds');
  const tableRows = table.find('tr').toArray();
  const headerCells = tableRows.length > 0
    ? $(tableRows[0]).children('td, th').toArray().map((cell) => $(cell).text().trim())
    : [];
  const marketCells = tableRows.length > 1
    ? $(tableRows[1]).children('td, th').toArray().map((cell) => $(cell).text().trim())
    : [];
  if (
    !table.length ||
    !headerCells.includes('公司') ||
    !headerCells.includes('初') ||
    !headerCells.includes('即时') ||
    marketCells.filter((label) => label === '大球').length !== 2 ||
    marketCells.filter((label) => label === '进球数').length !== 2 ||
    marketCells.filter((label) => label === '小球').length !== 2
  ) {
    throw new Error('球探大小球表格缺失或结构无法识别');
  }

  const rows = table.find('tr').toArray()
    .filter((row) => $(row).find('input[name="oddsShow"]').length === 1);
  const records = new Map();

  for (const row of rows) {
    const cells = $(row).children('td');
    if (cells.length < 2) continue;

    const sourceName = cells.eq(1).text().trim();
    const company = companyRule(sourceName);
    if (!company) continue;
    if (records.has(company.name)) throw new Error(`球探大小球公司重复：${company.name}`);
    verifyMatchLink(row, $, matchId);

    const initial = readQuote(cells, 3, $);
    const current = readQuote(cells, 6, $);
    const absentFields = [
      ...missingFields(initial, '初盘'),
      ...missingFields(current, '即时'),
    ];
    records.set(company.name, {
      name: company.name,
      sourceName,
      rowFound: true,
      initial,
      current,
      missingFields: absentFields,
    });
  }

  const companies = COMPANY_RULES.map(({ name }) => {
    const record = records.get(name);
    if (record) return record;
    return {
      name,
      sourceName: null,
      rowFound: false,
      initial: null,
      current: null,
      missingFields: ['公司行缺失'],
    };
  });
  const missingItems = companies.flatMap((company) =>
    company.missingFields.map((field) => `${company.name}${field}`)
  );
  const crown = companies.find((company) => company.name === 'Crown');

  return {
    matchId: String(matchId),
    companies,
    missingItems,
    crownAnalysis: analyzeCrown(crown),
  };
}

function analyzeCrown(crown) {
  if (crown.missingFields.length > 0) {
    return {
      status: 'incomplete',
      missingFields: crown.missingFields,
      summary: `Crown初盘或即时盘数据缺项（${crown.missingFields.join('、')}），无法完成大小球盘口分析。`,
    };
  }

  const initialLevel = waterLevel(crown.initial.bigWater);
  const currentLevel = waterLevel(crown.current.bigWater);
  if (!initialLevel || !currentLevel) {
    const outOfRange = [];
    if (!initialLevel) outOfRange.push(`初盘大球水位${crown.initial.bigWater}`);
    if (!currentLevel) outOfRange.push(`即时大球水位${crown.current.bigWater}`);
    return {
      status: 'incomplete',
      missingFields: [],
      summary: `Crown${outOfRange.join('、')}未定义水位等级，无法完成大小球盘口分析。`,
    };
  }

  let movement;
  if (crown.current.line > crown.initial.line) {
    movement = `升盘至${crown.current.handicap}大球${currentLevel}`;
  } else if (crown.current.line < crown.initial.line) {
    movement = `退盘至${crown.current.handicap}大球${currentLevel}`;
  } else if (Number(crown.current.bigWater) > Number(crown.initial.bigWater)) {
    movement = `升水至${crown.current.handicap}大球${currentLevel}`;
  } else if (Number(crown.current.bigWater) < Number(crown.initial.bigWater)) {
    movement = `退水至${crown.current.handicap}大球${currentLevel}`;
  } else {
    movement = `维持${crown.current.handicap}大球${currentLevel}`;
  }

  return {
    status: 'complete',
    missingFields: [],
    summary: `本场比赛Crown公司大小球盘以${crown.initial.handicap}大球${initialLevel}开盘，即时盘${movement}`,
  };
}

function refererUrl(league) {
  if (league.type !== 'league') throw new Error('大小球报告只支持 s 开头的联赛赛程');
  const section = league.useSubLeagueReferer ? 'SubLeague' : 'League';
  return `https://zq.titan007.com/cn/${section}/${league.season}/${league.cupSerial}.html`;
}

function decodeHtml(buffer, contentType) {
  const headerCharset = contentType && contentType.match(/charset\s*=\s*["']?([\w-]+)/i);
  const metaCharset = buffer.toString('ascii').match(/<meta\b[^>]*charset\s*=\s*["']?([\w-]+)/i);
  let charset = 'utf8';
  if (headerCharset) charset = headerCharset[1];
  else if (metaCharset) charset = metaCharset[1];
  if (!iconv.encodingExists(charset)) throw new Error('球探大小球页面声明了不支持的编码');
  return iconv.decode(buffer, charset);
}

async function fetchOverUnder(matchId, league) {
  const url = `https://vip.titan007.com/OverDown_n.aspx?id=${matchId}&l=0`;
  const parsedUrl = new URL(url);
  if (
    parsedUrl.protocol !== 'https:' ||
    parsedUrl.hostname !== 'vip.titan007.com' ||
    parsedUrl.pathname !== '/OverDown_n.aspx' ||
    parsedUrl.searchParams.get('id') !== String(matchId) ||
    parsedUrl.searchParams.get('l') !== '0'
  ) {
    throw new Error('球探大小球请求地址无效');
  }

  // Cookie 仅发送到已校验的 VIP 域名，并拒绝重定向，避免凭据跨站转发。
  const response = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
    headers: {
      ...targets.titan007.vip.asianOddsHeaders(refererUrl(league)),
      Cookie: readCookie(),
    },
  });
  if (!response.ok) throw new Error(`球探大小球 HTTP ${response.status}`);
  const html = decodeHtml(Buffer.from(await response.arrayBuffer()), response.headers.get('content-type'));
  return parseOverUnder(html, matchId);
}

function formatQuote(quote, rowFound) {
  if (!quote) {
    if (!rowFound) return '缺项（公司行缺失）';
    return '缺项（盘口组缺失）';
  }

  return [quote.bigWater, quote.handicap, quote.smallWater]
    .map((value) => value === null ? '缺项' : value)
    .join(' ');
}

function renderOverUnder(report) {
  const odds = report.overUnder;
  if (!odds || !Array.isArray(odds.companies)) throw new Error('JSON 缺少大小球报告数据');

  const lines = [
    '## 大小球',
    '',
    '| 公司 | 初（大球水位 盘口 小球水位） | 即（大球水位 盘口 小球水位） |',
    '| --- | --- | --- |',
  ];
  for (const company of odds.companies) {
    lines.push(`| ${company.name} | ${formatQuote(company.initial, company.rowFound)} | ${formatQuote(company.current, company.rowFound)} |`);
  }
  if (odds.missingItems.length > 0) lines.push('', `缺项：${odds.missingItems.join('、')}`);
  lines.push('', `Crown盘口分析：${odds.crownAnalysis.summary}`);
  return lines.join('\n');
}

function renderReport(report) {
  return `${renderMarkdown(report).trimEnd()}\n\n${renderOverUnder(report)}\n`;
}

function writeReport(paths, expected, overUnder) {
  const lockPath = `${paths.jsonPath}.lock`;
  const lockDescriptor = fs.openSync(lockPath, 'wx');

  try {
    const report = readReport(paths.jsonPath, expected);
    report.matchId = expected.matchId;
    report.overUnder = overUnder;

    const suffix = `${process.pid}.tmp`;
    const jsonTempPath = `${paths.jsonPath}.${suffix}`;
    fs.writeFileSync(jsonTempPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    fs.renameSync(jsonTempPath, paths.jsonPath);

    const savedReport = JSON.parse(fs.readFileSync(paths.jsonPath, 'utf8'));
    const markdown = renderReport(savedReport);
    // Markdown 每次都先清空，再完整地从更新后的 JSON 重建。
    fs.writeFileSync(paths.markdownPath, '', 'utf8');
    fs.writeFileSync(paths.markdownPath, markdown, 'utf8');
  } finally {
    fs.closeSync(lockDescriptor);
    fs.unlinkSync(lockPath);
  }

  console.log(`已更新大小球报告：${paths.markdownPath}`);
  console.log(`排版数据：${paths.jsonPath}`);
}

function resolveMatch(teamSerial, matchTime) {
  if (!config.cups[config.activeCupKey]) throw new Error(`未知赛事：${config.activeCupKey}`);
  const league = config.cups[config.activeCupKey];
  if (league.type !== 'league' || !path.basename(league.paths.cupScheduleData).startsWith('s')) {
    throw new Error('大小球报告要求当前赛事使用 s 开头的联赛赛程');
  }
  if (!/^[1-9]\d*$/.test(teamSerial)) throw new Error(`球队序号无效：${teamSerial}`);

  const schedule = readSchedule(league);
  const match = findMatch(schedule, teamSerial, matchTime);
  const paths = reportPaths(league, schedule, match);
  const expected = {
    leagueSlug: config.activeCupKey,
    season: seasonFolder(schedule.season),
    round: match.round,
    matchId: match.matchId,
    homeTeam: match.homeTeam,
    awayTeam: match.awayTeam,
  };

  return { league, expected, paths };
}

function printUsage() {
  console.log(
    '用法：node processors/overUnderReportGenerator.js --team <球队序号> --match-time "YYYY-MM-DD HH:mm:ss"\n' +
      '运行前需设置 CUP_ANALYZER_CUP 为当前联赛标识，且该赛事使用 s 开头的赛程文件。\n' +
      '示例：node processors/overUnderReportGenerator.js --team 384 --match-time "2026-12-15 04:00:00"'
  );
}

if (require.main === module) {
  (async () => {
    const options = parseArgs(process.argv.slice(2));
    if (options.help) {
      printUsage();
      return;
    }
    if (!options.team) throw new Error('缺少必需参数：--team');
    if (!options['match-time']) throw new Error('缺少必需参数：--match-time');

    const { league, expected, paths } = resolveMatch(options.team, options['match-time']);
    readReport(paths.jsonPath, expected);
    const overUnder = await fetchOverUnder(expected.matchId, league);
    writeReport(paths, expected, overUnder);
  })().catch((error) => {
    console.error(`生成大小球报告失败：${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = {
  analyzeCrown,
  fetchOverUnder,
  findMatch,
  parseArgs,
  parseOverUnder,
  renderOverUnder,
  renderReport,
  resolveMatch,
  waterLevel,
  writeReport,
};
