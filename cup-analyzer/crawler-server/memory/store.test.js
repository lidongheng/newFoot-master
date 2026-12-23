const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { open, init, sync, history, save } = require('./store');
const { restore, exportTeam } = require('./cli');
test('已有版本零数据库迁移前备份，重复初始化不覆盖',async () => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'memory-migration-'));
  const file = path.join(dir,'old.sqlite');
  const Database = require('better-sqlite3');
  const before = new Database(file);
  before.exec('CREATE TABLE original(value INTEGER); INSERT INTO original VALUES(27);');
  before.close();
  for (let i=0;i<2;i++) {
    const db = await init(file);
    assert.equal(db.pragma('user_version',{ simple:true }),1);
    assert.equal(db.pragma('journal_mode',{ simple:true }),'wal');
    assert.equal(db.pragma('foreign_keys',{ simple:true }),1);
    assert.equal(db.prepare('SELECT value FROM original').get().value,27);
    db.close();
  }
  const backups = fs.readdirSync(dir).filter(n => n.endsWith('.bak'));
  assert.equal(backups.length,1);
  const old = new Database(path.join(dir,backups[0]),{ readonly:true });
  assert.equal(old.pragma('user_version',{ simple:true }),0);
  assert.equal(old.prepare('SELECT value FROM original').get().value,27);
  old.close();
});
async function pilot() {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'fm-'));
  const name = path.join(dir, 'test.sqlite');
  assert.throws(() => open(name));
  const db = await init(name);
  const catalog = sync(db, true);
  return { db, dir, name, catalog };
}
test('同源跨赛事、双连接修订、重复证据、导出及恢复', async () => {
  const { db, dir, name } = await pilot();
  const other = open(name);
  assert.equal(db.prepare('SELECT count(distinct cup) n FROM matches WHERE home=27 OR away=27').get().n, 2);
  const first = save(db, 27, { text: '三中卫', stage: '观察', target: 3004016 });
  const edit = { ...first, text: '改判', reason: '新证据' };
  const analysis = { evidence: [{ match: 3004000, sign: '支持' }] };
  const next = save(other, 27, edit, 'manual', analysis);
  assert.throws(() => save(db, 27, edit), /版本冲突/);
  save(db, 27, { ...edit, ...next }, 'manual', analysis);
  assert.equal(db.prepare('SELECT count(*) n FROM evidence').get().n, 1);
  assert.throws(() => save(db, 24, { stage: '观察', text: 'x', target: 3004016 }));
  const rows = history(db, 27);
  assert.equal(rows[0].text, '三中卫');
  exportTeam(db, 27, dir);
  assert.deepEqual(history(db, 27), rows);
  await db.backup(name + '.bak');
  await restore(name + '.bak', name + '.copy');
  const copy = open(name + '.copy');
  assert.deepEqual(history(copy, 27), rows);
  for (const conn of [copy, other, db]) conn.close();
});
