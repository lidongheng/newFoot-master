import { computed, ref } from 'vue';
import data from 'virtual:schedule-difficulty-data';

export function useScheduleDifficulty() {
  const query = ref('');
  const sortColumn = ref('排名');
  const sortDirection = ref(1);
  const visibleRows = computed(() => data.rows
    .filter((row) => row['球队'].includes(query.value.trim()))
    .sort((a, b) => {
      const left = a[sortColumn.value];
      const right = b[sortColumn.value];
      // 缺失项始终置后，保留源排名和数值，不补零或重新排名。
      if (left === null && right === null) return 0;
      if (left === null) return 1;
      if (right === null) return -1;
      if (typeof left === 'string') return left.localeCompare(right, 'zh-CN') * sortDirection.value;
      return (left - right) * sortDirection.value;
    }));

  function sortBy(column) {
    if (sortColumn.value === column) {
      sortDirection.value *= -1;
      return;
    }
    sortColumn.value = column;
    sortDirection.value = 1;
  }

  function ariaSort(column) {
    if (sortColumn.value !== column) return 'none';
    if (sortDirection.value === 1) return 'ascending';
    return 'descending';
  }

  function formatCell(value, column) {
    if (value === null) return '缺失';
    if (column === '对手平均排名') return value.toFixed(2);
    return value;
  }

  function scheduleItems(row) {
    return row['未来赛程（对手/积分排名/时间/主客）'].split('；');
  }

  return { scheduleItems, title: data.title, league: data.league, season: data.season, columns: data.columns, description: data.description, total: data.rows.length, query, visibleRows, sortBy, ariaSort, formatCell };
}

