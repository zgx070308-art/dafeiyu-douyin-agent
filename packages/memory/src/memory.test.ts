import { describe, it, expect } from 'vitest';
import { DaFeiYuDatabase } from '@dafeiyu/database';
import { MemoryService } from './index';

describe('@dafeiyu/memory', () => {
  it('manages personas, interests, memories and builds context string', async () => {
    const db = new DaFeiYuDatabase({ filePath: ':memory:' });
    await db.init();
    const memory = new MemoryService(db);

    memory.saveInterest({
      topic: '人工智能',
      weight: 1.5, // clamped to 1
      keywords: ['Agent', 'LLM'],
      notes: '重点关注',
    });
    const interests = memory.listInterests();
    expect(interests[0].weight).toBe(1);

    memory.saveMemory({
      category: 'preference',
      title: '简洁风格',
      content: '喜欢条理清晰、少废话的总结',
      tags: ['style'],
      importance: 5,
      sourceTaskId: null,
    });

    const ctx = memory.buildSystemContext();
    expect(ctx).toContain('大肥鱼');
    expect(ctx).toContain('人工智能');
    expect(ctx).toContain('简洁风格');
    db.close();
  });
});
