const { readFutureSchedule } = require('./teamScheduleData');

function findDongqiudiMatchId(match, homeMarkdown, awayMarkdown) {
  const home = readFutureSchedule(homeMarkdown, match.homeId);
  const away = readFutureSchedule(awayMarkdown, match.awayId);
  if (!home?.sourceTeamId || !away?.sourceTeamId || home.sourceTeamId === away.sourceTeamId) {
    throw new Error('主客队画像缺少可核对的懂球帝球队 ID');
  }

  const findMatches = (schedule) => {
    const fixtures = [...schedule.matches];
    if (schedule.currentMatch) fixtures.push(schedule.currentMatch);
    if (Array.isArray(schedule.recentMatches)) fixtures.push(...schedule.recentMatches);
    return new Set(fixtures.filter((fixture) => (
      fixture.startTime === match.matchTime &&
      String(fixture.homeTeamId) === String(home.sourceTeamId) &&
      String(fixture.awayTeamId) === String(away.sourceTeamId) &&
      /^[1-9]\d*$/.test(fixture.matchId)
    )).map((fixture) => String(fixture.matchId)));
  };

  // 球探和懂球帝的比赛 ID 不通用，双方画像必须指向同一场比赛。
  const homeIds = findMatches(home);
  const awayIds = findMatches(away);
  const [matchId] = homeIds;
  if (homeIds.size !== 1 || awayIds.size !== 1 || !awayIds.has(matchId)) {
    throw new Error('主客队画像未能按开球时间和主客关系匹配到同一场懂球帝比赛');
  }
  return matchId;
}

function readSideline(entries) {
  if (!Array.isArray(entries)) throw new Error('接口未返回伤停列表');
  const players = new Map();
  for (const entry of entries) {
    const name = entry?.name?.trim();
    const reason = entry?.reason?.trim();
    if (!name || !reason || !/^[1-9]\d*$/.test(entry.person_id)) {
      throw new Error('伤停球员缺少 ID、名称或原因');
    }
    const personId = String(entry.person_id);
    const previous = players.get(personId);
    if (previous && (previous.name !== name || previous.reason !== reason)) {
      throw new Error(`球员 ${personId} 有冲突的伤停记录`);
    }
    players.set(personId, {
      personId, name, reason, number: entry.shirtnumber, reasonClass: entry.reason_class,
    });
  }

  const injured = [];
  const doubtful = [];
  for (const player of players.values()) {
    // 沿用球队画像对懂球帝「待定」原因的分类。
    if (player.reason === '待定') doubtful.push(player);
    else injured.push(player);
  }
  return { injured, doubtful };
}

// 画像和报告共用懂球帝请求，避免携带球探专用的 Host。
async function fetchDongqiudiLineup(matchId) {
  const url = `https://sport-data.dongqiudi.com/soccer/biz/dqd/v1/match/lineup/${encodeURIComponent(matchId)}?app=dqd&lang=zh-cn`;
  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`懂球帝阵容接口 HTTP ${response.status}`);
  const payload = await response.json();
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('懂球帝阵容接口响应结构无效');
  }
  if (payload?.code !== undefined && String(payload.code) !== '0') {
    throw new Error(`懂球帝阵容接口返回 code=${payload.code}`);
  }
  // 接口已有直接返回和 data 包装两种响应形态。
  const lineup = Object.hasOwn(payload, 'data') ? payload.data : payload;
  if (!lineup || typeof lineup !== 'object' || Array.isArray(lineup)) {
    throw new Error('懂球帝阵容接口响应结构无效');
  }

  return lineup;
}

async function fetchDongqiudiMatchReport(match, homeMarkdown, awayMarkdown) {
  const matchId = findDongqiudiMatchId(match, homeMarkdown, awayMarkdown);
  const lineup = await fetchDongqiudiLineup(matchId);
  const result = { matchId, issues: [] };
  if (typeof lineup.base?.field === 'string' && lineup.base.field.trim()) result.stadium = lineup.base.field.trim();
  if (typeof lineup.base?.weather === 'string' && lineup.base.weather.trim()) result.weather = lineup.base.weather.trim();
  for (const [side, key] of [['homeInjuries', 'team_A'], ['awayInjuries', 'team_B']]) {
    try {
      result[side] = readSideline(lineup.sideline?.[key]);
    } catch (error) {
      result.issues.push(`${key}：${error.message}`);
    }
  }
  return result;
}

module.exports = { fetchDongqiudiLineup, fetchDongqiudiMatchReport };
