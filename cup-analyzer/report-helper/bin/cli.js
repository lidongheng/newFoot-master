#!/usr/bin/env node
'use strict';

const { parseArgs } = require('node:util');
const path = require('node:path');
const { cups } = require('../../crawler-server/config');
const { rankInjuries } = require('../src/injuries');
const { rankGoodTeams } = require('../src/goodTeams');
const { specificPlate, renderPlate } = require('../src/specificPlate');
const { intenseSchdule, renderSchedule } = require('../src/intenseSchdule');
const { renderMarkdown, renderHtml } = require('../src/renderRankings');
const { writeAnalysisReport } = require('../src/writeAnalysisReport');

const usage = `用法：report-helper injuries --rounds 'epl:16,uefaConferenceLeague:G29095A'
      report-helper goodTeams --rounds 'epl:16,laLiga:17'
      report-helper specificPlate --rounds 'epl:16,laLiga:17,serieA:16,bundesliga:14'
      report-helper intenseSchdule --rounds 'epl:16,laLiga:17,serieA:16,bundesliga:14'`;

function main(args) {
  const [command, ...options] = args;
  if (command === '--help' || command === '-h' || command === undefined) return usage;
  if (!['injuries', 'goodTeams', 'specificPlate', 'intenseSchdule'].includes(command)) throw new Error(`未知命令：${command}\n${usage}`);

  const { values, tokens } = parseArgs({
    args: options,
    strict: true,
    tokens: true,
    options: { rounds: { type: 'string' }, help: { type: 'boolean', short: 'h' } },
  });
  if (values.help) return usage;
  if (tokens.filter((token) => token.name === 'rounds').length !== 1) {
    throw new Error(`请提供一个 --rounds 参数。\n${usage}`);
  }

  const selectedCompetitions = new Set();
  const targets = values.rounds.split(',').map((target) => {
    const match = target.trim().match(/^([a-zA-Z][a-zA-Z\d]*):([1-9]\d*|G\d+[A-Z]*)$/);
    if (!match) throw new Error(`轮次或杯赛阶段格式无效：${target}`);
    const [, leagueSlug, selection] = match;
    if (!Object.hasOwn(cups, leagueSlug) || !['league', 'cup'].includes(cups[leagueSlug].type)) {
      throw new Error(`未知赛事：${leagueSlug}`);
    }
    if (selectedCompetitions.has(leagueSlug)) throw new Error(`每个赛事仅可指定一次：${leagueSlug}`);
    selectedCompetitions.add(leagueSlug);
    const league = cups[leagueSlug];
    if (selection.startsWith('G')) {
      if (league.type !== 'cup') throw new Error(`只有杯赛接受 G 阶段键：${target}`);
      return { leagueSlug, league, stage: selection };
    }
    if (!Number.isSafeInteger(Number(selection))) throw new Error(`轮次格式无效：${target}`);
    return { leagueSlug, league, round: Number(selection) };
  });
  if (command === 'goodTeams') return rankGoodTeams(targets);
  if (command === 'specificPlate') return specificPlate(targets);
  if (command === 'intenseSchdule') return intenseSchdule(targets);
  return rankInjuries(targets);
}

if (require.main === module) {
  try {
    const args = process.argv.slice(2);
    const result = main(args);
    if (typeof result === 'string') {
      console.log(result);
    } else {
      const directory = path.resolve(__dirname, '../../crawler-server/analyzers');
      const generatedAt = new Date();
      if (args[0] === 'specificPlate' || args[0] === 'intenseSchdule') {
        const render = args[0] === 'specificPlate' ? renderPlate : renderSchedule;
        console.log(writeAnalysisReport(directory, args[0], render(result), generatedAt, 'md'));
      } else {
        console.log(writeAnalysisReport(directory, args[0], renderMarkdown(result, args[0]), generatedAt, 'md'));
        console.log(writeAnalysisReport(directory, args[0], renderHtml(result, args[0]), generatedAt, 'html'));
      }
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { main };
