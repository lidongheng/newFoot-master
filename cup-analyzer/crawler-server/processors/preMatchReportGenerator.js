const fs = require('fs');
const path = require('path');

const config = require('../config');
const { profilePath, reportPaths, resolveMatchInCompetition } = require('../utils/reportMatchResolver');
const { fetchDongqiudiMatchReport } = require('../utils/dongqiudiMatchReport');

const SECTION_HEADINGS = {
  roster: /^###\s*阵型[：:].*$/,
  predictedLineup: /^###\s*预测首发.*$/,
  predictedSubstitutes: /^###\s*预测替补.*$/,
  injury: /^###\s*伤停\s*$/,
  doubtful: /^###\s*伤疑\s*$/,
};
const BROAD_TIER_NAMES = ['第一档次', '第二档次', '第三档次', '第四档次', '第五档次'];
const BLACK_HORSE_COLUMNS = ['黑马指数排名', '球队', '已赛', '实际积分', '全季预期积分', '当前预期积分', '黑马指数'];

function parseArgs(argv) {
  const options = {};
  const allowed = new Set(['team', 'time']);

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--help' || argument === '-h') {
      options.help = true;
      continue;
    }
    if (!argument.startsWith('--')) throw new Error(`不支持的参数：${argument}`);

    const name = argument.slice(2);
    if (!allowed.has(name)) throw new Error(`不支持的参数：${argument}`);
    if (options[name] !== undefined) throw new Error(`参数重复：${argument}`);

    const value = argv[index + 1];
    if (!value || value.startsWith('--')) throw new Error(`参数 ${argument} 缺少值`);
    options[name] = value;
    index += 1;
  }

  return options;
}

