const fs = require('fs');
const os = require('os');
const path = require('path');
const { targets, updateProfileBatch } = require('./batchTeamProfileUpdater');

async function main() {
  // 只在本轮共享比赛响应，下次执行重新获取实时伤停。
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cup-profile-'));
  process.env.CUP_PROFILE_LINEUP_DIR = dir;
  try {
    const results = await updateProfileBatch(targets, undefined, true);
    if (results.some((item) => !item.success)) process.exitCode = 1;
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
