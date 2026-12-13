export function rankPlayersForIndicator(players, indicatorId) {
  // 排名先在整场有效球员中计算，之后再按 Tab 范围截取前五。
  const eligible = players
    .filter((player) => player.minutes !== 0 && typeof player.values[indicatorId] === 'number')
    .map((player) => ({ ...player, value: player.values[indicatorId] }))
    .sort((left, right) => right.value - left.value);
  const overallRanks = assignRanks(eligible);
  const teamRanks = new Map();
  for (const side of ['home', 'away']) {
    const sideRows = eligible.filter((player) => player.side === side);
    for (const player of assignRanks(sideRows)) {
      teamRanks.set(player.key, player.rank);
    }
  }
  return overallRanks.map((player) => ({
    ...player,
    allRank: player.rank,
    teamRank: teamRanks.get(player.key),
  }));
}

export function topFiveForScope(rankedPlayers, scope, ownSide) {
  let rows = rankedPlayers;
  if (scope === 'own') {
    rows = rankedPlayers.filter((player) => player.side === ownSide).sort((left, right) => left.teamRank - right.teamRank);
  } else if (scope === 'opponent') {
    const opponentSide = ownSide === 'home' ? 'away' : 'home';
    rows = rankedPlayers.filter((player) => player.side === opponentSide).sort((left, right) => left.teamRank - right.teamRank);
  } else if (scope !== 'all') {
    throw new Error(`未知的比赛范围：${scope}`);
  }
  return rows.slice(0, 5);
}

function assignRanks(players) {
  let rank = 0;
  let previousValue;
  return players.map((player, index) => {
    if (index === 0 || player.value !== previousValue) {
      rank = index + 1;
      previousValue = player.value;
    }
    return { ...player, rank };
  });
}

