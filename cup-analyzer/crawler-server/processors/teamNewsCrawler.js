/**
 * 工作流统一入口：
 *   npx cross-env CUP_ANALYZER_CUP=<leagueSlug> node processors/teamNewsCrawler.js ...
 * 实际抓取与写入逻辑在 crawlers/teamNewsCrawler.js。
 */

const crawler = require('../crawlers/teamNewsCrawler');

if (require.main === module) {
  crawler.main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = crawler;
