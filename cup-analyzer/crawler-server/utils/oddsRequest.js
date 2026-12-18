const axios = require('axios');
const { setTimeout: sleep } = require('node:timers/promises');

// Retry-After 可以是秒数或 HTTP 日期。没有有效指示时按 2、4 秒退避。
async function requestOdds(url, options, get = axios.get, wait = sleep) {
  for (let attempt = 0; ; attempt++) {
    const response = await get(url, options);
    if (response.status !== 429 || attempt === 2) return response;
    const header = response.headers['retry-after'];
    const delay = /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now();
    // 超出 Node 定时器范围时直接上报限流，避免定时器溢出后立即重试。
    if (delay > 2147483647) return response;
    await wait(Number.isFinite(delay) ? Math.max(0, delay) : 2000 * 2 ** attempt);
  }
}

module.exports = { requestOdds };
