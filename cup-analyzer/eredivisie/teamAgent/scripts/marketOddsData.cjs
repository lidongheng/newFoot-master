'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { cups } = require('../../../crawler-server/config');

const league = cups.eredivisie;
const marketFiles = [
  { title: '冠军赔率', file: '冠军赔率.json' },
  { title: '降级赔率', file: '降级赔率.json' },
];

function createMarketOddsData() {
  return marketFiles.map(({ title, file }) => {
    const sourceFile = path.join(league.paths.cupAnalyzer, 'data', file);
    if (!fs.existsSync(sourceFile)) {
      // Keep a missing market explicit so it cannot block the other TeamAgent pages.
      return { title, available: false, message: `${title}数据尚未提供。` };
    }
    return { title, available: true, source: JSON.parse(fs.readFileSync(sourceFile, 'utf8')) };
  });
}

module.exports = { createMarketOddsData };
