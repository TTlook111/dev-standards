import { defineConfig } from 'vitest/config';

// 仅允许本地访问，开发与预览使用同一套 API。
const proxy = { '/api': 'http://127.0.0.1:18191' };

export default defineConfig({
  server: { host: '127.0.0.1', port: 15191, strictPort: true, proxy },
  preview: { host: '127.0.0.1', port: 15191, strictPort: true, proxy },
  test: { environment: 'jsdom', setupFiles: ['./tests/setup.ts'] },
});
