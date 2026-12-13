import { ref, computed, onMounted, onBeforeUnmount } from 'vue';
import teamIdentity from 'virtual:eredivisie-team-identity';

const scheduleGroups = [
  { field: 'recentMatches', label: '近期已完赛' },
  { field: 'currentMatch', label: '本场' },
  { field: 'matches', label: '未来赛程' },
];
const naturalCollator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });

export function useRecentSchedule() {
  const schedule = ref(null);
  const loading = ref(false);
  const error = ref(null);
  const query = ref('');
  const sortState = ref({ prop: null, order: null });
  const rows = computed(() => {
    if (schedule.value === null) {
      return null;
    }
    const result = [];
    // 保留画像 JSON 三个比赛分组的顺序和全部字段，不在页面按日期截断。
    for (const group of scheduleGroups) {
      let records = schedule.value[group.field];
      if (group.field === 'currentMatch') {
        records = [records];
      }
      for (const record of records) {
        result.push({ 赛程分组: group.label, ...record });
      }
    }
    return result;
  });
  const columns = computed(() => {
    if (rows.value === null) {
      return null;
    }
    const fields = new Set(['赛程分组']);
    for (const row of rows.value) {
      for (const field of Object.keys(row)) {
        fields.add(field);
      }
    }
    return [...fields];
  });
  const metadataRows = computed(() => {
    if (schedule.value === null) {
      return null;
    }
    return Object.entries(schedule.value)
      .filter(([field]) => !scheduleGroups.some((group) => group.field === field))
      .map(([field, value]) => ({ field, value: formatJsonValue(value) }));
  });
  const filteredRows = computed(() => {
    if (rows.value === null) {
      return null;
    }
    const search = query.value.trim().toLocaleLowerCase();
    if (!search) {
      return rows.value;
    }
    return rows.value.filter((row) => columns.value.some((column) =>
      Object.prototype.hasOwnProperty.call(row, column) && String(row[column]).toLocaleLowerCase().includes(search)
    ));
  });
  const visibleRows = computed(() => {
    if (filteredRows.value === null || sortState.value.prop === null || sortState.value.order === null) {
      return filteredRows.value;
    }
    const { prop, order } = sortState.value;
    const direction = order === 'ascending' ? 1 : -1;
    const sourceOrder = new Map(rows.value.map((row, index) => [row, index]));
    return [...filteredRows.value].sort((left, right) => {
      const leftHasValue = Object.prototype.hasOwnProperty.call(left, prop) && left[prop] !== null && left[prop] !== '';
      const rightHasValue = Object.prototype.hasOwnProperty.call(right, prop) && right[prop] !== null && right[prop] !== '';
      if (!leftHasValue || !rightHasValue) {
        if (leftHasValue === rightHasValue) {
          return sourceOrder.get(left) - sourceOrder.get(right);
        }
        return leftHasValue ? -1 : 1;
      }
      if (typeof left[prop] === 'number' && typeof right[prop] === 'number') {
        return (left[prop] - right[prop]) * direction;
      }
      return naturalCollator.compare(String(left[prop]), String(right[prop])) * direction;
    });
  });
  let controller;

  async function refresh() {
    if (loading.value) {
      return;
    }
    controller = new AbortController();
    loading.value = true;
    error.value = null;
    try {
      const response = await fetch(`/api/eredivisie/teams/${encodeURIComponent(teamIdentity.directory)}/recent-schedule`, { signal: controller.signal });
      if (!response.ok) {
        throw new Error(`加载球队最近赛程失败（HTTP ${response.status}）`);
      }
      const body = await response.json();
      if (
        body.success !== true ||
        body.data?.team?.directory !== teamIdentity.directory ||
        !isSchedule(body.data.schedule)
      ) {
        throw new Error('球队最近赛程响应无效或球队不匹配');
      }
      schedule.value = body.data.schedule;
    } catch (reason) {
      if (reason.name !== 'AbortError') {
        schedule.value = null;
        error.value = reason.message;
      }
    } finally {
      loading.value = false;
    }
  }

  function handleSortChange({ prop, order }) {
    sortState.value = order ? { prop, order } : { prop: null, order: null };
  }

  function rowKey(row) {
    return `${row.赛程分组}:${row.matchId}`;
  }

  function hasField(row, field) {
    return Object.prototype.hasOwnProperty.call(row, field);
  }

  function formatRowValue(value) {
    if (value === null) {
      return 'null';
    }
    if (typeof value === 'object') {
      return JSON.stringify(value);
    }
    return String(value);
  }

  onMounted(refresh);
  onBeforeUnmount(() => {
    if (controller) {
      controller.abort();
    }
  });

  return { teamIdentity, schedule, loading, error, query, rows, columns, metadataRows, filteredRows, visibleRows, refresh, handleSortChange, rowKey, hasField, formatRowValue };
}

function isSchedule(value) {
  return value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Array.isArray(value.recentMatches) &&
    isRecord(value.currentMatch) &&
    Array.isArray(value.matches) &&
    [...value.recentMatches, value.currentMatch, ...value.matches].every(isRecord);
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function formatJsonValue(value) {
  if (value === null) {
    return 'null';
  }
  if (typeof value === 'object') {
    return JSON.stringify(value);
  }
  return String(value);
}

