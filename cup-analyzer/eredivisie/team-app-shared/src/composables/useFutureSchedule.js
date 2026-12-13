import { ref, computed, onMounted, onBeforeUnmount } from 'vue';
import teamIdentity from 'virtual:eredivisie-team-identity';

const levelClasses = {
  危险: 'schedule-level--danger',
  警告: 'schedule-level--warning',
  良好: 'schedule-level--good',
  一周一赛: 'schedule-level--weekly',
};
const columnWidths = {
  类型: 90,
  日期时间: 150,
  赛事: 100,
  轮次或阶段: 130,
  对阵: 200,
  间隔: 120,
  等级: 110,
  备注: 320,
};
const naturalCollator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });

export function useFutureSchedule() {
  const schedule = ref(null);
  const loading = ref(false);
  const error = ref(null);
  const query = ref('');
  const sortState = ref({ prop: null, order: null });
  const totalRows = computed(() => schedule.value === null ? null : schedule.value.rows.length);
  const filteredRows = computed(() => {
    if (schedule.value === null) {
      return null;
    }
    const search = query.value.trim().toLocaleLowerCase();
    if (!search) {
      return schedule.value.rows;
    }
    return schedule.value.rows.filter((row) => schedule.value.columns.some((column) =>
      String(row[column]).toLocaleLowerCase().includes(search)
    ));
  });
  const visibleRows = computed(() => {
    if (schedule.value === null || sortState.value.prop === null || sortState.value.order === null) {
      return filteredRows.value;
    }
    const { prop, order } = sortState.value;
    const direction = order === 'ascending' ? 1 : -1;
    const sourceOrder = new Map(schedule.value.rows.map((row, index) => [row, index]));
    return [...filteredRows.value].sort((left, right) => {
      const leftValue = left[prop];
      const rightValue = right[prop];
      if (leftValue === '' || rightValue === '') {
        if (leftValue === rightValue) {
          return 0;
        }
        return leftValue === '' ? 1 : -1;
      }
      if (prop === '日期时间') {
        return (sourceOrder.get(left) - sourceOrder.get(right)) * direction;
      }
      if (prop === '间隔') {
        return compareHours(leftValue, rightValue) * direction;
      }
      return naturalCollator.compare(leftValue, rightValue) * direction;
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
      const response = await fetch(`/api/eredivisie/teams/${encodeURIComponent(teamIdentity.directory)}/future-schedule`, { signal: controller.signal });
      if (!response.ok) {
        throw new Error(`加载球队赛程失败（HTTP ${response.status}）`);
      }
      const body = await response.json();
      if (
        body.success !== true ||
        body.data?.team?.directory !== teamIdentity.directory ||
        body.data.schedule?.title !== '球队未来一个月赛程' ||
        typeof body.data.schedule?.note !== 'string' ||
        !Array.isArray(body.data.schedule?.columns) ||
        !Array.isArray(body.data.schedule?.rows)
      ) {
        throw new Error('球队赛程响应无效或球队不匹配');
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

  function levelClass(level) {
    return levelClasses[level];
  }

  function columnWidth(column) {
    return columnWidths[column];
  }

  onMounted(refresh);
  onBeforeUnmount(() => {
    if (controller) {
      controller.abort();
    }
  });

  return { teamIdentity, schedule, loading, error, query, totalRows, filteredRows, visibleRows, refresh, handleSortChange, levelClass, columnWidth };
}

function compareHours(left, right) {
  const leftHours = parseHours(left);
  const rightHours = parseHours(right);
  if (leftHours === null || rightHours === null) {
    if (leftHours === rightHours) {
      return naturalCollator.compare(left, right);
    }
    return leftHours === null ? 1 : -1;
  }
  return leftHours - rightHours;
}

function parseHours(value) {
  const match = value.match(/^(\d+(?:\.\d+)?)小时$/);
  return match ? Number(match[1]) : null;
}

