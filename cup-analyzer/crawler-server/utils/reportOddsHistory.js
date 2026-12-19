/** 仅请求失败时复用同场同公司的有效初盘和即时盘。 */
function isRequestFailure(error) {
  return error.isAxiosError || error.cause?.isAxiosError ||
    /ECONNRESET|ECONNREFUSED|ETIMEDOUT|ECONNABORTED|EAI_AGAIN|ENOTFOUND|socket hang up|fetch failed|HTTP \d{3}|timeout/i.test(
      [error.code, error.message, error.cause?.code].join(' ')
    );
}

async function requestCompany(fetchCompany, previous, matchId, company) {
  try {
    return await fetchCompany();
  } catch (error) {
    if (!isRequestFailure(error) || previous?.matchId !== String(matchId)) throw error;
    const records = previous.companies.filter((item) => item.companyId === company.companyId);
    if (records.length !== 1 || !records[0].initial || !records[0].current) throw error;
    console.warn(`比赛 ${matchId} ${company.name} 请求失败，沿用报告 JSON：${error.message}`);
    return records[0];
  }
}

// 胜平负接口把失败写入 issues，按公司合并，不覆盖本次成功的报价。
function mergeOneXTwoOdds(current, previous, companyIds) {
  if (!previous || !current.issues.length) return current;
  const companies = new Map(current.companies.map((item) => [item.companyId, item]));
  const issues = current.issues.map((issue) => {
    const { companyId } = issue;
    if (companies.has(companyId) || !companyIds.includes(companyId)) return issue;
    const records = previous.companies.filter((item) => item.companyId === companyId);
    if (records.length !== 1 || !records[0].initial || !records[0].current) return issue;
    companies.set(companyId, records[0]);
    return { companyId, message: `沿用上次抓取数据（${issue.message}）` };
  });
  return { companies: companyIds.filter((id) => companies.has(id)).map((id) => companies.get(id)), issues };
}

module.exports = { isRequestFailure, requestCompany, mergeOneXTwoOdds };
