const { open,sync } = require('./store');
const { collect,cached,missing } = require('./collect');
const { crawlDelayMs } = require('../config');
const { setTimeout: wait } = require('node:timers/promises');
const fs = require('node:fs');
const path = require('node:path');

async function backfill() {
  const db = open();
  const { matchesById } = sync(db);
  db.close();
  const log = [];
  const local = path.join(__dirname,'local');
  fs.mkdirSync(local,{recursive:true});
  for (const m of [...matchesById.values()].sort((a,b) => a.kick-b.kick)) {
    if (!m.score || m.kick + 90 * 60000 >= Date.now()) continue;
    const data = cached(m);
    const before = missing(data);
    if (!before.length) continue;
    if (log.length) await wait(crawlDelayMs);
    const { data:merged,gaps } = await collect(m,undefined,() => data);
    const row = { id:m.id,slug:m.slug,before,after:missing(merged),gaps };
    log.push(row);
    console.log(JSON.stringify(row));
    fs.writeFileSync(path.join(local,'backfill.json'),JSON.stringify(log,null,2));
  }
  console.log('检查缺项',log.length,'仍有缺项',log.filter(r => r.after.length).length);
}
backfill().catch(e => { console.error(e); process.exitCode = 1; });
