'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { cups } = require('../../../crawler-server/config');
const { loadContext, readMatches } = require('../../../analysis-cli/src/sources');

const TEAM_AGENT_DIRECTORY = path.resolve(__dirname, '..');
const UEFA_CONFERENCE_LEAGUE_DIRECTORY = path.resolve(TEAM_AGENT_DIRECTORY, '..');

function readMarkdownTable(filePath) {
  const content = fs.readFileSync(filePath, 'utf8');
  const lines = content.split(/\r?\n/);
  const tableStart = lines.findIndex((line) => /^\s*\|/.test(line));

  if (tableStart < 0 || tableStart + 1 >= lines.length) {
    throw new Error(`Markdown 文件缺少表格：${filePath}`);
  }

  const readCells = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim());
  const columns = readCells(lines[tableStart]);
  const rows = [];

  for (const line of lines.slice(tableStart + 2)) {
    if (!/^\s*\|/.test(line)) break;
    const cells = readCells(line);
    if (cells.length !== columns.length) throw new Error(`表格列数不一致：${filePath}`);
    const row = {};
    columns.forEach((column, index) => {
      row[column] = cells[index] === '缺失' ? null : cells[index];
    });
    rows.push(row);
  }

  return { columns, rows, description: lines.slice(1, tableStart).map((line) => line.trim()).filter(Boolean).join('\n') };
}

function readReport(relativePath, title) {
  const filePath = path.join(TEAM_AGENT_DIRECTORY, relativePath);
  const source = path.relative(UEFA_CONFERENCE_LEAGUE_DIRECTORY, filePath).replaceAll(path.sep, '/');
  if (!fs.existsSync(filePath)) {
    return { available: false, title, source, detail: `缺少来源文件：${source}` };
  }
  const report = readMarkdownTable(filePath);
  return {
    available: true,
    title,
    source,
    description: report.description,
    columns: report.columns,
    rows: report.rows,
  };
}

function readCupSchedule() {
  const schedulePath = cups.uefaConferenceLeague.paths.cupScheduleData;
  const context = { jh: {} };
  vm.runInNewContext(fs.readFileSync(schedulePath, 'utf8'), context, { filename: schedulePath, timeout: 5000 });

  if (!Array.isArray(context.arrCup) || !Array.isArray(context.arrCupKind)) {
    throw new Error(`欧会杯赛程缺少杯赛或阶段元数据：${schedulePath}`);
  }

  const season = context.arrCup[7];
  // loadContext applies uefaConferenceLeague.mainStageOnly before exposing its match and team collections.
  const analysisContext = loadContext({ league: 'uefaConferenceLeague', season });
  const dataset = readMatches(analysisContext);
  const actualStages = [...new Set([...analysisContext.matches.values()].map((match) => match.stage))];
  const stages = actualStages.map((key) => {
    const idMatch = /^G(\d+)/.exec(key);
    if (idMatch === null) throw new Error(`欧会杯阶段键格式无效：${key}`);
    const kind = context.arrCupKind.find((entry) => String(entry[0]) === idMatch[1]);
    if (!kind) throw new Error(`欧会杯阶段 ${key} 在 arrCupKind 中没有对应定义。`);
    const matches = [...analysisContext.matches.values()].filter((match) => match.stage === key);
    return {
      key,
      label: kind[2],
      order: context.arrCupKind.indexOf(kind),
      scheduledMatches: matches.length,
      completedMatches: matches.filter((match) => match.status === -1).length,
    };
  }).sort((a, b) => a.order - b.order);
  if (stages.length === 0) throw new Error('欧会杯本地赛程中没有正赛阶段。');

  return {
    season,
    stages,
    completedScheduleMatches: [...analysisContext.matches.values()].filter((match) => match.status === -1).length,
    completeBasicDataMatches: dataset.matches.length,
    teams: analysisContext.teams.map((team) => ({ id: team.id, name: team.name })),
  };
}

function parseOdds() {
  const relativePath = path.join('data', '冠军赔率.md');
  const filePath = path.resolve(UEFA_CONFERENCE_LEAGUE_DIRECTORY, relativePath);
  if (!fs.existsSync(filePath)) {
    return { available: false, title: '欧会杯冠军赔率', source: relativePath.replaceAll(path.sep, '/'), detail: `缺少来源文件：${relativePath.replaceAll(path.sep, '/')}` };
  }
  const report = readMarkdownTable(filePath);
  const title = fs.readFileSync(filePath, 'utf8').split(/\r?\n/, 1)[0].replace(/^#\s*/, '').trim();
  const dateMatch = report.description.match(/更新日期：([^\s；;]+)/);

  return {
    available: true,
    title,
    source: relativePath.replaceAll(path.sep, '/'),
    updatedAt: dateMatch && dateMatch[1] !== '____' ? dateMatch[1] : null,
    columns: report.columns,
    rows: report.rows,
  };
}

function missingPage(source, detail) {
  return { available: false, source, detail };
}

function createMissingPages() {
  const overviewFiles = fs.readdirSync(TEAM_AGENT_DIRECTORY, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(TEAM_AGENT_DIRECTORY, entry.name, '球队概览.html'));
  const overviewExists = overviewFiles.some((filePath) => fs.existsSync(filePath));

  return {
    blackHorse: missingPage('uefaConferenceLeague/data/预期积分.json', '该文件当前不存在，无法按黑马指数公式计算。'),
    broadStrength: missingPage('uefaConferenceLeague/teamAgent/球队广实排行榜.json', '该排行榜当前不存在，无法生成广实分及自动分档。'),
    masterTheory: missingPage('uefaConferenceLeague/teamAgent/{球队目录}/database/team.sqlite', '本次未新增 SQLite 数据库，球队能力快照没有接入。'),
    scheduleDifficulty: missingPage('uefaConferenceLeague/teamAgent/赛程难度排行榜.md', '该报告当前不存在，暂无可展示的赛程难度快照。'),
    teamOverview: overviewExists
      ? { available: false, source: 'uefaConferenceLeague/teamAgent/{球队目录}/球队概览.html', detail: '球队概览来源不完整，当前不生成全队视图。' }
      : missingPage('uefaConferenceLeague/teamAgent/{球队目录}/球队概览.html', `当前 ${overviewFiles.length} 支球队目录均未找到球队概览报告。`),
  };
}

function createUefaConferenceLeagueData() {
  const schedule = readCupSchedule();
  const xg = readReport('xG告诉我们的故事.md', 'xG 告诉我们的故事');
  const teamPower = readReport('球队战力.md', '球队战力');

  return {
    season: schedule.season,
    teams: schedule.teams,
    stages: schedule.stages,
    completedScheduleMatches: schedule.completedScheduleMatches,
    completeBasicDataMatches: schedule.completeBasicDataMatches,
    reports: { xg, teamPower, championOdds: parseOdds() },
    missingPages: createMissingPages(),
  };
}

module.exports = { createUefaConferenceLeagueData, readMarkdownTable, readCupSchedule };
