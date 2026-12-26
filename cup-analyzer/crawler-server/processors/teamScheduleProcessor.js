const fs = require('fs');
const path = require('path');
const BaseCrawler = require('../crawlers/base');
const config = require('../config');
const squadTarget = require('../config/squadTarget');
const { refreshTeamSchedule } = require('../crawlers/playerListCrawler');
const { readJSON, readFile, saveMarkdown, fileExists } = require('../utils/fileWriter');
const { isDeepStrictEqual } = require('util');
const { futureScheduleData, scheduleDataComment } = require('../utils/teamScheduleData');

const SECTION_START = '<!-- TEAM_SCHEDULE_START -->';
const SECTION_END = '<!-- TEAM_SCHEDULE_END -->';

function dateValue(value) {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return null;
  const parts = match.slice(1).map((part) => Number(part || 0));
  const [year, month, day, hour, minute, second] = parts;
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) return null;
  const utc = Date.UTC(year, month - 1, day, hour, minute, second);
  const parsed = new Date(utc);
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) return null;
  return utc;
}

function beijingTimeValue(value) {
  const utcValue = dateValue(value);
  return utcValue === null ? null : utcValue - 8 * 60 * 60 * 1000;
}

function isPlayed(match) {
  return String(match.status || '').toLowerCase() === 'played';
}

function isUpcoming(match) {
  return ['fixture', 'uncertain'].includes(String(match.status || '').toLowerCase());
}

function fmtTime(value) {
  if (!value) return '待定';
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!match) return '待定';
  const beijing = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4]), Number(match[5]), Number(match[6] || 0)) + 8 * 60 * 60 * 1000);
  return beijing.toISOString().slice(0, 19).replace('T', ' ');
}

function markdownCell(value) {
  return String(value).replace(/\|/g, '\\|').replace(/[\r\n]/g, ' ');
}

function parseMatch(rawMatch, index, teamId) {
  if (!rawMatch || typeof rawMatch !== 'object' || Array.isArray(rawMatch)) {
    throw new Error(`赛程第 ${index + 1} 条必须是比赛对象`);
  }
  const stringFields = [
    'competition_id', 'competition_name', 'gameweek', 'team_A_name', 'team_B_name', 'team_A_logo', 'team_B_logo',
    'fs_A', 'fs_B', 'ps_A', 'ps_B', 'start_play', 'suretime', 'status', 'playing_time', 'scheme', 'round_name',
    'minute', 'minute_extra', 'score_color', 'match_title',
  ];
  stringFields.forEach((field) => {
    if (typeof rawMatch[field] !== 'string') throw new Error(`赛程第 ${index + 1} 条字段 ${field} 必须是字符串`);
  });
  if (typeof rawMatch.match_id !== 'string' || typeof rawMatch.team_A_id !== 'string' || typeof rawMatch.team_B_id !== 'string' ||
      !/^\d+$/.test(rawMatch.match_id) || !/^\d+$/.test(rawMatch.team_A_id) || !/^\d+$/.test(rawMatch.team_B_id) ||
      !/^\d+$/.test(rawMatch.competition_id) || Number(rawMatch.match_id) <= 0 || Number(rawMatch.competition_id) <= 0 ||
      Number(rawMatch.team_A_id) <= 0 || Number(rawMatch.team_B_id) <= 0) {
    throw new Error(`赛程第 ${index + 1} 条比赛 ID 或球队 ID 格式无效`);
  }
  if (rawMatch.team_A_id !== String(teamId) && rawMatch.team_B_id !== String(teamId)) {
    throw new Error(`赛程第 ${index + 1} 条比赛不包含目标球队 ID ${teamId}`);
  }
  const teamIsA = rawMatch.team_A_id === String(teamId);
  return {
    matchId: rawMatch.match_id,
    competitionName: rawMatch.competition_name,
    gameweek: rawMatch.gameweek,
    matchTitle: rawMatch.match_title,
    opponentName: teamIsA ? rawMatch.team_B_name : rawMatch.team_A_name,
    teamSide: teamIsA ? 'A' : 'B',
    teamScore: teamIsA ? rawMatch.fs_A : rawMatch.fs_B,
    opponentScore: teamIsA ? rawMatch.fs_B : rawMatch.fs_A,
    teamPenaltyScore: teamIsA ? rawMatch.ps_A : rawMatch.ps_B,
    opponentPenaltyScore: teamIsA ? rawMatch.ps_B : rawMatch.ps_A,
    startPlay: rawMatch.start_play,
    startTime: rawMatch.start_play ? dateValue(rawMatch.start_play) : null,
    status: rawMatch.status,
    raw: rawMatch,
  };
}

