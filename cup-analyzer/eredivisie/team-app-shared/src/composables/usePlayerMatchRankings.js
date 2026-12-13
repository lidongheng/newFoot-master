import { ref, computed, onMounted, onBeforeUnmount } from 'vue';
import teamIdentity from 'virtual:eredivisie-team-identity';
import { rankPlayersForIndicator, topFiveForScope } from '../utils/playerMatchRankings.js';

const statusLabels = {
  available: '数据可用',
  missing: '数据缺失',
  invalid: '数据异常',
};

export function usePlayerMatchRankings() {
  const matches = ref(null);
  const matchesLoading = ref(false);
  const matchesError = ref(null);
  const selectedMatchId = ref(null);
  const matchData = ref(null);
  const detailLoading = ref(false);
  const detailError = ref(null);
  const selectedIndicatorIds = ref([]);
  const indicatorQuery = ref('');
  const scope = ref('all');
  const focusedPlayerKey = ref(null);
  const filteredIndicators = computed(() => {
    if (matchData.value === null) {
      return null;
    }
    const query = indicatorQuery.value.trim().toLocaleLowerCase();
    if (!query) {
      return matchData.value.indicators;
    }
    return matchData.value.indicators.filter((indicator) =>
      `${indicator.label} ${indicator.group} ${indicator.field}`.toLocaleLowerCase().includes(query)
    );
  });
  const selectedIndicators = computed(() => {
    if (matchData.value === null) {
      return null;
    }
    return matchData.value.indicators.filter((indicator) => selectedIndicatorIds.value.includes(indicator.id));
  });
  const rankingsByIndicator = computed(() => {
    if (matchData.value === null) {
      return null;
    }
    return new Map(matchData.value.indicators.map((indicator) => [
      indicator.id,
      rankPlayersForIndicator(matchData.value.players, indicator.id),
    ]));
  });
  const visibleMetricCards = computed(() => {
    if (selectedIndicators.value === null) {
      return null;
    }
    return selectedIndicators.value.map((indicator) => {
      const rankedPlayers = rankingsByIndicator.value.get(indicator.id);
      const valueCount = matchData.value.players.filter((player) => player.values[indicator.id] !== null).length;
      const zeroMinuteCount = matchData.value.players.filter((player) => player.minutes === 0 && player.values[indicator.id] !== null).length;
      return {
        ...indicator,
        rows: topFiveForScope(rankedPlayers, scope.value, matchData.value.match.ownSide),
        rankedCount: rankedPlayers.length,
        missingCount: matchData.value.players.length - valueCount,
        zeroMinuteCount,
      };
    });
  });
  const focusedPlayer = computed(() => {
    if (matchData.value === null || focusedPlayerKey.value === null) {
      return null;
    }
    return matchData.value.players.find((player) => player.key === focusedPlayerKey.value) || null;
  });
  const focusedMetricRows = computed(() => {
    if (focusedPlayer.value === null || selectedIndicators.value === null) {
      return null;
    }
    return selectedIndicators.value.map((indicator) => {
      const indicatorRanking = rankingsByIndicator.value.get(indicator.id);
      const rankedPlayer = indicatorRanking.find((player) => player.key === focusedPlayer.value.key);
      const value = focusedPlayer.value.values[indicator.id];
      let teamScope = 'opponent';
      if (focusedPlayer.value.side === matchData.value.match.ownSide) {
        teamScope = 'own';
      }
      return {
        id: indicator.id,
        label: indicator.label,
        group: indicator.group,
        value: formatMetricValue(value, indicator.unit),
        allRank: formatVisibleRank(indicatorRanking, rankedPlayer, 'all', 'allRank', value, focusedPlayer.value.minutes),
        teamRank: formatVisibleRank(indicatorRanking, rankedPlayer, teamScope, 'teamRank', value, focusedPlayer.value.minutes),
      };
    });
  });
  const ownTeamName = computed(() => matchData.value === null ? null : matchData.value.match[matchData.value.match.ownSide].teamName);
  const opponentTeamName = computed(() => {
    if (matchData.value === null) {
      return null;
    }
    const opponentSide = matchData.value.match.ownSide === 'home' ? 'away' : 'home';
    return matchData.value.match[opponentSide].teamName;
  });
  let matchesController;
  let detailController;

  async function loadMatches() {
    matchesController = new AbortController();
    matchesLoading.value = true;
    matchesError.value = null;
    try {
      const response = await fetch(`/api/eredivisie/teams/${encodeURIComponent(teamIdentity.directory)}/matches`, { signal: matchesController.signal });
      if (!response.ok) {
        throw new Error(`加载已完赛列表失败（HTTP ${response.status}）`);
      }
      const body = await response.json();
      if (body.success !== true || body.data?.team?.directory !== teamIdentity.directory || !Array.isArray(body.data.matches)) {
        throw new Error('已完赛列表响应无效或球队不匹配');
      }
      matches.value = body.data.matches;
    } catch (reason) {
      if (reason.name !== 'AbortError') {
        matches.value = null;
        matchesError.value = reason.message;
      }
    } finally {
      matchesLoading.value = false;
    }
  }

  async function selectMatch(matchId) {
    detailController?.abort();
    selectedMatchId.value = matchId || null;
    matchData.value = null;
    detailError.value = null;
    selectedIndicatorIds.value = [];
    indicatorQuery.value = '';
    scope.value = 'all';
    focusedPlayerKey.value = null;
    if (selectedMatchId.value === null) {
      detailLoading.value = false;
      return;
    }
    const selectedMatch = matches.value.find((match) => match.matchId === selectedMatchId.value);
    if (!selectedMatch) {
      detailError.value = '所选比赛不在本队已完赛列表中';
      detailLoading.value = false;
      return;
    }
    if (selectedMatch.dataStatus !== 'available') {
      detailError.value = selectedMatch.issue;
      detailLoading.value = false;
      return;
    }
    const controller = new AbortController();
    detailController = controller;
    detailLoading.value = true;
    try {
      const response = await fetch(`/api/eredivisie/teams/${encodeURIComponent(teamIdentity.directory)}/matches/${encodeURIComponent(selectedMatchId.value)}/player-rankings`, { signal: controller.signal });
      if (!response.ok) {
        throw new Error(`加载本场球员数据失败（HTTP ${response.status}）`);
      }
      const body = await response.json();
      if (
        body.success !== true ||
        body.data?.team?.directory !== teamIdentity.directory ||
        body.data.match?.matchId !== selectedMatchId.value ||
        !Array.isArray(body.data.indicators) ||
        !Array.isArray(body.data.players)
      ) {
        throw new Error('本场球员数据响应无效或比赛不匹配');
      }
      matchData.value = body.data;
      selectedIndicatorIds.value = body.data.indicators.map((indicator) => indicator.id);
    } catch (reason) {
      if (reason.name !== 'AbortError') {
        detailError.value = reason.message;
      }
    } finally {
      if (detailController === controller) {
        detailLoading.value = false;
        detailController = null;
      }
    }
  }

  function matchOptionLabel(match) {
    const round = `第${match.round}轮`;
    return `${match.date} · ${round} · ${match.home.teamName} ${match.score} ${match.away.teamName} · ${statusLabels[match.dataStatus]}`;
  }

  function playerOptionLabel(player) {
    const number = player.shirtNumber === null ? '号码缺失' : `#${player.shirtNumber}`;
    const position = player.position === null ? '位置缺失' : player.position;
    return `${player.teamName} · ${player.playerName} · ${number} · ${position}`;
  }

  function selectAllIndicators() {
    selectedIndicatorIds.value = matchData.value.indicators.map((indicator) => indicator.id);
  }

  function clearIndicators() {
    selectedIndicatorIds.value = [];
  }

  function toggleIndicator(indicatorId, checked) {
    if (checked) {
      if (!selectedIndicatorIds.value.includes(indicatorId)) {
        selectedIndicatorIds.value = [...selectedIndicatorIds.value, indicatorId];
      }
      return;
    }
    selectedIndicatorIds.value = selectedIndicatorIds.value.filter((id) => id !== indicatorId);
  }

  function formatMetricValue(value, unit) {
    if (value === null) {
      return '缺失';
    }
    return unit === '%' ? `${value}%` : `${value} ${unit}`;
  }

  function formatMinutes(minutes) {
    if (minutes === null) {
      return '缺失';
    }
    return `${minutes} 分钟`;
  }

  function formatRank(rank) {
    return `第 ${rank} 名`;
  }

  function formatVisibleRank(indicatorRanking, rankedPlayer, scope, rankField, value, minutes) {
    if (rankedPlayer === undefined) {
      return getUnrankedLabel(value, minutes);
    }
    const visibleRows = topFiveForScope(indicatorRanking, scope, matchData.value.match.ownSide);
    if (!visibleRows.some((player) => player.key === rankedPlayer.key)) {
      return '未进入前五';
    }
    return formatRank(rankedPlayer[rankField]);
  }

  function getUnrankedLabel(value, minutes) {
    if (value === null) {
      return '缺失，未排名';
    }
    if (minutes === 0) {
      return '0 分钟，未参与排行';
    }
    return '未参与排行';
  }

  function playerRowClass({ row }) {
    return row.key === focusedPlayerKey.value ? 'focused-player-row' : '';
  }

  onMounted(loadMatches);
  onBeforeUnmount(() => {
    matchesController?.abort();
    detailController?.abort();
  });

  return {
    teamIdentity,
    matches,
    matchesLoading,
    matchesError,
    selectedMatchId,
    matchData,
    detailLoading,
    detailError,
    selectedIndicatorIds,
    indicatorQuery,
    filteredIndicators,
    scope,
    focusedPlayerKey,
    focusedPlayer,
    focusedMetricRows,
    ownTeamName,
    opponentTeamName,
    visibleMetricCards,
    loadMatches,
    selectMatch,
    matchOptionLabel,
    playerOptionLabel,
    selectAllIndicators,
    clearIndicators,
    toggleIndicator,
    formatMetricValue,
    formatMinutes,
    formatRank,
    playerRowClass,
  };
}

