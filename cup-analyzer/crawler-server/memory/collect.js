const fs = require('node:fs');
const path = require('node:path');
const { root } = require('./store');
const { seasonFolder } = require('../utils/teamAgent');
const Crawler = require('../crawlers/postMatchDataCrawler');
const local = path.join(__dirname, 'local');
const running = new Map();

function read(dir, key) {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, key + '.json'), 'utf8'));
  } catch {
    return null;
  }
}

function merge(data, dir, m) {
  const info = read(dir, 'matchInfo');
  const valid = x => x && String(x.matchId) === String(m.id);
  if (valid(info) && info.stateCode === -1) {
    if (info.postMatchSummary?.trim()) data.summary ??= info.postMatchSummary;
    const l = read(dir, 'lineup');
    // 阵容文件没有独立 ID，必须有同目录完赛信息佐证。
    if (l && ['home','guest'].every(k => l[k+'Formation'] && l[k+'Starting']?.length === 11)) {
      data.lineup ??= ['home','guest'].map(k => [l[k+'Formation'], l[k+'Starting'].map(p => p.name)]);
    }
  }
  const stats = read(dir, 'techStats');
  if (valid(stats) && stats.fullMatch && !Array.isArray(stats.fullMatch) && Object.keys(stats.fullMatch).length &&
    Object.values(stats.fullMatch).every(v => v && typeof v === 'object')) {
    data.stats ??= Object.fromEntries(Object.entries(stats.fullMatch).map(([k,v]) => [k, [v.home,v.away]]));
  }
  const events = read(dir, 'matchEvents');
  if (valid(events) && Array.isArray(events.events) && events.events.some(e => e.process === 'FullTime' && e.score?.home + '-' + e.score?.away === m.score)) {
    data.events ??= events.events.filter(e => /goal|red|substitution/i.test(e.type)).map(e => [e.time,e.kind,e.type]);
  }
}

function missing(d) {
  return ['summary','lineup','stats','events'].filter(key => !d[key]);
}

function sources(m) {
  const base = path.join(root, m.slug);
  const folder = seasonFolder(m.season);
  const data = {};
  if (fs.existsSync(path.join(base, 'teamAgent'))) for (const name of fs.readdirSync(path.join(base, 'teamAgent'))) {
    const config = path.join(base, 'teamAgent', name, 'config.js');
    if (!fs.existsSync(config) || ![m.home,m.away].includes(Number(require(config).teamSerial))) continue;
    merge(data, path.join(path.dirname(config), 'basicData', folder, String(m.id)), m);
  }
  const review = path.join(base, 'postMatchSummary', folder);
  if (fs.existsSync(review)) {
    for (const f of fs.readdirSync(review, { recursive: true })) {
      if (path.basename(f) !== '分析报告.md' || f.split(path.sep).includes('personal')) continue;
      const md = fs.readFileSync(path.join(review, f), 'utf8');
      if (Number(md.match(/^> 比赛ID：(\d+)/m)?.[1]) === m.id && !/本人|个人判断|我认为|我的|投注|下注|用户|个人观点/.test(md)) data.review = md;
    }
  }
  return data;
}

function cached(m,data = sources(m)) {
  const dir = path.join(local,String(m.id));
  if (fs.existsSync(dir)) {
    for (const item of fs.readdirSync(dir)) merge(data,path.join(dir,item),m);
  }
  return data;
}

async function collect(m, crawler = new Crawler(), load = sources) {
  if (running.has(m.id)) return running.get(m.id);
  const job = (async () => {
    const data = cached(m,load(m));
    const dir = path.join(local, String(m.id));
    const gaps = [];
    if (missing(data).length) {
      fs.mkdirSync(dir, { recursive: true });
      const tmp = fs.mkdtempSync(path.join(dir, 'fetch-'));
      try {
        if (missing(data).join() === 'summary') {
          const summary = await crawler.fetchPostMatchSummary(String(m.id));
          if (!summary.trim()) throw new Error('总结为空');
          fs.writeFileSync(path.join(tmp,'matchInfo.json'), JSON.stringify({ matchId:m.id, stateCode:-1, postMatchSummary:summary }));
        } else {
          await crawler.crawlSingleMatch(String(m.id), tmp);
        }
        merge(data, tmp, m);
      } catch (error) {
        gaps.push(m.id + ' 采集失败 ' + error.message);
      }
    }
    if (missing(data).length) gaps.push(m.id + ' 证据不足 ' + missing(data).join(','));
    return { data, gaps };
  })();
  running.set(m.id, job);
  try {
    return await job;
  } finally {
    running.delete(m.id);
  }
}
module.exports = { collect, sources, cached, missing };
