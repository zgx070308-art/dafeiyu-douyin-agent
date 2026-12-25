import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: {
    alias: {
      '@dafeiyu/shared': path.resolve(__dirname, 'packages/shared/src/index.ts'),
      '@dafeiyu/database': path.resolve(__dirname, 'packages/database/src/index.ts'),
      '@dafeiyu/memory': path.resolve(__dirname, 'packages/memory/src/index.ts'),
      '@dafeiyu/model-router': path.resolve(__dirname, 'packages/model-router/src/index.ts'),
      '@dafeiyu/browser-engine': path.resolve(__dirname, 'packages/browser-engine/src/index.ts'),
      '@dafeiyu/douyin-learner': path.resolve(__dirname, 'packages/douyin-learner/src/index.ts'),
      '@dafeiyu/dsh-adapter': path.resolve(__dirname, 'packages/dsh-adapter/src/index.ts'),
      '@dafeiyu/agent-core': path.resolve(__dirname, 'packages/agent-core/src/index.ts'),
    },
  },
  test: {
    environment: 'node',
    globals: false,
    include: ['packages/*/src/**/*.test.ts', 'apps/desktop/src/**/*.test.ts'],
    testTimeout: 15000,
  },
});
