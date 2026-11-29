process.env.CUP_ANALYZER_CUP = 'saudiProLeague';
const fs = require('fs');
const path = require('path');
const { cups } = require('../../crawler-server/config');
const { readSchedule, safeTeamDirectory, seasonFolder } = require('../../crawler-server/utils/teamAgent');
const { isCompleteMatch } = require('../../crawler-server/processors/teamPostMatchDataProcessor');
const PostMatchDataCrawler = require('../../crawler-server/crawlers/postMatchDataCrawler');

/** 每场只请求一次，校验后同步到双方目录；单场失败不阻断其余比赛。 */
async function main() {
  const league = cups.saudiProLeague;
  const schedule = readSchedule(league);
  const teams = new Map(schedule.arrTeam.map((team) => [team[0], team]));
  const matches = Object.values(schedule.rounds).flat().filter((match) => match[2] === -1);
  const crawler = new PostMatchDataCrawler();
  crawler.requestOptions = { retry: 0, timeout: 15000 };
  const result = { season: schedule.season, expected: matches.length, success: [], failed: [] };
  for (const [index, match] of matches.entries()) {
    const id = String(match[0]);
    const directories = [match[4], match[5]].map((teamId) => path.join(__dirname, '..', 'teamAgent', safeTeamDirectory(teams.get(teamId)[3]), 'basicData', seasonFolder(schedule.season), id));
    try {
      let source = directories.find((directory) => isCompleteMatch(directory, id));
      if (!source) {
        source = directories[0];
        await crawler.crawlSingleMatch(id, source);
      }
      if (!isCompleteMatch(source, id)) throw new Error('核心文件、终场比分或技术统计不完整');
      const info = JSON.parse(fs.readFileSync(path.join(source, 'matchInfo.json'), 'utf8'));
      const events = JSON.parse(fs.readFileSync(path.join(source, 'matchEvents.json'), 'utf8')).events;
      const final = events.find((event) => event.process === 'FullTime' && event.score);
      if (info.homeName !== teams.get(match[4])[1] || info.awayName !== teams.get(match[5])[1]) throw new Error('主客球队名称与赛程不一致');
      if (`${final.score.home}-${final.score.away}` !== match[6]) throw new Error('终场比分与赛程不一致');
      for (const directory of directories) {
        if (directory === source || isCompleteMatch(directory, id)) continue;
        fs.mkdirSync(directory, { recursive: true });
        for (const name of fs.readdirSync(source).filter((name) => name.endsWith('.json'))) {
          fs.copyFileSync(path.join(source, name), path.join(directory, name));
        }
      }
      result.success.push(id);
      console.log(`[${index + 1}/${matches.length}] ${id} 完成`);
    } catch (error) {
      result.failed.push({ id, error: error.message });
      console.error(`[${index + 1}/${matches.length}] ${id}：${error.message}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  fs.writeFileSync(path.join(__dirname, '..', 'data', 'match-data-status.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(`完成：${result.success.length}/${result.expected}，失败：${result.failed.length}`);
  if (result.failed.length) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
