const fs = require('node:fs');
const path = require('node:path');
const { crawlTeamPlayers } = require('../crawlers/teamPlayersCrawler');
const { replacePlayers } = require('../utils/teamPlayersRepository');

function loadTargets() {
  const root = path.resolve(__dirname, '../../epl/teamAgent');
  const mapping = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../epl/data/config.json'), 'utf8'));
  const usedIds = new Set();
  const usedDqdIds = new Set();
  // teamAgent 根目录也可能有前端源码或构建目录，仅配置明确的目录属于球队。
  return fs.readdirSync(root, { withFileTypes: true }).filter((entry) => entry.isDirectory() && fs.existsSync(path.join(root, entry.name, 'config.js'))).map((entry) => {
    const directory = path.join(root, entry.name);
    const config = require(path.join(directory, 'config.js'));
    if (config.leagueSlug !== 'epl' || config.leagueSerial !== '36' || !/^\d{4}-\d{4}$/.test(config.season) ||
        typeof config.teamSerial !== 'string' || !/^\d+$/.test(config.teamSerial) || usedIds.has(config.teamSerial)) {
      throw new Error(`${entry.name} 球队配置无效或球探 ID 重复`);
    }
    const matches = Object.entries(mapping.team).filter(([, team]) => String(team.qiutanSerial) === config.teamSerial);
    if (matches.length !== 1 || !/^\d+$/.test(matches[0][0]) || usedDqdIds.has(matches[0][0])) {
      throw new Error(`${entry.name} 缺少唯一的懂球帝球队 ID 映射`);
    }
    usedIds.add(config.teamSerial);
    usedDqdIds.add(matches[0][0]);
    return { team: entry.name, directory, qiutanTeamId: config.teamSerial, dqdTeamId: matches[0][0], season: config.season.replace('-', '/'), positionMap: mapping.positionMap };
  });
}

function selectTargets(args) {
  if ((args.length !== 2 && args.length !== 4) || args[0] !== '--league' || args[1] !== 'epl' || (args.length === 4 && args[2] !== '--team')) {
    throw new Error('用法：node processors/teamPlayersSync.js --league epl [--team Arsenal]');
  }
  const targets = loadTargets();
  if (targets.length !== 20) {
    throw new Error(`英超球队目录数量应为 20，实际为 ${targets.length}`);
  }
  if (args.length === 2) {
    return targets;
  }
  const target = targets.find((entry) => entry.team === args[3]);
  if (!target) {
    throw new Error(`未找到英超球队目录：${args[3]}`);
  }
  return [target];
}

async function syncTargets(targets, crawl, replace, log) {
  const results = [];
  for (const target of targets) {
    const result = { team: target.team, qiutanTeamId: target.qiutanTeamId, dqdTeamId: target.dqdTeamId, season: target.season };
    try {
      const data = await crawl(target, log);
      replace(target.directory, data.records);
      const players = data.records.filter((record) => record.attr !== '主教练');
      Object.assign(result, {
        success: true,
        players: players.length,
        coaches: data.records.length - players.length,
        missingAbilities: data.missingAbilities,
        missingStatistics: data.missingStatistics,
        missingWeights: data.missingWeights,
        missingHeights: data.missingHeights,
        missingShirtNumbers: players.filter((record) => record.shirt_number === null).map((record) => record.person_id),
      });
      log(`完成 ${target.team}：球员 ${result.players}，教练 ${result.coaches}，能力缺失 ${data.missingAbilities.length}，赛季统计缺失 ${data.missingStatistics.length}，体重缺失 ${data.missingWeights.length}，身高缺失 ${data.missingHeights.length}`);
    } catch (error) {
      Object.assign(result, { success: false, message: error.message });
      log(`失败 ${target.team}：${error.message}`);
    }
    results.push(result);
  }
  return results;
}

async function main(args) {
  const targets = selectTargets(args);
  const startedAt = new Date().toISOString();
  const results = await syncTargets(targets, crawlTeamPlayers, replacePlayers, console.log);
  const failed = results.filter((result) => !result.success);
  const summary = { startedAt, completedAt: new Date().toISOString(), total: results.length, succeeded: results.length - failed.length, failed: failed.map((result) => result.team), results };
  const output = path.resolve(__dirname, '../output/team-players-sync-epl.json');
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, JSON.stringify(summary, null, 2) + '\n');
  console.log(`英超球员同步完成：成功 ${summary.succeeded}/${summary.total}；失败 ${failed.length}；汇总：${output}`);
  process.exitCode = failed.length > 0 ? 1 : 0;
  return summary;
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { loadTargets, selectTargets, syncTargets, main };
