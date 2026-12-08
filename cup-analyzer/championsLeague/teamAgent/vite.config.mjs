import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createChampionsLeagueData } = require('./scripts/championsLeagueData.cjs');

function championsLeagueDataPlugin() {
  const moduleId = 'virtual:champions-league-data';
  const resolvedId = '\0' + moduleId;

  return {
    name: 'champions-league-data',
    resolveId(id) {
      if (id === moduleId) return resolvedId;
    },
    load(id) {
      if (id === resolvedId) return `export default ${JSON.stringify(createChampionsLeagueData())};`;
    },
  };
}

export default defineConfig({
  plugins: [vue(), championsLeagueDataPlugin()],
  publicDir: false,
  server: {
    host: '127.0.0.1',
    watch: { ignored: ['**/basicData/**', '**/database/**'] },
    fs: {
      deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/basicData/**', '**/database/**', '**/config.js', '**/*.md'],
    },
  },
  preview: { host: '127.0.0.1' },
});
