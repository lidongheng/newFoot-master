const { requestCompany } = require('./reportOddsHistory');
const { requestOdds } = require('./oddsRequest');
const { Agent } = require('node:https');
const cheerio = require('cheerio');
const iconv = require('iconv-lite');
const config = require('../config');
const targets = require('../config/targets');
const { readCookie } = require('./jingcaiKelly');

const COMPANY_RULES = [
  { name: '澳彩', companyId: '1' },
  { name: 'Crown', companyId: '3' },
  { name: 'bet365', companyId: '8' },
  { name: '香港马会', companyId: '48' },
];

const HANDICAP_LINES = new Map([
  ['平手', 0],
  ['平手/半球', 0.25],
  ['半球', 0.5],
  ['半球/一球', 0.75],
  ['一球', 1],
  ['一球/球半', 1.25],
  ['球半', 1.5],
  ['球半/两球', 1.75],
  ['两球', 2],
  ['两球/两球半', 2.25],
  ['两球半', 2.5],
  ['两球半/三球', 2.75],
  ['三球', 3],
  ['三球/三球半', 3.25],
  ['三球半', 3.5],
  ['三球半/四球', 3.75],
  ['四球', 4],
  ['四球/四球半', 4.25],
  ['四球半', 4.5],
  ['四球半/五球', 4.75],
  ['五球', 5],
]);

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
  // line 按主队视角带符号，受让为负；数值增大表示盘口向主队有利方向变化。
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
  const handicap = $(cell).text().trim();
  const receiving = handicap.startsWith('受让');
  const lineName = receiving ? handicap.slice(2) : handicap;
  const value = HANDICAP_LINES.get(lineName);
  if (value === undefined) return null;
  return { handicap, line: receiving ? -value : value };
}

function directTableRows(table, $) {
  const rows = $(table).children('tr');
  if (rows.length > 0) return rows.toArray();
  return $(table).children('tbody').children('tr').toArray();
}

function readQuote(row, columns, $) {
  const cells = $(row).children('td');
  const homeWater = readWater(cells.eq(columns.line - 1), $);
  const line = readLine(cells.eq(columns.line), $);
  const awayWater = readWater(cells.eq(columns.line + 1), $);
  if (!homeWater || !line || !awayWater) return null;

  return {
    homeWater,
    handicap: line.handicap,
    awayWater,
    line: line.line,
  };
}

function parseAsianOdds(html, matchId, company) {
  if (!/^[1-9]\d*$/.test(String(matchId))) throw new Error(`球探比赛 ID 无效：${matchId}`);
  if (!company || typeof company.companyId !== 'string' || typeof company.name !== 'string') {
    throw new Error('球探亚盘公司参数无效');
  }
  const companyRule = COMPANY_RULES.find((item) => item.companyId === company.companyId);
  if (!companyRule || companyRule.name !== company.name) throw new Error('球探亚盘公司映射无效');

  const $ = cheerio.load(html);
  const histories = [];
  for (const table of $('table').toArray()) {
    const rows = directTableRows(table, $);
    if (rows.length === 0) continue;
    const headers = $(rows[0]).children('td, th').toArray().map((cell) => $(cell).text().trim());
    const columns = {
      line: headers.indexOf('盘'),
      changeTime: headers.indexOf('变化时间'),
      status: headers.indexOf('状态'),
    };
    if (columns.line > 0 && columns.changeTime !== -1 && columns.status !== -1 && columns.line + 1 < headers.length) {
      histories.push({ rows, columns });
    }
  }

  if (isEmptyOddsPage($)) return null;
  if (histories.length !== 1) throw new Error(`球探${company.name}亚盘详情表格缺失或结构无法唯一识别`);
  const { rows, columns } = histories[0];
  const preMatchRecords = rows.slice(1).flatMap((row) => {
    const cells = $(row).children('td');
    if (cells.length <= Math.max(columns.line + 1, columns.changeTime, columns.status)) return [];
    const status = $(cells[columns.status]).text().trim();
    if (status !== '即' && status !== '早') return [];
    const quote = readQuote(row, columns, $);
    if (!quote) return [];
    Object.defineProperty(quote, 'changeTime', { value: $(cells[columns.changeTime]).text().trim() });
    return [{ quote }];
  });
  if (preMatchRecords.length === 0) return null;

  const current = preMatchRecords[0].quote;
  const initial = preMatchRecords[preMatchRecords.length - 1].quote;

  const record = {
    name: companyRule.name,
    companyId: companyRule.companyId,
    initial,
    current,
  };
  return record;
}

