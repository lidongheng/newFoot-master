const fs = require('node:fs');
const vm = require('node:vm');
const { cups } = require('../../../crawler-server/config');
const { loadContext } = require('../../../analysis-cli/src/sources');

const dayMilliseconds = 24 * 60 * 60 * 1000;

function dateAtUtc(value) {
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  return Date.UTC(year, month - 1, day);
}

function formatBeijingDate(timestamp) {
  const date = new Date(timestamp);
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day} 21:00`;
}

function weeklyCutoffs(firstMatch, lastMatch) {
  const wednesday = 3;
  const firstDay = dateAtUtc(firstMatch.time);
  const firstWeekday = new Date(firstDay).getUTCDay();
  let daysToWednesday = (wednesday - firstWeekday + 7) % 7;
  let firstCutoff = firstDay + daysToWednesday * dayMilliseconds;
  let firstDateTime = `${formatBeijingDate(firstCutoff).slice(0, 10)} 21:00`;
  if (firstMatch.time >= firstDateTime) {
    firstCutoff += 7 * dayMilliseconds;
    firstDateTime = `${formatBeijingDate(firstCutoff).slice(0, 10)} 21:00`;
  }

  const lastDay = dateAtUtc(lastMatch.time);
  const lastWeekday = new Date(lastDay).getUTCDay();
  let daysBackToWednesday = (lastWeekday - wednesday + 7) % 7;
  if (daysBackToWednesday === 0) daysBackToWednesday = 7;
  const lastCutoff = lastDay - daysBackToWednesday * dayMilliseconds;
  const cutoffs = [];
  for (let current = firstCutoff; current <= lastCutoff; current += 7 * dayMilliseconds) {
    cutoffs.push(formatBeijingDate(current));
  }
  return cutoffs;
}

function createSplitStandingsData() {
  const schedule = { jh: {} };
  const scheduleFile = cups.epl.paths.cupScheduleData;
  vm.runInNewContext(fs.readFileSync(scheduleFile, 'utf8'), schedule, { filename: scheduleFile, timeout: 5000 });
  const season = schedule.arrLeague[4];
  const context = loadContext({ league: 'epl', season });
  const matches = [...context.matches.values()]
    .filter((match) => match.status === -1)
    .sort((a, b) => a.time.localeCompare(b.time) || a.id.localeCompare(b.id, 'en', { numeric: true }))
    .map(({ id, time, homeId, awayId, score }) => ({ id, time, homeId, awayId, score }));
  let defaultCutoff = null;
  if (matches.length) defaultCutoff = matches[Math.floor(matches.length / 2)].time.replace(' ', 'T');
  let weekly = [];
  if (matches.length > 1) weekly = weeklyCutoffs(matches[0], matches.at(-1));
  return {
    season,
    teams: context.teams.map(({ id, name }) => ({ id, name })),
    matches,
    defaultCutoff,
    firstKickoff: matches[0]?.time.replace(' ', 'T'),
    lastKickoff: matches.at(-1)?.time.replace(' ', 'T'),
    weeklyCutoffs: weekly,
  };
}

module.exports = { createSplitStandingsData };
