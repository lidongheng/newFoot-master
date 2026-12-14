const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const config = require('../config');
const { fetchAsianOdds } = require('../utils/asianOdds');
const { profilePath, resolveMatchByTeamAndTime } = require('../utils/reportMatchResolver');
const {
  readProfileHeading,
  rebuildMarkdownFromJson,
  validateExistingReport,
  writeAsianOddsReport,
} = require('./preMatchReportGenerator');

const crawlerRoot = path.resolve(__dirname, '..');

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

function printUsage() {
  console.log('用法：node processors/asianOddsReportGenerator.js --team <球队序号> --time <北京时间 YYYY-MM-DD HH:mm:ss>');
}

function resolveProfiles(match) {
  const league = config.cups[match.leagueSlug];
  const home = profilePath(league, match.schedule, match.homeId);
  const away = profilePath(league, match.schedule, match.awayId);
  const profileRoot = path.join(league.paths.cupAnalyzer, 'teamProfile');
  const homePath = path.join(profileRoot, home);
  const awayPath = path.join(profileRoot, away);
  const homeTeamName = readProfileHeading(fs.readFileSync(homePath, 'utf8'), homePath);
  const awayTeamName = readProfileHeading(fs.readFileSync(awayPath, 'utf8'), awayPath);
  if (homeTeamName === awayTeamName) throw new Error('主队与客队画像指向同一支球队');
  return { home, away, homeTeamName, awayTeamName };
}

function getReportPaths(match, profiles) {
  const league = config.cups[match.leagueSlug];
  const outputDirectory = path.join(league.paths.cupAnalyzer, 'report', match.season, `round-${match.roundSerial}`);
  const baseName = `${profiles.homeTeamName}vs${profiles.awayTeamName}`;
  return {
    jsonPath: path.join(outputDirectory, `${baseName}.json`),
    markdownPath: path.join(outputDirectory, `${baseName}.md`),
  };
}

function runMainReport(match, profiles) {
  const child = spawnSync(process.execPath, [
    'processors/preMatchReportGenerator.js',
    '--season', match.season,
    '--round', match.roundSerial,
    '--match-id', String(match.matchId),
    '--home-profile', profiles.home,
    '--away-profile', profiles.away,
    '--update', 'both',
  ], {
    cwd: crawlerRoot,
    env: { ...process.env, CUP_ANALYZER_CUP: match.leagueSlug },
    stdio: 'inherit',
    windowsHide: true,
  });
  if (child.error) throw child.error;
  if (child.status !== 0) throw new Error(`主报告命令失败，退出码：${child.status}，信号：${child.signal}`);
}

function ensureMainReport(match, profiles, paths) {
  const expected = {
    leagueSlug: match.leagueSlug,
    season: match.season,
    round: Number(match.roundSerial),
    matchId: String(match.matchId),
    homeTeam: { name: profiles.homeTeamName },
    awayTeam: { name: profiles.awayTeamName },
  };

  let hasMainReport = false;
  if (fs.existsSync(paths.jsonPath)) {
    const report = JSON.parse(fs.readFileSync(paths.jsonPath, 'utf8'));
    validateExistingReport(report, expected);
    hasMainReport = Boolean(report.homeTeam.profile && report.awayTeam.profile);
  }

  // 只含赔率数据的 JSON 不是完整主报告，需先补齐球队画像内容。
  if (!hasMainReport) runMainReport(match, profiles);

  if (!fs.existsSync(paths.jsonPath)) throw new Error(`主报告生成后仍缺少 JSON：${paths.jsonPath}`);
  const report = JSON.parse(fs.readFileSync(paths.jsonPath, 'utf8'));
  validateExistingReport(report, expected);
  if (!report.homeTeam.profile || !report.awayTeam.profile) throw new Error('主报告 JSON 缺少主客队画像路径');
  rebuildMarkdownFromJson(paths.jsonPath, paths.markdownPath);
}

async function generateReport(options) {
  const match = resolveMatchByTeamAndTime(options.team, options.time);
  const profiles = resolveProfiles(match);
  const paths = getReportPaths(match, profiles);
  ensureMainReport(match, profiles, paths);

  const asianOdds = await fetchAsianOdds(String(match.matchId), match.leagueSlug);
  const reportPaths = writeAsianOddsReport({
    leagueSlug: match.leagueSlug,
    season: match.season,
    round: match.roundSerial,
    'match-id': String(match.matchId),
    'home-profile': profiles.home,
    'away-profile': profiles.away,
    asianOdds,
  });

  console.log(`已生成亚盘报告：${reportPaths.markdownPath}`);
  console.log(`排版数据：${reportPaths.jsonPath}`);
  return { ...match, ...reportPaths };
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
    await generateReport(options);
  })().catch((error) => {
    console.error(`生成亚盘报告失败：${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { generateReport, parseArgs };
