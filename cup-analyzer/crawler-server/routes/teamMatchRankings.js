const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Router = require('koa-router');
const { metricsFor } = require('../../analysis-cli/src/metrics');
const { scheduleRows } = require('../../analysis-cli/src/scheduleRows');

const eventDefinitions = metricsFor('players')
  .filter((metric) => metric.source === 'events' && metric.field !== 'Goal|Penalty')
  .map((metric) => ({ id: `event:${metric.field}`, kind: 'event', field: metric.field, label: metric.label, unit: '次' }));
eventDefinitions.push(
  { id: 'event:ChangeUp', kind: 'event', field: 'ChangeUp', label: '换上', unit: '次' },
  { id: 'event:ChangeDown', kind: 'event', field: 'ChangeDown', label: '换下', unit: '次' }
);

function createTeamMatchRankingsRouter(teamRoot, league) {
  const router = new Router();
  router.get('/teams/:team/matches', (ctx) => {
    const context = getTeamContext(ctx, teamRoot, league);
    const matches = [...context.matches.values()]
      .filter((match) => match.status === -1 && (match.home.teamId === context.team.teamId || match.away.teamId === context.team.teamId))
      .sort((left, right) => right.date.localeCompare(left.date))
      .map((match) => {
        const file = getPlayerStatsPath(context, match.matchId);
        let dataStatus = 'available';
        let issue = null;
        try {
          readAndValidatePlayerStats(file, match, context.teams);
        } catch (error) {
          dataStatus = error.status === 503 ? 'missing' : 'invalid';
          issue = error.message;
        }
        return { ...match, ownSide: match.home.teamId === context.team.teamId ? 'home' : 'away', dataStatus, issue };
      });
    ctx.set('Cache-Control', 'no-store');
    ctx.body = { success: true, data: { team: context.teamIdentity, matches } };
  });

  router.get('/teams/:team/matches/:matchId/player-rankings', (ctx) => {
    const context = getTeamContext(ctx, teamRoot, league);
    const match = context.matches.get(ctx.params.matchId);
    if (!match || match.status !== -1 || (match.home.teamId !== context.team.teamId && match.away.teamId !== context.team.teamId)) {
      ctx.throw(404, '未找到本队对应的已完赛比赛');
    }
    const raw = readAndValidatePlayerStats(getPlayerStatsPath(context, match.matchId), match, context.teams);
    const indicators = buildIndicators(raw);
    const players = buildPlayers(raw, match, indicators);
    ctx.set('Cache-Control', 'no-store');
    ctx.body = {
      success: true,
      data: {
        team: context.teamIdentity,
        match: { ...match, ownSide: match.home.teamId === context.team.teamId ? 'home' : 'away' },
        indicators,
        players,
      },
    };
  });
  return router;
}

function getTeamContext(ctx, teamRoot, league) {
  const entries = fs.readdirSync(teamRoot, { withFileTypes: true }).filter((entry) =>
    entry.isDirectory() && fs.existsSync(path.join(teamRoot, entry.name, 'config.js'))
  );
  const entry = entries.find((item) => item.name === ctx.params.team);
  if (!entry) {
    ctx.throw(404, `未找到该${league.chineseName}球队`);
  }
  const directory = path.join(teamRoot, entry.name);
  const teamConfig = require(path.join(directory, 'config.js'));
  if (teamConfig.leagueSlug !== league.cupName || String(teamConfig.leagueSerial) !== String(league.cupSerial)) {
    ctx.throw(404, `球队配置不属于当前${league.chineseName}联赛`);
  }
  const schedule = readSchedule(league.paths.cupScheduleData, league);
  // 本地赛季以赛程文件为准；个别联赛的全局 season 配置与本地赛程可能不一致。
  if (teamConfig.season !== schedule.season) {
    ctx.throw(404, `球队配置不属于当前${league.chineseName}赛季`);
  }
  const teamRows = new Map(schedule.teamRows.map((row) => [String(row[0]), row]));
  const scheduleTeam = teamRows.get(String(teamConfig.teamSerial));
  if (!scheduleTeam) {
    ctx.throw(404, `球队不在当前${league.chineseName}赛程中`);
  }
  const teams = readConfiguredTeams(teamRoot, schedule.teamRows, league, schedule.season);
  const team = teams.get(String(teamConfig.teamSerial));
  // 早轮对手保留赛程身份，不为它们注册球队应用。
  if (league.knockoutStart) {
    for (const [teamId, row] of teamRows) {
      if (!teams.has(teamId)) teams.set(teamId, { teamId, teamName: row[1], aliases: [row[1]] });
    }
  }
  const teamIdentity = {
    directory: entry.name,
    name: teamConfig.teamChineseName,
    season: teamConfig.season,
    teamSerial: String(teamConfig.teamSerial),
  };
  const matches = new Map();
  for (const { row, stage } of scheduleRows(schedule.data, league.knockoutStart ? 'cup' : 'league').values()) {
    const home = teams.get(String(row[4]));
    const away = teams.get(String(row[5]));
    const completedScoreInvalid = row[2] === -1 && (typeof row[6] !== 'string' || !/^\d+-\d+$/.test(row[6]));
    if (!home || !away || typeof row[3] !== 'string' || completedScoreInvalid) {
      ctx.throw(500, `本地赛程中的比赛 ${row[0]} 缺少有效信息`);
    }
    matches.set(String(row[0]), {
      matchId: String(row[0]),
      status: row[2],
      date: row[3],
      round: league.knockoutStart ? stage : Number(stage.slice(2)),
      home: { teamId: home.teamId, teamName: home.teamName },
      away: { teamId: away.teamId, teamName: away.teamName },
      score: row[6],
    });
  }
  return { team, teamIdentity, directory, shortSeason: schedule.season.split('-').map((part) => part.slice(-2)).join('-'), teams, matches };
}

