const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const { cups } = require('../config');
const { readSchedule, isClubCompetition } = require('../utils/teamAgent');
const root = path.resolve(__dirname, '../..');
const file = path.join(root, 'crawler-server/database/footballMemory.sqlite');
const leagues = ['epl', 'serieA', 'laLiga', 'bundesliga', 'eredivisie'];

function check(ok, message) {
  if (!ok) throw new Error(message);
}

function open(name = file) {
  const db = new Database(name, { fileMustExist: true });
  check(db.pragma('user_version', { simple: true }) === 1, '请先运行 memory/cli.js init');
  db.pragma('foreign_keys = ON');
  return db;
}

async function init(name = file) {
  fs.mkdirSync(path.dirname(name), { recursive: true });
  const exists = fs.existsSync(name);
  const db = new Database(name);
  const version = db.pragma('user_version', { simple: true });
  check(version <= 1, '未知数据库版本');
  if (!version && exists) await db.backup(name + '.' + Date.now() + '.bak');
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  if (!version) db.transaction(() => db.exec(
    'CREATE TABLE teams(id INTEGER PRIMARY KEY,name TEXT,league TEXT,folder TEXT,UNIQUE(league,folder));' +
    'CREATE TABLE matches(id INTEGER PRIMARY KEY,cup INTEGER,slug TEXT,season TEXT,kick INTEGER,home INTEGER,away INTEGER,score TEXT,homeName TEXT,awayName TEXT);' +
    'CREATE TABLE records(id INTEGER PRIMARY KEY,team INTEGER REFERENCES teams,source TEXT,created INTEGER);' +
    'CREATE TABLE versions(id INTEGER PRIMARY KEY,record INTEGER REFERENCES records,at INTEGER,data TEXT,reason TEXT);' +
    'CREATE INDEX revision ON versions(record,id);' +
    'CREATE TABLE evidence(record INTEGER REFERENCES records,match INTEGER REFERENCES matches,version INTEGER REFERENCES versions,data TEXT,PRIMARY KEY(record,match));' +
    'CREATE TABLE odds(version INTEGER PRIMARY KEY REFERENCES versions,data TEXT);' +
    'CREATE TABLE tasks(key TEXT PRIMARY KEY,result TEXT,error TEXT,at INTEGER);' +
    'CREATE TABLE reviewed(team INTEGER REFERENCES teams,match INTEGER REFERENCES matches,hash TEXT,PRIMARY KEY(team,match));' +
    'CREATE TABLE snapshots(match INTEGER REFERENCES matches,stage TEXT,at INTEGER,data TEXT,PRIMARY KEY(match,stage,at));' +
    'CREATE TABLE notices(record INTEGER PRIMARY KEY REFERENCES records,version INTEGER REFERENCES versions,shown INTEGER REFERENCES matches);' +
    'PRAGMA user_version=1;'
  )).immediate();
  return db;
}

