const cheerio = require('cheerio');
const iconv = require('iconv-lite');
const config = require('../config');
const targets = require('../config/targets');
const { readCookie } = require('./jingcaiKelly');

const COMPANY_RULES = [
  { name: '澳彩', pattern: /^澳\*$/ },
  { name: 'Crown', pattern: /^Crow\*$/ },
  { name: 'bet365', pattern: /^36\*$/ },
  { name: '香港马会', pattern: /^香港马\*$/ },
];

function waterLevel(water) {
  if (typeof water !== 'string' || !/^\d+\.\d{2}$/.test(water) || Number(water) <= 0) {
    throw new Error(`亚盘水位格式无效：${water}`);
  }
  const value = Number(water);
  if (value < 0.8) return '超低水';
  if (value < 0.85) return '低水';
  if (value < 0.9) return '中低水';
  if (value < 0.95) return '中水';
  if (value < 1) return '中高水';
  if (value < 1.05) return '高水';
  if (value < 1.1) return '中高水';
  return '超高水';
}

function crownAnalysis(crown) {
  if (!crown) return undefined;

  const initial = crown.initial;
  const current = crown.current;
  let movement;
  // 球探 goals 值增大时，按本报告约定记录为升盘。
  if (current.line > initial.line) {
    movement = `升盘至${current.handicap}${waterLevel(current.homeWater)}`;
  } else if (current.line < initial.line) {
    movement = `退盘至${current.handicap}${waterLevel(current.homeWater)}`;
  } else if (Number(current.homeWater) > Number(initial.homeWater)) {
    movement = `升水至${waterLevel(current.homeWater)}`;
  } else if (Number(current.homeWater) < Number(initial.homeWater)) {
    movement = `退水至${waterLevel(current.homeWater)}`;
  } else {
    movement = `维持${current.handicap}${waterLevel(current.homeWater)}`;
  }

  return `本场比赛Crown公司初盘以主队${initial.handicap}${waterLevel(initial.homeWater)}开盘，即时盘${movement}`;
}

function readWater(cell, $) {
  const value = $(cell).text().trim();
  return /^\d+\.\d{2}$/.test(value) && Number(value) > 0 ? value : null;
}

function readLine(cell, $) {
  const value = $(cell).attr('goals');
  const handicap = $(cell).text().trim();
  if (!/^-?\d+(?:\.\d+)?$/.test(value || '') || !handicap) return null;
  return { handicap, line: Number(value) };
}

function companyRule(sourceName) {
  return COMPANY_RULES.find((company) => company.pattern.test(sourceName));
}

function verifyMatchLink(row, $, matchId) {
  const links = $(row).find('a[href*="/changeDetail/handicap.aspx"]');
  if (links.length !== 1) throw new Error('球探亚盘公司行缺少唯一的盘口详情链接');

  const link = new URL($(links[0]).attr('href'), 'https://vip.titan007.com');
  if (link.hostname !== 'vip.titan007.com' || link.pathname !== '/changeDetail/handicap.aspx' ||
      link.searchParams.get('id') !== String(matchId)) {
    throw new Error('球探亚盘页面的比赛 ID 与请求 ID 不一致');
  }
}