function renderScheduleLine(fixture, anchorTime, teamName, isUpcomingMatch) {
  const beijingTime = fixture.startTime === null ? null : fmtTime(fixture.startPlay);
  const dateMatch = beijingTime && beijingTime.match(/^\d{4}-(\d{2})-(\d{2}) (\d{2}:\d{2}):\d{2}$/);
  const dateTime = dateMatch ? `${Number(dateMatch[1])}月${Number(dateMatch[2])}日 ${dateMatch[3]}` : '待定';
  const titlePrefix = `${fixture.competitionName} `;
  const titleRound = fixture.matchTitle.startsWith(titlePrefix)
    ? fixture.matchTitle.slice(titlePrefix.length).trim()
    : '';
  const round = titleRound || (fixture.gameweek ? `第${fixture.gameweek}轮` : '');
  const competitionRound = [fixture.competitionName, round].filter(Boolean).join(' ');
  const hours = fixture.startTime === null
    ? '待定'
    : `${Math.round(Math.abs(fixture.startTime - anchorTime) / (60 * 60 * 1000))}小时${isUpcomingMatch ? '' : '前'}`;
  let matchup;
  if (fixture.teamSide === 'A') {
    matchup = isPlayed(fixture.raw)
      ? `${teamName} ${fixture.raw.fs_A}-${fixture.raw.fs_B} ${fixture.opponentName}`
      : `${teamName}vs${fixture.opponentName}`;
  } else {
    matchup = isPlayed(fixture.raw)
      ? `${fixture.opponentName} ${fixture.raw.fs_A}-${fixture.raw.fs_B} ${teamName}`
      : `${fixture.opponentName}vs${teamName}`;
  }
  return markdownCell(`${dateTime} ${competitionRound} ${matchup} ${hours}`);
}

function makeSection(anchorTime, recent, upcoming, teamName, futureSchedule) {
  return [
    SECTION_START,
    '## 近期与未来赛程',
    '',
    '### 最近 30 天已完赛',
    ...recent.map((fixture) => renderScheduleLine(fixture, anchorTime, teamName, false)),
    '',
    '### 未来 30 天内的比赛',
    ...upcoming.map((fixture) => renderScheduleLine(fixture, anchorTime, teamName, true)),
    scheduleDataComment(futureSchedule),
    SECTION_END,
  ].join('\n');
}

class TeamScheduleProcessor extends BaseCrawler {
  constructor() {
    super('TeamScheduleProcessor');
  }

  updateScheduleSection(filePath, section) {
    let content = readFile(filePath);
    const blockRegex = new RegExp(`${SECTION_START}[\\s\\S]*?${SECTION_END}`, 'm');
    if (blockRegex.test(content)) {
      content = content.replace(blockRegex, section);
    } else {
      const marker = '## 统计摘要';
      const index = content.indexOf(marker);
      content = index < 0
        ? `${content.trimEnd()}\n\n${section}\n`
        : `${content.slice(0, index).trimEnd()}\n\n${section}\n\n${content.slice(index)}`;
    }
    saveMarkdown(filePath, content);
  }