// 仅登记球探同源编号。杯赛对手无需有 TeamAgent。
function sync(db, pilot = false) {
  const teams = [];
  const matches = new Map();
  const gaps = [];
  const gapsBySlug = new Map();
  const addGap = (slug, text) => {
    gaps.push(text);
    if (!gapsBySlug.has(slug)) gapsBySlug.set(slug, []);
    gapsBySlug.get(slug).push(text);
  };
  const schedules = new Map();
  for (const [slug, cup] of Object.entries(cups)) {
    if (!isClubCompetition(slug)) continue;
    try {
      schedules.set(slug, readSchedule({ ...cup, mainStageOnly: false }));
    } catch (error) {
      addGap(slug, slug + ' 赛程不可得 ' + error.message);
    }
  }
  for (const league of [...leagues, 'faCup', 'eflCup']) {
    const dir = path.join(root, league, 'teamAgent');
    for (const folder of fs.readdirSync(dir)) {
      const config = path.join(dir, folder, 'config.js');
      if (!fs.existsSync(config)) continue;
      const t = require(config);
      const id = Number(t.teamSerial);
      if (pilot && ![24, 27].includes(id)) continue;
      const s = schedules.get(league);
      if (!s) continue;
      check(t.leagueSlug === league && t.leagueSerial === String(cups[league].cupSerial) &&
        t.season === s.season && s.arrTeam.some(row => row[0] === id && row[1] === t.teamChineseName && row[3] === t.teamEnglishName), config);
      // 同一球队优先沿用联赛身份，杯赛只补充尚未登记的球队。
      if (cups[league].knockoutStart && teams.some(team => team.id === id)) continue;
      teams.push({ id, name: t.teamChineseName, league, folder, season: t.season });
    }
  }
  const ids = new Map(teams.map(t => [t.id, t.season]));
  check(ids.size === teams.length, '球队编号重复');
  for (const [slug, s] of schedules) {
    const names = new Map(s.arrTeam.map(row => [row[0], row[1]]));
    function visit(rows) {
      for (const row of rows) {
        if (!Array.isArray(row)) continue;
        const [id, cup, state, time, home, away, result] = row;
        if (Array.isArray(home) || Array.isArray(away) || Array.isArray(id)) {
          visit(row);
          continue;
        }
        if (![home, away].some(n => ids.get(n) === s.season)) continue;
        const kick = Date.parse(String(time).replace(' ', 'T') + '+08:00');
        if (!Number.isInteger(id) || id <= 0 || !names.has(home) || !names.has(away) ||
          !Number.isFinite(kick) || String(cup) !== String(cups[slug].cupSerial)) {
          addGap(slug, slug + ' 编号或时间待核对 ' + id);
          continue;
        }
        const score = state === -1 && /^\d+-\d+$/.test(result) ? result : null;
        const m = { id, cup, slug, season: s.season, kick, home, away, score, homeName: names.get(home), awayName: names.get(away) };
        check(!matches.has(id) || JSON.stringify(matches.get(id)) === JSON.stringify(m), '赛程冲突 ' + id);
        matches.set(id, m);
      }
    }
    for (const rows of Object.values(s.rounds)) visit(rows);
  }
  db.transaction(() => {
    const team = db.prepare('INSERT INTO teams VALUES(@id,@name,@league,@folder) ON CONFLICT(id) DO UPDATE SET name=@name,league=@league,folder=@folder');
    for (const t of teams) team.run(t);
    const match = db.prepare('INSERT INTO matches VALUES(@id,@cup,@slug,@season,@kick,@home,@away,@score,@homeName,@awayName) ON CONFLICT(id) DO UPDATE SET kick=@kick,score=@score WHERE home=@home AND away=@away AND cup=@cup AND season=@season');
    for (const m of matches.values()) check(match.run(m).changes, '比赛归属冲突 ' + m.id);
  }).immediate();
  return { teams: teams.length, matches: matches.size, gaps, gapsBySlug, matchesById: matches };
}

function history(db, team, until = Date.now()) {
  return db.prepare('SELECT r.*,v.id version,v.at,v.data,v.reason,o.data quote FROM records r JOIN versions v ON r.id=v.record LEFT JOIN odds o ON o.version=v.id WHERE team=? AND at<=? ORDER BY v.id').all(team, until)
    .map(({ data, quote, ...row }) => ({ ...JSON.parse(data), ...row, quote: JSON.parse(quote) }));
}

function current(rows) {
  return [...new Map(rows.map(r => [r.id, r])).values()];
}

