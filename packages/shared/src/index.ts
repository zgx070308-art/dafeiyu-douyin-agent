import { randomUUID } from 'node:crypto';

export function createId(prefix = ''): string {
  const id = randomUUID();
  return prefix ? `${prefix}_${id}` : id;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function todayDatePrefix(): string {
  return new Date().toISOString().slice(0, 10);
}

export const APP_VERSION = '0.1.0';
export const APP_NAME = '大肥鱼 Douyin Agent';

export * from './types';
export * from './ipc';
export * from './logger';
