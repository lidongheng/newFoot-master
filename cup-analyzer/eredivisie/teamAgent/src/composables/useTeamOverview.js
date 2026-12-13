import { computed, ref } from 'vue';
import data from 'virtual:team-overview-data';

export function useTeamOverview() {
  const selectedId = ref(data.teams[0].id);
  const selected = computed(() => data.teams.find((team) => team.id === selectedId.value));
  const readyCount = data.teams.filter((team) => team.status === 'ready').length;
  return { data, selectedId, selected, readyCount };
}

