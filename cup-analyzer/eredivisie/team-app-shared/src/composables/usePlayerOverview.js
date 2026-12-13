import { ref, computed, onMounted, onBeforeUnmount } from 'vue';
import teamIdentity from 'virtual:eredivisie-team-identity';

const columns = [
  { key: 'person_name', label: '姓名', width: 150, fixed: 'left' },
  { key: 'shirt_number', label: '球衣号码', width: 100 },
  { key: 'attr', label: '岗位', width: 100 },
  { key: 'person_en_name', label: '英文名', width: 210 },
  { key: 'nationality', label: '国籍', width: 150 },
  { key: 'age', label: '年龄', width: 100 },
  { key: 'height', label: '身高（cm）', width: 115 },
  { key: 'weight', label: '体重（kg）', width: 115 },
  { key: 'social_status', label: '身价（欧元）', width: 150 },
  { key: 'caps', label: '出场', width: 90 },
  { key: 'lineups', label: '首发', width: 90 },
  { key: 'goals', label: '进球', width: 90 },
  { key: 'assists', label: '助攻', width: 90 },
  { key: 'rescues', label: '扑救', width: 90 },
  { key: 'ability', label: '能力', width: 90 },
  { key: 'position', label: '位置', width: 100 },
  { key: 'stats_season', label: '统计赛季', width: 140 },
  { key: 'stats_league_serial', label: '赛事序号', width: 110 },
  { key: 'person_id', label: '人员 ID', width: 140 },
];
const numericColumns = new Set(['height', 'weight', 'caps', 'lineups', 'goals', 'assists', 'rescues', 'ability', 'stats_league_serial', 'person_id']);
const naturalCollator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });

export function usePlayerOverview() {
  const players = ref(null);
  const loading = ref(false);
  const error = ref(null);
  const selectedColumns = ref(columns.map((column) => column.key));
  const sortState = ref({ prop: null, order: null });
  const visibleColumns = computed(() => columns.filter((column) => selectedColumns.value.includes(column.key)));
  const sortedPlayers = computed(() => {
    if (players.value === null || sortState.value.prop === null || sortState.value.order === null) {
      return players.value;
    }
    const { prop, order } = sortState.value;
    const direction = order === 'ascending' ? 1 : -1;
    return [...players.value].sort((left, right) => {
      const leftValue = left[prop];
      const rightValue = right[prop];
      if (leftValue === null || rightValue === null) {
        if (leftValue === rightValue) {
          return 0;
        }
        return leftValue === null ? 1 : -1;
      }
      return compareValues(prop, leftValue, rightValue) * direction;
    });
  });
  const summary = computed(() => {
    if (players.value === null) {
      return null;
    }
    const coaches = players.value.filter((player) => player.attr === '主教练').length;
    return { total: players.value.length, players: players.value.length - coaches, coaches };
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
      const response = await fetch(`/api/eredivisie/teams/${encodeURIComponent(teamIdentity.directory)}/players`, { signal: controller.signal });
      if (!response.ok) {
        throw new Error(`加载球员数据失败（HTTP ${response.status}）`);
      }
      const body = await response.json();
      if (body.success !== true || body.data?.team?.directory !== teamIdentity.directory || !Array.isArray(body.data.players)) {
        throw new Error('球员数据响应无效或球队不匹配');
      }
      players.value = body.data.players;
    } catch (reason) {
      if (reason.name !== 'AbortError') {
        players.value = null;
        error.value = reason.message;
      }
    } finally {
      loading.value = false;
    }
  }

  function selectAllColumns() {
    selectedColumns.value = columns.map((column) => column.key);
  }

  function clearColumns() {
    selectedColumns.value = [];
  }

  function handleSortChange({ prop, order }) {
    sortState.value = order ? { prop, order } : { prop: null, order: null };
  }

  function formatCell(row, column, value) {
    // NULL 表示明确缺失；数字 0、球衣号码和带单位的字符串保持原值。
    if (value === null) {
      return '缺失';
    }
    return value;
  }

  onMounted(refresh);
  onBeforeUnmount(() => {
    if (controller) {
      controller.abort();
    }
  });

  return { teamIdentity, columns, selectedColumns, visibleColumns, players, sortedPlayers, summary, loading, error, refresh, selectAllColumns, clearColumns, handleSortChange, formatCell };
}

function compareValues(key, left, right) {
  if (numericColumns.has(key)) {
    return Number(left) - Number(right);
  }
  if (key === 'shirt_number') {
    return Number(left) - Number(right);
  }
  if (key === 'age') {
    return Number.parseInt(left, 10) - Number.parseInt(right, 10);
  }
  if (key === 'social_status') {
    const leftAmount = parseMarketValue(left);
    const rightAmount = parseMarketValue(right);
    if (leftAmount !== null || rightAmount !== null) {
      if (leftAmount === null) {
        return 1;
      }
      if (rightAmount === null) {
        return -1;
      }
      return leftAmount - rightAmount;
    }
  }
  return naturalCollator.compare(String(left), String(right));
}

function parseMarketValue(value) {
  const match = value.match(/^(\d+(?:\.\d+)?)(万|亿)$/);
  if (!match) {
    return null;
  }
  const multiplier = match[2] === '亿' ? 100000000 : 10000;
  return Number(match[1]) * multiplier;
}

