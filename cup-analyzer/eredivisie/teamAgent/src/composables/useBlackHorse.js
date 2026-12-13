import { computed, ref } from 'vue';
import data from 'virtual:black-horse-data';

const naturalCollator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });

export function useBlackHorse() {
  const query = ref('');
  const sortColumn = ref('黑马指数');
  const sortDirection = ref(-1);
  const available = computed(() => data.available === true);
  const rows = computed(() => available.value ? data.rows : []);
  const columns = computed(() => available.value ? data.columns : []);
  const visibleRows = computed(() => {
    if (!available.value) return [];
    const text = query.value.trim();
    const filtered = rows.value.filter((row) => row['球队'].includes(text));
    return [...filtered].sort((a, b) => {
      const left = a[sortColumn.value];
      const right = b[sortColumn.value];
      // 缺失值始终排在最后，不转换为零参与排序。
      if (left === null || right === null) {
        if (left === right) return 0;
        return left === null ? 1 : -1;
      }
      if (typeof left === 'string') return naturalCollator.compare(left, right) * sortDirection.value;
      return (left - right) * sortDirection.value;
    });
  });
  // 条形对比按最大绝对指数缩放，仅用于展示，不参与计算。
  const maxAbsIndex = computed(() => rows.value.reduce((max, row) => row['黑马指数'] === null ? max : Math.max(max, Math.abs(row['黑马指数'])), 0));
  const summary = computed(() => available.value ? data.summary : null);

  function sortBy(column) {
    if (sortColumn.value === column) {
      sortDirection.value *= -1;
      return;
    }
    sortColumn.value = column;
    sortDirection.value = column === '球队' ? 1 : -1;
  }

  function ariaSort(column) {
    if (sortColumn.value !== column) return 'none';
    return sortDirection.value === 1 ? 'ascending' : 'descending';
  }

  function formatCell(value, column) {
    if (value === null) return '缺失';
    if (column === '黑马指数') return `${value >= 0 ? '+' : ''}${(value * 100).toFixed(1)}%`;
    if (column === '当前预期积分') return value.toFixed(2);
    if (column === '全季预期积分') return Number.isInteger(value) ? String(value) : value.toFixed(1);
    return value;
  }

  function barWidth(value) {
    if (value === null || maxAbsIndex.value === 0) return 0;
    return Math.min(100, (Math.abs(value) / maxAbsIndex.value) * 100);
  }

  function barClass(value) {
    return value !== null && value >= 0 ? 'blackhorse-bar--positive' : 'blackhorse-bar--negative';
  }

  return {
    available,
    message: computed(() => data.message ?? null),
    season: data.season,
    title: data.title ?? '黑马指数',
    totalRounds: data.totalRounds ?? null,
    note: data.note ?? null,
    collectedAt: data.collectedAt ?? null,
    source: data.source ?? null,
    columns,
    rows,
    visibleRows,
    query,
    summary,
    maxAbsIndex,
    sortBy,
    ariaSort,
    formatCell,
    barWidth,
    barClass,
  };
}

