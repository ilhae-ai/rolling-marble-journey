import { defineConfig } from 'vite';

export default defineConfig({
  // 상대 경로로 해 두면 GitHub Pages의 하위 경로에서도 그대로 동작한다
  base: './',
  build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 4000 },
  worker: { format: 'es' },
});