function readSchedule(schedulePath, league) {
  const source = fs.readFileSync(schedulePath, 'utf8');
  if (/^\s*</.test(source)) {
    throw createError(500, `本地${league.chineseName}赛程文件不是 JavaScript 数据`);
  }
  const data = { jh: {} };
  try {
    vm.runInNewContext(source, data, { filename: schedulePath, timeout: 5000 });
  } catch (error) {
    throw createError(500, `读取本地${league.chineseName}赛程失败：${error.message}`);
  }
  if (league.knockoutStart) {
    if (String(data.arrCup?.[0]) !== league.cupSerial || data.arrCup[7] !== league.season) {
      throw createError(500, '杯赛编号或赛季不匹配');
    }
    return { data, teamRows: data.arrTeam, season: data.arrCup[7] };
  }
  if (
    !Array.isArray(data.arrLeague) ||
    String(data.arrLeague[0]) !== String(league.cupSerial) ||
    typeof data.arrLeague[4] !== 'string' ||
    !Array.isArray(data.arrTeam) ||
    !data.jh || typeof data.jh !== 'object'
  ) {
    throw createError(500, `本地${league.chineseName}赛程的联赛或赛季信息不匹配`);
  }
  return { data, teamRows: data.arrTeam, season: data.arrLeague[4] };
}

function readConfiguredTeams(teamRoot, scheduleTeamRows, league, season) {
  const scheduled = new Map(scheduleTeamRows.map((row) => [String(row[0]), row]));
  const teams = new Map();
  for (const entry of fs.readdirSync(teamRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) {
      continue;
    }
    const configPath = path.join(teamRoot, entry.name, 'config.js');
    if (!fs.existsSync(configPath)) {
      continue;
    }
    const config = require(configPath);
    if (config.leagueSlug !== league.cupName || String(config.leagueSerial) !== String(league.cupSerial) || config.season !== season) {
      continue;
    }
    const teamId = String(config.teamSerial);
    const row = scheduled.get(teamId);
    if (!row || teams.has(teamId)) {
      throw createError(500, `球队配置与${league.chineseName}赛程不匹配或重复：${entry.name}`);
    }
    const aliases = Array.isArray(config.teamAliases) ? config.teamAliases : [];
    teams.set(teamId, {
      teamId,
      teamName: row[1],
      aliases: [row[1], ...aliases],
    });
  }
  return teams;
}

function getPlayerStatsPath(context, matchId) {
  // 只在已校验的球队目录与本地短赛季目录下读取指定比赛文件。
  return path.join(context.directory, 'basicData', context.shortSeason, matchId, 'playerStats.json');
}

