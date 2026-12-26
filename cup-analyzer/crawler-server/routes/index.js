const Router = require('koa-router');
const squadRouter = require('./squad');
const matchRouter = require('./match');
const scheduleRouter = require('./schedule');
const path = require('node:path');
const { createTeamPlayersRouter } = require('./teamPlayers');
const { createTeamMatchRankingsRouter } = require('./teamMatchRankings');
const { cups } = require('../config');

const router = new Router({ prefix: '/api' });

router.get('/health', async (ctx) => {
  ctx.body = { success: true, message: 'cup-analyzer crawler-server is running', timestamp: new Date().toISOString() };
});

router.use('/squad', squadRouter.routes(), squadRouter.allowedMethods());
router.use('/match', matchRouter.routes(), matchRouter.allowedMethods());
router.use('/schedule', scheduleRouter.routes(), scheduleRouter.allowedMethods());
const teamPlayersRouter = createTeamPlayersRouter(path.resolve(__dirname, '../../epl/teamAgent'), cups.epl);
router.use('/epl', teamPlayersRouter.routes(), teamPlayersRouter.allowedMethods());
const teamMatchRankingsRouter = createTeamMatchRankingsRouter(path.resolve(__dirname, '../../epl/teamAgent'), cups.epl);
router.use('/epl', teamMatchRankingsRouter.routes(), teamMatchRankingsRouter.allowedMethods());
// 意甲、西甲、德甲与英超共用同一套球队前端接口，仅按各自联赛目录与配置注册。
for (const leagueKey of ['serieA', 'laLiga', 'bundesliga', 'eredivisie', 'faCup', 'eflCup']) {
  const league = cups[leagueKey];
  const teamRoot = path.resolve(__dirname, '../../', leagueKey, 'teamAgent');
  const playersRouter = createTeamPlayersRouter(teamRoot, league);
  router.use(`/${leagueKey}`, playersRouter.routes(), playersRouter.allowedMethods());
  const rankingsRouter = createTeamMatchRankingsRouter(teamRoot, league);
  router.use(`/${leagueKey}`, rankingsRouter.routes(), rankingsRouter.allowedMethods());
}

const memory = require('../memory/router')();
router.use(memory.routes(), memory.allowedMethods());

module.exports = router;
