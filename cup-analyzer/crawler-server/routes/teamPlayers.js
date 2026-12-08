const fs = require('node:fs');
const path = require('node:path');
const Router = require('koa-router');
const Database = require('better-sqlite3');
const { getTeamDatabasePath } = require('../utils/teamDatabase');

function createTeamPlayersRouter(teamRoot, league) {
  const router = new Router();
  router.get('/teams/:team/players', (ctx) => {
    const { directory, config } = getConfiguredTeam(ctx, teamRoot, league);
    const file = getTeamDatabasePath(directory);
    if (!fs.existsSync(file)) {
      ctx.throw(503, '球队球员数据尚未准备完成');
    }
    const database = new Database(file, { readonly: true, fileMustExist: true });
    try {
      if (!database.prepare('SELECT 1 FROM sqlite_master WHERE type = ? AND name = ?').get('table', 'players')) {
        ctx.throw(503, '球队球员数据尚未准备完成');
      }
      const players = database.prepare('SELECT * FROM players ORDER BY person_id').all();
      ctx.set('Cache-Control', 'no-store');
      ctx.body = {
        success: true,
        data: {
          team: { directory: ctx.params.team, name: config.teamChineseName, season: config.season, teamSerial: config.teamSerial },
          players,
        },
      };
    } finally {
      database.close();
    }
  });
  router.get('/teams/:team/future-schedule', (ctx) => {
    const { directory, config } = getConfiguredTeam(ctx, teamRoot, league);
    const reportPath = path.join(directory, '球队未来一个月赛程.html');
    if (!fs.existsSync(reportPath)) {
      ctx.throw(503, '球队未来一个月赛程报告尚未准备完成');
    }
    const html = fs.readFileSync(reportPath, 'utf8');
    const dataMatch = html.match(/<script id="ranking-data" type="application\/json">([\s\S]*?)<\/script>/i);
    const noteMatch = html.match(/<p class="ranking-note">([\s\S]*?)<\/p>/i);
    if (!dataMatch || !noteMatch) {
      ctx.throw(503, '球队未来一个月赛程报告缺少数据');
    }
    let schedule;
    try {
      schedule = JSON.parse(dataMatch[1]);
    } catch {
      ctx.throw(500, '球队未来一个月赛程报告数据格式无效');
    }
    const requiredColumns = ['类型', '日期时间', '赛事', '轮次或阶段', '对阵', '间隔', '等级', '备注'];
    if (
      schedule.title !== '球队未来一个月赛程' ||
      !Array.isArray(schedule.columns) ||
      !requiredColumns.every((column) => schedule.columns.includes(column)) ||
      !Array.isArray(schedule.rows) ||
      !schedule.rows.every((row) => row && typeof row === 'object' && schedule.columns.every((column) => typeof row[column] === 'string'))
    ) {
      ctx.throw(500, '球队未来一个月赛程报告结构无效');
    }
    const note = decodeHtmlText(noteMatch[1]);
    if (!note.includes(config.teamChineseName) || !note.includes(config.season) || !note.includes(league.cupName)) {
      ctx.throw(503, '球队未来一个月赛程报告与球队配置不匹配');
    }
    ctx.set('Cache-Control', 'no-store');
    ctx.body = {
      success: true,
      data: {
        team: { directory: ctx.params.team, name: config.teamChineseName, season: config.season },
        schedule: { title: schedule.title, note, columns: schedule.columns, rows: schedule.rows },
      },
    };
  });
  router.get('/teams/:team/recent-schedule', (ctx) => {
    const { directory, config } = getConfiguredTeam(ctx, teamRoot, league);
    // 画像目录与球队目录同属一个联赛，球队白名单同时约束两处路径。
    const profilePath = path.resolve(teamRoot, '..', 'teamProfile', path.basename(directory), `${path.basename(directory)}.json`);
    if (!fs.existsSync(profilePath)) {
      ctx.throw(503, '球队画像赛程数据尚未准备完成');
    }
    let profile;
    try {
      profile = JSON.parse(fs.readFileSync(profilePath, 'utf8'));
    } catch {
      ctx.throw(500, '球队画像赛程 JSON 格式无效');
    }
    if (!isRecord(profile)) {
      ctx.throw(500, '球队画像赛程 JSON 结构无效');
    }
    if (
      profile.teamId !== config.teamSerial ||
      profile.chineseName !== config.teamChineseName ||
      profile.season !== config.season
    ) {
      ctx.throw(503, '球队画像与球队配置不匹配');
    }
    const schedule = profile.futureSchedule;
    if (
      !isRecord(schedule) ||
      schedule.teamId !== config.teamSerial ||
      !Array.isArray(schedule.recentMatches) ||
      !isRecord(schedule.currentMatch) ||
      !Array.isArray(schedule.matches) ||
      ![...schedule.recentMatches, schedule.currentMatch, ...schedule.matches].every(isRecord)
    ) {
      ctx.throw(503, '球队画像缺少有效的完整赛程 JSON');
    }
    ctx.set('Cache-Control', 'no-store');
    ctx.body = {
      success: true,
      data: {
        team: { directory: path.basename(directory), name: config.teamChineseName, season: config.season },
        schedule,
      },
    };
  });
  return router;
}

function getConfiguredTeam(ctx, teamRoot, league) {
  // 只接受实际球队目录名，不把 URL 参数直接当作磁盘路径使用。
  const teams = fs.readdirSync(teamRoot, { withFileTypes: true }).filter((entry) =>
    entry.isDirectory() && fs.existsSync(path.join(teamRoot, entry.name, 'config.js'))
  );
  if (!teams.some((entry) => entry.name === ctx.params.team)) {
    ctx.throw(404, `未找到该${league.chineseName}球队`);
  }
  const directory = path.join(teamRoot, ctx.params.team);
  return { directory, config: require(path.join(directory, 'config.js')) };
}

function decodeHtmlText(value) {
  return value
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

module.exports = { createTeamPlayersRouter };
