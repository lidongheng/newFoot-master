import { computed, ref } from 'vue';
import data from 'virtual:xg-story-data';

export function useXgStory() {
  const startRound = ref(data.defaultStart);
  const endRound = ref(data.defaultEnd);
  const isAllRounds = ref(true);
  const query = ref('');
  const sortColumn = ref('名次');
  const sortDirection = ref(1);
  const rangeError = computed(() => {
    if (!data.rounds.includes(startRound.value) || !data.rounds.includes(endRound.value)) return '请选择有效轮次。';
    if (startRound.value > endRound.value) return '开始轮次不能大于结束轮次。';
    return '';
  });
  const report = computed(() => {
    if (rangeError.value) return null;
    if (isAllRounds.value) return data.allReport;
    return data.reports[data.ranges[`${startRound.value}-${endRound.value}`]];
  });
  const rangeLabel = computed(() => {
    if (isAllRounds.value) return '全部轮次';
    return `第 ${startRound.value}–${endRound.value} 轮（含起止轮次）`;
  });
  const marketNote = computed(() => {
    if (isAllRounds.value) return '当前为全部轮次：四项盘口数据使用 l31.js 的 TotalPanLu 和 bs31.js 的 TotalBs 原值及排名。';
    return '当前为轮次区间：四项盘口数据按 s31.js 所选轮次的已完赛比赛计算，亚盘取下标 10、大小球取下标 12。赢半计赢、输半计输，走盘计入分母；相同比率并列排名。';
  });
  const rows = computed(() => {
    if (report.value === null) return [];
    return report.value.rows.map((values) => Object.fromEntries(data.columns.map((column, index) => [column, values[index]])));
  });
  const visibleRows = computed(() => {
    const text = query.value.trim();
    return rows.value.filter((row) => row['球队'].includes(text)).sort((a, b) => {
      const left = a[sortColumn.value];
      const right = b[sortColumn.value];
      // 缺失值始终排在最后，不转换为零参与排序。
      if (left === null && right === null) return 0;
      if (left === null) return 1;
      if (right === null) return -1;
      if (typeof left === 'string') return left.localeCompare(right, 'zh-CN') * sortDirection.value;
      return (left - right) * sortDirection.value;
    });
  });
  const incompleteSamples = computed(() => {
    if (report.value === null) return [];
    return report.value.samples.filter((sample) => sample.xg < sample.expected || sample.shots < sample.expected);
  });

  function sortBy(column) {
    if (sortColumn.value === column) {
      sortDirection.value *= -1;
      return;
    }
    sortColumn.value = column;
    sortDirection.value = 1;
  }

  function selectRange() {
    isAllRounds.value = false;
  }

  function showAllRounds() {
    startRound.value = data.defaultStart;
    endRound.value = data.defaultEnd;
    isAllRounds.value = true;
  }

  function formatCell(value, column) {
    if (value === null) return '缺失';
    if (['场均xG', '场均射门', '实际进球-xG'].includes(column)) return value.toFixed(2);
    if (['总亚盘赢盘率（%）', '大球率（%）'].includes(column)) return value.toFixed(1);
    return value;
  }

  function ariaSort(column) {
    if (sortColumn.value !== column) return 'none';
    if (sortDirection.value === 1) return 'ascending';
    return 'descending';
  }

  return { season: data.season, rounds: data.rounds, columns: data.columns, startRound, endRound, isAllRounds, rangeLabel, marketNote, selectRange, showAllRounds, query, rangeError, report, rows, visibleRows, incompleteSamples, sortBy, formatCell, ariaSort };
}
