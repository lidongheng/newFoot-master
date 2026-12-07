const fs = require('node:fs');
const path = require('node:path');
const { initializeTeamDatabase } = require('../utils/teamDatabase');

function initializeEplDatabases() {
  const directory = path.resolve(__dirname, '../../epl/teamAgent');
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
  console.log(`数据库初始化完成：成功 ${initialized}，失败 ${failures.length}。`);
  return { initialized, failures };
}

if (require.main === module) {
  try {
    const args = process.argv.slice(2);
    if (args.length !== 2 || args[0] !== '--league' || args[1] !== 'epl') {
      throw new Error('用法：node processors/teamDatabaseInitializer.js --league epl');
    }
    const result = initializeEplDatabases();
    process.exitCode = result.failures.length > 0 ? 1 : 0;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { initializeEplDatabases };
