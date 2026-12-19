const { isDeepStrictEqual } = require('node:util');

const endpoint = 'https://api.dongqiudi.com/v3/archive/app/channel/feeds';
const headers = {
  Accept: 'application/json, text/plain, */*',
  'User-Agent': 'Mozilla/5.0 (Linux; Android 14; 2509FPN0BC Build/UQ1A.240205.08311809; wv) ' +
    'AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/146.0.7680.119 ' +
    'Mobile Safari/537.36 Package/com.dongqiudi.news News/444 Android/14 ' +
    'NewsApp/444 SDK/34 VERSION/8.7.4 dongqiudiClientApp HM/false privacy/64',
  'sec-ch-ua-platform': '"Android"',
  'sec-ch-ua': '"Chromium";v="146", "Not-A.Brand";v="24", "Android WebView";v="146"',
  Origin: 'https://topic.dongqiudi.com',
  Referer: 'https://topic.dongqiudi.com/',
  'X-Requested-With': 'com.dongqiudi.news',
  'Sec-Fetch-Site': 'same-site',
  'Sec-Fetch-Mode': 'cors',
  'Sec-Fetch-Dest': 'empty',
  'Accept-Language': 'zh-CN,zh;q=0.9,en-US;q=0.8,en;q=0.7',
};

function parseArticle(raw) {
  if (!Number.isSafeInteger(raw?.id) || raw.id <= 0 || typeof raw.title !== 'string' ||
      !Number.isSafeInteger(raw.show_time) || raw.show_time <= 0) {
    throw new Error('动态 ID、标题或 show_time 无效');
  }
  if (raw.talk != null && (typeof raw.talk !== 'object' || Array.isArray(raw.talk))) {
    throw new Error('动态 talk 无效');
  }
  const parts = new Set([raw.title]);
  for (const value of [raw.description, raw.talk?.content]) {
    if (value == null) continue;
    if (typeof value !== 'string') throw new Error('动态正文类型无效');
    if (value) parts.add(value);
  }
  if (raw.share != null && typeof raw.share !== 'string') throw new Error('动态 share 无效');
  return { id: raw.id, time: raw.show_time, content: [...parts], link: raw.share ?? null };
}

function nextCursor(next, teamId) {
  const url = new URL(next);
  const params = url.searchParams;
  if (url.origin + url.pathname !== endpoint || url.username || url.password ||
      params.getAll('id').length !== 1 || params.get('id') !== teamId ||
      params.getAll('type').length !== 1 || params.get('type') !== 'team') {
    throw new Error('分页地址或球队不匹配');
  }
  const after = params.get('after');
  if (params.getAll('after').length !== 1 || !/^[1-9]\d*$/.test(after) || !Number.isSafeInteger(Number(after))) {
    throw new Error('分页 after 无效');
  }
  return Number(after);
}

async function fetchTeamNews(teamId, { start, end }, request = fetch) {
  const query = new URLSearchParams({
    id: teamId, type: 'team', version: '444', platform: 'android', isDarkMode: '0',
    'android-channel': 'website', isTeenager: '0', device_glb_type: '1',
  });
  let url = endpoint + '?' + query;
  const visited = new Set();
  const articles = new Map();
  for (let pages = 1; pages <= 50; pages++) {
    visited.add(url);
    const response = await request(url, { headers, signal: AbortSignal.timeout(30000), redirect: 'error' });
    if (!response.ok) throw new Error('懂球帝 HTTP ' + response.status);
    const body = await response.json();
    if (body?.code !== 0) throw new Error('懂球帝业务错误 code=' + body?.code);
    const data = body.data;
    if (!Array.isArray(data?.articles) || typeof data.next !== 'string') throw new Error('动态分页数据无效');
    const items = data.articles.map(parseArticle);
    for (const item of items) {
      if (item.time < start || item.time > end) continue;
      if (articles.has(item.id) && !isDeepStrictEqual(articles.get(item.id), item)) {
        throw new Error('动态内容冲突 ID=' + item.id);
      }
      articles.set(item.id, item);
    }
    url = data.next;
    if (visited.has(url)) throw new Error('动态分页地址重复');
    // 单条旧动态不能证明已覆盖整个时段，需同时检查游标和整页展示时间。
    if (!url || (nextCursor(url, teamId) < start && items.length > 0 && items.every(item => item.time < start))) {
      return { pages, articles: [...articles.values()].sort((a, b) => b.time - a.time || b.id - a.id) };
    }
  }
  throw new Error('已达 50 页，抓取时段未覆盖完整');
}

module.exports = { fetchTeamNews };
