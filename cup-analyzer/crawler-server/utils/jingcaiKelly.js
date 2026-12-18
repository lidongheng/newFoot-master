const fs = require('node:fs');
const path = require('node:path');
const axios = require('axios');
const cheerio = require('cheerio');
const iconv = require('iconv-lite');

const COMPANY_ID = '1129';
const THRESHOLD = 0.83;

function readCookie() {
  if (!process.env.LOCALAPPDATA) throw new Error('缺少 LOCALAPPDATA，无法读取球探 Cookie');
  const file = path.join(process.env.LOCALAPPDATA, 'cup-analyzer', 'titan007.cookie');
  if (!fs.existsSync(file)) throw new Error('缺少球探 Cookie 文件：%LOCALAPPDATA%\\cup-analyzer\\titan007.cookie');
  const cookie = fs.readFileSync(file, 'utf8').trim();
  if (!/(?:^|;\s*)Auth=[^;\s]+/.test(cookie) || /[\r\n]/.test(cookie)) {
    throw new Error('球探 Cookie 文件无效');
  }
  return cookie;
}

async function requestTitan(url, { cookie, referer, timeout }, get = axios.get) {
  const target = new URL(url);
  if (target.protocol !== 'https:' || !['1x2.titan007.com', '1x2d.titan007.com'].includes(target.host)) {
    throw new Error('球探凯利请求地址无效');
  }
  // 禁止自动重定向，避免登录 Cookie 被转发到其他站点。
  const response = await get(url, {
    maxRedirects: 0,
    timeout,
    responseType: 'arraybuffer',
    validateStatus: () => true,
    headers: {
      Cookie: cookie,
      Referer: referer,
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36',
      Accept: 'text/html,application/xhtml+xml,application/javascript,*/*;q=0.8',
      'Accept-Language': 'zh-CN,zh;q=0.9',
    },
  });
  if (response.status < 200 || response.status >= 300) throw new Error(`球探凯利 HTTP ${response.status}`);
  const buffer = Buffer.from(response.data);
  const declared = response.headers['content-type'];
  const headerCharset = declared && declared.match(/charset\s*=\s*["']?([\w-]+)/i);
  const metaCharset = buffer.toString('ascii').match(/<meta\b[^>]*charset\s*=\s*["']?([\w-]+)/i);
  let charset = 'utf8';
  if (headerCharset) charset = headerCharset[1];
  else if (metaCharset) charset = metaCharset[1];
  if (!iconv.encodingExists(charset)) throw new Error('球探页面声明了不支持的编码');
  return iconv.decode(buffer, charset);
}

function dataUrl(html, match) {
  const $ = cheerio.load(html);
  const urls = $('script[src]').map((index, element) => new URL($(element).attr('src'),
    `https://1x2.titan007.com/oddslist/${match.id}.htm`)).get().filter((url) =>
    url.protocol === 'https:' && url.host === '1x2d.titan007.com' && url.pathname === `/${match.id}.js`);
  if (urls.length !== 1) throw new Error('胜平负列表缺少唯一比赛数据脚本（可能未登录或页面异常）');
  return urls[0].href;
}

function numberVariable(script, name) {
  const values = [...script.matchAll(new RegExp(`\\bvar\\s+${name}\\s*=\\s*(\\d+)\\s*;`, 'g'))];
  if (values.length !== 1) throw new Error(`球探比赛身份字段 ${name} 缺失或重复`);
  return values[0][1];
}

function officialRecord(script, match) {
  if (numberVariable(script, 'ScheduleID') !== String(match.id) ||
      numberVariable(script, 'hometeamID') !== match.homeId || numberVariable(script, 'guestteamID') !== match.awayId) {
    throw new Error('球探比赛或主客队 ID 不一致');
  }
  const times = [...script.matchAll(/\bvar\s+MatchTime\s*=\s*"(\d{4}),(\d{1,2})-1,(\d{1,2}),(\d{1,2}),(\d{1,2}),(\d{1,2})"\s*;/g)];
  if (times.length !== 1) throw new Error('球探开球时间缺失或重复');
  const [year, month, day, hour, minute, second] = times[0].slice(1).map(Number);
  // 该数据脚本的 MatchTime 使用 UTC，月份表达式为 month-1；只解析数字，不执行表达式。
  if (Date.UTC(year, month - 1, day, hour, minute, second) !== match.time) throw new Error('球探开球时间不一致');
  const arrays = [...script.matchAll(/\bvar\s+game\s*=\s*Array\(([\s\S]*?)\)\s*;/g)];
  if (arrays.length !== 1) throw new Error('球探 game 数据缺失或重复');
  // game 是双引号字符串数组，按 JSON 解析，绝不执行远程脚本。
  const game = JSON.parse(`[${arrays[0][1]}]`);
  if (!Array.isArray(game) || game.some((row) => typeof row !== 'string')) throw new Error('球探 game 数据格式异常');
  const rows = game.map((row) => row.split('|')).filter((row) => row[0] === COMPANY_ID);
  if (rows.length !== 1) throw new Error('竞彩官方公司记录缺失或重复');
  if (rows[0].length !== 27 || !/^\d+$/.test(rows[0][1]) || rows[0][2] !== 'Lottery Official') {
    throw new Error('竞彩官方赔率记录格式异常');
  }
  return rows[0][1];
}

function parseInitial(html, match) {
  const $ = cheerio.load(html);
  if ($('title').text().trim() !== `${match.home}VS${match.away}`) throw new Error('凯利详情页主客队不一致');
  if (!$('body').text().includes('竞彩官') || !$('#odds').text().includes('凯利指数')) {
    throw new Error('缺少竞彩官方凯利表格（可能登录失效）');
  }
  const rows = $('#odds tr').toArray().map((tr) => $(tr).children('td').toArray().map((td) => $(td).text().trim()));
  const initial = rows.filter((cells) => cells.length > 0 && cells[cells.length - 1].includes('(初盘)'));
  if (initial.length !== 1) throw new Error('初盘记录缺失或重复');
  const row = initial[0];
  if (row.length !== 11 || rows[0]?.[0] !== match.home || rows[0]?.[2] !== match.away) {
    throw new Error('初盘表格结构或主客队异常');
  }
  const values = row.slice(7, 10);
  if (values.some((value) => !/^\d+\.\d{2}$/.test(value) || !Number.isFinite(Number(value)) || Number(value) <= 0)) {
    throw new Error('初盘凯利三项数值无效');
  }
  const time = row[10].match(/^(\d{1,2}-\d{1,2}\s+\d{2}:\d{2})\s*\(初盘\)$/);
  if (!time) throw new Error('初盘时间格式异常');
  const hits = ['主胜', '平局', '客胜'].filter((label, index) => Number(values[index]) <= THRESHOLD);
  return { win: values[0], draw: values[1], lose: values[2], initialTime: time[1], hits };
}

async function checkKelly(matches, options = {}) {
  const request = options.request === undefined ? requestTitan : options.request;
  const loadCookie = options.readCookie === undefined ? readCookie : options.readCookie;
  const targets = matches.filter((match) => !match.unlisted);
  const result = { anomalies: [], issues: [], target: targets.length, checked: 0, failed: 0, complete: true };
  if (!targets.length) return result;
  let cookie;
  try {
    cookie = loadCookie();
  } catch (error) {
    return { ...result, failed: targets.length, complete: false, issues: [`球探初盘凯利检查未完成：${error.message}`] };
  }
  for (const match of targets) {
    try {
      const list = `https://1x2.titan007.com/oddslist/${match.id}.htm`;
      const html = await request(list, { cookie, referer: list, timeout: 20000 });
      const script = await request(dataUrl(html, match), { cookie, referer: list, timeout: 20000 });
      const record = officialRecord(script, match);
      const url = `https://1x2.titan007.com/OddsHistory.aspx?id=${record}&sid=${match.id}&cid=${COMPANY_ID}&l=0`;
      const detail = await request(url, { cookie, referer: list, timeout: 20000 });
      const initial = parseInitial(detail, match);
      result.checked += 1;
      if (initial.hits.length) result.anomalies.push({ ...match, ...initial, url });
    } catch (error) {
      result.failed += 1;
      result.issues.push(`${match.home} vs ${match.away}（球探 ${match.id}）初盘凯利检查未完成：${error.message}`);
    }
  }
  result.complete = result.failed === 0;
  return result;
}

module.exports = { readCookie, requestTitan, dataUrl, officialRecord, parseInitial, checkKelly };