function readProfileHeading(markdown, profilePath) {
  const match = markdown.match(/^#\s+(.+?)（[^）]+）球队画像\s*$/m);
  if (!match) throw new Error(`球队画像标题格式无法识别：${profilePath}`);
  if (/[\\/\0]/.test(match[1])) throw new Error(`球队名称不能用于报告文件名：${match[1]}`);
  return match[1];
}

function extractSection(lines, headingPattern) {
  const start = lines.findIndex((line) => headingPattern.test(line));
  if (start === -1) return '';

  // 画像的阵型、预测和伤病是同级子节，读取到下一节标题或赛程标记为止。
  let end = lines.length;
  for (let index = start + 1; index < lines.length; index += 1) {
    if (
      /^##\s/.test(lines[index]) ||
      /^###\s/.test(lines[index]) ||
      /^<!-- TEAM_SCHEDULE_START -->$/.test(lines[index])
    ) {
      end = index;
      break;
    }
  }

  return lines.slice(start, end).join('\n').trim();
}

function extractTeamSections(markdown, profilePath) {
  const teamName = readProfileHeading(markdown, profilePath);
  const profileLines = markdown.split(/\r?\n/);
  const rosterHeading = profileLines.findIndex((line) => /^##\s*二、球队阵容\s*$/.test(line));
  if (rosterHeading === -1) throw new Error(`球队画像缺少「二、球队阵容」：${profilePath}`);

  let rosterEnd = profileLines.length;
  for (let index = rosterHeading + 1; index < profileLines.length; index += 1) {
    if (/^##\s/.test(profileLines[index])) {
      rosterEnd = index;
      break;
    }
  }

  const rosterLines = profileLines.slice(rosterHeading + 1, rosterEnd);
  const roster = extractSection(rosterLines, SECTION_HEADINGS.roster);
  if (!roster) throw new Error(`球队画像缺少「阵型」小节：${profilePath}`);

  const sections = { roster };
  const injury = extractSection(rosterLines, SECTION_HEADINGS.injury);
  const doubtful = extractSection(rosterLines, SECTION_HEADINGS.doubtful);
  const predictedLineup = extractSection(rosterLines, SECTION_HEADINGS.predictedLineup);
  const predictedSubstitutes = extractSection(rosterLines, SECTION_HEADINGS.predictedSubstitutes);
  if (injury) sections.injury = injury;
  if (doubtful) sections.doubtful = doubtful;
  if (predictedLineup) sections.predictedLineup = predictedLineup;
  if (predictedSubstitutes) sections.predictedSubstitutes = predictedSubstitutes;

  return { teamName, sections };
}

function resolveProfilePath(profileRoot, suppliedPath) {
  const profilePath = path.resolve(profileRoot, suppliedPath);
  const relativePath = path.relative(profileRoot, profilePath);
  if (!relativePath || relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
    throw new Error(`画像路径必须位于当前赛事的 teamProfile 目录下：${suppliedPath}`);
  }
  if (!fs.statSync(profilePath).isFile()) throw new Error(`画像路径不是文件：${profilePath}`);
  return profilePath;
}

function relativeProfilePath(profileRoot, profilePath) {
  return path.relative(profileRoot, profilePath).split(path.sep).join('/');
}

function createTeamRecord(teamName, profilePath, profileRoot) {
  return {
    name: teamName,
    profile: relativeProfilePath(profileRoot, profilePath),
    sections: null,
  };
}

function validateExistingReport(report, expected) {
  if (
    report.leagueSlug !== expected.leagueSlug ||
    report.season !== expected.season ||
    report.round !== expected.round ||
    (report.matchId !== undefined && report.matchId !== expected.matchId) ||
    report.homeTeam.name !== expected.homeTeam.name ||
    report.awayTeam.name !== expected.awayTeam.name
  ) {
    throw new Error('已有 JSON 的赛事、轮次或主客队与本次参数不一致');
  }
}

function renderSection(lines, title, sections, sectionNames) {
  const content = sections ? sectionNames.map((name) => sections[name]).filter(Boolean).join('\n\n') : '';
  lines.push(`## ${title}`, '');
  if (content) lines.push(content);
  lines.push('');
}

function renderInjuries(lines, title, team) {
  // 批量更新画像时已合并伤停和伤疑，报告只保留球员明细。
  lines.push(`## ${title}`);
  for (const section of [team.sections.injury, team.sections.doubtful]) {
    if (section) lines.push(...section.split(/\r?\n/).slice(1).filter(Boolean));
  }
  lines.push('');
}

function renderPrediction(lines, title, sections) {
  renderSection(lines, title, sections, ['predictedLineup', 'predictedSubstitutes']);
  // 画像按球员分行，人数只统计标题下的非空明细。
  for (const [label, section] of [['伤停', sections.injury], ['伤疑', sections.doubtful]]) {
    if (!section) continue;
    const players = section.split(/\r?\n/).slice(1).filter((line) => line.trim());
    if (players.length) lines.push(`### ${label}（${players.length}人）：`, ...players, '');
  }
}

function renderMarkdown(report) {
  const isCup = typeof report.round === 'string' && /^G\d+[A-Z]*$/.test(report.round);
  const lines = [];
  if (report.time !== undefined) {
    lines.push(
      '## 比赛基本信息', '',
      `- ${isCup ? '赛事' : '联赛'}：${report.leagueName}`,
      `- leagueSlug：${report.leagueSlug}`,
      `- ${isCup ? '阶段' : '轮次'}：${report.round}`,
      `- 开球时间（北京时间）：${report.time}`,
      `- 主队：${report.homeTeam.name}`,
      ...(report.homeTeam.serial === undefined ? [] : [`- 主队 serial：${report.homeTeam.serial}`]),
      `- 客队：${report.awayTeam.name}`,
      ...(report.awayTeam.serial === undefined ? [] : [`- 客队 serial：${report.awayTeam.serial}`]),
      `- 体育场：${report.stadium === undefined ? '未获取' : report.stadium}`,
      `- 天气：${report.weather === undefined ? '未获取' : report.weather}`, '',
    );
  }
  require('../memory/report').renderMemory(lines, report);
  renderSection(lines, '主队大名单', report.homeTeam.sections, ['roster']);
  renderSection(lines, '客队大名单', report.awayTeam.sections, ['roster']);
  renderInjuries(lines, '主队伤病', report.homeTeam);
  renderInjuries(lines, '客队伤病', report.awayTeam);
  renderPrediction(lines, '主队预测首发', report.homeTeam.sections);
  renderPrediction(lines, '客队预测首发', report.awayTeam.sections);
  if (report.actualLineups) {
    const { home, away } = report.actualLineups;
    renderSection(lines, '主队实际首发', home, ['lineup', 'substitutes']);
    renderSection(lines, '客队实际首发', away, ['lineup', 'substitutes']);
    lines.push('## 实际阵容与预测阵容对比', '', '### 主队', '', home.summary, '', '### 客队', '', away.summary, '');
  }
  renderAsianOdds(lines, report.asianOdds);
  if (report.overUnder) lines.push(renderOverUnder(report), '');
  renderOneXTwoOdds(lines, report.oneXTwoOdds);
  renderMarketRankings(lines, report.marketRankings);
  renderLeaguePointsRanking(lines, report.homeTeam, report.awayTeam, isCup);
  if (isCup) {
    renderCupDomesticLeague(lines, report.homeTeam, report.awayTeam);
  } else {
    renderBlackHorseIndexes(lines, report.homeTeam, report.awayTeam);
    renderSameTierOpponents(lines, report.homeTeam, report.awayTeam);
    renderLeagueBroadStrengthRanking(lines, report.leagueBroadStrengthRanking);
    renderTeamOverview(lines, '主队概览', report.homeTeam);
    renderTeamOverview(lines, '客队概览', report.awayTeam);
  }
  renderMatchStatistics(lines, report.matchStatistics);
  const comparisonTeams = [report.homeTeam, report.awayTeam].filter((team) =>
    team.playerComparison?.length && (!isCup || team.playerComparisonSource));
  renderPlayerComparisons(lines, report.homeTeam, comparisonTeams);
  if ((!isCup || comparisonTeams.length === 2) && report.lineupMatchups?.length) {
    lines.push('## 接下来是双方对位的比拼', '');
    for (const { title, home, away } of report.lineupMatchups) {
      lines.push([title, ...home, 'vs', ...away].join('  \n'), '');
    }
  }
  return `${lines.join('\n').trimEnd()}\n`;
}

function renderCupDomesticLeague(lines, homeTeam, awayTeam) {
  const sections = [
    ['points', '国内联赛积分排名'],
    ['blackHorse', '国内联赛黑马指数'],
    ['sameTierOpponents', '国内联赛同档次对手'],
    ['broadStrength', '国内联赛广实'],
    ['teamOverview', '国内联赛球队概览'],
  ];
  for (const [key, title] of sections) {
    const sides = [['主队', homeTeam], ['客队', awayTeam]].filter(([, team]) => team.domesticLeague?.[key]);
    if (sides.length === 0) continue;
    lines.push(`## ${title}`, '');
    for (const [side, team] of sides) {
      const entry = team.domesticLeague[key];
      lines.push(`### ${side} · ${team.name}`, '');
      if (entry.source) lines.push(`来源：${entry.source.name} · ${entry.source.season}`, '');
      if (entry.missing) {
        lines.push(`缺失：${entry.missing}`, '');
        continue;
      }
      if (key === 'sameTierOpponents') {
        renderSameTierComparison(lines, team.name, entry.data);
      } else if (key === 'broadStrength') {
        const { rank, score, tier } = entry.data;
        lines.push(`广实排名第${rank}，广实分 ${score}，${tier}。`, '');
      } else {
        lines.push(entry.data, '');
      }
    }
  }
}

function renderTeamOverview(lines, title, team) {
  if (team.teamOverview === undefined) return;
  if (typeof team.teamOverview !== 'string' || !team.teamOverview.trim()) {
    throw new Error(`报告中的 ${team.name} 球队概览格式无效`);
  }

  lines.push(`## ${title}`, '', team.teamOverview, '');
}

function renderMarketRankings(lines, marketRankings) {
  if (!marketRankings) return;

  lines.push('## 亚盘盘路榜：', '');
  for (const team of [marketRankings.homeTeam, marketRankings.awayTeam]) {
    const { total, home, away } = team.asianHandicap;
    lines.push(
      `${team.name}: 总盘净${total.net}，赢盘率${total.winRate}%，排第${total.rank}；` +
      `主场净${home.net}，赢盘率${home.winRate}%，排第${home.rank}；` +
      `客场净${away.net}，赢盘率${away.winRate}%，排第${away.rank}`,
      ''
    );
  }

  lines.push('', '## 大小盘路榜：', '');
  for (const team of [marketRankings.homeTeam, marketRankings.awayTeam]) {
    const { total, home, away } = team.overUnder;
    lines.push(
      `${team.name}: 总盘大球率${total.overRate}%，排第${total.rank}；` +
      `主场大球率${home.overRate}%，排第${home.rank}；` +
      `客场大球率${away.overRate}%，排第${away.rank}`,
      ''
    );
  }
  lines.push('');
}

function formatMatchStatistics(data) {
  const lines = [];
  function matches(title, rows) {
    lines.push(title);
    for (const row of rows.slice(0, 10)) {
      lines.push(`${row.date} ${row.league} ${row.homeTeam} ${row.score} ${row.awayTeam} ${row.handicapDisplay} ${row.totalDisplay}`.trim());
    }
    lines.push('');
  }
  matches('对赛往绩（盘路按本场主队视角）', data.headToHead);
  matches(`主队近期战绩（${data.pageHomeTeam}，盘路按该队视角）`, data.homeTeamMatches);
  matches(`客队近期战绩（${data.pageAwayTeam}，盘路按该队视角）`, data.awayTeamMatches);
  lines.push('未来比赛');
  for (const [side, name] of [['home', data.pageHomeTeam], ['away', data.pageAwayTeam]]) {
    lines.push(name);
    for (const row of data.futureMatches[side].slice(0, 5)) {
      lines.push(`${row.dateLine} ${row.league} ${row.teams} ${row.interval}`);
    }
  }
  return lines.join('\n');
}

function renderMatchStatistics(lines, statistics) {
  if (!statistics) return;

  lines.push('## 比赛统计', '', '```text', formatMatchStatistics(statistics), '```', '');
}

function renderLeaguePointsRanking(lines, homeTeam, awayTeam, isCup) {
  const teams = [homeTeam, awayTeam].filter((team) => team.leaguePointsRanking &&
    (!isCup || Array.isArray(team.leaguePointsRankingStages) && team.leaguePointsRankingStages.length > 0));
  if (teams.length === 0) return;

  const headers = ['类型', '赛', '胜', '平', '负', '得', '失', '积分', '排名', '胜率'];
  lines.push(isCup ? '## 杯赛积分比较榜（联赛阶段）' : '## 联赛积分排名', '');
  for (const team of teams) {
    if (!Array.isArray(team.leaguePointsRanking) || team.leaguePointsRanking.length !== 3) {
      throw new Error(`报告中的 ${team.name} 联赛积分排名格式无效`);
    }

    lines.push(`### ${team.name}`, '');
    if (isCup) lines.push(`统计阶段：${team.leaguePointsRankingStages.join('、')}`, '');
    lines.push(
      `| ${headers.join(' | ')} |`,
      `| ${headers.map(() => '---').join(' | ')} |`
    );
    for (const record of team.leaguePointsRanking) {
      lines.push(
        `| ${record.label} | ${record.played} | ${record.won} | ${record.drawn} | ${record.lost} | ` +
        `${record.goalsFor} | ${record.goalsAgainst} | ${record.points} | ${record.rank} | ${record.winRate} |`
      );
    }
    lines.push('');
  }
}

function formatBlackHorseCell(value, column) {
  if (value === null) return '缺失';
  if (column === '全季预期积分') return Number.isInteger(value) ? String(value) : value.toFixed(1);
  if (column === '当前预期积分') return value.toFixed(2);
  if (column === '黑马指数') return `${value >= 0 ? '+' : ''}${(value * 100).toFixed(1)}%`;
  return String(value);
}

function renderPlayerComparisons(lines, homeTeam, teams) {
  if (!teams.length) return;

  lines.push('## 同位置球员对比', '');
  for (const team of teams) {
    const side = team === homeTeam ? '主队' : '客队';
    lines.push(`### ${side}（${team.name}）`, '');
    if (team.playerComparisonSource) {
      const { league, season } = team.playerComparisonSource;
      lines.push(`国内联赛来源：${league} ${season}`, '');
    }
    for (const { title, players } of team.playerComparison) {
      lines.push(`${title}：  `);
      for (const { detail, total, appearances } of players) {
        if (total === null) lines.push(`${detail}，暂无数据  `);
        else lines.push(`${detail}，${total}次，场均${(total / appearances).toFixed(2)}次  `);
      }
      lines.push('');
    }
  }
}

function renderBlackHorseIndexes(lines, homeTeam, awayTeam) {
  const teams = [homeTeam, awayTeam].filter((team) => team.blackHorseIndex);
  if (teams.length === 0) return;

  lines.push('## 联赛黑马指数', '');
  for (const team of teams) {
    const index = team.blackHorseIndex;
    if (
      index.title !== '黑马指数' ||
      !Array.isArray(index.columns) ||
      index.columns.length !== BLACK_HORSE_COLUMNS.length ||
      index.columns.some((column, position) => column !== BLACK_HORSE_COLUMNS[position]) ||
      !index.row ||
      index.row['球队'] !== team.name ||
      !Number.isInteger(index.row['黑马指数排名']) ||
      !Number.isInteger(index.row['已赛']) ||
      !Number.isInteger(index.row['实际积分']) ||
      typeof index.row['全季预期积分'] !== 'number' ||
      !Number.isFinite(index.row['全季预期积分']) ||
      typeof index.row['当前预期积分'] !== 'number' ||
      !Number.isFinite(index.row['当前预期积分']) ||
      (index.row['黑马指数'] !== null && (typeof index.row['黑马指数'] !== 'number' || !Number.isFinite(index.row['黑马指数'])))
    ) {
      throw new Error(`报告中的 ${team.name} 黑马指数格式无效`);
    }

    lines.push(
      `### ${team.name}`,
      '',
      `| ${index.columns.join(' | ')} |`,
      `| ${index.columns.map(() => '---').join(' | ')} |`,
      `| ${index.columns.map((column) => formatBlackHorseCell(index.row[column], column)).join(' | ')} |`,
      ''
    );
  }
}

function renderSameTierOpponents(lines, homeTeam, awayTeam) {
  const teams = [homeTeam, awayTeam].filter((team) => team.sameTierOpponents);
  if (teams.length === 0) return;

  lines.push('## 本赛季同档次对手较量', '');
  for (const team of teams) {
    lines.push(`### ${team.name}`, '');
    renderSameTierComparison(lines, team.name, team.sameTierOpponents);
  }
}

function renderSameTierComparison(lines, teamName, comparison) {
  if (
    !comparison ||
    comparison.bookmaker !== '澳彩' ||
    !comparison.initialHandicap ||
    typeof comparison.initialHandicap.label !== 'string' ||
    !comparison.initialHandicap.label.trim() ||
    typeof comparison.initialHandicap.line !== 'number' ||
    !Number.isFinite(comparison.initialHandicap.line) ||
    !Number.isSafeInteger(comparison.initialHandicap.line * 4) ||
    (comparison.historicalLineSource !== undefined && typeof comparison.historicalLineSource !== 'string') ||
    !['主场', '客场'].includes(comparison.venue) ||
    !Array.isArray(comparison.matches)
  ) {
    throw new Error(`报告中的 ${teamName} 本赛季同档次对手较量格式无效`);
  }

  lines.push(
    `澳彩亚盘初盘：${comparison.initialHandicap.label}（${comparison.initialHandicap.line}）；本场${comparison.venue}。`,
    ''
  );
  if (comparison.historicalLineSource) {
    lines.push(`历史比赛按 ${comparison.historicalLineSource} 同盘口、同主客及开球前已完赛条件筛选。`, '');
  }
  if (comparison.matches.length === 0) {
    lines.push('无符合条件的已完赛比赛。', '');
    return;
  }

  for (const match of comparison.matches) {
    if (
      !Number.isInteger(match.round) ||
      match.round < 1 ||
      typeof match.opponent !== 'string' ||
      typeof match.score !== 'string' ||
      !/^\d+-\d+$/.test(match.score) ||
      !['赢盘', '赢半', '走盘', '输半', '输盘'].includes(match.outcome)
    ) {
      throw new Error(`报告中的 ${teamName} 同档次比赛明细格式无效`);
    }
    lines.push(`第${match.round}轮 ${match.opponent} ${match.score}（主队在前） ${match.outcome}。`);
  }
  lines.push('');
}

function renderLeagueBroadStrengthRanking(lines, ranking) {
  if (!ranking) return;
  if (ranking.title !== '联赛广实排行榜' || !Array.isArray(ranking.tiers) || ranking.tiers.length < 1 || ranking.tiers.length > BROAD_TIER_NAMES.length) {
    throw new Error('报告中的联赛广实排行榜格式无效');
  }

  lines.push('## 联赛广实排行榜', '');
  ranking.tiers.forEach((tier, index) => {
    if (tier.name !== BROAD_TIER_NAMES[index] || !Array.isArray(tier.teams) || tier.teams.length === 0) {
      throw new Error('报告中的联赛广实排行榜档次格式无效');
    }
    for (const team of tier.teams) {
      if (typeof team.name !== 'string' || !team.name.trim() || typeof team.score !== 'number' || !Number.isFinite(team.score)) {
        throw new Error('报告中的联赛广实排行榜球队格式无效');
      }
    }
    lines.push(`${tier.name}：${tier.teams.map((team) => `${team.name}（${team.score.toFixed(2)}）`).join('、')}`, '');
  });
}

function renderAsianOdds(lines, asianOdds) {
  if (!asianOdds) return;
  lines.push(
    '## 亚盘',
    '',
    '| 公司 | 初 | 即 |',
    '| --- | --- | --- |'
  );
  for (const company of asianOdds.companies) {
    const initial = `${company.initial.homeWater} ${company.initial.handicap} ${company.initial.awayWater}`;
    const current = `${company.current.homeWater} ${company.current.handicap} ${company.current.awayWater}`;
    lines.push(`| ${company.name} | ${initial} | ${current} |`);
  }
  if (asianOdds.crownAnalysis) lines.push('', asianOdds.crownAnalysis);
  lines.push('');
}

function formatOverUnderQuote(quote, rowFound) {
  if (!quote) {
    if (!rowFound) return '缺项（公司数据缺失）';
    return '缺项（盘口组缺失）';
  }

  return [quote.bigWater, quote.handicap, quote.smallWater]
    .map((value) => value === null ? '缺项' : value)
    .join(' ');
}

function renderOverUnder(report) {
  const odds = report.overUnder;
  if (!odds || !Array.isArray(odds.companies)) throw new Error('JSON 缺少大小球报告数据');

  const lines = [
    '## 大小球',
    '',
    '| 公司 | 初（大球水位 盘口 小球水位） | 即（大球水位 盘口 小球水位） |',
    '| --- | --- | --- |',
  ];
  for (const company of odds.companies) {
    lines.push(`| ${company.name} | ${formatOverUnderQuote(company.initial, company.rowFound)} | ${formatOverUnderQuote(company.current, company.rowFound)} |`);
  }
  if (odds.missingItems.length > 0) lines.push('', `缺项：${odds.missingItems.join('、')}`);
  lines.push('', `Crown盘口分析：${odds.crownAnalysis.summary}`);
  return lines.join('\n');
}

function renderOneXTwoOdds(lines, oneXTwoOdds) {
  if (!oneXTwoOdds) return;
  lines.push(
    '## 胜平负',
    '',
    '| 公司 | 盘次 | 变化时间 | 主胜 | 平局 | 客胜 | 主胜凯利 | 平局凯利 | 客胜凯利 |',
    '| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |'
  );
  for (const company of oneXTwoOdds.companies) {
    for (const [phase, label] of [['initial', '初盘'], ['current', '即时盘']]) {
      const record = company[phase];
      const values = [record.time, record.homeOdds, record.drawOdds, record.awayOdds,
        record.homeKelly, record.drawKelly, record.awayKelly].map(escapeMarkdownCell);
      lines.push(`| ${escapeMarkdownCell(company.name)} | ${label} | ${values[0]} | ${values[1]} | ${values[2]} | ${values[3]} | ${values[4]} | ${values[5]} | ${values[6]} |`);
    }
  }
  if (oneXTwoOdds.issues.length) {
    lines.push('', '**抓取问题**', '');
    for (const issue of oneXTwoOdds.issues) {
      lines.push(`- 公司 ${escapeMarkdownCell(issue.companyId)}：${escapeMarkdownCell(issue.message)}`);
    }
  }
  lines.push('');
}

function escapeMarkdownCell(value) {
  return String(value).replace(/\r?\n/g, ' ').replace(/\|/g, '\\|');
}

function withReportLock(jsonPath, callback) {
  const lockPath = `${jsonPath}.lock`;
  const lockDescriptor = fs.openSync(lockPath, 'wx');
  try {
    return callback();
  } finally {
    fs.closeSync(lockDescriptor);
    fs.unlinkSync(lockPath);
  }
}

function writeReportFiles(jsonPath, markdownPath, report) {
  const jsonTempPath = `${jsonPath}.${process.pid}.tmp`;
  fs.writeFileSync(jsonTempPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  fs.renameSync(jsonTempPath, jsonPath);
  // 每次都从落盘 JSON 完整重建 Markdown，避免旧内容重复累积。
  const savedReport = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  const markdown = renderMarkdown(savedReport);
  fs.writeFileSync(markdownPath, '', 'utf8');
  fs.writeFileSync(markdownPath, markdown, 'utf8');
  require('../memory/report').personalFiles({ jsonPath, markdownPath }, report, renderMarkdown);
}

function rebuildMarkdownFromJson(jsonPath, markdownPath) {
  if (!fs.existsSync(jsonPath)) throw new Error(`主报告 JSON 不存在：${jsonPath}`);
  withReportLock(jsonPath, () => {
    const report = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    const markdown = renderMarkdown(report);
    fs.writeFileSync(markdownPath, '', 'utf8');
    fs.writeFileSync(markdownPath, markdown, 'utf8');
    require('../memory/report').personalFiles({ jsonPath, markdownPath }, report, renderMarkdown);
  });
}

function writeReport(options) {
  const league = config.cups[config.activeCupKey];
  if (!league) throw new Error(`未知赛事：${config.activeCupKey}`);
  if (!/^(?:\d{2}-\d{2}|\d{4})$/.test(options.season)) throw new Error(`赛季格式无效：${options.season}`);
  const roundPattern = league.type === 'cup' ? /^G\d+[A-Z]*$/ : /^\d+$/;
  if (!roundPattern.test(options.round)) throw new Error(`轮次格式无效：${options.round}`);
  if (!/^[1-9]\d*$/.test(options['match-id'])) throw new Error(`球探比赛 ID 无效：${options['match-id']}`);
  if (options.reportFileMatchId !== undefined && options.reportFileMatchId !== options['match-id']) {
    throw new Error('报告文件名中的比赛 ID 与本场比赛不一致');
  }
  if (options.asianOdds && options.asianOdds.matchId !== options['match-id']) throw new Error('亚盘数据与本场比赛 ID 不一致');
  if (!['home', 'away', 'both'].includes(options.update)) {
    throw new Error(`--update 只接受 home、away 或 both：${options.update}`);
  }

  const leagueRoot = config.paths.cupAnalyzer;
  const profileRoot = path.resolve(leagueRoot, 'teamProfile');
  const homePath = resolveProfilePath(profileRoot, options['home-profile']);
  const awayPath = resolveProfilePath(profileRoot, options['away-profile']);
  const homeMarkdown = fs.readFileSync(homePath, 'utf8');
  const awayMarkdown = fs.readFileSync(awayPath, 'utf8');
  const homeProfile = extractTeamSections(homeMarkdown, homePath);
  const awayProfile = extractTeamSections(awayMarkdown, awayPath);
  if (homeProfile.teamName === awayProfile.teamName) throw new Error('主队与客队画像指向同一支球队');

  const { directory, jsonPath, markdownPath } = reportPaths(leagueRoot, options.season, options.round,
    homeProfile.teamName, awayProfile.teamName, options.reportFileMatchId);
  fs.mkdirSync(directory, { recursive: true });

  const expected = {
    leagueSlug: config.activeCupKey,
    season: options.season,
    round: league.type === 'cup' ? options.round : Number(options.round),
    matchId: options['match-id'],
    homeTeam: createTeamRecord(homeProfile.teamName, homePath, profileRoot),
    awayTeam: createTeamRecord(awayProfile.teamName, awayPath, profileRoot),
  };
  let report = expected;
  if (fs.existsSync(jsonPath)) {
    report = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    validateExistingReport(report, expected);
  }

  // 主客队共用一个互斥锁，避免并发更新时丢失另一队的 JSON 内容。
  const lockPath = `${jsonPath}.lock`;
  const lockDescriptor = fs.openSync(lockPath, 'wx');
  try {
    if (fs.existsSync(jsonPath)) {
      report = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
      validateExistingReport(report, expected);
    }

    report.leagueSlug = expected.leagueSlug;
    report.season = expected.season;
    report.round = expected.round;
    report.matchId = expected.matchId;
    report.homeTeam.name = expected.homeTeam.name;
    report.homeTeam.profile = expected.homeTeam.profile;
    report.awayTeam.name = expected.awayTeam.name;
    report.awayTeam.profile = expected.awayTeam.profile;

    if (options.matchDetails) {
      const { leagueName, time, homeId, awayId, stadium, weather, dongqiudiMatchId, homeInjuries, awayInjuries } = options.matchDetails;
      if (options.footballMemory) report.footballMemory = options.footballMemory;
      report.leagueName = leagueName;
      report.time = time;
      report.stadium = stadium;
      report.weather = weather;
      report.dongqiudiMatchId = dongqiudiMatchId;
      report.homeTeam.id = homeId;
      report.awayTeam.id = awayId;
      // 赛程中的主客队 ID 即球队 serial，保留 id 供已有脚本使用。
      report.homeTeam.serial = homeId;
      report.awayTeam.serial = awayId;
      report.homeTeam.injuries = homeInjuries;
      report.awayTeam.injuries = awayInjuries;
    }

    if (options.update === 'home' || options.update === 'both') report.homeTeam.sections = homeProfile.sections;
    if (options.update === 'away' || options.update === 'both') report.awayTeam.sections = awayProfile.sections;
    if (options.asianOdds) report.asianOdds = options.asianOdds;

    report.schemaVersion = 2;
    writeReportFiles(jsonPath, markdownPath, report);
  } finally {
    fs.closeSync(lockDescriptor);
    fs.unlinkSync(lockPath);
  }

  console.log(`已生成赛前报告：${markdownPath}`);
  console.log(`排版数据：${jsonPath}`);
  return { jsonPath, markdownPath };
}

function writeAsianOddsReport(options) {
  const league = config.cups[options.leagueSlug];
  if (!league) throw new Error(`未知赛事：${options.leagueSlug}`);
  if (!/^(?:\d{2}-\d{2}|\d{4})$/.test(options.season)) throw new Error(`赛季格式无效：${options.season}`);
  const roundPattern = league.type === 'cup' ? /^G\d+[A-Z]*$/ : /^\d+$/;
  if (!roundPattern.test(options.round)) throw new Error(`轮次格式无效：${options.round}`);
  if (!/^[1-9]\d*$/.test(options['match-id'])) throw new Error(`球探比赛 ID 无效：${options['match-id']}`);
  if (!options.asianOdds || options.asianOdds.matchId !== options['match-id']) throw new Error('缺少与本场比赛 ID 一致的亚盘数据');
  if (options.reportFileMatchId !== undefined && options.reportFileMatchId !== options['match-id']) {
    throw new Error('报告文件名中的比赛 ID 与本场比赛不一致');
  }

  const leagueRoot = league.paths.cupAnalyzer;
  const profileRoot = path.resolve(leagueRoot, 'teamProfile');
  const homePath = resolveProfilePath(profileRoot, options['home-profile']);
  const awayPath = resolveProfilePath(profileRoot, options['away-profile']);
  const homeTeamName = readProfileHeading(fs.readFileSync(homePath, 'utf8'), homePath);
  const awayTeamName = readProfileHeading(fs.readFileSync(awayPath, 'utf8'), awayPath);
  if (homeTeamName === awayTeamName) throw new Error('主队与客队画像指向同一支球队');

  const { jsonPath, markdownPath } = reportPaths(leagueRoot, options.season, options.round, homeTeamName, awayTeamName, options.reportFileMatchId);
  const expected = {
    leagueSlug: options.leagueSlug,
    season: options.season,
    round: league.type === 'cup' ? options.round : Number(options.round),
    matchId: options['match-id'],
    homeTeam: { name: homeTeamName },
    awayTeam: { name: awayTeamName },
  };

  withReportLock(jsonPath, () => {
    if (!fs.existsSync(jsonPath)) throw new Error(`主报告 JSON 不存在：${jsonPath}`);
    const report = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    validateExistingReport(report, expected);
    report.matchId = expected.matchId;
    report.asianOdds = options.asianOdds;
    report.schemaVersion = 2;
    writeReportFiles(jsonPath, markdownPath, report);
  });

  return { jsonPath, markdownPath };
}

function writeOneXTwoOddsReport(options) {
  const league = config.cups[options.leagueSlug];
  if (!league || options.leagueSlug !== config.activeCupKey) {
    throw new Error(`当前赛事配置与目标赛事不一致：${options.leagueSlug}`);
  }
  if (!/^(?:\d{2}-\d{2}|\d{4})$/.test(options.season)) throw new Error(`赛季格式无效：${options.season}`);
  const roundPattern = league.type === 'cup' ? /^G\d+[A-Z]*$/ : /^\d+$/;
  if (!roundPattern.test(options.round)) throw new Error(`轮次格式无效：${options.round}`);
  if (!/^[1-9]\d*$/.test(options.matchId)) throw new Error(`球探比赛 ID 无效：${options.matchId}`);
  if (options.reportFileMatchId !== undefined && options.reportFileMatchId !== options.matchId) {
    throw new Error('报告文件名中的比赛 ID 与本场比赛不一致');
  }
  if (!options.oneXTwoOdds || !Array.isArray(options.oneXTwoOdds.companies) ||
      !Array.isArray(options.oneXTwoOdds.issues)) {
    throw new Error('胜平负数据结构无效');
  }

  const { directory, jsonPath, markdownPath } = reportPaths(league.paths.cupAnalyzer, options.season,
    options.round, options.home, options.away, options.reportFileMatchId);
  fs.mkdirSync(directory, { recursive: true });
  const expected = {
    leagueSlug: options.leagueSlug,
    season: options.season,
    round: league.type === 'cup' ? options.round : Number(options.round),
    matchId: options.matchId,
    homeTeam: { name: options.home },
    awayTeam: { name: options.away },
  };
  withReportLock(jsonPath, () => {
    let report = expected;
    if (fs.existsSync(jsonPath)) {
      report = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
      validateExistingReport(report, expected);
    }
    report.leagueSlug = expected.leagueSlug;
    report.season = expected.season;
    report.round = expected.round;
    report.matchId = expected.matchId;
    report.homeTeam.name = expected.homeTeam.name;
    report.awayTeam.name = expected.awayTeam.name;
    report.oneXTwoOdds = options.oneXTwoOdds;
    report.schemaVersion = 2;
    writeReportFiles(jsonPath, markdownPath, report);
  });

  console.log(`已生成胜平负报告：${markdownPath}`);
  console.log(`排版数据：${jsonPath}`);
  return { jsonPath, markdownPath };
}

function printUsage() {
  console.log(
    '用法：npx cross-env CUP_ANALYZER_CUP=<赛事> node processors/preMatchReportGenerator.js --team <球队序号> --time "<北京时间 YYYY-MM-DD HH:mm:ss>"'
  );
}

async function generateMatchReport(match) {
  const { league, schedule, homeId, awayId } = match;
  const profileRoot = path.resolve(league.paths.cupAnalyzer, 'teamProfile');
  const homeProfile = profilePath(league, schedule, homeId);
  const awayProfile = profilePath(league, schedule, awayId);
  const homeMarkdown = fs.readFileSync(resolveProfilePath(profileRoot, homeProfile), 'utf8');
  const awayMarkdown = fs.readFileSync(resolveProfilePath(profileRoot, awayProfile), 'utf8');
  const matchDetails = { leagueName: league.chineseName, time: match.matchTime, homeId, awayId };
  try {
    const data = await fetchDongqiudiMatchReport(match, homeMarkdown, awayMarkdown);
    matchDetails.dongqiudiMatchId = data.matchId;
    matchDetails.stadium = data.stadium;
    matchDetails.weather = data.weather;
    matchDetails.homeInjuries = data.homeInjuries;
    matchDetails.awayInjuries = data.awayInjuries;
    for (const issue of data.issues) console.warn(`懂球帝赛前数据缺失：${issue}`);
  } catch (error) {
    // 接口失败仍生成赛前报告，JSON 保留伤停数据缺失状态。
    console.warn(`懂球帝赛前数据未获取：${error.cause?.code ?? error.message}`);
  }

  return writeReport({
    season: match.season,
    round: match.roundSerial,
    'match-id': String(match.matchId),
    reportFileMatchId: match.reportFileMatchId,
    'home-profile': homeProfile,
    'away-profile': awayProfile,
    update: 'both',
    matchDetails,
    footballMemory: await require('../memory/report').analyzeMatch(match),
  });
}

if (require.main === module) {
  (async () => {
    const options = parseArgs(process.argv.slice(2));
    if (options.help) {
      printUsage();
      return;
    }
    for (const name of ['team', 'time']) {
      if (!options[name]) throw new Error(`缺少必需参数：--${name}`);
    }
    const match = resolveMatchInCompetition(config.activeCupKey, options.team, options.time);
    // 轮次由本地赛程确定，联赛使用数字轮次，杯赛使用 G 阶段键。
    await generateMatchReport(match);
  })().catch((error) => {
    console.error(`生成赛前报告失败：${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = {
  extractTeamSections,
  formatMatchStatistics,
  generateMatchReport,
  parseArgs,
  readProfileHeading,
  rebuildMarkdownFromJson,
  renderAsianOdds,
  renderMarkdown,
  renderMarketRankings,
  renderMatchStatistics,
  renderLeaguePointsRanking,
  renderBlackHorseIndexes,
  renderSameTierOpponents,
  renderLeagueBroadStrengthRanking,
  renderOverUnder,
  writeOneXTwoOddsReport,
  writeAsianOddsReport,
  writeReport,
  withReportLock,
  validateExistingReport,
};
