import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createXgStoryData } = require('./scripts/xgStoryData.cjs');
const { createSplitStandingsData } = require('./scripts/splitStandingsData.cjs');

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

function splitStandingsDataPlugin() {
  const moduleId = 'virtual:split-standings-data';
  const resolvedId = '\0' + moduleId;
  return {
    name: 'split-standings-data',
    resolveId(id) {
      if (id === moduleId) return resolvedId;
    },
    load(id) {
      // 赛程在本地构建时读取，浏览器无需访问磁盘或数据库。
      if (id === resolvedId) return `export default ${JSON.stringify(createSplitStandingsData())};`;
    },
  };
}

export default defineConfig({
  plugins: [vue(), xgStoryDataPlugin(), splitStandingsDataPlugin()],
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
