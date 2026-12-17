'use strict';

const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const beijingDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
});

function writeAnalysisReport(directory, scriptName, markdown, generatedAt) {
  const file = path.join(directory, `${scriptName}-${beijingDate.format(generatedAt)}.md`);
  const temporaryFile = `${file}.${randomUUID()}.tmp`;
  fs.mkdirSync(directory, { recursive: true });
  // 同一脚本一天一个文件。先写完整内容，再替换当日报告。
  try {
    fs.writeFileSync(temporaryFile, markdown, 'utf8');
    fs.renameSync(temporaryFile, file);
  } finally {
    fs.rmSync(temporaryFile, { force: true });
  }
  return file;
}

module.exports = { writeAnalysisReport };
