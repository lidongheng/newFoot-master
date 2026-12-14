const fs = require('fs');
const path = require('path');

const config = require('../config');

const SECTION_HEADINGS = {
  roster: /^###\s*阵型[：:].*$/,
  predictedLineup: /^###\s*预测首发.*$/,
  predictedSubstitutes: /^###\s*预测替补.*$/,
  injury: /^###\s*伤停\s*$/,
  doubtful: /^###\s*伤疑\s*$/,
};

function parseArgs(argv) {
  const options = {};
  const allowed = new Set(['season', 'round', 'match-id', 'home-profile', 'away-profile', 'update']);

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

function renderMarkdown(report) {
  const lines = [];
  renderSection(lines, '主队大名单', report.homeTeam.sections, ['roster']);
  renderSection(lines, '客队大名单', report.awayTeam.sections, ['roster']);
  renderSection(lines, '主队伤病', report.homeTeam.sections, ['injury', 'doubtful']);
  renderSection(lines, '客队伤病', report.awayTeam.sections, ['injury', 'doubtful']);
  const predictionSections = ['predictedLineup', 'predictedSubstitutes', 'injury', 'doubtful'];
  renderSection(lines, '主队预测首发', report.homeTeam.sections, predictionSections);
  renderSection(lines, '客队预测首发', report.awayTeam.sections, predictionSections);
  renderAsianOdds(lines, report.asianOdds);
  renderOneXTwoOdds(lines, report.oneXTwoOdds);
  return `${lines.join('\n').trimEnd()}\n`;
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

function reportPaths(leagueRoot, season, round, homeTeamName, awayTeamName) {
  const outputDirectory = path.join(leagueRoot, 'report', season, `round-${round}`);
  const baseName = `${homeTeamName}vs${awayTeamName}`;
  fs.mkdirSync(outputDirectory, { recursive: true });
  return {
    jsonPath: path.join(outputDirectory, `${baseName}.json`),
    markdownPath: path.join(outputDirectory, `${baseName}.md`),
  };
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
}

function rebuildMarkdownFromJson(jsonPath, markdownPath) {
  if (!fs.existsSync(jsonPath)) throw new Error(`主报告 JSON 不存在：${jsonPath}`);
  withReportLock(jsonPath, () => {
    const report = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    const markdown = renderMarkdown(report);
    fs.writeFileSync(markdownPath, '', 'utf8');
    fs.writeFileSync(markdownPath, markdown, 'utf8');
  });
}

function writeReport(options) {
  if (!config.cups[config.activeCupKey]) throw new Error(`未知赛事：${config.activeCupKey}`);
  if (!/^(?:\d{2}-\d{2}|\d{4})$/.test(options.season)) throw new Error(`赛季格式无效：${options.season}`);
  if (!/^\d+$/.test(options.round)) throw new Error(`轮次格式无效：${options.round}`);
  if (!/^[1-9]\d*$/.test(options['match-id'])) throw new Error(`球探比赛 ID 无效：${options['match-id']}`);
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

  const { jsonPath, markdownPath } = reportPaths(leagueRoot, options.season, options.round, homeProfile.teamName, awayProfile.teamName);

  const expected = {
    leagueSlug: config.activeCupKey,
    season: options.season,
    round: Number(options.round),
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
  if (!league || league.type !== 'league') throw new Error(`未知联赛：${options.leagueSlug}`);
  if (!/^(?:\d{2}-\d{2}|\d{4})$/.test(options.season)) throw new Error(`赛季格式无效：${options.season}`);
  if (!/^\d+$/.test(options.round)) throw new Error(`轮次格式无效：${options.round}`);
  if (!/^[1-9]\d*$/.test(options['match-id'])) throw new Error(`球探比赛 ID 无效：${options['match-id']}`);
  if (!options.asianOdds || options.asianOdds.matchId !== options['match-id']) throw new Error('缺少与本场比赛 ID 一致的亚盘数据');

  const leagueRoot = league.paths.cupAnalyzer;
  const profileRoot = path.resolve(leagueRoot, 'teamProfile');
  const homePath = resolveProfilePath(profileRoot, options['home-profile']);
  const awayPath = resolveProfilePath(profileRoot, options['away-profile']);
  const homeTeamName = readProfileHeading(fs.readFileSync(homePath, 'utf8'), homePath);
  const awayTeamName = readProfileHeading(fs.readFileSync(awayPath, 'utf8'), awayPath);
  if (homeTeamName === awayTeamName) throw new Error('主队与客队画像指向同一支球队');

  const { jsonPath, markdownPath } = reportPaths(leagueRoot, options.season, options.round, homeTeamName, awayTeamName);
  const expected = {
    leagueSlug: options.leagueSlug,
    season: options.season,
    round: Number(options.round),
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
  if (!league || league.type !== 'league' || options.leagueSlug !== config.activeCupKey) {
    throw new Error(`当前赛事配置与目标赛事不一致：${options.leagueSlug}`);
  }
  if (!/^(?:\d{2}-\d{2}|\d{4})$/.test(options.season)) throw new Error(`赛季格式无效：${options.season}`);
  if (!/^\d+$/.test(options.round)) throw new Error(`轮次格式无效：${options.round}`);
  if (!/^[1-9]\d*$/.test(options.matchId)) throw new Error(`球探比赛 ID 无效：${options.matchId}`);
  if (!options.oneXTwoOdds || !Array.isArray(options.oneXTwoOdds.companies) ||
      !Array.isArray(options.oneXTwoOdds.issues)) {
    throw new Error('胜平负数据结构无效');
  }

  const { jsonPath, markdownPath } = reportPaths(league.paths.cupAnalyzer, options.season,
    options.round, options.home, options.away);
  const expected = {
    leagueSlug: options.leagueSlug,
    season: options.season,
    round: Number(options.round),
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
    '用法：node processors/preMatchReportGenerator.js --season 26-27 --round 16\n' +
      '--match-id <球探比赛 ID> --home-profile <主队画像相对路径> --away-profile <客队画像相对路径> --update <home|away|both>'
  );
}

if (require.main === module) {
  (async () => {
    const options = parseArgs(process.argv.slice(2));
    if (options.help) {
      printUsage();
      return;
    }
    for (const name of ['season', 'round', 'match-id', 'home-profile', 'away-profile', 'update']) {
      if (!options[name]) throw new Error(`缺少必需参数：--${name}`);
    }
    writeReport(options);
  })().catch((error) => {
    console.error(`生成赛前报告失败：${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = {
  extractTeamSections,
  parseArgs,
  readProfileHeading,
  rebuildMarkdownFromJson,
  renderAsianOdds,
  renderMarkdown,
  writeOneXTwoOddsReport,
  writeAsianOddsReport,
  writeReport,
  validateExistingReport,
};
