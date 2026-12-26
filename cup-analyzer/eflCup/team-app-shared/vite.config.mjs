import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, basename } from 'node:path';
import { createRequire } from 'node:module';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

const sharedAssetsDirectory = fileURLToPath(new URL('../../../shared-assets/', import.meta.url));
const require = createRequire(import.meta.url);
const crawlerConfig = require('../../crawler-server/config');
const apiProxy = { '/api': { target: `http://127.0.0.1:${crawlerConfig.port}` } };
const resourceFiles = new Map([
  ['/shared-assets/element-plus/index.full.min.js', 'text/javascript'],
  ['/shared-assets/element-plus/zh-cn.min.js', 'text/javascript'],
  ['/shared-assets/element-plus/index.css', 'text/css'],
  ['/shared-assets/echarts/echarts.min.js', 'text/javascript'],
]);

function sharedAssetsPlugin() {
  function configure(server) {
    // 只提供应用使用的共享成品，不开放仓库或球队原始数据目录。
    server.middlewares.use(async (request, response, next) => {
      const pathname = new URL(request.url, 'http://localhost').pathname;
      if (!pathname.startsWith('/shared-assets/')) {
        next();
        return;
      }
      if (!resourceFiles.has(pathname)) {
        response.statusCode = 404;
        response.end();
        return;
      }
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        response.statusCode = 405;
        response.setHeader('Allow', 'GET, HEAD');
        response.end();
        return;
      }
      const file = resolve(sharedAssetsDirectory, pathname.slice('/shared-assets/'.length));
      try {
        const metadata = await stat(file);
        response.setHeader('Content-Type', `${resourceFiles.get(pathname)}; charset=utf-8`);
        response.setHeader('Content-Length', metadata.size);
        if (request.method === 'HEAD') {
          response.end();
          return;
        }
        createReadStream(file).on('error', next).pipe(response);
      } catch (error) {
        next(error);
      }
    });
  }

  return {
    name: 'epl-shared-assets',
    configureServer: configure,
    configurePreviewServer: configure,
    transformIndexHtml() {
      return [{
        tag: 'link',
        attrs: { rel: 'stylesheet', href: '/shared-assets/element-plus/index.css' },
        injectTo: 'head',
      }];
    },
  };
}

export function createTeamConfig(directory) {
  const root = fileURLToPath(directory);
  const teamConfig = require(resolve(root, 'config.js'));
  const teamIdentity = { directory: basename(root), name: teamConfig.teamChineseName, season: teamConfig.season };
  const identityModule = '\0virtual:efl-cup-team-identity';
  return defineConfig({
    root,
    publicDir: false,
    plugins: [vue(), sharedAssetsPlugin(), {
      name: 'efl-cup-team-identity',
      resolveId(id) {
        if (id === 'virtual:efl-cup-team-identity') {
          return identityModule;
        }
      },
      load(id) {
        // 身份在开发或构建时读取；浏览器不直接访问球队 config.js。
        if (id === identityModule) {
          return `export default ${JSON.stringify(teamIdentity)};`;
        }
      },
    }],
    resolve: { dedupe: ['vue'] },
    server: {
      host: '127.0.0.1',
      proxy: apiProxy,
      watch: { ignored: ['**/basicData/**', '**/database/**', '**/*.md'] },
      fs: {
        // Vite 的源码目录同时存放数据，禁止通过开发服务器读取这些数据。
        deny: ['**/personal/**', '**/memory/local/**', '.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/basicData/**', '**/database/**', '**/config.js', '**/workflow.md'],
      },
    },
    preview: { host: '127.0.0.1', proxy: apiProxy },
    build: { outDir: 'dist', emptyOutDir: true },
  });
}
