const Router = require('koa-router');
const { open, history } = require('./store');
const record = require('./record');
const { research } = require('./stats');

function router(connect = open) {
  const routes = new Router();
  async function handle(ctx) {
    const address = ctx.req.socket.remoteAddress;
    const origin = ctx.get('origin');
    const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
    if (!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(address) || !local.test(ctx.host) ||
      ctx.get('x-forwarded-for') || (origin && origin !== 'http://' + ctx.host) ||
      ctx.get('x-football-memory') !== '1') ctx.throw(403,'仅限本机同源访问');
    ctx.set('Cache-Control','no-store');
    const db = connect();
    try {
      let team;
      const { league, folder } = ctx.params;
      if (league === 'faCup' || league === 'eflCup') {
        const fs = require('node:fs');
        const path = require('node:path');
        const root = path.join(__dirname, '../..', league, 'teamAgent');
        const entry = fs.readdirSync(root, { withFileTypes: true }).find(item => item.isDirectory() && item.name === folder);
        if (!entry || !fs.existsSync(path.join(root, folder, 'config.js'))) ctx.throw(404, '球队未登记');
        const config = require(path.join(root, folder, 'config.js'));
        if (config.leagueSlug !== league) ctx.throw(404, '球队赛事不匹配');
        // 复用已有主表身份，避免跨杯重复维护个人记录。
        team = db.prepare('SELECT * FROM teams WHERE id=?').get(Number(config.teamSerial));
      } else {
        team = db.prepare('SELECT * FROM teams WHERE league=? AND folder=?').get(league, folder);
      }
      if (!team) ctx.throw(404,'球队未登记');
      if (ctx.method === 'POST') {
        if (!ctx.is('application/json')) ctx.throw(415);
        try {
          ctx.body = await record(db,team.id,ctx.request.body,'manual');
        } catch (error) {
          ctx.throw(409,error.message);
        }
        return;
      }
      const now = Date.now();
      const matches = db.prepare('SELECT * FROM matches WHERE home=? OR away=? ORDER BY kick').all(team.id,team.id);
      ctx.body = { team,matches,rows:history(db,team.id,now),patterns:research(db,team.id,now) };
    } finally {
      db.close();
    }
  }
  const url = '/football-memory/:league/:folder';
  routes.get(url,handle);
  routes.post(url,handle);
  return routes;
}
module.exports = router;
