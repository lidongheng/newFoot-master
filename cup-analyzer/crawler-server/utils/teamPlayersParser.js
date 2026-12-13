const PLAYER_TYPES = new Set(['attacker', 'midfielder', 'defender', 'goalkeeper']);

function object(value, label) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label}必须是对象`);
  }
  return value;
}

function text(value, label) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${label}必须是非空字符串`);
  }
  return value;
}

function counter(value, label) {
  if (typeof value !== 'string' || !/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) {
    throw new Error(`${label}必须是非负整数字符串`);
  }
  return Number(value);
}

function parseRoster(body, { allowMultipleHeadCoaches = false } = {}) {
  object(body, '球队名单');
  if (body.code !== 0 || typeof body.message !== 'string' || !Array.isArray(body.data?.list)) {
    throw new Error('球队名单业务状态或 data.list 无效');
  }
  const members = new Map();
  for (const group of body.data.list) {
    object(group, '名单分组');
    text(group.type, '名单分组 type');
    if (!Array.isArray(group.data)) {
      throw new Error('名单分组 data 必须是数组');
    }
    if (group.type === 'manager') {
      continue;
    }
    // 已核实利物浦接口的这一分组为纪念条目，不属于当前参赛名单。
    if (group.type === 'no_regis' && group.title === '永不独行') {
      continue;
    }
    let entries = group.data;
    let attr;
    if (group.type === 'coach') {
      // 默认沿用既有联赛的一名主教练约束；只有明确启用时才保留来源提供的多名主教练。
      entries = entries.filter((entry) => entry?.type === '主教练' || entry?.type === '临时主教练');
      if (entries.length > 1 && !allowMultipleHeadCoaches) {
        throw new Error('教练分组最多包含一名主教练');
      }
      attr = '主教练';
    } else {
      if (!PLAYER_TYPES.has(group.type)) {
        throw new Error(`未识别的名单分组：${group.type}`);
      }
      attr = text(group.title, '名单分组 title');
    }
    for (const entry of entries) {
      object(entry, '名单成员');
      const personId = counter(entry.person_id, 'person_id');
      if (personId <= 0) {
        throw new Error('person_id 必须为正整数');
      }
      const member = {
        person_id: personId,
        person_name: text(entry.person_name, 'person_name'),
        attr,
        shirt_number: null,
        person_en_name: null,
        age: text(entry.age, 'age'),
        social_status: null,
      };
      if (group.type !== 'coach') {
        if ((entry.shirtnumber !== undefined && entry.shirtnumber !== null && typeof entry.shirtnumber !== 'string') || typeof entry.person_en_name !== 'string') {
          throw new Error(`person_id=${personId} 球衣号码或英文名不是字符串`);
        }
        if (!Array.isArray(entry.statistic)) {
          throw new Error(`person_id=${personId} 缺少 statistic 数组`);
        }
        const values = entry.statistic.filter((item) => Object.hasOwn(object(item, '名单统计'), '身价(欧)'));
        if (values.length !== 1 || typeof values[0]['身价(欧)'] !== 'string') {
          throw new Error(`person_id=${personId} 缺少唯一的字符串身价(欧)`);
        }
        // 用户允许接口未提供球衣号码时保留 NULL，不生成号码。
        if (entry.shirtnumber !== undefined && entry.shirtnumber !== null) {
          member.shirt_number = entry.shirtnumber;
        }
        member.person_en_name = entry.person_en_name;
        member.social_status = values[0]['身价(欧)'];
      }
      if (members.has(personId) && JSON.stringify(members.get(personId)) !== JSON.stringify(member)) {
        throw new Error(`person_id=${personId} 名单重复且资料冲突`);
      }
      members.set(personId, member);
    }
  }
  if (members.size === 0 || ![...members.values()].some((member) => member.attr !== '主教练')) {
    throw new Error('名单没有可保存的球员，拒绝清空数据库');
  }
  return [...members.values()];
}

function parseStatistics(body, season, isGoalkeeper, competitionName = '英超') {
  if (!Array.isArray(body?.league)) {
    throw new Error('球员统计缺少 league 数组');
  }
  const rows = [];
  const ids = new Set();
  for (const row of body.league) {
    object(row, '联赛统计记录');
    text(row.season?.name, 'season.name');
    text(row.competition?.short_name, 'competition.short_name');
    if (row.season.name !== season || row.competition.short_name !== competitionName) {
      continue;
    }
    text(row.id, '联赛统计 id');
    if (ids.has(row.id)) {
      throw new Error(`联赛统计 id=${row.id} 重复`);
    }
    ids.add(row.id);
    rows.push(row);
  }
  const stats = { caps: null, lineups: null, goals: null, assists: null, rescues: null };
  if (rows.length === 0) {
    return stats;
  }
  // 同联赛同赛季的不同球队记录累计，其他赛事和赛季不参与。
  for (const [column, field] of [['caps', 'appearances'], ['lineups', 'starts'], ['goals', 'goals'], ['assists', 'assists']]) {
    stats[column] = rows.reduce((total, row) => total + counter(row.base_info?.[field], field), 0);
  }
  if (isGoalkeeper) {
    stats.rescues = rows.reduce((total, row) => total + counter(row.statistic?.saves, 'saves'), 0);
  }
  return stats;
}

function parseAbility(body, positionMap) {
  if (body?.errno !== 0 || !Array.isArray(body.data?.fields) || body.data.fields.length === 0) {
    throw new Error('能力接口业务状态或 data.fields 无效');
  }
  let selected;
  for (const field of body.data.fields) {
    text(field?.lv, '能力 lv');
    if (!field.lv.endsWith('_f')) {
      continue;
    }
    let value = field.val;
    if (typeof value === 'string' && /^\d+$/.test(value)) {
      value = Number(value);
    }
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new Error('能力 val 必须是非负整数');
    }
    text(field.name, '能力位置名称');
    // 严格大于才替换，最高分相同时保留接口中的第一项。
    if (!selected || value > selected.value) {
      selected = { value, name: field.name };
    }
  }
  if (!selected || !Object.hasOwn(positionMap, selected.name)) {
    throw new Error('能力位置不可用或未配置位置映射');
  }
  return { ability: selected.value, position: positionMap[selected.name] };
}

function parseProfile(body) {
  const base = object(body?.base_info, '个人资料 base_info');
  const profile = { nationality: text(base.nationality, '国籍') };
  for (const field of ['height', 'weight']) {
    let value = base[field];
    if (typeof value === 'string' && /^\d+$/.test(value)) {
      value = Number(value);
    }
    if (!Number.isSafeInteger(value) || value <= 0) {
      // 用户明确允许身高、体重缺失或无效时保存 NULL。
      profile[field] = null;
      continue;
    }
    profile[field] = value;
  }
  return profile;
}

module.exports = { parseRoster, parseStatistics, parseAbility, parseProfile };