function buildAsianOdds(matchId, companies) {
  const records = new Map(companies.filter(Boolean).map((company) => [company.name, company]));
  const availableCompanies = COMPANY_RULES.map(({ name }) => records.get(name)).filter(Boolean);
  const result = { matchId: String(matchId), companies: availableCompanies };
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

async function fetchCompanyAsianOdds(matchId, leagueSlug, company, cookie) {
  if (!/^[1-9]\d*$/.test(String(matchId))) throw new Error(`球探比赛 ID 无效：${matchId}`);
  const url = targets.titan007.vip.asianOddsCompanyUrl(matchId, company.companyId);
  const parsedUrl = new URL(url);
  if (parsedUrl.protocol !== 'https:' || parsedUrl.hostname !== 'vip.titan007.com' ||
      parsedUrl.pathname !== '/changeDetail/handicap.aspx' || parsedUrl.searchParams.get('id') !== String(matchId) ||
      parsedUrl.searchParams.get('companyID') !== company.companyId || parsedUrl.searchParams.get('l') !== '0') {
    throw new Error(`球探${company.name}亚盘请求地址无效`);
  }

  // Cookie 只发给已校验的 VIP 域名，并拒绝重定向，避免凭据跨站转发。
  let response;
  try {
    response = await requestOdds(url, {
      // 球探 VIP 在默认 TLS 参数下会重置连接，仅对详情页指定 X25519。
      httpsAgent: new Agent({ ecdhCurve: 'X25519' }),
      maxRedirects: 0,
      timeout: 20000,
      responseType: 'arraybuffer',
      validateStatus: () => true,
      headers: {
        ...targets.titan007.vip.asianOddsHeaders(refererUrl(leagueSlug)),
        Cookie: cookie,
      },
    });
  } catch (error) {
    if (error.code) throw new Error(`球探${company.name}亚盘请求失败：${error.code}`, { cause: error });
    throw error;
  }
  if (response.status === 404) return null;
  if (response.status < 200 || response.status >= 300) throw new Error(`球探${company.name}亚盘 HTTP ${response.status}`);
  const html = decodeHtml(Buffer.from(response.data), response.headers['content-type']);
  return parseAsianOdds(html, matchId, company);
}

async function fetchAsianOdds(matchId, leagueSlug, previous) {
  if (!/^[1-9]\d*$/.test(String(matchId))) throw new Error(`球探比赛 ID 无效：${matchId}`);
  if (!config.cups[leagueSlug]) throw new Error(`未知赛事：${leagueSlug}`);
  const cookie = readCookie();
  const companies = [];
  for (const company of COMPANY_RULES) {
    companies.push(await requestCompany(
      () => fetchCompanyAsianOdds(matchId, leagueSlug, company, cookie), previous, matchId, company
    ));
  }
  return buildAsianOdds(matchId, companies);
}

// 无报价时球探只返回玩法导航。登录页和结构变化仍需报错。
function isEmptyOddsPage($) {
  if ($('table').length !== 1) return false;
  const body = $('body').clone();
  body.find('script,style').remove();
  // 仅识别已核实的纯导航页面，登录提示和未知页面仍由解析器报错。
  const nav = body.text().replace(/\s+/g, '');
  return nav === '亚让胜平负进球数半场亚让半场进球数' ||
    nav === '亚让胜平负进球数三合一半场亚让半场进球数角球指数' ||
    nav === '亚让胜平负进球数三合一半场亚让半场胜平负半场进球数角球指数';
}

async function fetchCrown(matchId, leagueSlug) {
  return fetchCompanyAsianOdds(matchId, leagueSlug, COMPANY_RULES.find(c => c.companyId === '3'), readCookie());
}

module.exports = { fetchCrown, crownAnalysis, fetchAsianOdds, isEmptyOddsPage, parseAsianOdds, waterLevel };
