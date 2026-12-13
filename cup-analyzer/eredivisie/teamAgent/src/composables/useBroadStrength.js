import { computed, ref } from 'vue';
import data from '../../球队广实排行榜.json';
import { buildStrengthTiers, formatTierLines } from './useStrengthTiers.mjs';

export function useBroadStrength() {
  const query = ref('');
  const sortColumn = ref('广实排名');
  const sortDirection = ref(1);
  const tierResult = computed(() => {
    try {
      const tiers = buildStrengthTiers(data.rows);
      if (!tiers.length) return { lines: [], error: '当前分数无法形成符合规则的四至五档。' };
      return { lines: formatTierLines(tiers), error: '' };
    } catch (error) {
      // 分档输入无效时明确展示错误，原始表格仍可查看，不填入替代分数。
      return { lines: [], error: error.message };
    }
  });
  const tierLines = computed(() => tierResult.value.lines);
  const tierError = computed(() => tierResult.value.error);
  const visibleRows = computed(() => data.rows.filter((row) => row['球队'].includes(query.value.trim())).sort((a, b) => {
    const left = a[sortColumn.value];
    const right = b[sortColumn.value];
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
    if (typeof value === 'number' && ['广实排名分', '进攻指标平均排名', '总身价（万）', '场均xG', '场均射门', '实际进球-xG'].includes(column)) return value.toFixed(2);
    return value;
  }

  return { title: data.title, season: data.season, columns: data.columns, total: data.rows.length, description: data.description, query, tierLines, tierError, visibleRows, sortBy, ariaSort, formatCell };
}