function parseAsianOdds(html, matchId) {
  if (!/^[1-9]\d*$/.test(String(matchId))) throw new Error(`球探比赛 ID 无效：${matchId}`);
  const $ = cheerio.load(html);
  const table = $('#odds');
  const headerCells = table.find('tr').first().children('td, th').toArray().map((cell) => $(cell).text().trim());
  if (!table.length || !headerCells.includes('公司') || !headerCells.includes('初') || !headerCells.includes('即时')) {
    throw new Error('球探亚盘表格缺失或结构无法识别');
  }

  const rows = table.find('tr').toArray().filter((row) => $(row).find('input[name="oddsShow"]').length === 1);
  if (rows.length === 0) throw new Error('球探亚盘表格没有公司盘口记录');
  verifyMatchLink(rows[0], $, matchId);

  const records = new Map();
  for (const row of rows) {
    const cells = $(row).children('td');
    if (cells.length < 9) continue;

    const sourceName = cells.eq(1).text().trim();
    const company = companyRule(sourceName);
    if (!company) continue;
    verifyMatchLink(row, $, matchId);
    if (records.has(company.name)) throw new Error(`球探亚盘公司重复：${company.name}`);

    const initialHome = readWater(cells[3], $);
    const initialLine = readLine(cells[4], $);
    const initialAway = readWater(cells[5], $);
    const currentCells = $(row).find('td[oddstype="wholeLastOdds"]');
    if (currentCells.length !== 3) continue;

    const currentHome = readWater(currentCells[0], $);
    const currentLine = readLine(currentCells[1], $);
    const currentAway = readWater(currentCells[2], $);
    if (!initialHome || !initialLine || !initialAway || !currentHome || !currentLine || !currentAway) continue;

    records.set(company.name, {
      name: company.name,
      sourceName,
      initial: {
        homeWater: initialHome,
        handicap: initialLine.handicap,
        awayWater: initialAway,
        line: initialLine.line,
      },
      current: {
        homeWater: currentHome,
        handicap: currentLine.handicap,
        awayWater: currentAway,
        line: currentLine.line,
      },
    });
  }

  const companies = COMPANY_RULES.map(({ name }) => records.get(name)).filter(Boolean);
  const result = { matchId: String(matchId), companies };
  const analysis = crownAnalysis(records.get('Crown'));
  if (analysis) result.crownAnalysis = analysis;
  return result;
}

function refererUrl(leagueSlug) {
  const cup = config.cups[leagueSlug];
  if (!cup) throw new Error(`未知赛事：${leagueSlug}`);
  if (cup.type === 'league') {
    const section = cup.useSubLeagueReferer ? 'SubLeague' : 'League';
    return `https://zq.titan007.com/cn/${section}/${cup.season}/${cup.cupSerial}.html`;
  }
  return `https://zq.titan007.com/cn/CupMatch/${cup.cupSerial}.html`;
}

function decodeHtml(buffer, contentType) {
  const headerCharset = contentType && contentType.match(/charset\s*=\s*["']?([\w-]+)/i);
  const metaCharset = buffer.toString('ascii').match(/<meta\b[^>]*charset\s*=\s*["']?([\w-]+)/i);
  let charset = 'utf8';
  if (headerCharset) charset = headerCharset[1];
  else if (metaCharset) charset = metaCharset[1];
  if (!iconv.encodingExists(charset)) throw new Error('球探亚盘页面声明了不支持的编码');
  return iconv.decode(buffer, charset);
}

async function fetchAsianOdds(matchId, leagueSlug) {
  if (!/^[1-9]\d*$/.test(String(matchId))) throw new Error(`球探比赛 ID 无效：${matchId}`);
  if (!config.cups[leagueSlug]) throw new Error(`未知赛事：${leagueSlug}`);
  const url = targets.titan007.vip.asianOddsUrl(matchId);
  const parsedUrl = new URL(url);
  if (parsedUrl.protocol !== 'https:' || parsedUrl.hostname !== 'vip.titan007.com' ||
      parsedUrl.pathname !== '/AsianOdds_n.aspx' || parsedUrl.searchParams.get('id') !== String(matchId)) {
    throw new Error('球探亚盘请求地址无效');
  }

  // Cookie 只发给已校验的 VIP 域名，并拒绝重定向，避免凭据跨站转发。
  let response;
  try {
    response = await fetch(url, {
      redirect: 'error',
      signal: AbortSignal.timeout(20000),
      headers: {
        ...targets.titan007.vip.asianOddsHeaders(refererUrl(leagueSlug)),
        Cookie: readCookie(),
      },
    });
  } catch (error) {
    if (error.cause?.code) throw new Error(`球探亚盘请求失败：${error.cause.code}`, { cause: error });
    throw error;
  }
  if (!response.ok) throw new Error(`球探亚盘 HTTP ${response.status}`);
  const html = decodeHtml(Buffer.from(await response.arrayBuffer()), response.headers.get('content-type'));
  return parseAsianOdds(html, matchId);
}

module.exports = { crownAnalysis, fetchAsianOdds, parseAsianOdds, waterLevel };
