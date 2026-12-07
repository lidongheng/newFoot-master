const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const { openTeamDatabase } = require('./teamDatabase');

const schema = fs.readFileSync(path.resolve(__dirname, '../database/epl/schema.sql'), 'utf8');
const reference = new Database(':memory:');
reference.exec(schema);
const expectedColumns = reference.pragma('table_info(players)');
reference.close();
const columns = expectedColumns.map((column) => column.name);

function replacePlayers(teamDirectory, records) {
  if (records.length === 0 || new Set(records.map((record) => record.person_id)).size !== records.length) {
    throw new Error('球员名单为空或 person_id 重复，拒绝写入');
  }
  const values = records.map((record) => columns.map((column) => {
    if (!Object.hasOwn(record, column) || record[column] === undefined) {
      throw new Error(`person_id=${record.person_id} 缺少字段 ${column}`);
    }
    return record[column];
  }));
  const database = openTeamDatabase(teamDirectory);
  try {
    // 建表、结构核对、名单替换在同一事务中；任何失败保留整队原数据。
    database.transaction(() => {
      database.exec(schema);
      if (JSON.stringify(database.pragma('table_info(players)')) !== JSON.stringify(expectedColumns) ||
          database.prepare('SELECT type FROM sqlite_master WHERE name = ?').get('players').type !== 'table') {
        throw new Error('已有 players 表结构与公共 schema 不一致，拒绝自动迁移');
      }
      database.exec('DELETE FROM players');
      const insert = database.prepare(`INSERT INTO players (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`);
      for (const row of values) {
        insert.run(...row);
      }
      const count = database.prepare('SELECT count(*) AS total FROM players').get().total;
      if (count !== records.length || database.pragma('integrity_check', { simple: true }) !== 'ok') {
        throw new Error('数据库写入后数量或完整性检查失败');
      }
    }).immediate();
  } finally {
    database.close();
  }
}

module.exports = { columns, replacePlayers };
