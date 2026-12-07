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
const teamPlayersRouter = createTeamPlayersRouter(path.resolve(__dirname, '../../epl/teamAgent'));
router.use('/epl', teamPlayersRouter.routes(), teamPlayersRouter.allowedMethods());
const teamMatchRankingsRouter = createTeamMatchRankingsRouter(path.resolve(__dirname, '../../epl/teamAgent'), cups.epl);
router.use('/epl', teamMatchRankingsRouter.routes(), teamMatchRankingsRouter.allowedMethods());

module.exports = router;
