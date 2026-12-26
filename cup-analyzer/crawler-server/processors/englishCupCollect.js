'use strict';

const fs = require('node:fs');
const path = require('node:path');
const axios = require('axios');
const { setTimeout: wait } = require('node:timers/promises');
const { parseRoster, parseAbility, parseProfile, parseStatistics } = require('../utils/teamPlayersParser');
const { cups } = require('../config');
const { selectTargets } = require('./teamPlayersSync');

async function fetchData(url) {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await axios.get(url, { timeout: 12000 });
      return response.data;
    } catch (error) {
      if (attempt === 2 || error.response?.status === 429 || !['ECONNRESET','ETIMEDOUT','ECONNABORTED'].includes(error.code)) throw error;
      await wait(1500 * (attempt + 1));
    }
  }
}

async function collect() {
  const cache = path.resolve(__dirname, '../output/englishCup', cups.faCup.season);
  fs.mkdirSync(cache, { recursive: true });
  const people = new Map();
  const targets = new Map();
  for (const slug of ['faCup', 'eflCup']) {
    for (const team of selectTargets(['--league', slug])) {
      const previous = targets.get(team.dqdTeamId);
      if (previous && previous.qiutanTeamId !== team.qiutanTeamId) throw new Error('跨杯球队映射冲突');
      targets.set(team.dqdTeamId, team);
    }
  }
  for (const [id, team] of targets) {
    const file = path.join(cache, id + '.json');
    const schedule = path.join(cache, id + '-schedule.json');
    if (!fs.existsSync(schedule) || process.argv.includes('--refresh-schedule')) {
      const result = await fetchData('https://sport-data.dongqiudi.com/soccer/biz/dqd/team/schedule/' + id + '?app=dqd&version=444&lang=zh-cn&season=' + cups.faCup.season);
      if (!Array.isArray(result.data) || !result.data.length || result.data.some(m => ![m.team_A_id,m.team_B_id].includes(id))) throw new Error('赛程身份不符 ' + id);
      fs.writeFileSync(schedule, JSON.stringify(result.data));
    }
    if (fs.existsSync(path.join(__dirname, '../output/player_center', team.qiutanTeamId + '.json'))) continue;
    if (!fs.existsSync(file)) {
      const body = await fetchData('https://sport-data.dongqiudi.com/soccer/biz/dqd/v1/team/member_v2/' + id + '?app=dqd');
      // 雷丁源名单单列即将加盟人员，不并入在队名单。
      body.data.list = body.data.list.filter(group => !(group.type === 'coming_soon' && group.title === '即将加盟'));
      fs.writeFileSync(file, JSON.stringify(parseRoster(body, { allowMultipleHeadCoaches: true })));
    }
    for (const member of JSON.parse(fs.readFileSync(file, 'utf8'))) {
      if (member.attr !== '主教练') people.set(member.person_id, { member, team });
    }
  }
  const queue = [...people.values()];
  console.log('待核对球员', queue.length);
  const missing = [];
  async function worker() {
    while (queue.length) {
      const { member, team } = queue.shift();
      const id = member.person_id;
      const file = path.join(cache, 'person-' + id + '.json');
      const data = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { person_id: id };
      const sport = 'https://sport-data.dongqiudi.com/soccer/';
      const tasks = [
        ['profile','https://api.dongqiudi.com/data/v1/detail/person/' + id + '?app=dqd&lang=zh-cn',parseProfile],
        ['ability',sport + 'data/sofifa/v1/player_ability/' + id + '?player_type=',body => parseAbility(body, team.positionMap)],
        ['stats',sport + 'biz/dqd/person/statistic_new/' + id + '?lang=zh-cn',body => parseStatistics(body, team.season, member.attr === '门将', '足总杯')],
      ];
      for (const [key,url,parse] of tasks) {
        if (data[key]) continue;
        try {
          data[key] = parse(await fetchData(url));
        } catch (error) {
          if (error.response?.status === 429) {
            queue.length = 0;
            throw error;
          }
          missing.push({ id, key, issue: error.message });
        }
        await wait(120);
      }
      fs.writeFileSync(file, JSON.stringify(data));
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  fs.writeFileSync(path.join(cache, 'issues.json'), JSON.stringify(missing, null, 2));
  console.log('字段采集异常', missing.length);
}

collect().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
