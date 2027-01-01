import { cpSync, readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// DWG 解析器的 wasm 原樣複製到固定路徑（帶版本號，方便長期快取）
const dwg = `/vendor/dwgdxf-${JSON.parse(readFileSync('node_modules/dwgdxf/package.json', 'utf8')).version}`;
cpSync('node_modules/dwgdxf/dist/wasm', `public${dwg}`, { recursive: true, force: false, filter: f => !f.endsWith('.d.ts') });

// 安裝時就先快取 3D 與介面程式，第一次離線也能用
const precache: Plugin = {
  name: 'precache',
  generateBundle(_o, bundle) {
    const list = Object.keys(bundle).filter(f => /assets\/(index|main|Viewer3D|model|files|rolldown|three)[^/]*\.(js|css)$/.test(f)).map(f => `/${f}`);
    this.emitFile({ type: 'asset', fileName: 'precache.json', source: JSON.stringify(list) });
  },
};

// 5566 留給電腦版（desktop/server.mjs）；開發伺服器用 5567，API 轉給 wrangler dev
export default defineConfig({
  plugins: [react(), precache],
  define: { __DWG__: JSON.stringify(dwg), __VERSION__: JSON.stringify(JSON.parse(readFileSync('public/version.json', 'utf8')).version) },
  build: { chunkSizeWarningLimit: 1500 },
  server: { port: 5567, strictPort: true, proxy: { '/api': 'http://127.0.0.1:8787' } },
});
