'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { collectRound } = require('./reportRounds');

const metrics = {
  appearances: '总出场数', starts: '总首发数', goals: '总进球数',
  assists: '总助攻数', ability: '总能力值', marketValue: '总身价（万）',
};

function readProfiles(root) {
  const directory = path.join(root, 'teamProfile');
  const profiles = new Map();
  if (!fs.existsSync(directory)) return profiles;
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const file = path.join(directory, entry.name, `${entry.name}.json`);
    if (!fs.existsSync(file)) continue;
    const profile = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (profile.teamId === undefined || !Array.isArray(profile.players)) continue;
    const id = String(profile.teamId);
    profiles.set(id, profiles.has(id) ? undefined : profile.players);
  }
  return profiles;
}

function matchPlayer(players, injured) {
  if (!players || !injured.name) return;
  // 档案没有 personId，同名时再用球衣号区分，无法唯一匹配则按缺失处理。
  const named = players.filter((player) => player.name === injured.name);
  if (named.length === 1) return named[0];
  if (!injured.number) return;
  const numbered = named.filter((player) => String(player.number) === String(injured.number));
  if (numbered.length === 1) return numbered[0];
}

function summarize(players, injured) {
  const totals = {};
  const coverage = {};
  const matched = injured.map((player) => matchPlayer(players, player));
  for (const key of Object.keys(metrics)) {
    totals[key] = 0;
    coverage[key] = 0;
    for (const player of matched) {
      const value = player?.[key];
      // 缺失贡献 0，明确记录的 0 也计入有效人数。
      if (typeof value !== 'number' && !(typeof value === 'string' && value.trim())) continue;
      if (!Number.isFinite(Number(value))) continue;
      totals[key] += Number(value);
      coverage[key] += 1;
    }
  }
  return { ...totals, coverage };
}

function uniquePlayers(players) {
  if (!Array.isArray(players)) return undefined;
  const ids = new Map();
  for (const player of players) {
    if (!/^[1-9]\d*$/.test(player?.personId)) return undefined;
    ids.set(String(player.personId), player);
  }
  return [...ids.values()];
}

function recordTeam(team, context, ranking, missing) {
  const injured = uniquePlayers(team.section?.injuries?.injured);
  const details = { ...context, teamId: team.id, team: team.name };
  if (injured === undefined) {
    missing.push({ ...details, reason: '缺少有效的结构化伤停数据' });
    return;
  }
  ranking.push({ ...details, injuryCount: injured.length, injured });
}

function rankInjuries(targets) {
  const ranking = [];
  const missing = [];
  const rounds = targets.map((target) => {
    const rows = [];
    const scope = collectRound(target, rows, missing, { recordTeam });
    const profiles = readProfiles(target.league.paths.cupAnalyzer);
    for (const { injured, ...row } of rows) {
      const players = profiles.get(String(row.teamId));
      ranking.push({ ...row, ...summarize(players, injured) });
    }
    return scope;
  });
  ranking.sort((first, second) => second.injuryCount - first.injuryCount);
  return { rounds, ranking, missing };
}

module.exports = { rankInjuries, metrics };
