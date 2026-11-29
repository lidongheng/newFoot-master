#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const { parseArgs } = require('node:util');
const { parseOptions } = require('../src/cli/options');
const { loadContext } = require('../src/sources');
const { generateLeague } = require('../src/teamOverview');

function main(args) {
  // 概览仅读取已有报告，不接受会让读者误以为重新统计的范围参数。
  parseArgs({ args, strict: true, allowPositionals: false, options: { league: { type: 'string' }, season: { type: 'string' } } });
  const options = parseOptions(args);
  const context = loadContext(options);
  const summary = generateLeague(context, options.season);
  const summaryFile = path.resolve(__dirname, '../output/team-overview-summary.json');
  fs.mkdirSync(path.dirname(summaryFile), { recursive: true });
  fs.writeFileSync(summaryFile, JSON.stringify(summary, null, 2) + '\n', 'utf8');
  return { ...summary, summaryFile };
}

if (require.main === module) {
  try {
    const summary = main(process.argv.slice(2));
    console.log(JSON.stringify(summary, null, 2));
    if (summary.results.some((result) => result.status === 'failed')) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { main };