function readAndValidatePlayerStats(file, match, teams) {
  if (!fs.existsSync(file)) {
    throw createError(503, '该场比赛缺少 playerStats.json');
  }
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw createError(422, `playerStats.json 格式无效：${error.message}`);
  }
  if (!raw || typeof raw !== 'object' || String(raw.matchId) !== match.matchId) {
    throw createError(409, 'playerStats.json 的比赛 ID 与本地赛程不一致');
  }
  if (!nameMatches(raw.homeName, match.home, teams) || !nameMatches(raw.awayName, match.away, teams)) {
    throw createError(409, 'playerStats.json 的主客队与本地赛程不一致');
  }
  if (!Array.isArray(raw.statTitles) || !raw.home || !raw.away || !Array.isArray(raw.home.players) || !Array.isArray(raw.away.players)) {
    throw createError(422, 'playerStats.json 缺少指标定义或球队球员列表');
  }
  if (raw.home.teamName !== raw.homeName || raw.away.teamName !== raw.awayName) {
    throw createError(409, 'playerStats.json 中的球队名称不一致');
  }
  const statKinds = new Set();
  for (const title of raw.statTitles) {
    if (!title || typeof title.infoKind !== 'string' || typeof title.infoTitle !== 'string' || statKinds.has(title.infoKind)) {
      throw createError(422, 'playerStats.json 的指标定义无效或重复');
    }
    statKinds.add(title.infoKind);
  }
  for (const side of ['home', 'away']) {
    const seen = new Set();
    for (const player of raw[side].players) {
      if (!player || !Number.isInteger(player.playerId) || player.playerId <= 0 || typeof player.playerName !== 'string' || seen.has(player.playerId)) {
        throw createError(422, `playerStats.json 的${side === 'home' ? '主队' : '客队'}球员身份无效或重复`);
      }
      seen.add(player.playerId);
      if (player.stats !== undefined && (!player.stats || typeof player.stats !== 'object' || Array.isArray(player.stats))) {
        throw createError(422, `球员 ${player.playerName} 的 stats 不是对象`);
      }
      if (player.events !== undefined && !Array.isArray(player.events)) {
        throw createError(422, `球员 ${player.playerName} 的 events 不是数组`);
      }
      if (Array.isArray(player.events) && player.events.some((event) => !event || typeof event.kind !== 'string')) {
        throw createError(422, `球员 ${player.playerName} 的事件缺少类型`);
      }
    }
  }
  return raw;
}

function nameMatches(value, team, teams) {
  const expected = teams.get(team.teamId);
  return typeof value === 'string' && expected.aliases.includes(value);
}

function buildIndicators(raw) {
  const indicators = [];
  for (const title of raw.statTitles) {
    if (title.infoKind === 'Position') {
      continue;
    }
    indicators.push({
      id: `stat:${title.infoKind}`,
      kind: 'stat',
      field: title.infoKind,
      label: title.infoTitle,
      group: '比赛统计',
      unit: statUnit(title.infoKind),
    });
  }
  const eventFields = new Map(eventDefinitions.map((event) => [event.field, event]));
  for (const side of ['home', 'away']) {
    for (const player of raw[side].players) {
      for (const event of player.events || []) {
        if (!eventFields.has(event.kind)) {
          eventFields.set(event.kind, { id: `event:${event.kind}`, kind: 'event', field: event.kind, label: event.kind, unit: '次' });
        }
      }
    }
  }
  indicators.push(...eventFields.values().map((event) => ({ ...event, group: '比赛事件' })));
  return indicators;
}

function statUnit(field) {
  if (field === 'PassSucceeRatio') {
    return '%';
  }
  if (field === 'Ranking') {
    return '分';
  }
  if (field === 'PlayingTime') {
    return '分钟';
  }
  return '次';
}

function buildPlayers(raw, match, indicators) {
  const players = [];
  for (const side of ['home', 'away']) {
    const team = match[side];
    for (const player of raw[side].players) {
      const stats = player.stats && typeof player.stats === 'object' ? player.stats : {};
      const values = {};
      for (const indicator of indicators) {
        if (indicator.kind === 'stat') {
          values[indicator.id] = parseStatValue(stats[indicator.field], indicator.field);
        } else if (Array.isArray(player.events)) {
          // 空数组代表本场 0 次；没有 events 数组时保留 NULL。
          values[indicator.id] = player.events.filter((event) => event.kind === indicator.field).length;
        } else {
          values[indicator.id] = null;
        }
      }
      players.push({
        key: `${side}:${player.playerId}`,
        playerId: player.playerId,
        playerName: player.playerName,
        shirtNumber: player.playerNum === undefined ? null : player.playerNum,
        side,
        teamId: team.teamId,
        teamName: team.teamName,
        position: typeof stats.Position === 'string' ? stats.Position : null,
        minutes: parseStatValue(stats.PlayingTime, 'PlayingTime'),
        values,
      });
    }
  }
  return players;
}

function parseStatValue(value, field) {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? value : null;
  }
  if (typeof value !== 'string') {
    return null;
  }
  const normalized = field === 'PassSucceeRatio' ? value.replace(/%$/, '') : value;
  if (!/^\d+(?:\.\d+)?$/.test(normalized)) {
    return null;
  }
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}

function createError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

module.exports = { createTeamMatchRankingsRouter, buildIndicators, buildPlayers, readAndValidatePlayerStats };
