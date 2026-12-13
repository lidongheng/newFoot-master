import { ref } from 'vue';

export function useTeamWorkspace() {
  const activePage = ref('PlayerOverview');
  return { activePage };
}

