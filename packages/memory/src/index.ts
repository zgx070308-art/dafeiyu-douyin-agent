import type { DaFeiYuDatabase } from '@dafeiyu/database';
import type { InterestProfile, MemoryCategory, MemoryItem, PersonaCard } from '@dafeiyu/shared';

export class MemoryService {
  constructor(private readonly db: DaFeiYuDatabase) {}

  public listPersonas(): PersonaCard[] {
    return this.db.listPersonas();
  }

  public getActivePersona(): PersonaCard | null {
    return this.db.getActivePersona();
  }

  public savePersona(
    input: Omit<PersonaCard, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  ): PersonaCard {
    return this.db.upsertPersona(input);
  }

  public listInterests(): InterestProfile[] {
    return this.db.listInterests();
  }

  public saveInterest(
    input: Omit<InterestProfile, 'id' | 'updatedAt'> & { id?: string },
  ): InterestProfile {
    return this.db.upsertInterest({
      ...input,
      weight: Math.min(1, Math.max(0, input.weight)),
    });
  }

  public deleteInterest(id: string): void {
    this.db.deleteInterest(id);
  }

  public listMemories(filter?: { category?: MemoryCategory; query?: string; limit?: number }): MemoryItem[] {
    return this.db.listMemories(filter);
  }

  public saveMemory(
    input: Omit<MemoryItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  ): MemoryItem {
    return this.db.upsertMemory({
      ...input,
      importance: Math.min(5, Math.max(1, Math.round(input.importance))),
    });
  }

  public deleteMemory(id: string): void {
    this.db.deleteMemory(id);
  }

  /** Builds a concise system prompt combining active persona, top interests, and important memories */
  public buildSystemContext(limitMemories = 8): string {
    const persona = this.getActivePersona();
    const interests = this.listInterests().slice(0, 8);
    const memories = this.listMemories({ limit: limitMemories });

    const parts: string[] = [];
    if (persona) {
      parts.push(persona.systemPrompt || `你是「${persona.nickname}」。语气：${persona.tone}。`);
      if (persona.bio) parts.push(`自我介绍：${persona.bio}`);
    }
    if (interests.length > 0) {
      parts.push(
        `当前关注兴趣：${interests.map((i) => `${i.topic}(权重${i.weight.toFixed(2)})`).join('、')}`,
      );
    }
    if (memories.length > 0) {
      parts.push(
        `重要记忆：\n${memories.map((m) => `- [${m.category}] ${m.title}: ${m.content}`).join('\n')}`,
      );
    }
    return parts.join('\n\n');
  }
}
