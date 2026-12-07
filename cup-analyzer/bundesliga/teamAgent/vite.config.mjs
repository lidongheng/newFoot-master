import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createXgStoryData } = require('./scripts/xgStoryData.cjs');
const { createBlackHorseData } = require('./scripts/blackHorseData.cjs');
const { createMasterTheoryData } = require('./scripts/masterTheoryData.cjs');

function xgStoryDataPlugin() {
  const moduleId = 'virtual:xg-story-data';
  const resolvedId = '\0' + moduleId;
  return {
    name: 'xg-story-data',
    resolveId(id) {
      if (id === moduleId) return resolvedId;
    },
    load(id) {
      // 开发启动或生产构建时读取本地数据，浏览器筛选无需数据库或服务端接口。
      if (id === resolvedId) return `export default ${JSON.stringify(createXgStoryData())};`;
    },
  };
}

function blackHorseDataPlugin() {
  const moduleId = 'virtual:black-horse-data';
  const resolvedId = '\0' + moduleId;
  return {
    name: 'black-horse-data',
    resolveId(id) {
      if (id === moduleId) return resolvedId;
    },
    load(id) {
      // 预期积分与赛程在本地构建时读取；缺失预期积分时导出“暂无数据”占位。
      if (id === resolvedId) return `export default ${JSON.stringify(createBlackHorseData())};`;
    },
  };
}

function masterTheoryDataPlugin() {
  const moduleId = 'virtual:master-theory-data';
  const resolvedId = '\0' + moduleId;
  return {
    name: 'master-theory-data',
    resolveId(id) {
      if (id === moduleId) return resolvedId;
    },
    load(id) {
      // 启动/构建时读取各球队文件夹的 basicData 与本地赛程，生成六大理论分析数据。
      if (id === resolvedId) return `export default ${JSON.stringify(createMasterTheoryData({ league: 'bundesliga' }))};`;
    },
  };
}

export default defineConfig({
  plugins: [vue(), xgStoryDataPlugin(), blackHorseDataPlugin(), masterTheoryDataPlugin()],
  publicDir: false,
  server: {
    host: '127.0.0.1',
    watch: { ignored: ['**/basicData/**', '**/database/**'] },
    fs: {
      // 根目录包含球队原始资料，禁止开发服务器直接提供这些文件。
      deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/basicData/**', '**/database/**', '**/config.js', '**/*.md'],
    },
  },
  preview: { host: '127.0.0.1' },
});
