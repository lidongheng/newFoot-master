import { computed, ref } from 'vue';
import data from 'virtual:master-theory-data';

export function useMasterTheory() {
  const selectedId = ref(data.teams.length ? data.teams[0].id : null);
  const selected = computed(() => data.teams.find((team) => team.id === selectedId.value) ?? null);

  // 对比组：本队 + 同档次对手（广实分档，与「球队广实排行榜」页一致），最多 6 列。
  const comparisonPeers = computed(() => {
    if (!selected.value) return [];
    const names = [selected.value.name, ...selected.value.peers.list.map((peer) => peer.name)];
    return [...new Set(names)]
      .slice(0, 6)
      .map((name) => data.teams.find((team) => team.name === name))
      .filter(Boolean)
      .map((team) => ({ team, overview: team.sections.overview }));
  });

  return { data, selectedId, selected, comparisonPeers };
}