function save(db, team, input, source = 'manual', analysis) {
  return db.transaction(() => {
    const at = Date.now();
    const old = current(history(db, team)).find(r => r.id === input.id);
    if (input.id !== undefined) {
      check(old?.source !== 'ai' || source === 'ai' || Object.keys(input).every(k => ['id','version','pinned','reason'].includes(k)), 'AI 观察请另记个人修正');
      check(old && old.version === input.version, '版本冲突，请刷新');
      check(typeof input.reason === 'string' && input.reason.trim(), '请填写变更原因');
    }
    const d = old ? { ...old, ...input } : input;
    const { text, stage, match, target, condition, pinned, important, pattern, market, side, bet, basis } = d;
    const pinOnly = old && Object.hasOwn(input,'pinned') && !Object.hasOwn(input,'text');
    for (const value of [condition,pattern,basis]) check(value == null || typeof value === 'string','条件、标签和依据必须是文本');
    for (const value of [important,pinned]) check(value == null || typeof value === 'boolean','置顶或重要标记有误');
    if (input.bet) {
      check(match && Number.isFinite(bet.stake) && bet.stake > 0 && Number.isFinite(bet.water) && bet.water > 0 &&
        Number.isInteger(bet.line * 4) && Number.isFinite(bet.line) &&
        ((bet.market === '亚盘' && ['主','客'].includes(bet.side)) ||
        (bet.market === '大小' && ['大','小'].includes(bet.side))), '实际下注需独立填写玩法、方向、盘口、水位和金额');
    }
    check(typeof text === 'string' && text.trim() && ['观察','初判','临场','改判','比赛中','复盘','回忆'].includes(stage), '原话或阶段有误');
    for (const id of [match, target]) {
      if (id == null) continue;
      const m = db.prepare('SELECT * FROM matches WHERE id=?').get(id);
      check(Number.isInteger(id) && m && [m.home, m.away].includes(team), '比赛归属未确认');
      if (id === target && target !== old?.target) check(m.kick > at, '指定比赛已开球');
    }
    if (market) check(match && ((market === '亚盘' && ['主','客'].includes(side)) ||
      (market === '大小' && ['大','小'].includes(side))), '玩法、比赛或方向错误');
    if (input.quote) {
      check(market && Number.isInteger(input.quote.line * 4) && Number.isFinite(input.quote.line) &&
        Number.isFinite(input.quote.water) && input.quote.water > 0 && ['本人明确','皇冠'].includes(input.quote.source), '盘口或水位无效');
      if (input.quote.source === '皇冠') check(source === 'live' && (input.quote.unverified || input.quote.time <= input.quote.requested) &&
        input.quote.requested <= at && at - input.quote.requested < 60000, '报价时间未确认');
    }
    const id = old ? old.id : db.prepare('INSERT INTO records(team,source,created) VALUES(?,?,?)').run(team, source, at).lastInsertRowid;
    const data = { text, stage, match, target, condition, pinned, important, pattern, market, side, bet:input.bet, basis,
      automatic:Boolean(analysis), pinOnly:Boolean(pinOnly), quoteGap:input.quoteGap, priority:old?.priority,
      pendingTarget:!target && d.pendingTarget,
      status: old ? old.status : '待验证', ...analysis };
    if (pinOnly) {
      data.evidence = old.evidence;
      data.quoteGap = old.quoteGap;
    }
    const version = db.prepare('INSERT INTO versions(record,at,data,reason) VALUES(?,?,?,?)').run(id, at, JSON.stringify(data), input.reason ?? null).lastInsertRowid;
    if (input.quote) db.prepare('INSERT INTO odds VALUES(?,?)').run(version, JSON.stringify({ ...input.quote, collected: at }));
    if (analysis?.evidence) {
      for (const e of analysis.evidence) {
        db.prepare('INSERT INTO evidence VALUES(?,?,?,?) ON CONFLICT(record,match) DO UPDATE SET version=excluded.version,data=excluded.data').run(id, e.match, version, JSON.stringify(e));
      }
    }
    if (old && old.source !== 'ai' && (important || pinned || analysis?.important) && ['已失效','归档','否定'].includes(data.status) && !pinOnly) {
      db.prepare('INSERT OR IGNORE INTO notices(record,version) VALUES(?,?)').run(id, version);
    }
    return { id, version };
  }).immediate();
}
module.exports = { open, init, sync, history, current, save, root, file, leagues, check };
