const fs = require('node:fs');
const path = require('node:path');
const { open, init, sync, history, file, check } = require('./store');

function snapshot(db) {
  const directory = path.join(__dirname, 'snapshots');
  fs.mkdirSync(directory, { recursive: true });
  // Git 复制的是主库文件，先确保所有已提交的事务都已写回主库。
  const [checkpoint] = db.pragma('wal_checkpoint(TRUNCATE)');
  check(!checkpoint.busy && checkpoint.log === 0, '请关闭占用记忆库的连接后重新生成快照');
  check(db.pragma('integrity_check', { simple: true }) === 'ok' && !db.pragma('foreign_key_check').length, '记忆库完整性检查失败');
  const teams = db.prepare('SELECT DISTINCT t.* FROM teams t JOIN records r ON r.team=t.id ORDER BY t.id').all();
  for (const team of teams) {
    const rows = history(db, team.id);
    const base = path.join(directory, team.folder);
    const lines = ['# ' + team.name + ' · 观点与证据', '', '个人猜想和 AI 分析均为待检验的见解。时间为北京时间。', ''];
    for (const r of rows) {
      const time = new Date(r.at + 8 * 3600000).toISOString().slice(0,19).replace('T',' ');
      const source = r.source === 'ai' ? 'AI 观察' : '个人判断';
      lines.push('## ' + time + ' · ' + source + ' #' + r.id + ' · 版本 ' + r.version, '',
        r.stage + ' · ' + r.status, '', '> ' + r.text.replaceAll('\n','\n> '), '');
      if (r.condition) lines.push('验证条件：' + r.condition, '');
      if (r.reason) lines.push('变更依据：' + r.reason, '');
      if (r.evidence) {
        for (const e of r.evidence) lines.push('- ' + [e.slug,e.home,'vs',e.away,e.match,e.sign,e.detail].join(' '));
        lines.push('');
      }
    }
    fs.writeFileSync(base + '.md', lines.join('\n').trimEnd() + '\n');
    fs.writeFileSync(base + '.json', JSON.stringify({ team, rows }, null, 2) + '\n');
    console.log(team.name, rows.length, '个版本');
  }
}

function exportTeam(db, team, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const rows = history(db, team);
  const base = path.join(dir, team + '-' + Date.now());
  fs.writeFileSync(base + '.json', JSON.stringify(rows, null, 2));
  fs.writeFileSync(base + '.md', rows.map(r => '## ' + new Date(r.at).toISOString() + ' ' + r.stage + '\n\n' + r.text + '\n\n    ' + JSON.stringify(r)).join('\n\n'));
  return base;
}

// 恢复只写新文件，避免替换正在使用的 WAL 数据库。
async function restore(from, to) {
  check(!fs.existsSync(to), '目标已存在');
  const db = open(from);
  check(db.pragma('integrity_check', { simple: true }) === 'ok' && !db.pragma('foreign_key_check').length, '备份损坏');
  await db.backup(to);
  db.close();
}

async function main([action, arg, mode]) {
  const local = path.join(__dirname, 'local');
  fs.mkdirSync(local, { recursive: true });
  if (action === 'restore') {
    check(/^\d+\.bak$/.test(arg), '备份文件名无效');
    return restore(path.join(local, arg), file);
  }
  const db = action === 'init' ? await init() : open();
  const team = Number(arg);
  try {
    if (action === 'init') {
      const { teams, matches, gaps } = sync(db, arg === 'pilot');
      console.log({ teams, matches, gaps });
    } else if (action === 'snapshot') {
      snapshot(db);
    } else if (action === 'backup') {
      const name = path.join(local, Date.now() + '.bak');
      await db.backup(name);
      console.log(name);
    } else if (action === 'export') console.log(exportTeam(db, team, local));
    else if (action === 'list') console.log(history(db, team));
    else if (action === 'add') console.log(await require('./record')(db, team, JSON.parse(fs.readFileSync(0, 'utf8')), 'chat'));
    else if (action === 'review') console.log(await require('./review').run(db, team, mode));
    else throw new Error('命令无效');
  } finally {
    db.close();
  }
}
if (require.main === module) main(process.argv.slice(2)).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
module.exports = { restore, exportTeam };
