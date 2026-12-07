import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

const sharedAssetsDirectory = fileURLToPath(new URL('../../../shared-assets/', import.meta.url));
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
  return defineConfig({
    root: fileURLToPath(directory),
    publicDir: false,
    plugins: [vue(), sharedAssetsPlugin()],
    resolve: { dedupe: ['vue'] },
    server: {
      host: '127.0.0.1',
      watch: { ignored: ['**/basicData/**', '**/database/**', '**/*.md'] },
      fs: {
        // Vite 的源码目录同时存放数据，禁止通过开发服务器读取这些数据。
        deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/basicData/**', '**/database/**', '**/config.js', '**/workflow.md'],
      },
    },
    preview: { host: '127.0.0.1' },
    build: { outDir: 'dist', emptyOutDir: true },
  });
}
