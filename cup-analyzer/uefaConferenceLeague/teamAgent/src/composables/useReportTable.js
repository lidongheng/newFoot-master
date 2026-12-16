import { computed, ref } from 'vue';
import { useUefaConferenceLeagueData } from './useUefaConferenceLeagueData';

function comparableValue(value) {
  if (value === null) return null;
  const numeric = Number(value);
  if (value.trim() !== '' && Number.isFinite(numeric)) return numeric;
  return value.toLocaleLowerCase();
}

export function useReportTable(reportKey) {
  const data = useUefaConferenceLeagueData();
  const report = computed(() => data.reports[reportKey]);
  const query = ref('');
  const sortColumn = ref(null);
  const sortDirection = ref(1);
  const rows = computed(() => {
    if (!report.value.available) return [];
    return report.value.rows;
  });
  const visibleRows = computed(() => {
    const normalizedQuery = query.value.trim().toLocaleLowerCase();
    const matches = rows.value.filter((row) => {
      if (!normalizedQuery) return true;
      return Object.values(row).some((value) => value !== null && value.toLocaleLowerCase().includes(normalizedQuery));
    });
    if (!sortColumn.value) return matches;
    return [...matches].sort((left, right) => {
      const a = comparableValue(left[sortColumn.value]);
      const b = comparableValue(right[sortColumn.value]);
      if (a === null && b !== null) return 1;
      if (b === null && a !== null) return -1;
      if (a === null && b === null) return 0;
      if (typeof a === 'number' && typeof b === 'number') return (a - b) * sortDirection.value;
      return String(a).localeCompare(String(b), 'zh-CN', { numeric: true }) * sortDirection.value;
    });
  });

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

  function formatCell(value) {
    if (value === null) return '缺失';
    return value;
  }

  return { report, query, rows, visibleRows, sortBy, ariaSort, formatCell };
}
