let resourcesReady;

function loadScript(source) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = source;
    script.onload = resolve;
    script.onerror = () => reject(new Error(`共享资源加载失败：${source}`));
    document.head.appendChild(script);
  });
}

export function loadSharedAssets() {
  if (!resourcesReady) {
    resourcesReady = (async () => {
      await loadScript('/shared-assets/element-plus/index.full.min.js');
      await Promise.all([
        loadScript('/shared-assets/element-plus/zh-cn.min.js'),
        loadScript('/shared-assets/echarts/echarts.min.js'),
      ]);
    })();
  }
  return resourcesReady;
}

