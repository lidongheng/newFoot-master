const axios = require('axios');
const { setTimeout: sleep } = require('node:timers/promises');
const { parseRoster, parseStatistics, parseAbility, parseProfile } = require('../utils/teamPlayersParser');

const userAgent = 'Mozilla/5.0 (Linux; Android 14; 2509FPN0BC Build/UQ1A.240205.08311809; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/146.0.7680.119 Mobile Safari/537.36 Package/com.dongqiudi.news News/444 Android/14 NewsApp/444 SDK/34 VERSION/8.7.4 dongqiudiClientApp HM/false privacy/64';
const sportHeaders = { Accept: 'application/json', 'User-Agent': userAgent };
const appHeaders = {
  Accept: 'application/json, text/plain, */*',
  'User-Agent': userAgent,
  'sec-ch-ua-platform': '"Android"',
  'sec-ch-ua': '"Chromium";v="146", "Not-A.Brand";v="24", "Android WebView";v="146"',
  Origin: 'https://topic.dongqiudi.com',
  'X-Requested-With': 'com.dongqiudi.news',
  'Sec-Fetch-Site': 'same-site',
  'Sec-Fetch-Mode': 'cors',
  'Sec-Fetch-Dest': 'empty',
  'Accept-Language': 'zh-CN,zh;q=0.9,en-US;q=0.8,en;q=0.7',
};

async function requestJson(url, headers, referer) {
  const response = await axios.get(url, {
    timeout: 30000,
    headers: { ...headers, Referer: referer },
    validateStatus: (status) => status === 200,
  });
  return response.data;
}

async function crawlTeamPlayers(target, log) {
  const id = target.dqdTeamId;
  const body = await requestJson(
    `https://sport-data.dongqiudi.com/soccer/biz/dqd/v1/team/member_v2/${id}?app=dqd`,
    sportHeaders,
    `https://topic.dongqiudi.com/webapp/team_player/team_player.html?id=${id}&from=wxmp`,
  );
  const roster = parseRoster(body, { allowMultipleHeadCoaches: target.allowMultipleHeadCoaches });
  const missingHeadCoach = !roster.some((member) => member.attr === '主教练');
  if (missingHeadCoach) log(`${target.team} 名单未提供主教练，仅保存已提供的球员，不补教练记录。`);
  const records = [];
  const missingAbilities = [];
  const missingStatistics = [];
  const missingWeights = [];
  const missingHeights = [];
  const playerCount = roster.filter((entry) => entry.attr !== '主教练').length;
  let processedPlayers = 0;
  for (const member of roster) {
    const record = {
      ...member,
      caps: null, lineups: null, goals: null, assists: null, rescues: null,
      stats_season: null, stats_league_serial: null, ability: null, position: null,
      nationality: null, height: null, weight: null,
    };
    if (member.attr === '主教练') {
      records.push(record);
      continue;
    }
    if (processedPlayers > 0) {
      await sleep(1000);
    }
    log(`${target.team} ${processedPlayers + 1}/${playerCount} ${member.person_name} (${member.person_id})`);
    const personId = member.person_id;
    try {
      const statistics = await requestJson(
        `https://sport-data.dongqiudi.com/soccer/biz/dqd/person/statistic_new/${personId}?lang=zh-cn`,
        sportHeaders,
        `https://topic.dongqiudi.com/webapp/career-stats/career-stats.html?id=${personId}`,
      );
      Object.assign(record, parseStatistics(statistics, target.season, member.attr === '门将', target.competitionName));
      record.stats_season = target.season;
      record.stats_league_serial = Number(target.leagueSerial);
      if (record.caps === null) {
        missingStatistics.push(personId);
      }
      try {
        const ability = await requestJson(
          `https://sport-data.dongqiudi.com/soccer/data/sofifa/v1/player_ability/${personId}?player_type=`,
          sportHeaders,
          'https://topic.dongqiudi.com/',
        );
        Object.assign(record, parseAbility(ability, target.positionMap));
      } catch (error) {
        // 与源项目一致，仅能力不可用允许保留 NULL，并记录具体原因。
        missingAbilities.push({ person_id: personId, message: error.message });
        log(`  能力不可用，保留 NULL：${personId} ${error.message}`);
      }
      const profile = await requestJson(
        `https://api.dongqiudi.com/data/v1/detail/person/${personId}?app=dqd&lang=zh-cn`,
        appHeaders,
        'https://topic.dongqiudi.com/',
      );
      Object.assign(record, parseProfile(profile));
      if (record.weight === null) {
        missingWeights.push(personId);
        log(`  体重不可用，保留 NULL：${personId}`);
      }
      if (record.height === null) {
        missingHeights.push(personId);
        log(`  身高不可用，保留 NULL：${personId}`);
      }
    } catch (error) {
      throw new Error(`${member.person_name} (person_id=${personId}) 详情采集失败：${error.message}`, { cause: error });
    }
    records.push(record);
    processedPlayers += 1;
  }
  return { records, missingAbilities, missingStatistics, missingWeights, missingHeights, missingHeadCoach };
}

module.exports = { crawlTeamPlayers };
