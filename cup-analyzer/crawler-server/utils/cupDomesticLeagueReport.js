const fs = require('fs');
const path = require('path');
const { cups } = require('../config');
const { reportContext } = require('./reportMatchResolver');
const { readSchedule } = require('./teamAgent');
const { renderMarkdown, validateExistingReport, withReportLock } = require('../processors/preMatchReportGenerator');

function findDomesticLeague(match) {
  const candidates = [];
  for (const [leagueSlug, league] of Object.entries(cups)) {
    const file = league.paths.cupScheduleData;
    if (league.type !== 'league' || !path.basename(file).startsWith('s') || !fs.existsSync(file)) continue;
    let schedule;
    try {
      schedule = readSchedule(league);
    } catch {
      // 无法校验赛事身份的赛程不能作为球队来源。
      continue;
    }
    const teamRow = schedule.arrTeam.find(([teamId]) => teamId === Number(match.teamSerial));
    if (teamRow) candidates.push({ leagueSlug, league, schedule, scheduleSeason: schedule.season, teamRow });
  }

  // 跨年联赛沿用杯赛赛季，单年联赛使用本场开球年份。
  const matching = candidates.filter(({ league, scheduleSeason }) => {
    const season = league.crossYear ? match.scheduleSeason : match.matchTime.slice(0, 4);
    return scheduleSeason === season;
  });
  if (matching.length === 1) return matching[0];
  if (matching.length > 1) {
    throw new Error(`球队 ID ${match.teamSerial} 在 ${matching.map(({ league, scheduleSeason }) => `${league.chineseName} ${scheduleSeason}`).join('、')} 均有记录，国内联赛来源不唯一`);
  }
  if (candidates.length) {
    const sources = candidates.map(({ league, scheduleSeason }) => `${league.chineseName} ${scheduleSeason}`).join('、');
    throw new Error(`球队 ID ${match.teamSerial} 的本地联赛来源 ${sources} 与本场对应赛季不一致`);
  }
  throw new Error(`球探球队 ID ${match.teamSerial} 未找到可核实的本地国内联赛赛程`);
}

function updateCupDomesticSection(match, section, collect) {
  const context = reportContext(match);
  if (!fs.existsSync(context.jsonPath)) throw new Error(`主报告 JSON 不存在：${context.jsonPath}`);
  const side = String(match.homeId) === match.teamSerial ? 'homeTeam' : 'awayTeam';
  let result;
  withReportLock(context.jsonPath, () => {
    const report = JSON.parse(fs.readFileSync(context.jsonPath, 'utf8'));
    validateExistingReport(report, {
      ...context.expected,
      homeTeam: { name: context.expected.homeTeam },
      awayTeam: { name: context.expected.awayTeam },
    });
    if (report.matchId !== context.expected.matchId) throw new Error('主报告缺少与本场一致的球探比赛 ID');

    result = {};
    try {
      const domestic = findDomesticLeague(match);
      result.source = { league: domestic.leagueSlug, name: domestic.league.chineseName, season: domestic.scheduleSeason };
      result.data = collect(domestic, report);
    } catch (error) {
      result.missing = error.message;
    }

    // 持有本场报告锁，只更新指定球队和栏目，保留对方与其他脚本的结果。
    const team = report[side];
    if (!Object.hasOwn(team, 'domesticLeague')) team.domesticLeague = {};
    team.domesticLeague[section] = result;
    const markdown = renderMarkdown(report);
    const jsonTemp = `${context.jsonPath}.${process.pid}.tmp`;
    const markdownTemp = `${context.markdownPath}.${process.pid}.tmp`;
    fs.writeFileSync(jsonTemp, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    fs.writeFileSync(markdownTemp, markdown, 'utf8');
    fs.renameSync(jsonTemp, context.jsonPath);
    fs.renameSync(markdownTemp, context.markdownPath);
  });
  console.log(`已更新国内联赛资料：${context.markdownPath}`);
  if (result.missing) console.log(`缺失：${result.missing}`);
  return result;
}

function supportsCupPlayerReports(slug) {
  return ['championsLeague', 'uefaConferenceLeague', 'faCup', 'eflCup'].includes(slug);
}

module.exports = { updateCupDomesticSection, findDomesticLeague, supportsCupPlayerReports };
