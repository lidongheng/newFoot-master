'use strict';

function tableRow(cells) {
  const escaped = cells.map((cell) => String(cell).replace(/[\\|]/g, '\\$&').replace(/[\r\n]+/g, ' '));
  return `| ${escaped.join(' | ')} |`;
}

function selectionLabel({ stage, round }) {
  return stage === undefined ? `第 ${round} 轮` : stage;
}

function missingMatch({ team, home, away }) {
  if (team !== undefined) return team;
  if (home !== undefined && away !== undefined) return `${home} vs ${away}`;
  return '';
}

function renderInjuries({ rounds, ranking, missing }) {
  const lines = [
    '# 球队伤病排名', '', '## 报告覆盖', '',
    '| 赛事 | 赛季 | 轮次或阶段 | 应有场次 | 已读取报告 |',
    '| --- | --- | --- | ---: | ---: |',
  ];
  for (const scope of rounds) {
    const expected = scope.expectedMatches === null ? '未知' : scope.expectedMatches;
    lines.push(tableRow([scope.leagueName, scope.season, selectionLabel(scope), expected, scope.availableMatches]));
  }

  lines.push('', '## 伤停排名', '');
  if (ranking.length === 0) {
    lines.push('暂无可排名的球队。');
  } else {
    lines.push('| 排名 | 球队 | 赛事 | 轮次或阶段 | 伤停人数 | 伤疑人数 |', '| ---: | --- | --- | --- | ---: | ---: |');
    for (const [index, team] of ranking.entries()) {
      const doubtful = team.doubtfulCount === null ? '未知' : team.doubtfulCount;
      lines.push(tableRow([index + 1, team.team, team.leagueName, selectionLabel(team), team.injuryCount, doubtful]));
    }
  }

  lines.push('', '## 缺失项', '');
  if (missing.length === 0) {
    lines.push('无缺失项。');
  } else {
    lines.push('| 赛事 | 轮次或阶段 | 球队或比赛 | 比赛 ID | 缺失原因 |', '| --- | --- | --- | --- | --- |');
    for (const item of missing) {
      const matchIds = item.matchIds === undefined ? item.matchId : item.matchIds.join('、');
      const reason = item.file === undefined ? item.reason : `${item.reason}（${item.file}）`;
      lines.push(tableRow([item.leagueName, selectionLabel(item), missingMatch(item), matchIds === undefined ? '' : matchIds, reason]));
    }
  }
  return `${lines.join('\n')}\n`;
}

module.exports = { renderInjuries };
