import * as Vue from 'vue';
import { loadSharedAssets } from './sharedAssets.js';

export async function mountTeamApp(component) {
  // Element Plus 的浏览器成品依赖全局 Vue，必须与单文件组件使用同一个实例。
  window.Vue = Vue;
  await loadSharedAssets();
  const app = Vue.createApp(component);
  app.use(window.ElementPlus, { locale: window.ElementPlusLocaleZhCn });
  app.mount('#app');
  return app;
}
