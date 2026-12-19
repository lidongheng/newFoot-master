const test = require('node:test');
const assert = require('node:assert/strict');
const { requestCompany, mergeOneXTwoOdds, isRequestFailure } = require('../utils/reportOddsHistory');

const company = { companyId: '1', name: 'A', initial: { time: '09:00' }, current: { time: '10:00' } };
const previous = { matchId: '123', companies: [company] };
const failed = async () => { throw new Error('socket hang up'); };

test('网络失败仅复用同场同公司报价，成功时以新报价为准', async () => {
  const fresh = { ...company, current: { time: '11:00' } };
  assert.equal(await requestCompany(failed, previous, '123', company), company);
  assert.equal(await requestCompany(async () => fresh, previous, '123', company), fresh);
  assert.ok(isRequestFailure(new Error('球探澳彩亚盘请求失败：ECONNRESET')));
  assert.ok(isRequestFailure(new Error('球探大小球 HTTP 429')));
});

test('无历史、场次或公司不符、报价缺失、解析异常均不能伪造成功', async () => {
  for (const history of [undefined, { ...previous, matchId: '456' },
    { ...previous, companies: [{ ...company, companyId: '2' }] },
    { ...previous, companies: [{ ...company, current: null }] }]) {
    await assert.rejects(requestCompany(failed, history, '123', company), /socket hang up/);
  }
  const invalid = async () => { throw new Error('比赛 ID 不一致'); };
  await assert.rejects(requestCompany(invalid, previous, '123', company), /比赛 ID 不一致/);
});

test('胜平负仅补失败公司，保留新报价及未恢复的问题，按配置顺序输出', () => {
  const fresh = { ...company, companyId: '2', current: { time: '11:00' } };
  const current = { companies: [fresh], issues: [
    { companyId: '1', message: 'HTTP 429' }, { companyId: '3', message: '未获取' },
  ] };
  const result = mergeOneXTwoOdds(current, previous, ['1', '2', '3']);
  assert.deepEqual(result.companies, [company, fresh]);
  assert.match(result.issues[0].message, /沿用上次抓取数据/);
  assert.equal(result.issues[1], current.issues[1]);
  assert.equal(mergeOneXTwoOdds(current, undefined, ['1', '2', '3']), current);
});
