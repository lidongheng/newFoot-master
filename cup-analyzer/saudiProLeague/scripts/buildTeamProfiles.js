// 在加载共享处理器前选定赛事；只修改本进程目标，不改全局 squadTarget.js。
process.env.CUP_ANALYZER_CUP = 'saudiProLeague';
const fs = require('fs');
const path = require('path');
const config = require('../../crawler-server/config');
const target = require('../../crawler-server/config/squadTarget');
const { readSchedule } = require('../../crawler-server/utils/teamAgent');
const { fetchPlayerList } = require('../../crawler-server/crawlers/playerListCrawler');
const ClubAnalyzer = require('../../crawler-server/analyzers/clubMatchAnalyzer');
const LeagueSquadProcessor = require('../../crawler-server/processors/leagueSquadProcessor');
const TeamScheduleProcessor = require('../../crawler-server/processors/teamScheduleProcessor');
const SquadFinalInitializer = require('../../crawler-server/processors/squadFinalInitializer');
const TeamProfileGenerator = require('../../crawler-server/processors/teamProfileGenerator');

async function main() {
  const schedule = readSchedule(config.cups.saudiProLeague);
  const result = { season: schedule.season, success: [], failed: [] };
  for (const team of schedule.arrTeam) {
    try {
      const next = Object.entries(schedule.rounds).flatMap(([key, rows]) => rows.map((row) => ({ round: key.slice(2), row })))
        .filter(({ row }) => row[2] === 0 && (row[4] === team[0] || row[5] === team[0]) && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(row[3]))
        .sort((a, b) => a.row[3].localeCompare(b.row[3]))[0];
      if (!next) throw new Error('没有时间已确定的下场联赛，不能设置画像基准比赛');
      Object.assign(target, {
        leagueSlug: 'saudiProLeague', leagueSerial: '292', season: schedule.season,
        teamSerial: String(team[0]), teamChineseName: team[1], isNation: false, matchByName: false,
        roundSerial: next.round, matchSerial: String(next.row[0]), matchTime: `${next.row[3]}:00`, matchLeagueName: '沙特联',
      });
      console.log(`TEAM_PROFILE_START ${team[0]} ${team[1]}`);
      const playerFile = path.join(config.paths.playerCenter, `${team[0]}.json`);
      // 生成名单需要真实转会明细；基础球探名单没有这些字段时重新采集懂球帝资料。
      let completeRoster = false;
      if (fs.existsSync(playerFile)) {
        const players = JSON.parse(fs.readFileSync(playerFile, 'utf8'));
        completeRoster = players.length > 0 && players.every((player) => Array.isArray(player.recentTransfers));
      }
      if (!completeRoster) await fetchPlayerList();
      await ClubAnalyzer.main({ leagueId: '292', serial: team[0], isNation: false, matchByName: false, roundSerial: Number(next.round), teamChineseName: team[1] });
      const squad = await new LeagueSquadProcessor().processOne();
      if (!squad) throw new Error('初选名单未生成');
      await new TeamScheduleProcessor().run();
      const final = await new SquadFinalInitializer().processOne(String(team[0]));
      if (!final) throw new Error('终选草稿未生成');
      await new TeamProfileGenerator().generateOne(String(team[0]), { source: 'final', showPlayerDetails: true });
      result.success.push(String(team[0]));
      console.log(`TEAM_PROFILE_END ${team[0]}`);
    } catch (error) {
      result.failed.push({ teamId: String(team[0]), error: error.message });
      console.error(`${team[1]}：${error.stack}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  fs.writeFileSync(path.join(__dirname, '..', 'data', 'team-profile-status.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(`球队画像完成：${result.success.length}/18，失败：${result.failed.length}`);
  if (result.failed.length) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
