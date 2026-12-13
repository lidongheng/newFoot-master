export function getECharts() {
  // 图表只能在共享资源加载完成、应用挂载后初始化。
  if (!window.echarts) {
    throw new Error('ECharts 尚未加载，请在应用挂载后使用。');
  }
  return window.echarts;
}

