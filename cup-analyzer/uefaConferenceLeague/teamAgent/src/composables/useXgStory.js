import { computed, ref } from 'vue';
import { useUefaConferenceLeagueData } from './useUefaConferenceLeagueData';
import { useReportTable } from './useReportTable';

export function useXgStory() {
  const data = useUefaConferenceLeagueData();
  const { report, query, visibleRows, sortBy, ariaSort, formatCell } = useReportTable('xg');
  const startStage = ref(data.stages[0].key);
  const endStage = ref(data.stages[data.stages.length - 1].key);
  const stageIndexes = computed(() => ({
    start: data.stages.findIndex((stage) => stage.key === startStage.value),
    end: data.stages.findIndex((stage) => stage.key === endStage.value),
  }));
  const rangeError = computed(() => {
    if (stageIndexes.value.start < 0 || stageIndexes.value.end < 0) return '赛程没有可用于筛选的正赛阶段。';
    if (stageIndexes.value.start > stageIndexes.value.end) return '开始阶段不能晚于结束阶段。';
    return '';
  });
  const isWholeRange = computed(() => stageIndexes.value.start === 0 && stageIndexes.value.end === data.stages.length - 1);
  const rangeLabel = computed(() => {
    if (!startStage.value || !endStage.value) return '暂无正赛阶段';
    const start = data.stages.find((stage) => stage.key === startStage.value);
    const end = data.stages.find((stage) => stage.key === endStage.value);
    if (!start || !end) return '阶段范围无效';
    if (start.key === end.key) return start.label;
    return `${start.label} 至 ${end.label}`;
  });
  const sourceMessage = computed(() => {
    if (isWholeRange.value) return '';
    // The existing report is season-wide; a narrower range must not reuse its aggregate values.
    return '当前 xG 源报告只提供整段正赛汇总，没有该阶段区间的独立榜单；此区间不显示整赛季数值。';
  });

  function showAllStages() {
    startStage.value = data.stages[0].key;
    endStage.value = data.stages[data.stages.length - 1].key;
  }

  return {
    data,
    report,
    query,
    visibleRows,
    sortBy,
    ariaSort,
    formatCell,
    startStage,
    endStage,
    rangeError,
    rangeLabel,
    sourceMessage,
    isWholeRange,
    showAllStages,
  };
}
