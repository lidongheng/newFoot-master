const fs = require('node:fs');
const path = require('node:path');
const { cups } = require('../config');
const { initializeTeamDatabase } = require('../utils/teamDatabase');

const supportedLeagues = ['epl', 'serieA', 'laLiga', 'bundesliga', 'eredivisie', 'faCup', 'eflCup'];

function initializeLeagueDatabases(leagueSlug) {
  const league = cups[leagueSlug];
  if (!league || !supportedLeagues.includes(leagueSlug)) {
    throw new Error(`不支持的联赛：${leagueSlug}（可选 epl / serieA / laLiga / bundesliga）`);
  }
  const directory = path.join(league.paths.cupAnalyzer, 'teamAgent');
  const teams = fs.readdirSync(directory, { withFileTypes: true }).filter((entry) => entry.isDirectory() && fs.existsSync(path.join(directory, entry.name, 'config.js')));
  const failures = [];
  let initialized = 0;
  for (const team of teams) {
    try {
      const file = initializeTeamDatabase(path.join(directory, team.name));
      console.log(`${team.name}：${file}`);
      initialized += 1;
    } catch (error) {
      failures.push({ team: team.name, message: error.message });
      console.error(`${team.name}：${error.message}`);
    }
  }
  console.log(`数据库初始化完成（${league.chineseName}）：成功 ${initialized}，失败 ${failures.length}。`);
  return { initialized, failures };
}

if (require.main === module) {
  try {
    const args = process.argv.slice(2);
    if (args.length !== 2 || args[0] !== '--league' || !supportedLeagues.includes(args[1])) {
      throw new Error('用法：node processors/teamDatabaseInitializer.js --league epl|serieA|laLiga|bundesliga|eredivisie');
    }
    const result = initializeLeagueDatabases(args[1]);
    process.exitCode = result.failures.length > 0 ? 1 : 0;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { initializeLeagueDatabases, initializeEplDatabases: () => initializeLeagueDatabases('epl') };
