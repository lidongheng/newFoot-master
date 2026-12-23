const { open,sync,check } = require('./store');
const { review } = require('./review');
const { infer } = require('./model');
const { collect } = require('./collect');

// 验收只使用两队非个人赛后资料，禁止读取并发送个人判断。
async function main() {
  const db = open();
  const catalog = sync(db,true);
  try {
    for (const team of [27,24]) {
      try {
        check(!db.prepare("SELECT 1 FROM records WHERE team=? AND source!='ai'").get(team),'存在私人记录，停止验收');
        const target = [...catalog.matchesById.values()].filter(m => m.kick > Date.now() && [m.home,m.away].includes(team)).sort((a,b)=>a.kick-b.kick)[0];
        const call = input => {
          check(!input.private && input.team === team && [24,27].includes(team),'非授权资料');
          console.log(team,input.selection ? '筛选' : input.games.map(g => g.id));
          return infer(input);
        };
        const load = async m => {
          const result = await collect(m);
          if (result.data.review && /本人|个人判断|我认为|我的|投注|下注|用户|个人观点/.test(result.data.review)) delete result.data.review;
          return result;
        };
        const result = await review(db,catalog,team,target,call,load);
        console.log(team,result.processed,result.updates,result.gaps,result.ranking.size);
      } catch (error) {
        console.error(team,error.message);
        process.exitCode = 1;
      }
    }
  } finally {
    db.close();
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
