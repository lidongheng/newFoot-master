const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { getTeamDatabasePath, initializeTeamDatabase, openTeamDatabase } = require('../utils/teamDatabase');

function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'epl-team-database-'));
  t.after(() => {
    assert.equal(path.dirname(directory), os.tmpdir());
    fs.rmSync(directory, { recursive: true, force: true });
  });
  for (const team of ['Arsenal', 'Liverpool']) {
    const teamDirectory = path.join(directory, team);
    fs.mkdirSync(teamDirectory);
    fs.writeFileSync(path.join(teamDirectory, 'config.js'), "module.exports = { leagueSlug: 'epl' };\n");
  }
  return directory;
}

test('初始化生成有效空库，不创建业务表', (t) => {
  const team = path.join(fixture(t), 'Arsenal');
  const file = initializeTeamDatabase(team);
  assert.equal(fs.readFileSync(file).subarray(0, 16).toString(), 'SQLite format 3\u0000');
  const database = openTeamDatabase(team);
  try {
    assert.deepEqual(database.prepare('SELECT name FROM sqlite_master').all(), []);
    assert.equal(database.pragma('integrity_check', { simple: true }), 'ok');
    assert.equal(database.pragma('journal_mode', { simple: true }), 'wal');
    assert.equal(database.pragma('foreign_keys', { simple: true }), 1);
  } finally {
    database.close();
  }
});

test('重复初始化保留数据，球队数据库相互隔离，事务失败回滚', (t) => {
  const root = fixture(t);
  const arsenal = path.join(root, 'Arsenal');
  const liverpool = path.join(root, 'Liverpool');
  initializeTeamDatabase(arsenal);
  initializeTeamDatabase(liverpool);
  let database = openTeamDatabase(arsenal);
  try {
    database.exec('CREATE TABLE notes (id INTEGER PRIMARY KEY, content TEXT NOT NULL)');
    database.prepare('INSERT INTO notes (id, content) VALUES (?, ?)').run(1, 'preserve');
    const write = database.transaction(() => {
      database.prepare('INSERT INTO notes (id, content) VALUES (?, ?)').run(2, 'rollback');
      database.prepare('INSERT INTO notes (id, content) VALUES (?, ?)').run(1, 'duplicate');
    });
    assert.throws(write, /UNIQUE/);
    assert.equal(database.prepare('SELECT count(*) AS total FROM notes').get().total, 1);
  } finally {
    database.close();
  }
  initializeTeamDatabase(arsenal);
  database = openTeamDatabase(arsenal);
  try {
    assert.equal(database.prepare('SELECT content FROM notes WHERE id = ?').get(1).content, 'preserve');
  } finally {
    database.close();
  }
  database = openTeamDatabase(liverpool);
  try {
    assert.deepEqual(database.prepare('SELECT name FROM sqlite_master').all(), []);
  } finally {
    database.close();
  }
});

test('访问未初始化数据库或非英超配置时明确报错，不自动创建文件', (t) => {
  const root = fixture(t);
  const team = path.join(root, 'Arsenal');
  assert.throws(() => openTeamDatabase(team), /does not exist|CANTOPEN/);
  assert.equal(fs.existsSync(getTeamDatabasePath(team)), false);
  assert.throws(() => getTeamDatabasePath('Arsenal'), /绝对路径/);
  const other = path.join(root, 'Other');
  fs.mkdirSync(other);
  fs.writeFileSync(path.join(other, 'config.js'), "module.exports = { leagueSlug: 'laLiga' };\n");
  assert.throws(() => initializeTeamDatabase(other), /仅支持英超/);
  assert.equal(fs.existsSync(path.join(other, 'database')), false);
});