  async run() {
    const targetPath = path.resolve(__dirname, '../../', squadTarget.leagueSlug, 'data/config.json');
    if (!fileExists(targetPath)) throw new Error(`球队映射文件不存在: ${targetPath}`);
    const mappings = readJSON(targetPath);
    const mapping = Object.values(mappings.team || {}).find((team) => String(team.qiutanSerial) === String(squadTarget.teamSerial));
    if (!mapping) throw new Error(`球队映射中找不到球探球队 ID ${squadTarget.teamSerial}`);
    const TeamProfileGenerator = require('./teamProfileGenerator');
    const profiles = new TeamProfileGenerator();
    const schedule = profiles.parseScheduleData();
    const teamInfo = this.buildTeamMap(schedule.arrTeam)[squadTarget.teamSerial];
    if (!teamInfo) throw new Error(`赛程缺少球队 ${squadTarget.teamSerial}`);
    const dqdTeamId = Object.keys(mappings.team).find((id) => mappings.team[id] === mapping);
    const anchorTime = beijingTimeValue(squadTarget.matchTime);
    if (anchorTime === null) throw new Error(`matchTime 必须是有效的北京时间，格式为 YYYY-MM-DD HH:mm:ss：${squadTarget.matchTime}`);
    // 每次运行先请求最新赛程；请求失败直接终止，不能继续使用旧缓存的比赛状态。
    this.log('正在请求懂球帝最新球队赛程...');
    const schedulePath = await refreshTeamSchedule(dqdTeamId);
    const data = readJSON(schedulePath);
    const matches = Array.isArray(data) ? data : data.data;
    if (!Array.isArray(matches)) throw new Error(`${schedulePath} 赛程数据格式无效`);

    const unique = new Map();
    matches.forEach((match, index) => {
      const fixture = parseMatch(match, index, dqdTeamId);
      const existing = unique.get(fixture.matchId);
      if (existing && !isDeepStrictEqual(existing.raw, fixture.raw)) {
        throw new Error(`同一 match_id 的赛程记录内容冲突: ${fixture.matchId}`);
      }
      unique.set(fixture.matchId, fixture);
    });
    const teamMatches = [...unique.values()];
    const anchors = teamMatches.filter((fixture) => fixture.startTime === anchorTime);
    if (anchors.length !== 1) {
      throw new Error(`球队 ${squadTarget.teamSerial} 在北京时间 ${squadTarget.matchTime} 匹配到 ${anchors.length} 场比赛，要求唯一`);
    }
    const anchor = anchors[0];
    // 已完赛窗口与未来窗口都以配置的 matchTime 为基准，避免依赖运行当天日期。
    const recentStartTime = anchorTime - 30 * 24 * 60 * 60 * 1000;
    const recent = teamMatches.filter((match) => isPlayed(match.raw) && match.startTime !== null && match.startTime >= recentStartTime && match.startTime < anchorTime)
      .sort((a, b) => a.startTime - b.startTime);
    // 以配置的比赛时间为基准，取未来 30 天内所有时间已确定的未赛比赛。
    const upcomingEndTime = anchorTime + 30 * 24 * 60 * 60 * 1000;
    const upcoming = teamMatches.filter((match) => isUpcoming(match.raw) && match.startTime !== null && match.startTime > anchorTime && match.startTime <= upcomingEndTime)
      .sort((a, b) => a.startTime - b.startTime);

    // 与 leagueSquadProcessor、squadFinalInitializer 统一使用赛程中的球队名称。
    const base = path.join(config.paths.cupAnalyzer, 'squad', `${teamInfo.chineseName}.md`);
    if (!fileExists(base)) throw new Error(`初选名单不存在: ${base}，请先运行 leagueSquadProcessor`);
    const futureSchedule = futureScheduleData(squadTarget.teamSerial, dqdTeamId, squadTarget.matchTime, upcoming, fmtTime, recent, anchor);
    const section = makeSection(anchor.startTime, recent, upcoming, teamInfo.chineseName, futureSchedule);
    this.updateScheduleSection(base, section);
    this.log(`已写入赛程区块: ${base}`);

    const finalRoot = config.paths.squadFinal;
    const finalName = `${teamInfo.chineseName}.md`;
    const flatFinalPath = path.join(finalRoot, finalName);
    let finalCandidates = [];
    if (fileExists(flatFinalPath)) {
      finalCandidates = [flatFinalPath];
    } else if (fs.existsSync(finalRoot)) {
      finalCandidates = fs.readdirSync(finalRoot, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => path.join(finalRoot, entry.name, finalName))
        .filter(fileExists);
    }
    if (finalCandidates.length > 1) throw new Error(`最终名单中找到多个 ${finalName}，无法唯一更新赛程区块`);
    if (finalCandidates.length === 1) {
      this.updateScheduleSection(finalCandidates[0], section);
      this.log(`已同步赛程区块至最终名单: ${finalCandidates[0]}`);
    }
    const profilePath = profiles.getTeamProfilePath(teamInfo, schedule);
    if (fileExists(profilePath)) {
      this.updateScheduleSection(profilePath, section);
      this.log(`已同步赛程区块至球队画像: ${profilePath}`);
    }
    const profileJsonPath = path.join(path.dirname(profilePath), `${path.basename(path.dirname(profilePath))}.json`);
    if (fileExists(profileJsonPath)) {
      const profile = readJSON(profileJsonPath);
      if (profile.teamId !== String(squadTarget.teamSerial)) throw new Error(`球队画像JSON的球队ID不符: ${profileJsonPath}`);
      profile.futureSchedule = futureSchedule;
      fs.writeFileSync(profileJsonPath, JSON.stringify(profile, null, 2) + '\n', 'utf8');
      this.log(`已同步未来赛程至球队画像JSON: ${profileJsonPath}`);
    }
  }
}

if (require.main === module) {
  new TeamScheduleProcessor().run().catch((error) => {
    console.error(`[TeamScheduleProcessor] ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = TeamScheduleProcessor;
module.exports.scheduleTools = { parseMatch, isPlayed, isUpcoming, fmtTime, makeSection };
