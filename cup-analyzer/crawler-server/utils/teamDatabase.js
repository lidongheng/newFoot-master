const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const { cups } = require('../config');

function getTeamDatabasePath(teamDirectory) {
  if (!path.isAbsolute(teamDirectory)) {
    throw new Error('球队目录必须使用绝对路径。');
  }
  const directory = fs.realpathSync(teamDirectory);
  const config = require(path.join(directory, 'config.js'));
  const league = cups[config.leagueSlug];
  if (!league || (league.type !== 'league' && !league.knockoutStart) || String(config.leagueSerial) !== String(league.cupSerial)) {
    throw new Error(`当前仅支持已登记联赛的球队数据库：${directory}`);
  }
  return path.join(directory, 'database', 'team.sqlite');
}

function configureDatabase(database) {
  try {
    database.pragma('foreign_keys = ON');
    database.pragma('journal_mode = WAL');
    return database;
  } catch (error) {
    database.close();
    throw error;
  }
}

function initializeTeamDatabase(teamDirectory) {
  const file = getTeamDatabasePath(teamDirectory);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // WAL 设置会生成有效的 SQLite 文件头，不需要为了建库创建业务表。
  const database = configureDatabase(new Database(file));
  database.close();
  return file;
}

function openTeamDatabase(teamDirectory) {
  const file = getTeamDatabasePath(teamDirectory);
  // 普通访问不自动建库，避免路径或初始化错误被空数据库掩盖。
  return configureDatabase(new Database(file, { fileMustExist: true }));
}

module.exports = { getTeamDatabasePath, initializeTeamDatabase, openTeamDatabase };
